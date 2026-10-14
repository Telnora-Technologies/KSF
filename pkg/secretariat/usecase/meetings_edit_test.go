package usecase

import (
	"testing"
	"time"

	"github.com/ksf-service/pkg/secretariat/model"
	"github.com/stretchr/testify/require"
)

func sp(s string) *string { return &s }
func ip(n int) *int       { return &n }

func plannedMeeting(t *testing.T, w secWorld, days int, people ...uint) MeetingView {
	t.Helper()
	start := time.Now().In(WAT).AddDate(0, 0, days).Format("2006-01-02") + " 10:00"
	mv, _, err := CreateMeeting(w.sec, MeetingIn{Title: "Leaders briefing", Venue: "Hall A", Agenda: "one", StartsAt: start, PeopleIDs: people, Guests: []string{"Pastor Dave"}, Force: true})
	require.NoError(t, err)
	return mv
}

func TestEditMeetingMovesItTellsPeopleAndResetsReplies(t *testing.T) {
	w := newSecWorld(t)
	mv := plannedMeeting(t, w, 3, w.mia.ID, w.tom.ID)
	_, err := Reply(w.mia, mv.ID, "coming", "")
	require.NoError(t, err)
	require.NoError(t, w.db.Model(&model.Meeting{}).Where("id = ?", mv.ID).Update("remindered", true).Error)
	before := len(notesFor(w.db, w.mia.ID))

	newStart := time.Now().In(WAT).AddDate(0, 0, 4).Format("2006-01-02") + " 14:30"
	res, err := EditMeeting(w.sec, mv.ID, MeetingEditIn{StartsAt: sp(newStart)})
	require.NoError(t, err)
	require.True(t, res.Moved)
	require.Equal(t, 1, res.Meeting.Reschedules)
	require.Equal(t, 2, res.Notified)
	require.Contains(t, res.Changes[0], "time ")
	require.Equal(t, 1, res.Meeting.Coming, "only the guest (no account) still counts as coming; everybody with an account must answer again")
	require.Equal(t, 2, res.Meeting.Pending)

	var m model.Meeting
	w.db.First(&m, mv.ID)
	require.False(t, m.Remindered, "the reminder can fire again")
	require.Equal(t, 60, int(m.EndsAt.Sub(m.StartsAt).Minutes()), "the length is kept")
	ns := notesFor(w.db, w.mia.ID)
	require.Len(t, ns, before+1)
	last := ns[len(ns)-1]
	require.Contains(t, last.Title, "Meeting moved")
	require.Contains(t, last.Body, "Leaders briefing is now")
	// a guest keeps being a guest
	var g model.MeetingPerson
	require.NoError(t, w.db.Where("meeting_id = ? AND user_id = 0", mv.ID).First(&g).Error)
}

func TestEditMeetingTitleAgendaVenueAndNoOp(t *testing.T) {
	w := newSecWorld(t)
	mv := plannedMeeting(t, w, 3, w.mia.ID)
	res, err := EditMeeting(w.sec, mv.ID, MeetingEditIn{Title: sp("Heads briefing"), Agenda: sp("two")})
	require.NoError(t, err)
	require.False(t, res.Moved, "a new title or agenda is not a move")
	require.Zero(t, res.Notified)
	require.Zero(t, res.Meeting.Reschedules)
	require.Equal(t, "Heads briefing", res.Meeting.Title)

	_, err = EditMeeting(w.admin, mv.ID, MeetingEditIn{Venue: sp("Hall Z")})
	require.ErrorContains(t, err, "Only the Secretary", "the Admin is not a Secretariat user")
	res, err = EditMeeting(w.sec, mv.ID, MeetingEditIn{Venue: sp("Hall B")})
	require.NoError(t, err)
	require.True(t, res.Moved, "a new place is a move")
	require.Equal(t, 1, res.Notified)

	_, err = EditMeeting(w.sec, mv.ID, MeetingEditIn{Title: sp("Heads briefing"), Venue: sp("Hall B")})
	require.ErrorContains(t, err, "nothing to change")
	_, err = EditMeeting(w.sec, mv.ID, MeetingEditIn{})
	require.ErrorContains(t, err, "nothing to change")
	_, err = EditMeeting(w.sec, mv.ID, MeetingEditIn{Title: sp("  ")})
	require.Error(t, err)
}

func TestEditMeetingAddAndRemovePeople(t *testing.T) {
	w := newSecWorld(t)
	mv := plannedMeeting(t, w, 3, w.mia.ID, w.tom.ID)
	res, err := EditMeeting(w.sec, mv.ID, MeetingEditIn{
		AddPeopleIDs: []uint{w.admin.ID, w.mia.ID}, AddGuests: []string{"Chief Obi"},
		RemovePeopleIDs: []uint{w.tom.ID}, RemoveGuests: []string{"pastor dave"}})
	require.NoError(t, err)
	require.False(t, res.Moved)
	names := map[string]bool{}
	for _, p := range res.Meeting.People {
		names[p.Name] = true
	}
	require.True(t, names["admin T"])
	require.True(t, names["Chief Obi"])
	require.False(t, names["tom T"])
	require.False(t, names["Pastor Dave"])
	require.Len(t, res.Meeting.People, 3)

	last := func(id uint) string { ns := notesFor(w.db, id); return ns[len(ns)-1].Title }
	require.Contains(t, last(w.admin.ID), "You are invited")
	require.Contains(t, last(w.tom.ID), "no longer invited")
}

func TestEditMeetingRefusesWhenNotPlannedOrNotAllowed(t *testing.T) {
	w := newSecWorld(t)
	mv := plannedMeeting(t, w, 3, w.mia.ID)
	_, err := EditMeeting(w.gideon, mv.ID, MeetingEditIn{Title: sp("x")})
	require.Error(t, err)
	_, err = EditMeeting(w.mia, mv.ID, MeetingEditIn{Title: sp("x")})
	require.Error(t, err)
	_, err = EditMeeting(w.sec, 9999, MeetingEditIn{Title: sp("x")})
	require.ErrorContains(t, err, "not found")
	_, err = CancelMeeting(w.sec, mv.ID, "off")
	require.NoError(t, err)
	_, err = EditMeeting(w.sec, mv.ID, MeetingEditIn{Title: sp("x")})
	require.ErrorContains(t, err, "only a planned meeting")
	mv2 := plannedMeeting(t, w, 5, w.mia.ID)
	_, err = MarkHeld(w.sec, mv2.ID, nil)
	require.NoError(t, err)
	_, err = EditMeeting(w.sec, mv2.ID, MeetingEditIn{Title: sp("x")})
	require.ErrorContains(t, err, "only a planned meeting")
	mv3 := plannedMeeting(t, w, 6, w.mia.ID)
	_, err = EditMeeting(w.sec, mv3.ID, MeetingEditIn{StartsAt: sp("2020-01-01 10:00")})
	require.ErrorContains(t, err, "already passed")
}

func TestEditMeetingClashIsReportedUnlessForced(t *testing.T) {
	w := newSecWorld(t)
	first := plannedMeeting(t, w, 3, w.mia.ID)
	other := plannedMeeting(t, w, 5, w.mia.ID)
	// move the second on top of the first: Mia would be in two meetings
	at := time.Now().In(WAT).AddDate(0, 0, 3).Format("2006-01-02") + " 10:30"
	res, err := EditMeeting(w.sec, other.ID, MeetingEditIn{StartsAt: sp(at)})
	require.Error(t, err)
	require.NotEmpty(t, res.Clash.Clashes)
	require.Contains(t, res.Clash.Clashes[0].Why, "Leaders briefing")
	var m model.Meeting
	w.db.First(&m, other.ID)
	require.Equal(t, 0, m.Reschedules, "nothing was changed")

	res, err = EditMeeting(w.sec, other.ID, MeetingEditIn{StartsAt: sp(at), Force: true})
	require.NoError(t, err)
	require.NotEmpty(t, res.Clash.Clashes)
	_ = first

	// moving a meeting a little later never clashes with its own old slot
	later := time.Now().In(WAT).AddDate(0, 0, 3).Format("2006-01-02") + " 10:15"
	solo := plannedMeeting(t, w, 9, w.tom.ID)
	_, err = EditMeeting(w.sec, solo.ID, MeetingEditIn{StartsAt: sp(time.Now().In(WAT).AddDate(0, 0, 9).Format("2006-01-02") + " 10:15")})
	require.NoError(t, err)
	_ = later
}

func TestEditMeetingLengthAndRepeat(t *testing.T) {
	w := newSecWorld(t)
	mv := plannedMeeting(t, w, 3, w.mia.ID)
	res, err := EditMeeting(w.sec, mv.ID, MeetingEditIn{DurationM: ip(90), Recurrence: sp("weekly")})
	require.NoError(t, err)
	require.True(t, res.Moved, "a different length changes the time")
	require.Equal(t, "weekly", res.Meeting.Recurrence)
	require.Equal(t, 90, int(res.Meeting.EndsAt.Sub(res.Meeting.StartsAt).Minutes()))
	_, err = EditMeeting(w.sec, mv.ID, MeetingEditIn{DurationM: ip(0)})
	require.Error(t, err)
}
