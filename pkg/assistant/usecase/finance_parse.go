package usecase

// The Finance Assistant, part 2: reading a sentence. "paid musa 15k for fuel from the bank", "give kemi an advance of
// 50k for the outreach, due friday", "i counted 125,000 in cash", "how is october looking". Rule-based and explainable:
// each reader says what it took and from which words. Nothing here touches the database.

import (
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/ksf-service/utils/timeutil"
)

// ---------------------------------------------------------------- cutting a sentence at its cue words

var cueKinds = map[string]string{
	"to": "to", "at": "at", "for": "for", "on": "for", "towards": "for", "because": "for", "being": "for", "regarding": "for", "about": "for",
	"from": "from", "using": "from", "via": "from", "through": "from", "with": "from", "into": "into", "in": "in", "due": "due",
	"by": "by", "before": "by", "within": "within", "after": "after",
}

// leading words that are the verb of the sentence, not a name
var verbWords = toSet("please", "pls", "abeg", "kindly", "i", "we", "just", "have", "had", "has", "paid", "pay", "pays", "paying", "spent", "spend", "spending",
	"gave", "give", "giving", "sent", "send", "sending", "record", "recorded", "log", "logged", "add", "added", "enter", "entered", "post", "posted", "make", "made",
	"settle", "settled", "bought", "buy", "a", "an", "the", "payment", "payments", "expense", "expenses", "out", "of", "sum", "amount", "new", "money", "cash", "so",
	"collected", "received", "receive", "got", "get", "register", "book", "booked", "release", "released", "advance", "loan", "transfer", "transferred", "move", "moved",
	"and", "also", "then", "now", "today", "yesterday", "that", "this", "it", "was", "is", "are", "were", "can", "could", "would", "you", "me", "my", "our", "us")

var dateWordsRe = regexp.MustCompile(`(?i)\b(?:day before yesterday|yesterday|today|tomorrow|(?:on |last |this past |past )?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|\d{1,3} days? ago|(?:on )?\d{4}-\d{2}-\d{2}|(?:on )?\d{1,2}(?:st|nd|rd|th)? (?:of )?(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)(?: \d{4})?)\b`)

// sentenceParts is a sentence cut around its amount and its cue words.
type sentenceParts struct {
	Money    moneyRead
	HasMoney bool
	Head     string            // the words before the amount (verb words dropped), up to the first cue
	AfterHd  string            // the words straight after the amount, up to the first cue
	Cues     map[string]string // cue kind -> the words that follow it (first one wins)
}

// cutSentence cuts text at its amount and groups the words after each cue ("to musa", "for fuel", "from the bank").
func cutSentence(text string) sentenceParts {
	p := sentenceParts{Cues: map[string]string{}}
	rest := dateWordsRe.ReplaceAllString(text, " ")
	before, after := rest, ""
	if m, ok := findMoney(rest, false); ok {
		p.Money, p.HasMoney = m, true
		before, after = rest[:m.Start], rest[m.End:]
	}
	clean := func(w string) string { return strings.Trim(w, " ,.;:!?\"'()") }
	groups := func(s string, isBefore bool) string {
		words := strings.Fields(s)
		var head []string
		kind := ""
		var cur []string
		flush := func() {
			if kind != "" {
				if _, seen := p.Cues[kind]; !seen {
					p.Cues[kind] = strings.TrimSpace(strings.Join(cur, " "))
				}
			}
			cur = nil
		}
		for i := 0; i < len(words); i++ {
			w := clean(words[i])
			lw := strings.ToLower(w)
			if lw == "out" && i+1 < len(words) && strings.ToLower(clean(words[i+1])) == "of" {
				flush()
				kind = "from"
				i++
				continue
			}
			if k, ok := cueKinds[lw]; ok && w != "" {
				// "to" at the very start of a head is part of "relating to"; every cue ends the head
				flush()
				kind = k
				continue
			}
			if kind == "" {
				if isBefore && len(head) == 0 && verbWords[lw] {
					continue
				}
				if w != "" {
					head = append(head, w)
				}
			} else if w != "" {
				cur = append(cur, w)
			}
		}
		flush()
		return strings.TrimSpace(strings.Join(head, " "))
	}
	p.Head = groups(before, true)
	p.AfterHd = groups(after, false)
	return p
}

// payeeAndPurpose reads "paid musa 15k for fuel", "pay 15k to musa for fuel", "i spent 15k on fuel".
func payeeAndPurpose(text string) (payee, purpose string, p sentenceParts) {
	p = cutSentence(text)
	switch {
	case p.Head != "":
		payee = p.Head
	case p.Cues["to"] != "":
		payee = p.Cues["to"]
	case p.Cues["at"] != "":
		payee = p.Cues["at"]
	case p.AfterHd != "":
		payee = p.AfterHd
	}
	// a payee is a name, not a purpose or a throwaway word
	payee = trimStopWords(payee)
	purpose = p.Cues["for"]
	return niceName(payee), strings.TrimSpace(purpose), p
}

var nameStop = toSet("the", "a", "an", "my", "our", "his", "her", "their", "some", "that", "it", "them", "him", "this", "please", "now", "then", "too", "also", "again", "same")

// trimStopWords removes throwaway words from both ends of a name chunk.
func trimStopWords(s string) string {
	w := strings.Fields(s)
	for len(w) > 0 && nameStop[strings.ToLower(w[0])] {
		w = w[1:]
	}
	for len(w) > 0 && nameStop[strings.ToLower(w[len(w)-1])] {
		w = w[:len(w)-1]
	}
	return strings.Join(w, " ")
}

// ---------------------------------------------------------------- amounts: several in one sentence

type labelledMoney struct {
	moneyRead
	Before string // the lower-case words just before it
}

// allMoney lists every amount in a sentence, left to right, with the words just before each.
func allMoney(text string) []labelledMoney {
	var out []labelledMoney
	rest := text
	offset := 0
	for i := 0; i < 6; i++ {
		m, ok := findMoney(rest, false)
		if !ok {
			break
		}
		lm := labelledMoney{moneyRead: m}
		lm.Start += offset
		lm.End += offset
		lo := lm.Start - 40
		if lo < 0 {
			lo = 0
		}
		lm.Before = strings.ToLower(text[lo:lm.Start])
		out = append(out, lm)
		// blank the amount out and go on
		cut := m.End
		offset += cut
		rest = rest[cut:]
	}
	return out
}

var returnedCueRe = regexp.MustCompile(`(?i)(?:returned|return|gave back|give back|handed back|hand back|brought back|bring back|refunded|refund|balance|change|remaining|left over|leftover)\s*(?:of|was|is|the|a|an|only)?\s*$`)

// ---------------------------------------------------------------- due dates and periods

var dueCueRe = regexp.MustCompile(`(?i)\b(?:due|by|before|until|till|within|in)\s+(.+)$`)
var inNRe = regexp.MustCompile(`(?i)\b(?:within|in|after)\s+(?:the next\s+)?(\d{1,3}|a|an|one|two|three|four|five|six|seven|ten|fourteen)\s+(day|days|week|weeks|month|months)\b`)

// readDue finds "due friday", "by 30 october", "within 2 weeks", "in 10 days", "next week", "end of the month".
func readDue(text string) (string, bool) {
	low := strings.ToLower(text)
	today := finToday()
	if m := inNRe.FindStringSubmatch(low); m != nil {
		n := 1
		if v, err := strconv.Atoi(m[1]); err == nil {
			n = v
		} else if v, ok := tokenNumber(m[1]); ok {
			n = v
		}
		switch {
		case strings.HasPrefix(m[2], "day"):
			return today.AddDate(0, 0, n).Format("2006-01-02"), true
		case strings.HasPrefix(m[2], "week"):
			return today.AddDate(0, 0, 7*n).Format("2006-01-02"), true
		default:
			return today.AddDate(0, n, 0).Format("2006-01-02"), true
		}
	}
	if strings.Contains(low, "next week") {
		return today.AddDate(0, 0, 7).Format("2006-01-02"), true
	}
	if regexp.MustCompile(`\bend of (?:the |this )?month\b`).MatchString(low) {
		first := time.Date(today.Year(), today.Month()+1, 1, 0, 0, 0, 0, timeutil.WAT)
		return first.AddDate(0, 0, -1).Format("2006-01-02"), true
	}
	if m := dueCueRe.FindStringSubmatch(text); m != nil {
		x := extractFacts(m[1])
		if len(x.dates) > 0 {
			return x.dates[0].date, true
		}
	}
	return "", false
}

type periodRead struct {
	Kind     string // day | week | month | quarter | year
	Month    string // YYYY-MM for a month
	Year     string // YYYY
	Quarter  string // YYYY-Qn
	From, To string // YYYY-MM-DD
	Label    string
	OK       bool
}

var yearInRe = regexp.MustCompile(`\b(20\d{2})\b`)
var quarterRe = regexp.MustCompile(`\b(?:(20\d{2})[ -]?)?q([1-4])(?:[ -]?(20\d{2}))?\b`)
var isoMonthRe = regexp.MustCompile(`\b(20\d{2})-(0[1-9]|1[0-2])\b`)

// readPeriod reads "this month", "last month", "october", "october 2026", "this year", "q4", "2026-09", "this week", "today".
func readPeriod(text string) periodRead {
	low := strings.ToLower(text)
	norm := normalise(text)
	today := finToday()
	mk := func(y int, mo time.Month) periodRead {
		first := time.Date(y, mo, 1, 0, 0, 0, 0, timeutil.WAT)
		last := first.AddDate(0, 1, -1)
		return periodRead{Kind: "month", Month: first.Format("2006-01"), Year: first.Format("2006"), From: first.Format("2006-01-02"), To: last.Format("2006-01-02"),
			Label: first.Format("January 2006"), OK: true}
	}
	if m := isoMonthRe.FindStringSubmatch(low); m != nil {
		y, _ := strconv.Atoi(m[1])
		mo, _ := strconv.Atoi(m[2])
		return mk(y, time.Month(mo))
	}
	switch {
	case strings.Contains(norm, "this month") || strings.Contains(norm, "so far this month"):
		return mk(today.Year(), today.Month())
	case strings.Contains(norm, "last month") || strings.Contains(norm, "previous month"):
		p := today.AddDate(0, -1, 0)
		return mk(p.Year(), p.Month())
	case strings.Contains(norm, "next month"):
		p := today.AddDate(0, 1, 0)
		return mk(p.Year(), p.Month())
	}
	if m := quarterRe.FindStringSubmatch(low); m != nil {
		y := today.Year()
		if m[1] != "" {
			y, _ = strconv.Atoi(m[1])
		} else if m[3] != "" {
			y, _ = strconv.Atoi(m[3])
		}
		q, _ := strconv.Atoi(m[2])
		first := time.Date(y, time.Month(3*(q-1)+1), 1, 0, 0, 0, 0, timeutil.WAT)
		last := first.AddDate(0, 3, -1)
		return periodRead{Kind: "quarter", Quarter: strconv.Itoa(y) + "-Q" + m[2], Year: strconv.Itoa(y), From: first.Format("2006-01-02"), To: last.Format("2006-01-02"),
			Label: "Q" + m[2] + " " + strconv.Itoa(y), OK: true}
	}
	if strings.Contains(norm, "this quarter") {
		q := (int(today.Month())-1)/3 + 1
		first := time.Date(today.Year(), time.Month(3*(q-1)+1), 1, 0, 0, 0, 0, timeutil.WAT)
		last := first.AddDate(0, 3, -1)
		return periodRead{Kind: "quarter", Quarter: strconv.Itoa(today.Year()) + "-Q" + strconv.Itoa(q), Year: strconv.Itoa(today.Year()), From: first.Format("2006-01-02"), To: last.Format("2006-01-02"),
			Label: "Q" + strconv.Itoa(q) + " " + strconv.Itoa(today.Year()), OK: true}
	}
	if strings.Contains(norm, "this year") || strings.Contains(norm, "so far this year") || strings.Contains(norm, "year to date") {
		y := strconv.Itoa(today.Year())
		return periodRead{Kind: "year", Year: y, From: y + "-01-01", To: y + "-12-31", Label: y, OK: true}
	}
	if strings.Contains(norm, "last year") {
		y := strconv.Itoa(today.Year() - 1)
		return periodRead{Kind: "year", Year: y, From: y + "-01-01", To: y + "-12-31", Label: y, OK: true}
	}
	if strings.Contains(norm, "this week") {
		back := (int(today.Weekday()) + 6) % 7
		mon := today.AddDate(0, 0, -back)
		return periodRead{Kind: "week", From: mon.Format("2006-01-02"), To: today.Format("2006-01-02"), Label: "this week", OK: true}
	}
	if strings.Contains(norm, "today") {
		d := today.Format("2006-01-02")
		return periodRead{Kind: "day", From: d, To: d, Label: "today", OK: true}
	}
	// a month by name
	toks := strings.Fields(norm)
	for i, t := range toks {
		mo, ok := monthNames[t]
		if !ok {
			continue
		}
		if (t == "may" || t == "mar") && !(i > 0 && (toks[i-1] == "in" || toks[i-1] == "for" || toks[i-1] == "of" || toks[i-1] == "during")) && !(i+1 < len(toks) && yearInRe.MatchString(toks[i+1])) {
			continue
		}
		y := today.Year()
		if i+1 < len(toks) && yearInRe.MatchString(toks[i+1]) {
			y, _ = strconv.Atoi(toks[i+1])
		} else if mo > today.Month() {
			y-- // a month that is still ahead this year means the one just gone
		}
		return mk(y, mo)
	}
	if m := yearInRe.FindString(low); m != "" {
		return periodRead{Kind: "year", Year: m, From: m + "-01-01", To: m + "-12-31", Label: m, OK: true}
	}
	return periodRead{}
}

// ---------------------------------------------------------------- yes / no cues

var inPersonRe = regexp.MustCompile(`(?i)\b(in person|collected|collects|took it|picked it up|picked up|came for it|cash in hand|handed|hand it|in hand|physically)\b`)
var notInPersonRe = regexp.MustCompile(`(?i)\b(confirm on (?:their|his|her) phone|on (?:their|his|her) phone|through the app|via the app|ask (?:them|him|her) to confirm)\b`)
var receivedRe = regexp.MustCompile(`(?i)\b(arrived|has arrived|have arrived|received|has come|came in|landed|came through|is in|are in|in the bank|into the bank|deposited|paid in|already|has been paid|has been sent|sent|gave|disbursed|transferred)\b`)

var payVerbRe = regexp.MustCompile(`(?i)\b(pay|paid|pays|paying|payment|payments|spent|spend|bought|buy|settle|settled|give|gave|send|sent|record|log|expense|handed|hand|transfer)\b`)

// hasPayVerb: the sentence says someone is paying (so its names are real payees), rather than correcting one detail.
func hasPayVerb(text string) bool { return payVerbRe.MatchString(text) }

var negatedRe = regexp.MustCompile(`(?i)\b(?:and not|but not|not|instead of|rather than)\s+(?:the\s+|a\s+|an\s+)?`)

// dropNegated removes what the person says it is NOT: "make it welfare not transport" becomes "make it welfare".
// names are the account and category names a negated word may be part of ("not equipment running costs").
func dropNegated(text string, names []string) string {
	low := strings.ToLower(text)
	out := text
	for {
		loc := negatedRe.FindStringIndex(strings.ToLower(out))
		if loc == nil {
			break
		}
		rest := strings.ToLower(out[loc[1]:])
		cut := 0
		best := 0
		for _, n := range names {
			n = strings.ToLower(strings.TrimSpace(n))
			if n != "" && strings.HasPrefix(rest, n) && len(n) > best {
				best = len(n)
			}
		}
		if best > 0 {
			cut = best
		} else {
			// one word
			i := 0
			for i < len(rest) && rest[i] != ' ' && rest[i] != ',' && rest[i] != '.' {
				i++
			}
			cut = i
		}
		out = strings.TrimSpace(out[:loc[0]] + " " + out[loc[1]+cut:])
		if len(out) >= len(low) {
			break
		}
	}
	return strings.Join(strings.Fields(out), " ")
}

func nameList(accts []finAcct, cats []finCat) []string {
	var out []string
	for _, a := range accts {
		out = append(out, a.Name)
	}
	for _, c := range cats {
		out = append(out, c.Name)
	}
	return out
}
