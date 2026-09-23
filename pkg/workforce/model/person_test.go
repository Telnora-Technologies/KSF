package model

import (
	"strings"
	"testing"
)

func TestNormalizePhone(t *testing.T) {
	cases := map[string]string{
		"08031234567":          "08031234567",
		"0803 123 4567":        "08031234567",
		"0803-123-4567":        "08031234567",
		"(0803) 123.4567":      "08031234567",
		"+234 803 123 4567":    "+2348031234567",
		"  +234-803-1234567  ": "+2348031234567",
		"":                     "",
	}
	for in, want := range cases {
		if got := NormalizePhone(in); got != want {
			t.Errorf("NormalizePhone(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestPersonDetailsValidated(t *testing.T) {
	good := PersonDetails{Name: "  Ngozi   Eze ", Age: 34, PhoneNumber: "0803 123 4567"}
	got, err := good.Validated()
	if err != nil {
		t.Fatalf("a good person was refused: %v", err)
	}
	if got.Name != "Ngozi Eze" || got.Age != 34 || got.PhoneNumber != "08031234567" {
		t.Errorf("details were not tidied: %+v", got)
	}

	bad := []struct {
		name string
		p    PersonDetails
		want string
	}{
		{"no name", PersonDetails{Name: "   ", Age: 30, PhoneNumber: "08031234567"}, "Name is required"},
		{"one letter name", PersonDetails{Name: "A", Age: 30, PhoneNumber: "08031234567"}, "2 to 120"},
		{"very long name", PersonDetails{Name: strings.Repeat("x", 121), Age: 30, PhoneNumber: "08031234567"}, "2 to 120"},
		{"no age", PersonDetails{Name: "Ngozi", Age: 0, PhoneNumber: "08031234567"}, "Age must be"},
		{"age too big", PersonDetails{Name: "Ngozi", Age: 121, PhoneNumber: "08031234567"}, "Age must be"},
		{"no phone", PersonDetails{Name: "Ngozi", Age: 30, PhoneNumber: ""}, "7 to 15 digits"},
		{"phone too short", PersonDetails{Name: "Ngozi", Age: 30, PhoneNumber: "12345"}, "7 to 15 digits"},
		{"phone too long", PersonDetails{Name: "Ngozi", Age: 30, PhoneNumber: "1234567890123456"}, "7 to 15 digits"},
		{"letters in phone", PersonDetails{Name: "Ngozi", Age: 30, PhoneNumber: "0803ABC4567"}, "only contain digits"},
		{"plus in the middle", PersonDetails{Name: "Ngozi", Age: 30, PhoneNumber: "0803+1234567"}, "only contain digits"},
	}
	for _, c := range bad {
		if _, err := c.p.Validated(); err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: got %v, want an error containing %q", c.name, err, c.want)
		}
	}

	// The edges are accepted.
	for _, p := range []PersonDetails{
		{Name: "Bo", Age: 1, PhoneNumber: "1234567"},
		{Name: "Bo", Age: 120, PhoneNumber: "+123456789012345"},
	} {
		if _, err := p.Validated(); err != nil {
			t.Errorf("edge case %+v refused: %v", p, err)
		}
	}
}

func TestPhoneKeyTreatsCountryCodeAndLocalFormAsTheSame(t *testing.T) {
	same := [][2]string{
		{"0803 123 4567", "+234 803 123 4567"},
		{"08031234567", "2348031234567"},
		{"(0803) 123-4567", "08031234567"},
	}
	for _, p := range same {
		if PhoneKey(p[0]) != PhoneKey(p[1]) {
			t.Errorf("%q and %q should be the same number (%q vs %q)", p[0], p[1], PhoneKey(p[0]), PhoneKey(p[1]))
		}
	}
	if PhoneKey("08031234567") == PhoneKey("08031234568") {
		t.Error("different numbers must not match")
	}
	if PhoneKey("1234567") != "1234567" {
		t.Errorf("short numbers are compared whole, got %q", PhoneKey("1234567"))
	}
}
