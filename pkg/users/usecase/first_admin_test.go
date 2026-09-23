package usecase

import (
	"strings"
	"testing"
)

func TestFirstAdminDecision(t *testing.T) {
	good := FirstAdminConfig{Username: "owner.admin", Password: "a-good-password-1"}

	cases := []struct {
		name    string
		admins  int64
		cfg     FirstAdminConfig
		want    firstAdminDecision
		wantErr string
	}{
		{"an Admin exists: nothing happens, even with settings", 1, good, firstAdminNothing, ""},
		{"several Admins exist", 3, good, firstAdminNothing, ""},
		{"an Admin exists and no settings", 1, FirstAdminConfig{}, firstAdminNothing, ""},
		{"no Admin, good settings: create", 0, good, firstAdminCreate, ""},
		{"no Admin, no settings: warn", 0, FirstAdminConfig{}, firstAdminNotSet, ""},
		{"only a username", 0, FirstAdminConfig{Username: "owner.admin"}, firstAdminBadSettings, "both"},
		{"only a password", 0, FirstAdminConfig{Password: "a-good-password-1"}, firstAdminBadSettings, "both"},
		{"username too short", 0, FirstAdminConfig{Username: "ab", Password: "a-good-password-1"}, firstAdminBadSettings, "3 to 50"},
		{"password too short", 0, FirstAdminConfig{Username: "owner.admin", Password: "short"}, firstAdminBadSettings, "at least 8"},
		{"password too long", 0, FirstAdminConfig{Username: "owner.admin", Password: strings.Repeat("x", 80)}, firstAdminBadSettings, "too long"},
		{"password equals username", 0, FirstAdminConfig{Username: "owner.admin", Password: "owner.admin"}, firstAdminBadSettings, "same as the username"},
	}
	for _, c := range cases {
		got, err := decideFirstAdmin(c.admins, c.cfg)
		if got != c.want {
			t.Errorf("%s: decision %d, want %d", c.name, got, c.want)
		}
		switch {
		case c.wantErr == "" && err != nil:
			t.Errorf("%s: unexpected error %v", c.name, err)
		case c.wantErr != "" && (err == nil || !strings.Contains(err.Error(), c.wantErr)):
			t.Errorf("%s: error %v, want it to contain %q", c.name, err, c.wantErr)
		}
	}
}

// The password must never come back out in a message.
func TestFirstAdminErrorsNeverContainThePassword(t *testing.T) {
	secret := "my-secret-pass-77"
	for _, cfg := range []FirstAdminConfig{
		{Username: "x", Password: secret},
		{Username: "", Password: secret},
		{Username: "owner.admin", Password: secret + strings.Repeat("z", 90)},
	} {
		_, err := decideFirstAdmin(0, cfg)
		if err != nil && strings.Contains(err.Error(), secret) {
			t.Errorf("the error leaks the password: %v", err)
		}
	}
}

func TestFirstAdminConfigDefaults(t *testing.T) {
	t.Setenv("FIRST_ADMIN_USERNAME", "  owner.admin ")
	t.Setenv("FIRST_ADMIN_PASSWORD", "a-good-password-1")
	t.Setenv("FIRST_ADMIN_FIRSTNAME", "")
	t.Setenv("FIRST_ADMIN_LASTNAME", "")
	cfg := firstAdminConfigFromEnv()
	if cfg.Username != "owner.admin" || cfg.Firstname != "First" || cfg.Lastname != "Admin" || cfg.Password != "a-good-password-1" {
		t.Errorf("unexpected config: %+v", cfg)
	}
}
