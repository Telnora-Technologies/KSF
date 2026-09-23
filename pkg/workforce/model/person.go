package model

import (
	"fmt"
	"strings"
	"unicode/utf8"
)

// PersonDetails are the only things recorded about an outside person on the
// workforce: name, age and phone number (their branch and department are chosen
// separately, since an ID is issued for a department and branch).
type PersonDetails struct {
	Name        string `json:"name"`
	Age         uint   `json:"age"`
	PhoneNumber string `json:"phone_number"`
}

const (
	MinPersonAge = 1
	MaxPersonAge = 120
)

// NormalizePhone keeps only what identifies a phone number: digits, and a single
// leading "+". Spaces, dashes and brackets are dropped, so "0803 123-4567" and
// "08031234567" are recognised as the same number.
func NormalizePhone(raw string) string {
	raw = strings.TrimSpace(raw)
	plus := strings.HasPrefix(raw, "+")
	var b strings.Builder
	if plus {
		b.WriteByte('+')
	}
	for _, r := range raw {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// PhoneKey is what two phone numbers are compared by: the last 9 digits. That
// makes "0803 123 4567" and "+234 803 123 4567" (the same Nigerian number with
// and without the country code) count as the same person, while numbers that
// merely share a prefix do not.
func PhoneKey(phone string) string {
	digits := strings.TrimPrefix(NormalizePhone(phone), "+")
	if len(digits) > 9 {
		digits = digits[len(digits)-9:]
	}
	return digits
}

// Validated checks the details and returns them tidied (name trimmed and its
// spaces collapsed, phone number normalised). The error is a plain sentence.
func (p PersonDetails) Validated() (PersonDetails, error) {
	name := strings.Join(strings.Fields(p.Name), " ")
	if name == "" {
		return PersonDetails{}, fmt.Errorf("Name is required.")
	}
	if n := utf8.RuneCountInString(name); n < 2 || n > 120 {
		return PersonDetails{}, fmt.Errorf("Name must be 2 to 120 characters.")
	}
	if p.Age < MinPersonAge || p.Age > MaxPersonAge {
		return PersonDetails{}, fmt.Errorf("Age must be a number from %d to %d.", MinPersonAge, MaxPersonAge)
	}
	phone := NormalizePhone(p.PhoneNumber)
	digits := strings.TrimPrefix(phone, "+")
	if len(digits) < 7 || len(digits) > 15 {
		return PersonDetails{}, fmt.Errorf("Phone number must have 7 to 15 digits.")
	}
	// Anything typed that is not a digit, space, dash, dot, bracket or leading plus
	// (for example letters) is a mistake, not a phone number.
	for i, r := range strings.TrimSpace(p.PhoneNumber) {
		switch {
		case r >= '0' && r <= '9', r == ' ', r == '-', r == '.', r == '(', r == ')':
		case r == '+' && i == 0:
		default:
			return PersonDetails{}, fmt.Errorf("Phone number can only contain digits, spaces, dashes and a leading +.")
		}
	}
	return PersonDetails{Name: name, Age: p.Age, PhoneNumber: phone}, nil
}
