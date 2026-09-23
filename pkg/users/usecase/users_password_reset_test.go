package usecase

import (
	"errors"
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
)

// Only an Admin may reset a password. A Gideon is operations-only and must not
// hold account powers; nobody resets their own password this way.
func TestAuthorizeAdminPasswordReset(t *testing.T) {
	tests := []struct {
		name          string
		actor         userModel.Users
		target        uint
		wantErr       bool
		wantForbidden bool
	}{
		{"admin resets someone else", actorWithRole(1, userModel.ROLE_ADMIN), 9, false, false},
		{"admin cannot reset themselves", actorWithRole(1, userModel.ROLE_ADMIN), 1, true, false},
		{"gideon is refused", actorWithRole(2, userModel.ROLE_GIDEON), 9, true, true},
		{"unit head is refused", actorWithRole(3, userModel.ROLE_UNIT_HEAD), 9, true, true},
		{"M&E is refused", actorWithRole(4, userModel.ROLE_MONITORING), 9, true, true},
		{"a person with no role is refused", actorWithRole(5, ""), 9, true, true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := authorizeAdminPasswordReset(tc.actor, tc.target)
			if tc.wantErr && err == nil {
				t.Fatalf("expected an error, got nil")
			}
			if !tc.wantErr && err != nil {
				t.Fatalf("expected no error, got %v", err)
			}
			if tc.wantForbidden && !errors.Is(err, ErrForbidden) {
				t.Fatalf("expected ErrForbidden, got %v", err)
			}
		})
	}
}

// The temporary password is shown once and must be hard to guess.
func TestGenerateTempPassword(t *testing.T) {
	seen := map[string]bool{}
	for i := 0; i < 50; i++ {
		p, err := generateTempPassword()
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if len(p) < 12 {
			t.Fatalf("temporary password %q is too short", p)
		}
		if seen[p] {
			t.Fatalf("temporary password %q was generated twice", p)
		}
		seen[p] = true
	}
}
