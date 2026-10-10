package timeutil

import (
	"testing"
	"time"
)

// 23:30 UTC is already half past midnight, the next day, in Nigeria.
func TestStampIsNigerianTime(t *testing.T) {
	utc := time.Date(2026, 10, 9, 23, 30, 5, 0, time.UTC)
	if got, want := Stamp(utc), "2026-10-10 00:30:05"; got != want {
		t.Errorf("Stamp(%v) = %q, want %q", utc, got, want)
	}
	if got := Stamp(time.Date(2026, 1, 1, 12, 0, 0, 0, time.FixedZone("x", -5*3600))); got != "2026-01-01 18:00:00" {
		t.Errorf("a time from another zone must convert: got %q", got)
	}
}
