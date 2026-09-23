package model

import (
	"strings"
	"testing"
)

func TestCheckNewPasswordRules(t *testing.T) {
	cases := []struct {
		name     string
		password string
		username string
		wantErr  string // substring of the message, "" = accepted
	}{
		{"good", "correct-horse", "kofi.a", ""},
		{"exactly 8", "abcd1234", "", ""},
		{"7 characters", "abcd123", "", "at least 8"},
		{"6 characters (the old minimum)", "abc123", "", "at least 8"},
		{"one letter", "a", "", "at least 8"},
		{"empty", "", "", "empty or only spaces"},
		{"only spaces", "          ", "", "empty or only spaces"},
		{"exactly 72 bytes", strings.Repeat("a", 72), "", ""},
		{"73 bytes", strings.Repeat("a", 73), "", "too long"},
		{"100 characters", strings.Repeat("a", 100), "", "too long"},
		{"emoji push it past 72 bytes", strings.Repeat("😀", 19), "", "too long"}, // 19 x 4 bytes = 76
		{"same as username", "kofi.abc", "kofi.abc", "same as the username"},
		{"same as username, other case", "KOFI.ABC", "kofi.abc", "same as the username"},
		{"contains the username but is not it", "kofi.abc-2026", "kofi.abc", ""},
		{"unknown username is fine", "abcdefgh", "", ""},
	}
	for _, c := range cases {
		err := CheckNewPassword(c.password, c.username)
		switch {
		case c.wantErr == "" && err != nil:
			t.Errorf("%s: rejected with %q, want accepted", c.name, err)
		case c.wantErr != "" && err == nil:
			t.Errorf("%s: accepted, want a refusal containing %q", c.name, c.wantErr)
		case c.wantErr != "" && !strings.Contains(err.Error(), c.wantErr):
			t.Errorf("%s: got %q, want it to contain %q", c.name, err, c.wantErr)
		}
	}
}

func TestChangePasswordRequestUsesTheRule(t *testing.T) {
	if err := (ChangePasswordRequest{OldPassword: "old-one-1", NewPassword: "abc123"}).Validate(); err == nil {
		t.Error("a 6-character new password must be refused")
	}
	if err := (ChangePasswordRequest{OldPassword: "old-one-1", NewPassword: strings.Repeat("a", 90)}).Validate(); err == nil {
		t.Error("a 90-character new password must be refused")
	}
	if err := (ChangePasswordRequest{OldPassword: "", NewPassword: "long-enough-1"}).Validate(); err == nil {
		t.Error("the current password is still required")
	}
	if err := (ChangePasswordRequest{OldPassword: "old-one-1", NewPassword: "long-enough-1"}).Validate(); err != nil {
		t.Errorf("a good request was refused: %v", err)
	}
}

func TestAddUserRequestUsesTheRule(t *testing.T) {
	good := UserRequest{Firstname: "Ada", Lastname: "L", UserName: "ada.l", Password: "long-enough-1"}
	if err := good.ValidateAdminCreateUser(); err != nil {
		t.Fatalf("a good request was refused: %v", err)
	}
	short := good
	short.Password = "a"
	if err := short.ValidateAdminCreateUser(); err == nil {
		t.Error("a one-letter password must be refused")
	}
	long := good
	long.Password = strings.Repeat("x", 80)
	if err := long.ValidateAdminCreateUser(); err == nil {
		t.Error("an 80-character password must be refused")
	}
	same := good
	same.Password = "ada.l.ada"
	same.UserName = "ada.l.ada"
	if err := same.ValidateAdminCreateUser(); err == nil {
		t.Error("a password equal to the username must be refused")
	}
}
