package usecase

import (
	"testing"

	"github.com/ksf-service/pkg/inventory/model"
)

func TestItemLabel(t *testing.T) {
	cases := []struct {
		name, code, want string
	}{
		{"Vest", "Vest", "Vest"},
		{"Radio", "Radio 3", "Radio 3"},
		{"walkie 3", "Radio 3", "walkie 3 (Radio 3)"},
		{"", "Radio 3", "Radio 3"},
		// a rename that is only the first letters of the code is a different name: both are shown
		{"Radio 1", "Radio 14", "Radio 1 (Radio 14)"},
		{"Rad", "Radio 3", "Rad (Radio 3)"},
		{"radio", "Radio 3", "Radio 3"},
		{"Radio", "Radio-3", "Radio-3"},
	}
	for _, c := range cases {
		if got := itemLabel(model.Item{Name: c.name, Code: c.code}); got != c.want {
			t.Errorf("itemLabel(%q,%q) = %q, want %q", c.name, c.code, got, c.want)
		}
	}
}
