package session

import (
	"testing"
	"time"
)

func at(h, m int) time.Time { return time.Date(2026, 9, 21, h, m, 0, 0, time.UTC) }

func TestDecide(t *testing.T) {
	max := 12 * time.Hour
	signIn := at(8, 0)

	cases := []struct {
		name        string
		now         time.Time
		issuedAt    time.Time
		expiry      time.Time
		wantRenew   bool
		wantExpires time.Time
	}{
		{"a fresh pass is not renewed", at(8, 10), at(8, 0), at(8, 30), false, time.Time{}},
		{"just before the 15-minute point", at(8, 14), at(8, 0), at(8, 30), false, time.Time{}},
		{"at 15 minutes it is renewed for a full 30", at(8, 15), at(8, 0), at(8, 30), true, at(8, 45)},
		{"later in the session", at(11, 40), at(11, 20), at(11, 50), true, at(12, 10)},
		{"a pass renewed earlier is judged by ITS age", at(9, 0), at(8, 50), at(9, 20), false, time.Time{}},
		{"within 30 min of the day's limit the new pass stops at the limit", at(19, 50), at(19, 30), at(20, 0), false, time.Time{}}, // limit 20:00 == current expiry: nothing to gain
		{"limit 12h: renewal cut down to the limit", at(19, 40), at(19, 20), at(19, 50), true, at(20, 0)},
		{"at the limit: no renewal", at(20, 0), at(19, 30), at(20, 0), false, time.Time{}},
		{"past the limit: no renewal", at(21, 0), at(20, 30), at(21, 0), false, time.Time{}},
	}
	for _, c := range cases {
		got := Decide(c.now, c.issuedAt, signIn, c.expiry, max)
		if got.Renew != c.wantRenew {
			t.Errorf("%s: renew = %v, want %v", c.name, got.Renew, c.wantRenew)
			continue
		}
		if c.wantRenew && !got.NewExpiry.Equal(c.wantExpires) {
			t.Errorf("%s: new expiry %s, want %s", c.name, got.NewExpiry.Format("15:04"), c.wantExpires.Format("15:04"))
		}
	}
}

// A chain of renewals can never last longer than MaxSession from the real sign-in.
func TestChainOfRenewalsStopsAtTheLimit(t *testing.T) {
	max := 12 * time.Hour
	signIn := at(8, 0)
	now := signIn
	issued := signIn
	expiry := signIn.Add(Lifetime)
	renewals := 0
	for step := 0; step < 2000; step++ {
		now = now.Add(time.Minute)
		if now.After(expiry) {
			break // the pass ran out: signed out
		}
		if d := Decide(now, issued, signIn, expiry, max); d.Renew {
			issued, expiry = now, d.NewExpiry
			renewals++
		}
	}
	if end := expiry.Sub(signIn); end > max {
		t.Errorf("the session ran %s, longer than the limit %s", end, max)
	}
	if renewals < 40 {
		t.Errorf("only %d renewals in 12 hours of steady use; expected about 47", renewals)
	}
}

func TestMaxSessionSetting(t *testing.T) {
	t.Setenv("MAX_SESSION_HOURS", "")
	if MaxSession() != 12*time.Hour {
		t.Errorf("default should be 12 hours, got %s", MaxSession())
	}
	t.Setenv("MAX_SESSION_HOURS", "8")
	if MaxSession() != 8*time.Hour {
		t.Errorf("setting 8 should give 8 hours, got %s", MaxSession())
	}
	for _, bad := range []string{"0", "-3", "abc"} {
		t.Setenv("MAX_SESSION_HOURS", bad)
		if MaxSession() != 12*time.Hour {
			t.Errorf("a bad setting %q must fall back to 12 hours, got %s", bad, MaxSession())
		}
	}
}
