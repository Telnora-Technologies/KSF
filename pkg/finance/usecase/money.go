package usecase

// Money is whole kobo (1 naira = 100 kobo) held in an int64. No floats anywhere.

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
)

// Kobo is an amount of money in kobo.
type Kobo int64

// MaxKobo is the largest single amount accepted (10 billion naira).
const MaxKobo Kobo = 1_000_000_000_000

const errAmount = "Write the amount in naira, like 15000 or 15,000.50 (no more than 2 decimals)."

// ParseKobo reads "15000", "15,000", "15,000.50", "₦15,000.5" and returns whole kobo. Zero, negative, more than
// two decimals, letters and amounts above MaxKobo are refused. (Wording like "15k" is the Assistant's job.)
func ParseKobo(s string) (Kobo, error) {
	t := strings.TrimSpace(s)
	t = strings.TrimPrefix(t, "₦")
	t = strings.TrimSpace(t)
	if t == "" {
		return 0, refuse("Enter an amount.")
	}
	if strings.HasPrefix(t, "-") {
		return 0, refuse("The amount cannot be negative.")
	}
	if strings.Contains(t, " ") {
		return 0, refuse(errAmount)
	}
	t = strings.ReplaceAll(t, ",", "")
	whole, frac := t, ""
	if i := strings.Index(t, "."); i >= 0 {
		whole, frac = t[:i], t[i+1:]
		if strings.Contains(frac, ".") {
			return 0, refuse(errAmount)
		}
	}
	if whole == "" && frac == "" {
		return 0, refuse(errAmount)
	}
	if len(frac) > 2 {
		return 0, refuse(errAmount)
	}
	for _, r := range whole + frac {
		if r < '0' || r > '9' {
			return 0, refuse(errAmount)
		}
	}
	if len(whole) > 13 {
		return 0, refuse("That amount is too large.")
	}
	var w int64
	if whole != "" {
		var err error
		w, err = strconv.ParseInt(whole, 10, 64)
		if err != nil {
			return 0, refuse(errAmount)
		}
	}
	for len(frac) < 2 {
		frac += "0"
	}
	f, _ := strconv.ParseInt(frac, 10, 64)
	k := Kobo(w*100 + f)
	if k <= 0 {
		return 0, refuse("The amount must be more than zero.")
	}
	if k > MaxKobo {
		return 0, refuse("That amount is too large.")
	}
	return k, nil
}

// Format writes the amount as "₦15,000" or "₦15,000.50" (decimals only when there are some).
func (k Kobo) Format() string {
	neg := k < 0
	v := int64(k)
	if neg {
		v = -v
	}
	whole := v / 100
	frac := v % 100
	s := strconv.FormatInt(whole, 10)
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

// Plain is the amount as a plain decimal string for files ("15000.50").
func (k Kobo) Plain() string {
	v := int64(k)
	sign := ""
	if v < 0 {
		sign = "-"
		v = -v
	}
	return fmt.Sprintf("%s%d.%02d", sign, v/100, v%100)
}

// Amount is a money value in a request body: the text "15,000.50" or the number 15000.5, in naira.
type Amount struct {
	Kobo Kobo
	Set  bool
	Err  string // why the value could not be read; shown to the person as it is
}

// Check returns the amount, or the plain sentence saying what is wrong with it.
func (a Amount) Check() (Kobo, error) {
	if a.Err != "" {
		return 0, refuse(a.Err)
	}
	if !a.Set {
		return 0, refuse("Enter an amount.")
	}
	return a.Kobo, nil
}

func (a *Amount) UnmarshalJSON(b []byte) error {
	b = bytes.TrimSpace(b)
	if string(b) == "null" {
		return nil
	}
	var text string
	if len(b) > 0 && b[0] == '"' {
		if err := json.Unmarshal(b, &text); err != nil {
			a.Err = errAmount
			return nil
		}
	} else {
		text = string(b)
		if strings.ContainsAny(text, "eE") {
			a.Err = errAmount
			return nil
		}
	}
	k, err := ParseKobo(text)
	if err != nil {
		a.Err = err.Error()
		return nil
	}
	a.Kobo, a.Set = k, true
	return nil
}

func (a Amount) MarshalJSON() ([]byte, error) { return json.Marshal(a.Kobo.Plain()) }
