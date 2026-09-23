package usecase

import (
	"testing"
	"time"
)

func at(s string) time.Time {
	t, err := time.Parse("2006-01-02 15:04", s)
	if err != nil {
		panic(err)
	}
	return t
}

// An operation on date D keeps running through all of D+1 (UTC) and ends at
// 00:00 UTC on D+2. Before, it ended at 00:00 UTC on D+1, cutting evening events
// short (01:00 in Nigeria) and removing the Gideon before the closing report.
func TestIsOperationExpired(t *testing.T) {
	const eventDate = "2026-09-20" // the concert

	tests := []struct {
		now  string
		want bool
		why  string
	}{
		{"2026-09-19 12:00", false, "the day before"},
		{"2026-09-20 00:00", false, "the event day begins"},
		{"2026-09-20 23:59", false, "the event day ends"},
		{"2026-09-21 00:00", false, "midnight after the event: used to END the operation here"},
		{"2026-09-21 00:59", false, "01:00 in Nigeria: the old cut-off, mid-event for a late finish"},
		{"2026-09-21 03:00", false, "03:00 in East Africa: the old cut-off"},
		{"2026-09-21 12:00", false, "the day after: the Gideon can still file the closing report"},
		{"2026-09-21 23:59", false, "last minute of the extra day"},
		{"2026-09-22 00:00", true, "the boundary: over from here"},
		{"2026-09-22 00:01", true, "just after the boundary"},
		{"2026-10-15 09:00", true, "long over"},
	}
	for _, tc := range tests {
		got := isOperationExpired(eventDate, at(tc.now))
		if got != tc.want {
			t.Errorf("event %s at %s UTC (%s): expired = %v, want %v", eventDate, tc.now, tc.why, got, tc.want)
		}
	}
}

// The cut-off date moves back exactly one day, including across a month and a
// year end, and always works in UTC whatever zone the time value carries.
func TestOperationExpiryCutoff(t *testing.T) {
	tests := []struct {
		now  time.Time
		want string
	}{
		{at("2026-09-21 10:00"), "2026-09-20"},
		{at("2026-10-01 00:30"), "2026-09-30"},
		{at("2027-01-01 00:00"), "2026-12-31"},
		{at("2024-03-01 05:00"), "2024-02-29"}, // leap year
	}
	for _, tc := range tests {
		if got := operationExpiryCutoff(tc.now); got != tc.want {
			t.Errorf("cutoff at %s = %s, want %s", tc.now, got, tc.want)
		}
	}
	// 23:30 on the 20th in New York is 03:30 UTC on the 21st: the cut-off follows UTC
	ny := time.FixedZone("NY", -4*3600)
	local := time.Date(2026, 9, 20, 23, 30, 0, 0, ny)
	if got := operationExpiryCutoff(local); got != "2026-09-20" {
		t.Errorf("cutoff for a New York time = %s, want 2026-09-20 (UTC 21st minus a day)", got)
	}
}
