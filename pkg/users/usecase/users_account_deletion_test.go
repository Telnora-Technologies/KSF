package usecase

import (
	"errors"
	"strings"
	"testing"
)

// Nobody may delete their own account, and the last active Admin can never be
// deleted. Deleting an ordinary user, or one of several Admins, still works.
func TestGuardAccountDeletion(t *testing.T) {
	admins := func(n int64) func(uint) (int64, error) {
		return func(uint) (int64, error) { return n, nil }
	}
	failing := func(uint) (int64, error) { return 0, errors.New("db down") }

	tests := []struct {
		name          string
		actor, target uint
		targetIsAdmin bool
		others        func(uint) (int64, error)
		wantErr       bool
		wantForbidden bool
		wantText      string
	}{
		{"delete an ordinary user", 1, 9, false, admins(1), false, false, ""},
		{"delete an ordinary user even when only one admin exists", 1, 9, false, admins(0), false, false, ""},
		{"delete one of several admins", 1, 2, true, admins(1), false, false, ""},
		{"delete yourself (admin)", 1, 1, true, admins(3), true, true, "your own account"},
		{"delete yourself (ordinary user)", 9, 9, false, admins(3), true, true, "your own account"},
		{"delete the last active admin", 1, 2, true, admins(0), true, true, "last active Admin"},
		{"cannot count admins: refuse rather than risk a lock-out", 1, 2, true, failing, true, false, ""},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := guardAccountDeletion(tc.actor, tc.target, tc.targetIsAdmin, tc.others)
			if tc.wantErr && err == nil {
				t.Fatalf("expected an error, got nil")
			}
			if !tc.wantErr && err != nil {
				t.Fatalf("expected no error, got %v", err)
			}
			if tc.wantForbidden && !errors.Is(err, ErrForbidden) {
				t.Fatalf("expected ErrForbidden, got %v", err)
			}
			if tc.wantText != "" && (err == nil || !strings.Contains(err.Error(), tc.wantText)) {
				t.Fatalf("message %v does not mention %q", err, tc.wantText)
			}
		})
	}
}

// A refusal reads cleanly for the person using the app: no ": forbidden" tail,
// yet callers can still recognise it as a 403-type refusal.
func TestForbiddenMessageIsClean(t *testing.T) {
	err := forbidden("you cannot delete your own account")
	if err.Error() != "you cannot delete your own account" {
		t.Fatalf("unexpected text: %q", err.Error())
	}
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("must still match ErrForbidden")
	}
	if errors.Is(err, errors.New("something else")) {
		t.Fatalf("must not match unrelated errors")
	}
}
