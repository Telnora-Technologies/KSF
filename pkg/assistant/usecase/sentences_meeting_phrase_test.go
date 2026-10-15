package usecase

// "plan a meeting with Musa tomorrow at 10am": the person, the day and the time are taken from the sentence (Nigerian
// time), typos included, and only what is still missing is asked.

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	"github.com/stretchr/testify/require"
)

func TestMeetingClockReadsEverydayWays(t *testing.T) {
	cases := map[string]string{
		"plan a meeting at 10am":                "10:00",
		"meeting 10 am":                         "10:00",
		"meeting 10AM":                          "10:00",
		"meeting at 10:30":                      "10:30",
		"meeting at 10:30am":                    "10:30",
		"meeting 2pm":                           "14:00",
		"meeting 2 pm":                          "14:00",
		"meeting at 2:15 pm":                    "14:15",
		"meeting at 14:00":                      "14:00",
		"meeting 5.30 pm":                       "17:30",
		"meeting at 12pm":                       "12:00",
		"meeting at 12am":                       "00:00",
		"meeting 10 in the morning":             "10:00",
		"meeting 4 in the afternoon":            "16:00",
		"meeting 7 in the evening":              "19:00",
		"meeting 9 in the mornin":               "09:00",
		"meeting by 3 o'clock":                  "15:00",
		"meeting by 3 oclock":                   "15:00",
		"meeting at 9 o'clock in the morning":   "09:00",
		"meeting at 10":                         "10:00",
		"meeting at 3":                          "15:00",
		"meeting around 11":                     "11:00",
		"meeting at noon":                       "12:00",
		"meeting on 20 oct 10:30":               "10:30",
		"meeting on 20th october at 9am":        "09:00",
		"meeting friday at 8":                   "08:00",
		"meeting at 5 in the evening on 20 oct": "17:00",
		"meeting at 25:00":                      "",
		"meeting for 3 days":                    "",
		"meeting on 20 oct":                     "",
		"meeting at 20 oct":                     "",
		"meeting on 20.10.2026":                 "",
		"plan a meeting with Musa tomorrow":     "",
		"meeting at 13 people":                  "",
	}
	for text, want := range cases {
		got, ok := meetingClock(text)
		if want == "" {
			require.False(t, ok, "%q should have no time, got %s", text, got)
			continue
		}
		require.True(t, ok, text)
		require.Equal(t, want, got, text)
	}
}

func TestMeetingDayReadsTypos(t *testing.T) {
	wat := time.Now().In(time.FixedZone("WAT", 3600))
	tomorrow := wat.AddDate(0, 0, 1).Format("2006-01-02")
	for _, s := range []string{"meeting tomorow", "meeting tommorow", "meeting tomorow at 10", "meeting tmrw", "meeting 2moro"} {
		got, ok := meetingDay(s)
		require.True(t, ok, s)
		require.Equal(t, tomorrow, got, s)
	}
	for _, s := range []string{"meeting frday", "meeting on fridy", "meeting next mondy", "meeting wensday"} {
		got, ok := meetingDay(s)
		require.True(t, ok, s)
		require.NotEmpty(t, got)
	}
	_, ok := meetingDay("meeting with Musa at 10")
	require.False(t, ok)
}

func meetingWorld(t *testing.T) (secW, string) {
	t.Helper()
	w := newSecAsstWorld(t)
	asstUser(t, w.db, "Musa", "Bello", "musa.b")
	return w, time.Now().In(time.FixedZone("WAT", 3600)).AddDate(0, 0, 1).Format("2006-01-02")
}

func TestPlanAMeetingWithAPersonADayAndATime(t *testing.T) {
	w, tomorrow := meetingWorld(t)
	for _, s := range []string{
		"plan a meeting with Musa tomorrow at 10am",
		"Plan a meeting with Musa tomorrow at 10am.",
		"plan a meting with musa tomorow at 10 am",
		"abeg plan meeting with musa tomorrow 10 in the morning",
		"schedule a meeting with Musa Bello tomorrow at 10:00",
		"set up a meeting with musa tomorrow by 10",
	} {
		r := sayTo(t, w.sec, s)
		require.Equal(t, "sec-plan-meeting", r.Flow, s+" -> "+said(r))
		require.Equal(t, tomorrow, r.Fields["date"], s)
		require.Equal(t, "10:00", r.Fields["time"], s)
		require.Equal(t, "Musa Bello", r.Fields["people"], s)
		require.NotNil(t, r.Ask, s)
		require.Equal(t, "title", r.Ask.Field, "only the title is still missing: "+s)
	}
	// the title is the only thing left; after it the optional venue, then the summary shows everything
	r := sayTo(t, w.sec, "plan a meeting with Musa tomorrow at 10am")
	r = send(t, w.sec, r, "Gate plan", "", false)
	require.NotNil(t, r.Ask)
	require.Equal(t, "venue", r.Ask.Field)
	r = send(t, w.sec, r, "", model.Skip, false)
	require.True(t, r.NeedsConfirm, said(r))
	sum := strings.Join(r.Summary, " | ")
	require.Contains(t, sum, "Gate plan")
	require.Contains(t, sum, "10:00")
	require.Contains(t, sum, "Invited: Musa Bello")
	// the day and the title in other words
	r = sayTo(t, w.sec, "plan a meeting about the gate plan on 20 oct at 2pm")
	require.Equal(t, "The gate plan", r.Fields["title"], said(r))
	require.Equal(t, "14:00", r.Fields["time"])
	require.True(t, strings.HasSuffix(r.Fields["date"], "-10-20"), r.Fields["date"])
	// next Monday, a date with a suffix, and a name that is nobody (asked as before)
	r = sayTo(t, w.sec, "plan a meeting with Zedekiah next monday by 3 o'clock")
	require.Equal(t, "15:00", r.Fields["time"], said(r))
	require.NotContains(t, r.Fields, "people", "an unknown name is not guessed")
	r = sayTo(t, w.sec, "plan a meeting")
	require.NotContains(t, r.Fields, "date")
	require.NotContains(t, r.Fields, "time")
	require.Equal(t, "title", r.Ask.Field)
}

func TestPlanAMeetingAsksWhichMusa(t *testing.T) {
	w, tomorrow := meetingWorld(t)
	asstUser(t, w.db, "Musa", "Ibrahim", "musa.i")
	r := sayTo(t, w.sec, "plan a meeting with Musa and Mia tomorrow at 10am")
	require.Equal(t, "sec-plan-meeting", r.Flow, said(r))
	require.Equal(t, tomorrow, r.Fields["date"])
	require.Equal(t, "10:00", r.Fields["time"])
	r = send(t, w.sec, r, "Weekly briefing", "", false)
	require.NotNil(t, r.Ask, said(r))
	require.Equal(t, "invitee", r.Ask.Field, "two Musas: it asks which one")
	require.Len(t, r.Ask.Options, 2)
	var pick string
	for _, o := range r.Ask.Options {
		if strings.Contains(o.Label, "Ibrahim") {
			pick = o.Value
		}
	}
	require.NotEmpty(t, pick)
	r = send(t, w.sec, r, "", pick, false)
	require.Equal(t, "Mia Obi, Musa Ibrahim", r.Fields["people"], said(r))
	require.NotNil(t, r.Ask)
	require.Equal(t, "venue", r.Ask.Field)
	r = send(t, w.sec, r, "", model.Skip, false)
	require.True(t, r.NeedsConfirm)
	require.Contains(t, strings.Join(r.Summary, " | "), "Invited: Mia Obi, Musa Ibrahim")
}

func TestMeetingSentencesRoute(t *testing.T) {
	rows := []sentenceCase{
		sc("secretary", "plan a meeting with Musa tomorrow at 10am", "sec-plan-meeting"),
		sc("secretary", "plan a meting with musa tomorow at 10am", "sec-plan-meeting"),
		sc("secretary", "schedule a meeting with Mia friday at 2pm", "sec-plan-meeting"),
		sc("secretary", "set up a meeting with Tom on 20 oct at 10:30", "sec-plan-meeting"),
		sc("secretary", "abeg arrange meeting with Tom next monday 10 in the morning", "sec-plan-meeting"),
		sc("secretary", "plan a meeting with Mia and Tom on 20th october by 3 o'clock", "sec-plan-meeting"),
		sc("admin", "plan a meeting with Mia tomorrow at 10am", "sec-refused"),
		sc("admin", "schedule a meeting with Tom friday at 2pm", "sec-refused"),
		sc("member", "plan a meeting with Mia tomorrow at 10am", ""),
		sc("guardian", "plan a meeting with Mia tomorrow at 10am", ""),
	}
	w := newSentenceWorld(t)
	misses, _, _ := runSentences(t, w, rows)
	if len(misses) > 0 {
		t.Errorf("%d sentence(s) reached the wrong task:\n  %s", len(misses), strings.Join(misses, "\n  "))
	}
}
