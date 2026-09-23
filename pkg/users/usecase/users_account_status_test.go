package usecase

import (
	"errors"
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
)

// Only "active" (or a blank status, the column default) may use the app.
func TestUserIsActive(t *testing.T) {
	tests := []struct {
		status string
		want   bool
	}{
		{"active", true},
		{"", true},
		{"suspended", false},
		{"inactive", false},
		{"anything-else", false},
	}
	for _, tc := range tests {
		u := userModel.Users{Status: tc.status}
		if got := u.IsActive(); got != tc.want {
			t.Errorf("status %q: IsActive() = %v, want %v", tc.status, got, tc.want)
		}
	}
}

// An Admin must not be able to lock themselves, or the whole organisation, out.
func TestGuardAdminLockout(t *testing.T) {
	admins := func(n int64) func(uint) (int64, error) {
		return func(uint) (int64, error) { return n, nil }
	}
	failing := func(uint) (int64, error) { return 0, errors.New("db down") }

	tests := []struct {
		name          string
		actor, target uint
		targetIsAdmin bool
		requested     string
		others        func(uint) (int64, error)
		wantErr       bool
		wantForbidden bool
	}{
		{"suspend an ordinary user", 1, 9, false, "suspended", admins(1), false, false},
		{"deactivate an ordinary user", 1, 9, false, "inactive", admins(1), false, false},
		{"reactivate anyone", 1, 9, true, "active", admins(0), false, false},
		{"no status change requested", 1, 1, true, "", admins(0), false, false},
		{"suspend yourself", 1, 1, true, "suspended", admins(3), true, true},
		{"deactivate yourself", 1, 1, true, "inactive", admins(3), true, true},
		{"suspend another admin when others remain", 1, 2, true, "suspended", admins(1), false, false},
		{"suspend the last active admin", 1, 2, true, "suspended", admins(0), true, true},
		{"cannot count admins: refuse rather than risk a lock-out", 1, 2, true, "suspended", failing, true, false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := guardAdminLockout(tc.actor, tc.target, tc.targetIsAdmin, tc.requested, tc.others)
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
