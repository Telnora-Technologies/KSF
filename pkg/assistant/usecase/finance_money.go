package usecase

// The Finance Assistant's money-wording reader. Pure functions, no database, no Finance package: it turns what a
// person types or says into whole kobo (an integer; 1 naira = 100 kobo) with integer arithmetic only, never floats.
//
// It understands the way Nigerians write and say money: "15k", "N15,000", "₦15,000.50", "15000", "fifteen thousand",
// "two and half million", "1.5m", "N2.5m", "two hundred k", "50 thousand", "five hundred naira", "50 kobo", and a few
// typos in the number words ("fiften thousnd"). It will not guess where a guess could cost money: "ten grand" (or
// dollars) is refused with a plain sentence, "15 000" and "15.000" are read but flagged "not sure" so the flow can
// ask "Did you mean N15,000?", and anything above 10 billion naira, zero or negative is refused.
//
// The reading always reports WHERE the amount sits in the sentence (the matched span), so the flow can take the
// amount out and look at the rest of the sentence for the payee and the purpose.

import (
	"fmt"
	"math/big"
	"regexp"
	"sort"
	"strings"
)

// maxMoneyKobo is the largest single amount (10 billion naira) in kobo.
const maxMoneyKobo int64 = 1_000_000_000_000

// moneyZeroProblem is the refusal for an amount of nothing (a cash count may legitimately be zero).
const moneyZeroProblem = "The amount must be more than zero."

// moneyRead is one amount found in a sentence.
type moneyRead struct {
	Kobo       int64
	Start, End int    // byte offsets of the matched text in the sentence
	Text       string // the matched text
	Marked     bool   // a currency mark or a suffix said it is money (N, naira, k, thousand, million...)
	Sure       bool   // false: the reading is a guess; ask "Did you mean ..." (see Ask)
	Ask        string // the question to put to the person when Sure is false
	Problem    string // set when the amount must be refused or cannot be read: a plain sentence
	Others     int    // how many other, different amounts the sentence also has
}

// OK says the amount was read and may be used (maybe after asking the person to confirm).
func (m moneyRead) OK() bool { return m.Problem == "" && m.Kobo > 0 }

// formatNaira writes kobo as "₦15,000" or "₦15,000.50" (decimals only when there are some).
func formatNaira(kobo int64) string {
	neg := kobo < 0
	v := kobo
	if neg {
		v = -v
	}
	whole, frac := v/100, v%100
	s := fmt.Sprintf("%d", whole)
	var b strings.Builder
	for i, r := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteByte(',')
		}
		b.WriteRune(r)
	}
	out := "₦" + b.String()
	if frac != 0 {
		out += fmt.Sprintf(".%02d", frac)
	}
	if neg {
		out = "-" + out
	}
	return out
}

// ---------------------------------------------------------------- vocabulary

var moneyUnits = map[string]int64{"zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
	"ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19,
	"twenty": 20, "thirty": 30, "forty": 40, "fourty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90}

var moneyScales = map[string]int64{"hundred": 100, "thousand": 1000, "million": 1000000, "billion": 1000000000}

// words that mean "this is not naira": the reading is refused instead of guessed.
var foreignMoney = map[string]bool{"grand": true, "bucks": true, "buck": true, "dollars": true, "dollar": true, "usd": true, "pounds": true, "pound": true, "euro": true, "euros": true, "cedis": true, "cedi": true}

// vocabulary used for typo matching (the exact words come first in the lookup).
var moneyVocab = func() []string {
	var v []string
	for w := range moneyUnits {
		v = append(v, w)
	}
	for w := range moneyScales {
		v = append(v, w)
	}
	sort.Strings(v)
	return v
}()

type wordKind int

const (
	wkNone  wordKind = iota
	wkUnit           // zero..ninety
	wkScale          // hundred, thousand, million, billion
	wkAnd
	wkA
	wkHalf
	wkPoint
)

type moneyWord struct {
	kind  wordKind
	value int64
	fuzzy bool
}

// moneyWordOf classifies one lower-case word. A typo is accepted for words of 5+ letters that start with the same
// letter and are one edit away (two for 8+ letters): "fiften", "thousnd", "milion", "hundrd".
func moneyWordOf(w string) moneyWord {
	if v, ok := moneyUnits[w]; ok {
		return moneyWord{kind: wkUnit, value: v}
	}
	if v, ok := moneyScales[w]; ok {
		return moneyWord{kind: wkScale, value: v}
	}
	switch w {
	case "and":
		return moneyWord{kind: wkAnd}
	case "a":
		return moneyWord{kind: wkA}
	case "half":
		return moneyWord{kind: wkHalf}
	case "point":
		return moneyWord{kind: wkPoint}
	}
	if len(w) >= 5 {
		for _, v := range moneyVocab {
			if len(v) < 5 || v[0] != w[0] {
				continue
			}
			allow := 1
			if len(v) >= 8 {
				allow = 2
			}
			if d := len(w) - len(v); d > allow || -d > allow {
				continue
			}
			if levenshtein(w, v) <= allow {
				if val, ok := moneyUnits[v]; ok {
					return moneyWord{kind: wkUnit, value: val, fuzzy: true}
				}
				return moneyWord{kind: wkScale, value: moneyScales[v], fuzzy: true}
			}
		}
	}
	return moneyWord{}
}

// suffixWord classifies the word that follows a number: k, thousand, million, naira, kobo...
// scale is how many times bigger the number gets; unit "kobo" means the number already is kobo.
type suffix struct {
	scale   int64
	kobo    bool
	naira   bool
	foreign string
	marked  bool
}

func suffixOf(w string, attached bool) (suffix, bool) {
	switch w {
	case "k":
		return suffix{scale: 1000, marked: true}, true
	case "m", "mn":
		if attached {
			return suffix{scale: 1000000, marked: true}, true
		}
	case "b", "bn":
		if attached {
			return suffix{scale: 1000000000, marked: true}, true
		}
	case "mil", "mill":
		return suffix{scale: 1000000, marked: true}, true
	case "naira", "ngn", "nairas", "nira", "nera":
		return suffix{scale: 1, naira: true, marked: true}, true
	case "kobo":
		return suffix{scale: 1, kobo: true, marked: true}, true
	}
	if foreignMoney[w] {
		return suffix{foreign: w}, true
	}
	if len(w) >= 5 {
		if mw := moneyWordOf(w); mw.kind == wkScale {
			return suffix{scale: mw.value, marked: true}, true
		}
		if levenshtein(w, "naira") <= 1 && w[0] == 'n' {
			return suffix{scale: 1, naira: true, marked: true}, true
		}
	}
	return suffix{}, false
}

// ---------------------------------------------------------------- finding amounts

var (
	digitCoreRe = regexp.MustCompile(`[0-9][0-9,]*(?:\.[0-9]+)?|\.[0-9]+`)
	letterRunRe = regexp.MustCompile(`[A-Za-z]+`)
	// places a bare number is NOT an amount: dates, clock times, phone numbers
	blockedRe = regexp.MustCompile(`\d{4}-\d{1,2}-\d{1,2}|\d{1,2}/\d{1,2}/\d{2,4}|\d{1,2}:\d{2}(?::\d{2})?|\+\d{10,}|\b0\d{9,}`)
	andHalfRe = regexp.MustCompile(`^\s*and\s+(?:a\s+)?half\s*([A-Za-z]+)`)
)

var monthWords = map[string]bool{"january": true, "february": true, "march": true, "april": true, "may": true, "june": true, "july": true, "august": true,
	"september": true, "october": true, "november": true, "december": true, "jan": true, "feb": true, "mar": true, "apr": true, "jun": true, "jul": true,
	"aug": true, "sep": true, "sept": true, "oct": true, "nov": true, "dec": true}

// words after a bare number that make it a count, a day or a size, not money
var countAfter = map[string]bool{"payments": true, "payment": true, "entries": true, "entry": true, "items": true, "item": true, "people": true, "persons": true,
	"days": true, "day": true, "weeks": true, "week": true, "months": true, "month": true, "years": true, "year": true, "times": true, "time": true,
	"accounts": true, "account": true, "receipts": true, "receipt": true, "advances": true, "advance": true, "hours": true, "hour": true,
	"minutes": true, "minute": true, "mins": true, "am": true, "pm": true, "kg": true, "km": true, "percent": true, "st": true, "nd": true, "rd": true, "th": true,
	"vests": true, "radios": true, "torches": true, "warnings": true, "things": true, "transactions": true, "lines": true, "records": true, "results": true,
	"oclock": true, "pieces": true, "bags": true, "litres": true, "liters": true, "gallons": true}

// words before a bare number that make it a position or an id, not money
var countBefore = map[string]bool{"last": true, "top": true, "first": true, "next": true, "past": true, "previous": true, "recent": true, "latest": true,
	"entry": true, "line": true, "id": true, "number": true, "nr": true, "ledger": true, "step": true, "page": true, "room": true, "zone": true,
	"radio": true, "month": true, "q": true, "quarter": true, "week": true, "day": true, "since": true, "every": true, "within": true}

func lowerASCII(s string) string {
	b := []byte(s)
	for i, c := range b {
		if c >= 'A' && c <= 'Z' {
			b[i] = c + 32
		}
	}
	return string(b)
}

type moneyCand struct {
	moneyRead
	bare bool // no mark at all
}

func isLetterByte(c byte) bool { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') }
func isDigitByte(c byte) bool  { return c >= '0' && c <= '9' }

// wordAfter returns the lower-case letter word that starts after the optional single space at pos, with its span
// and whether it was attached (no space).
func wordAfter(low string, pos int) (w string, start, end int, attached bool) {
	i := pos
	if i < len(low) && low[i] == ' ' {
		i++
	} else if i < len(low) && !isLetterByte(low[i]) {
		return "", 0, 0, false
	} else {
		attached = true
	}
	j := i
	for j < len(low) && isLetterByte(low[j]) {
		j++
	}
	if j == i {
		return "", 0, 0, false
	}
	return low[i:j], i, j, attached
}

// wordBefore returns the lower-case word that ends just before pos (skipping spaces).
func wordBefore(low string, pos int) string {
	i := pos
	for i > 0 && low[i-1] == ' ' {
		i--
	}
	j := i
	for j > 0 && (isLetterByte(low[j-1]) || low[j-1] == '#') {
		j--
	}
	return low[j:i]
}

// decimalToKobo turns digits (with an optional fraction) times a scale into whole kobo, exactly. ok is false when
// the result is not a whole number of kobo.
func decimalToKobo(whole, frac string, scale int64, inKobo bool) (*big.Int, bool) {
	num := new(big.Int)
	num.SetString(whole+frac, 10)
	den := new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(len(frac))), nil)
	num.Mul(num, big.NewInt(scale))
	if !inKobo {
		num.Mul(num, big.NewInt(100))
	}
	q, r := new(big.Int).QuoRem(num, den, new(big.Int))
	return q, r.Sign() == 0
}

func clampKobo(c *moneyCand, v *big.Int) {
	if v.Sign() == 0 {
		c.Problem = moneyZeroProblem
		return
	}
	if !v.IsInt64() || v.Int64() > maxMoneyKobo {
		c.Problem = "That amount is too large. The most I take at once is ₦10,000,000,000."
		return
	}
	c.Kobo = v.Int64()
}

// scanDigits finds the amounts written with digits.
func scanDigits(orig, low string, blocked [][]int) []moneyCand {
	var out []moneyCand
	for _, loc := range digitCoreRe.FindAllStringIndex(low, -1) {
		s, e := loc[0], loc[1]
		for e > s && low[e-1] == ',' {
			e--
		}
		skip := false
		for _, b := range blocked {
			if s < b[1] && e > b[0] {
				skip = true
			}
		}
		if skip || e <= s {
			continue
		}
		// what stands in front: a currency mark, a minus sign, or a letter (then it is not a number)
		start := s
		marked := false
		neg := false
		p := s
		for p > 0 && low[p-1] == ' ' {
			p--
		}
		switch {
		case p >= 3 && strings.HasSuffix(low[:p], "₦"):
			start, marked = p-3, true
		case p >= 3 && low[p-3:p] == "ngn" && (p == 3 || !isLetterByte(low[p-4])):
			start, marked = p-3, true
		case p == s && p >= 1 && low[p-1] == 'n' && (p == 1 || !isLetterByte(low[p-2])):
			start, marked = p-1, true
		case p >= 1 && isLetterByte(low[p-1]) && p == s:
			continue // "room5": part of a word
		}
		if !marked && ((s >= 1 && low[s-1] == '-' && (s == 1 || low[s-2] == ' ')) || strings.HasSuffix(low[:s], "−")) {
			neg = true
		}
		if w := wordBefore(low, start); (w == "minus" || w == "negative") && !marked {
			neg = true
		}
		core := low[s:e]
		c := moneyCand{bare: !marked}
		c.Start, c.End, c.Marked, c.Sure = start, e, marked, true
		whole, frac := core, ""
		if i := strings.Index(core, "."); i >= 0 {
			whole, frac = core[:i], core[i+1:]
		}
		unsureGuess := false
		// comma groups: 15,000 and 1,500,000 are right; 15,00 is not
		if strings.Contains(whole, ",") {
			parts := strings.Split(whole, ",")
			good := len(parts[0]) >= 1 && len(parts[0]) <= 3
			for _, g := range parts[1:] {
				if len(g) != 3 {
					good = false
				}
			}
			whole = strings.Join(parts, "")
			if !good {
				unsureGuess = true
			}
		}
		// space groups: "15 000" is read but not trusted
		if frac == "" && !strings.Contains(core, ",") && len(whole) <= 3 {
			end := e
			groups := 0
			for end+4 <= len(low) && low[end] == ' ' && isDigitByte(low[end+1]) && isDigitByte(low[end+2]) && isDigitByte(low[end+3]) &&
				(end+4 == len(low) || !isDigitByte(low[end+4])) {
				whole += low[end+1 : end+4]
				end += 4
				groups++
			}
			if groups > 0 {
				c.End = end
				unsureGuess = true
				e = end
			}
		}
		if len(whole) > 15 {
			c.Problem = "That amount is too large. The most I take at once is ₦10,000,000,000."
			c.Text = orig[c.Start:c.End]
			out = append(out, c)
			continue
		}
		if whole == "" {
			whole = "0"
		}
		scale := int64(1)
		inKobo := false
		// what follows: k, m, thousand, million, naira, kobo...
		for round := 0; round < 2; round++ {
			if m := andHalfRe.FindStringSubmatch(low[c.End:]); m != nil && round == 0 && frac == "" {
				if sf, ok := suffixOf(m[1], false); ok && sf.scale > 1 {
					// "2 and half million" = 2.5 million
					frac = "5"
					scale = sf.scale
					c.Marked, c.bare = true, false
					c.End += len(m[0])
					continue
				}
			}
			w, ws, we, attached := wordAfter(low, c.End)
			if w == "" {
				break
			}
			sf, ok := suffixOf(w, attached)
			if !ok {
				break
			}
			if sf.foreign != "" {
				c.Problem = "I only work in naira, so I will not guess what “" + sf.foreign + "” means. Write the amount like 10k or 10,000."
				c.End = we
				c.Marked = true
				break
			}
			if sf.kobo {
				inKobo = true
			} else if sf.scale > 1 {
				if scale > 1 { // "5 thousand million": stop
					break
				}
				scale = sf.scale
			}
			c.Marked, c.bare = true, false
			_ = ws
			c.End = we
		}
		c.Text = orig[c.Start:c.End]
		if c.Problem != "" {
			out = append(out, c)
			continue
		}
		// fraction rules
		if frac != "" && scale == 1 && !inKobo {
			if len(frac) == 3 && !strings.Contains(core, ",") {
				// 15.000: thousands written the other way round
				whole, frac = whole+frac, ""
				unsureGuess = true
			}
		}
		if frac != "" && scale == 1 && len(frac) > 2 && !inKobo {
			c.Problem = "Kobo goes to two decimals only. Write the amount like 15,000.50."
			out = append(out, c)
			continue
		}
		v, exact := decimalToKobo(whole, frac, scale, inKobo)
		if !exact {
			c.Problem = "That has too many decimals to be a whole number of kobo."
			out = append(out, c)
			continue
		}
		if neg {
			c.Problem = "The amount cannot be negative."
			out = append(out, c)
			continue
		}
		clampKobo(&c, v)
		if c.Problem != "" {
			out = append(out, c)
			continue
		}
		c.Sure = true
		if unsureGuess {
			c.Sure = false
		}
		// a bare small number is probably missing its k
		if !c.Marked && c.Kobo < 10000 && !marked {
			c.Sure = false
		}
		if !c.Sure {
			c.Ask = "Did you mean " + formatNaira(c.Kobo) + "?"
		}
		out = append(out, c)
	}
	return out
}

type wordTok struct {
	w          string
	start, end int
	mw         moneyWord
}

// scanWords finds the amounts written in words: "fifteen thousand", "two and half million", "twenty k".
func scanWords(orig, low string, answerMode bool, covered func(s, e int) bool) []moneyCand {
	var toks []wordTok
	for _, loc := range letterRunRe.FindAllStringIndex(low, -1) {
		w := low[loc[0]:loc[1]]
		toks = append(toks, wordTok{w: w, start: loc[0], end: loc[1], mw: moneyWordOf(w)})
	}
	var out []moneyCand
	for i := 0; i < len(toks); {
		t := toks[i]
		if t.mw.kind != wkUnit && t.mw.kind != wkScale && !(t.mw.kind == wkA && i+1 < len(toks) && (toks[i+1].mw.kind == wkScale)) {
			i++
			continue
		}
		// extend the run: number words, with "and", "a", "half", "point" between them
		j := i
		last := i
		for j < len(toks) {
			cur := toks[j]
			if j > i {
				gap := low[toks[j-1].end:cur.start]
				if strings.Trim(gap, " -") != "" {
					break
				}
			}
			ok := false
			switch cur.mw.kind {
			case wkUnit, wkScale:
				ok = true
				last = j
			case wkHalf:
				ok = j > i
				if ok {
					last = j
				}
			case wkPoint:
				ok = j > i && j+1 < len(toks) && toks[j+1].mw.kind == wkUnit
			case wkAnd, wkA:
				if cur.mw.kind == wkA && j == i {
					ok = j+1 < len(toks) && toks[j+1].mw.kind == wkScale
				} else {
					ok = j > i && j+1 < len(toks) && (toks[j+1].mw.kind == wkUnit || toks[j+1].mw.kind == wkScale || toks[j+1].mw.kind == wkHalf || toks[j+1].mw.kind == wkA)
				}
			}
			if !ok {
				break
			}
			j++
		}
		run := toks[i : last+1]
		next := last + 1
		i = next
		if covered(run[0].start, run[len(run)-1].end) {
			continue
		}
		if !answerMode && next < len(toks) && countAfter[toks[next].w] && strings.Trim(low[run[len(run)-1].end:toks[next].start], " ") == "" {
			continue // "two hundred people" is a head count
		}
		// evaluate
		total := new(big.Rat)
		cur := new(big.Rat)
		fuzzy, hasScale, hasHalf, inFrac := false, false, false, false
		fracDigits := ""
		valid := true
		flush := func(scale int64) {
			g := new(big.Rat).Set(cur)
			if fracDigits != "" {
				f := new(big.Int)
				f.SetString(fracDigits, 10)
				d := new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(len(fracDigits))), nil)
				g.Add(g, new(big.Rat).SetFrac(f, d))
			}
			if g.Sign() == 0 {
				g.SetInt64(1)
			}
			total.Add(total, g.Mul(g, new(big.Rat).SetInt64(scale)))
			cur.SetInt64(0)
			fracDigits, inFrac = "", false
		}
		for k, tk := range run {
			if tk.mw.fuzzy {
				fuzzy = true
			}
			switch tk.mw.kind {
			case wkUnit:
				if inFrac {
					fracDigits += fmt.Sprintf("%d", tk.mw.value)
				} else {
					cur.Add(cur, new(big.Rat).SetInt64(tk.mw.value))
				}
			case wkScale:
				hasScale = true
				if tk.mw.value == 100 {
					if cur.Sign() == 0 {
						cur.SetInt64(1)
					}
					cur.Mul(cur, new(big.Rat).SetInt64(100))
				} else {
					if hasHalf {
						cur.Add(cur, big.NewRat(1, 2))
						hasHalf = false
					}
					flush(tk.mw.value)
				}
			case wkHalf:
				hasHalf = true
				if k == len(run)-1 {
					cur.Add(cur, big.NewRat(1, 2))
					hasHalf = false
				}
			case wkPoint:
				inFrac = true
			}
		}
		total.Add(total, cur)
		if fracDigits != "" {
			f := new(big.Int)
			f.SetString(fracDigits, 10)
			d := new(big.Int).Exp(big.NewInt(10), big.NewInt(int64(len(fracDigits))), nil)
			total.Add(total, new(big.Rat).SetFrac(f, d))
		}
		c := moneyCand{bare: true}
		c.Start, c.End = run[0].start, run[len(run)-1].end
		c.Sure = true
		// a suffix after the words: k, naira, kobo, grand...
		inKobo := false
		for round := 0; round < 2 && next < len(toks); round++ {
			nt := toks[next]
			if strings.Trim(low[c.End:nt.start], " ") != "" {
				break
			}
			sf, ok := suffixOf(nt.w, false)
			if !ok {
				break
			}
			if sf.foreign != "" {
				c.Problem = "I only work in naira, so I will not guess what “" + sf.foreign + "” means. Write the amount like 10k or 10,000."
				c.End = nt.end
				c.Marked = true
				next++
				break
			}
			if sf.kobo {
				inKobo = true
			} else if sf.scale > 1 {
				total.Mul(total, new(big.Rat).SetInt64(sf.scale))
				hasScale = true
			}
			c.Marked, c.bare = true, false
			c.End = nt.end
			next++
		}
		i = next
		c.Text = orig[c.Start:c.End]
		if c.Problem != "" {
			out = append(out, c)
			continue
		}
		if hasScale || c.Marked {
			c.Marked, c.bare = true, false
		}
		if !valid || (fuzzy && !hasScale && !c.Marked) {
			continue
		}
		// words alone ("fifteen", "two") are only an amount when the whole answer is one
		if !c.Marked && !answerMode {
			continue
		}
		// to kobo
		if !inKobo {
			total.Mul(total, new(big.Rat).SetInt64(100))
		}
		if !total.IsInt() {
			c.Problem = "That has too many decimals to be a whole number of kobo."
			out = append(out, c)
			continue
		}
		clampKobo(&c, new(big.Int).Set(total.Num()))
		if c.Problem == "" && c.bare && c.Kobo < 10000 {
			c.Sure = false
			c.Ask = "Did you mean " + formatNaira(c.Kobo) + "?"
		}
		out = append(out, c)
	}
	return out
}

// bareLooksLikeMoney: a number with no mark is an amount only when it does not look like a date, a count, an id...
func bareLooksLikeMoney(low string, c moneyCand) bool {
	after, _, _, _ := wordAfter(low, c.End)
	if countAfter[after] || monthWords[after] {
		return false
	}
	before := wordBefore(low, c.Start)
	if countBefore[before] || monthWords[before] {
		return false
	}
	if c.Start > 0 && (low[c.Start-1] == '#') {
		return false
	}
	core := strings.TrimSpace(low[c.Start:c.End])
	// a bare year such as 2026 is not an amount
	if len(core) == 4 && (strings.HasPrefix(core, "19") || strings.HasPrefix(core, "20")) {
		if before == "in" || before == "year" || before == "of" || before == "for" || monthWords[before] {
			return false
		}
	}
	// a leading-zero long number is a phone number
	if len(core) >= 8 && strings.HasPrefix(core, "0") {
		return false
	}
	return true
}

// findMoney finds the amount a sentence is about: the first amount with a mark (N, ₦, naira, k, thousand...),
// else the first plain number that does not look like a date, a count or an id. answerMode is for the answer to
// "How much?": the whole reply is the amount, so bare words ("fifteen thousand") and plain numbers always count.
func findMoney(text string, answerMode bool) (moneyRead, bool) {
	low := lowerASCII(text)
	var blocked [][]int
	if !answerMode {
		blocked = blockedRe.FindAllStringIndex(low, -1)
	}
	digits := scanDigits(text, low, blocked)
	covered := func(s, e int) bool {
		for _, d := range digits {
			if s < d.End && e > d.Start {
				return true
			}
		}
		for _, b := range blocked {
			if s < b[1] && e > b[0] {
				return true
			}
		}
		return false
	}
	words := scanWords(text, low, answerMode, covered)
	all := append(digits, words...)
	sort.SliceStable(all, func(a, b int) bool { return all[a].Start < all[b].Start })
	var marked, bare []moneyCand
	for _, c := range all {
		if c.Marked {
			marked = append(marked, c)
		} else {
			if !answerMode && !bareLooksLikeMoney(low, c) {
				continue
			}
			bare = append(bare, c)
		}
	}
	pick := marked
	if len(pick) == 0 {
		pick = bare
	}
	if len(pick) == 0 {
		return moneyRead{}, false
	}
	best := pick[0]
	// a refusal beats a quiet guess only when it is the first candidate (so "paid 15k, ignore ten grand" still works)
	seen := map[int64]bool{best.Kobo: true}
	for _, c := range pick[1:] {
		if c.Problem == "" && !seen[c.Kobo] {
			seen[c.Kobo] = true
			best.Others++
		}
	}
	return best.moneyRead, true
}

// readAmountAnswer reads the whole reply to "How much?". It is findMoney in answer mode, plus the plain refusals for
// a reply with no amount in it.
func readAmountAnswer(text string) moneyRead {
	t := strings.TrimSpace(text)
	if t == "" {
		return moneyRead{Problem: "Please tell me the amount, like 15k or 15,000."}
	}
	if m, ok := findMoney(t, true); ok {
		return m
	}
	return moneyRead{Problem: "I could not read an amount in “" + t + "”. Write it like 15k, N15,000 or fifteen thousand."}
}

// stripSpan removes the matched amount from a sentence and tidies the gap.
func stripSpan(text string, m moneyRead) string {
	if m.End <= m.Start || m.End > len(text) {
		return text
	}
	return strings.Join(strings.Fields(text[:m.Start]+" "+text[m.End:]), " ")
}
