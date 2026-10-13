package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/secretariat/model"
	"github.com/stretchr/testify/require"
)

// Taking someone off an open roll call withdraws them with a reason; nothing is deleted, and every list, count and
// report ignores the withdrawn line.

func withdrawFixture(t *testing.T) (secWorld, RollCallView) {
	w := newSecWorld(t)
	rc, err := StartRollCall(w.sec, RollIn{Kind: model.RollOther, Title: "Sunday service", PeopleIDs: []uint{w.mia.ID, w.tom.ID}, Guests: []string{"Pastor Dave"}})
	require.NoError(t, err)
	require.Equal(t, 3, rc.Counts.Total)
	return w, rc
}

func TestRemoveNeedsAReasonAndKeepsTheRow(t *testing.T) {
	w, rc := withdrawFixture(t)
	_, err := RemoveEntry(w.sec, rc.ID, entryOf(rc, w.tom.ID), "   ")
	require.ErrorContains(t, err, "reason")
	_, err = RemoveEntry(w.sec, rc.ID, entryOf(rc, w.tom.ID), strings.Repeat("x", 201))
	require.ErrorContains(t, err, "200")
	_, err = RemoveEntry(w.gideon, rc.ID, entryOf(rc, w.tom.ID), "no")
	require.Error(t, err, "only the Secretary or the Admin")

	tomEntry := entryOf(rc, w.tom.ID)
	v, err := RemoveEntry(w.sec, rc.ID, tomEntry, "he is on another duty")
	require.NoError(t, err)
	require.Equal(t, 2, v.Counts.Total)
	require.Equal(t, 2, v.Counts.Unmarked)
	require.Len(t, v.Entries, 2)
	require.Len(t, v.Removed, 1)
	r := v.Removed[0]
	require.Equal(t, "tom T", r.Name)
	require.Equal(t, "secretary T", r.WithdrawnBy)
	require.Equal(t, "he is on another duty", r.Reason)
	require.False(t, r.RemovedAt.IsZero())

	var row model.RollCallEntry
	require.NoError(t, w.db.First(&row, tomEntry).Error, "the row is still in the table")
	require.NotNil(t, row.RemovedAt)
	require.Equal(t, w.sec.ID, *row.RemovedByID)

	_, err = RemoveEntry(w.sec, rc.ID, tomEntry, "again")
	require.Error(t, err, "already withdrawn")
}

func TestRemoveByPersonAndGuest(t *testing.T) {
	w, rc := withdrawFixture(t)
	v, err := RemovePerson(w.sec, rc.ID, w.mia.ID, "duplicate")
	require.NoError(t, err)
	require.Equal(t, 2, v.Counts.Total)
	var guestID uint
	for _, e := range v.Entries {
		if e.UserID == 0 {
			guestID = e.ID
		}
	}
	v, err = RemoveEntry(w.sec, rc.ID, guestID, "not a guest of ours")
	require.NoError(t, err)
	require.Equal(t, 1, v.Counts.Total)
	require.Len(t, v.Removed, 2)
}

func TestMarkAllAndMarkIgnoreAWithdrawnEntry(t *testing.T) {
	w, rc := withdrawFixture(t)
	_, err := RemoveEntry(w.sec, rc.ID, entryOf(rc, w.tom.ID), "left early")
	require.NoError(t, err)
	v, err := MarkAll(w.sec, rc.ID, "present", false)
	require.NoError(t, err)
	require.Equal(t, 2, v.Counts.Present, "the withdrawn line is not marked")
	var row model.RollCallEntry
	w.db.Where("roll_call_id = ? AND user_id = ?", rc.ID, w.tom.ID).First(&row)
	require.Equal(t, model.AttUnmarked, row.Status, "the withdrawn row kept its old status")
}

func TestMarkingAWithdrawnPersonAgainAddsANewLine(t *testing.T) {
	w, rc := withdrawFixture(t)
	_, err := RemoveEntry(w.sec, rc.ID, entryOf(rc, w.tom.ID), "wrong list")
	require.NoError(t, err)
	v, err := MarkEntries(w.sec, rc.ID, []uint{w.tom.ID}, "present", "")
	require.NoError(t, err)
	require.Equal(t, 3, v.Counts.Total)
	require.Equal(t, 1, v.Counts.Present)
	require.Len(t, v.Removed, 1, "the old withdrawal stays as history")
	var n int64
	w.db.Model(&model.RollCallEntry{}).Where("roll_call_id = ? AND user_id = ?", rc.ID, w.tom.ID).Count(&n)
	require.EqualValues(t, 2, n, "two rows: the withdrawn one and the new one")
	// a withdrawn guest can be marked again too
	var guestID uint
	for _, e := range v.Entries {
		if e.UserID == 0 {
			guestID = e.ID
		}
	}
	_, err = RemoveEntry(w.sec, rc.ID, guestID, "left")
	require.NoError(t, err)
	v, err = MarkGuest(w.sec, rc.ID, "Pastor Dave", "present")
	require.NoError(t, err)
	require.Equal(t, 3, v.Counts.Total)
	require.Len(t, v.Removed, 2)
}

func TestClosingIgnoresWithdrawnAndReopenKeepsThemRemoved(t *testing.T) {
	w, rc := withdrawFixture(t)
	_, err := RemoveEntry(w.sec, rc.ID, entryOf(rc, w.tom.ID), "never invited")
	require.NoError(t, err)
	_, err = MarkEntries(w.sec, rc.ID, []uint{w.mia.ID}, "present", "")
	require.NoError(t, err)
	closed, err := CloseRollCall(w.sec, rc.ID)
	require.NoError(t, err)
	require.Equal(t, 1, closed.Counts.Present)
	require.Equal(t, 1, closed.Counts.Absent, "only the guest was left unmarked")
	require.Equal(t, 2, closed.Counts.Total)
	require.Len(t, closed.Removed, 1)
	var row model.RollCallEntry
	w.db.Where("roll_call_id = ? AND user_id = ?", rc.ID, w.tom.ID).First(&row)
	require.Equal(t, model.AttUnmarked, row.Status, "the withdrawn line is not turned into an absence")

	open, err := ReopenRollCall(w.sec, rc.ID, "checking")
	require.NoError(t, err)
	require.Len(t, open.Removed, 1, "reopening keeps them removed")
	require.Equal(t, 2, open.Counts.Total)
}

func TestMeetingRollCallSyncIgnoresWithdrawn(t *testing.T) {
	w := newSecWorld(t)
	start := time.Now().In(WAT).AddDate(0, 0, 2).Format("2006-01-02") + " 10:00"
	mv, _, err := CreateMeeting(w.sec, MeetingIn{Title: "Weekly briefing", StartsAt: start, PeopleIDs: []uint{w.mia.ID, w.tom.ID}, Force: true})
	require.NoError(t, err)
	rc, err := StartRollCall(w.sec, RollIn{Kind: model.RollMeeting, MeetingID: mv.ID})
	require.NoError(t, err)
	// the admin turns up and is ticked present, then withdrawn: must not join the meeting as present
	_, err = MarkEntries(w.sec, rc.ID, []uint{w.admin.ID}, "present", "")
	require.NoError(t, err)
	v, err := MarkEntries(w.sec, rc.ID, []uint{w.mia.ID}, "present", "")
	require.NoError(t, err)
	_, err = RemoveEntry(w.sec, rc.ID, entryOf(v, w.admin.ID), "ticked by mistake")
	require.NoError(t, err)
	closed, err := CloseRollCall(w.sec, rc.ID)
	require.NoError(t, err)
	require.Equal(t, 1, closed.Counts.Present)
	var n int64
	w.db.Model(&model.MeetingPerson{}).Where("meeting_id = ? AND user_id = ?", mv.ID, w.admin.ID).Count(&n)
	require.Zero(t, n, "a withdrawn line does not add the person to the meeting")
}

func TestListRollCallsCountsIgnoreWithdrawn(t *testing.T) {
	w, rc := withdrawFixture(t)
	_, err := RemoveEntry(w.sec, rc.ID, entryOf(rc, w.tom.ID), "x")
	require.NoError(t, err)
	list, err := ListRollCalls(w.sec, "", 0, "")
	require.NoError(t, err)
	require.Len(t, list, 1)
	require.Equal(t, 2, list[0].Counts.Total)
}

func TestPersonAttendanceIgnoresWithdrawn(t *testing.T) {
	w, rc := withdrawFixture(t)
	v, err := MarkEntries(w.sec, rc.ID, []uint{w.tom.ID, w.mia.ID}, "present", "")
	require.NoError(t, err)
	_, err = RemoveEntry(w.sec, rc.ID, entryOf(v, w.tom.ID), "marked the wrong person")
	require.NoError(t, err)
	_, err = CloseRollCall(w.sec, rc.ID)
	require.NoError(t, err)
	rec, err := AttendanceOf(w.sec, w.tom.ID)
	require.NoError(t, err)
	require.Zero(t, rec.RollCalls.Total, "a closed roll call counts only the lines that were not withdrawn")
	require.Empty(t, rec.Recent)
	rec, err = AttendanceOf(w.sec, w.mia.ID)
	require.NoError(t, err)
	require.Equal(t, 1, rec.RollCalls.Total)
}

func TestAbsentPatternIgnoresWithdrawn(t *testing.T) {
	w := newSecWorld(t)
	for i := 1; i <= 4; i++ {
		rc := model.RollCall{Kind: model.RollMeeting, Title: "Briefing", Day: time.Now().AddDate(0, 0, -i*7).In(WAT).Format("2006-01-02"), Status: model.RollClosed, TakenBy: w.sec.ID}
		require.NoError(t, w.db.Create(&rc).Error)
		now := time.Now()
		by := w.sec.ID
		require.NoError(t, w.db.Create(&model.RollCallEntry{RollCallID: rc.ID, UserID: w.tom.ID, Status: model.AttAbsent, RemovedAt: &now, RemovedByID: &by, RemovedReason: "x"}).Error)
	}
	ps, err := Patterns(w.sec)
	require.NoError(t, err)
	for _, p := range ps {
		require.NotContains(t, p.Text, "absent from", "withdrawn lines are not absences")
	}
}
