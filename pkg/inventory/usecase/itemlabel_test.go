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
	}
	for _, c := range cases {
		if got := itemLabel(model.Item{Name: c.name, Code: c.code}); got != c.want {
			t.Errorf("itemLabel(%q,%q) = %q, want %q", c.name, c.code, got, c.want)
		}
	}
}
