package repository

import (
	"strings"
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
)

func TestEnsureAccountActive(t *testing.T) {
	for _, status := range []string{"", "active"} {
		if err := EnsureAccountActive(userModel.Users{ID: 1, Status: status}); err != nil {
			t.Errorf("status %q must be accepted: %v", status, err)
		}
	}
	for _, status := range []string{"suspended", "inactive"} {
		u := userModel.Users{ID: 2, Firstname: "Kofi", Lastname: "A", UserName: "kofi.a", Status: status}
		err := EnsureAccountActive(u)
		if err == nil {
			t.Fatalf("status %q must be refused", status)
		}
		msg := err.Error()
		if !strings.Contains(msg, "Kofi A (kofi.a)") || !strings.Contains(msg, status) || !strings.Contains(msg, "Reactivate") {
			t.Errorf("the refusal should name the person, the status and the way out: %q", msg)
		}
	}
}
