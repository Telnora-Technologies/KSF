package usecase

import (
	"strings"
	"testing"
	"time"

	attModel "github.com/ksf-service/pkg/attendance/model"
	"github.com/ksf-service/pkg/secretariat/model"
	"github.com/stretchr/testify/require"
)

// checkIn writes a check-in the way the phone would (the Secretary never writes these).
func checkIn(t *testing.T, w secWorld, userID uint) {
	require.NoError(t, w.db.Create(&attModel.Attendance{UserId: userID, OperationId: w.op.ID, Day: today(), CheckedInAt: time.Now(), HoursWorked: 0}).Error)
}

func TestTheSecretarySeesTheUsersButNotTheirPhoneNumbers(t *testing.T) {
	w := newSecWorld(t)
	people, total, err := ListUsers(w.sec, "", 0)
	require.NoError(t, err)
	require.Equal(t, 5, total)
	byName := map[string]PersonRow{}
	for _, p := range people {
		byName[p.Username] = p
	}
	require.Contains(t, byName["admin"].Roles, "admin")
	require.Contains(t, byName["mia"].Teams, "Rising Sun: access_control", "the team on a running operation")
	require.Contains(t, byName["gideon"].Teams, "Rising Sun: gideon")
	found, _, _ := ListUsers(w.sec, "mia", 0)
	require.Len(t, found, 1)
	_, _, err = ListUsers(w.gideon, "", 0)
	require.Error(t, err, "a Gideon has no say")
	_, _, err = ListUsers(w.mia, "", 0)
	require.Error(t, err)
}

func TestAttendanceOfAnOperationComesFromTheRealCheckIns(t *testing.T) {
	w := newSecWorld(t)
	checkIn(t, w, w.mia.ID)
	checkIn(t, w, w.tom.ID) // not on the roster
	a, err := OperationAttendance(w.sec, w.op.ID)
	require.NoError(t, err)
	require.Equal(t, 2, a.Roster, "Mia and the Gideon")
	require.Equal(t, 2, a.CheckedIn, "Mia and Tom")
	require.Equal(t, 2, a.StillIn)
	require.Equal(t, []string{"gideon T"}, a.NotCheckedIn)
	roles := map[string]string{}
	for _, r := range a.Rows {
		roles[r.Name] = r.Role
	}
	require.Equal(t, "not on the roster", roles["tom T"])
	require.Contains(t, strings.Join(a.Lines, " "), "2 of 2 on the roster")
	all, err := AllOperationsAttendance(w.sec, "")
	require.NoError(t, err)
	require.Len(t, all, 1)
	_, err = OperationAttendance(w.gideon, w.op.ID)
	require.Error(t, err, "a Gideon uses the check-in screens, not the Secretary's")
}

func TestRollCallForAnOperationIsPrefilledAndNeverChangesTheCheckIns(t *testing.T) {
	w := newSecWorld(t)
	checkIn(t, w, w.mia.ID)
	var before int64
	w.db.Model(&attModel.Attendance{}).Count(&before)

	rc, err := StartRollCall(w.sec, RollIn{Kind: model.RollOperation, OperationID: w.op.ID})
	require.NoError(t, err)
	require.Equal(t, "Rising Sun: roll call", rc.Title)
	require.Equal(t, 1, rc.Counts.Present, "Mia is already present from her check-in")
	require.Equal(t, 1, rc.Counts.Unmarked, "the Gideon has not checked in")
	for _, e := range rc.Entries {
		if e.UserID == w.mia.ID {
			require.Equal(t, "checkin", e.Source)
			require.NotNil(t, e.ArrivedAt)
		}
	}
	again, err := StartRollCall(w.sec, RollIn{Kind: model.RollOperation, OperationID: w.op.ID})
	require.NoError(t, err)
	require.Equal(t, rc.ID, again.ID, "an open roll call for the same thing is reused, not duplicated")

	v, err := MarkEntries(w.sec, rc.ID, []uint{w.gideon.ID, w.tom.ID}, "late", "came by taxi")
	require.NoError(t, err)
	require.Equal(t, 3, v.Counts.Total, "Tom, who is not on the roster, was added")
	require.Equal(t, 2, v.Counts.Late)
	_, err = MarkAll(w.sec, rc.ID, "present", true)
	require.NoError(t, err)
	v, err = MarkEntries(w.sec, rc.ID, []uint{w.mia.ID}, "excused", "")
	require.NoError(t, err)
	for _, e := range v.Entries {
		if e.UserID == w.mia.ID {
			require.Equal(t, model.AttExcused, e.Status, "the Secretary can correct anyone")
			require.Equal(t, "checkin", e.Source, "her check-in is still on record as the source")
		}
	}
	_, err = RemoveEntry(w.sec, rc.ID, entryOf(v, w.mia.ID), "not here")
	require.Error(t, err, "someone who checked in on their phone cannot be removed")
	_, err = RemoveEntry(w.sec, rc.ID, entryOf(v, w.tom.ID), "")
	require.Error(t, err, "a reason is needed")
	v, err = RemoveEntry(w.sec, rc.ID, entryOf(v, w.tom.ID), "came to the wrong roll call")
	require.NoError(t, err)
	require.Equal(t, 2, v.Counts.Total, "a withdrawn person is no longer counted")
	require.Len(t, v.Removed, 1, "but the withdrawal stays on record")

	closed, err := CloseRollCall(w.sec, rc.ID)
	require.NoError(t, err)
	require.Equal(t, model.RollClosed, closed.Status)
	require.Zero(t, closed.Counts.Unmarked)
	_, err = MarkEntries(w.sec, rc.ID, []uint{w.mia.ID}, "present", "")
	require.ErrorContains(t, err, "closed")
	_, err = ReopenRollCall(w.sec, rc.ID, "")
	require.Error(t, err, "a reason is needed")
	_, err = ReopenRollCall(w.sec, rc.ID, "wrong person ticked")
	require.NoError(t, err)

	var after int64
	w.db.Model(&attModel.Attendance{}).Count(&after)
	require.Equal(t, before, after, "the operation's own check-in records were never touched")
	_, err = StartRollCall(w.gideon, RollIn{Kind: model.RollOperation, OperationID: w.op.ID})
	require.Error(t, err)
}

func entryOf(v RollCallView, userID uint) uint {
	for _, e := range v.Entries {
		if e.UserID == userID {
			return e.ID
		}
	}
	return 0
}

func TestRollCallForAMeetingIsNotAnOperationAndFeedsTheMeeting(t *testing.T) {
	w := newSecWorld(t)
	start := time.Now().In(WAT).AddDate(0, 0, 2).Format("2006-01-02") + " 10:00"
	mv, _, err := CreateMeeting(w.sec, MeetingIn{Title: "Weekly briefing", StartsAt: start, PeopleIDs: []uint{w.mia.ID, w.tom.ID}, Force: true})
	require.NoError(t, err)

	rc, err := StartRollCall(w.sec, RollIn{Kind: model.RollMeeting, MeetingID: mv.ID})
	require.NoError(t, err)
	require.Equal(t, "Weekly briefing", rc.Title)
	require.Zero(t, rc.OperationID, "a meeting is not an operation")
	require.Equal(t, 2, rc.Counts.Unmarked)

	_, err = MarkEntries(w.sec, rc.ID, []uint{w.mia.ID}, "present", "")
	require.NoError(t, err)
	_, err = MarkGuest(w.sec, rc.ID, "Pastor Dave", "present")
	require.NoError(t, err)
	_, err = MarkEntries(w.sec, rc.ID, []uint{w.admin.ID}, "present", "") // came without an invitation
	require.NoError(t, err)
	closed, err := CloseRollCall(w.sec, rc.ID)
	require.NoError(t, err)
	require.Equal(t, 3, closed.Counts.Present)
	require.Equal(t, 1, closed.Counts.Absent, "Tom did not come")

	var mps []model.MeetingPerson
	w.db.Where("meeting_id = ?", mv.ID).Find(&mps)
	present := map[uint]bool{}
	for _, p := range mps {
		present[p.UserID] = p.Present
	}
	require.True(t, present[w.mia.ID])
	require.False(t, present[w.tom.ID])
	require.True(t, present[w.admin.ID], "someone who came without being invited is added to the meeting")

	// other gatherings need a name, and are not operations either
	_, err = StartRollCall(w.sec, RollIn{Kind: model.RollOther})
	require.Error(t, err)
	other, err := StartRollCall(w.sec, RollIn{Kind: model.RollOther, Title: "Sunday service", PeopleIDs: []uint{w.mia.ID, w.tom.ID}})
	require.NoError(t, err)
	require.Equal(t, 2, other.Counts.Unmarked)

	// one person's record across everything
	rec, err := AttendanceOf(w.sec, w.mia.ID)
	require.NoError(t, err)
	require.Equal(t, 1, rec.Meetings.Present)
	require.NotEmpty(t, rec.Recent)
}

func TestAbsentFromMostMeetingsIsAPattern(t *testing.T) {
	w := newSecWorld(t)
	for i := 1; i <= 4; i++ {
		rc := model.RollCall{Kind: model.RollMeeting, Title: "Briefing", Day: time.Now().AddDate(0, 0, -i*7).In(WAT).Format("2006-01-02"), Status: model.RollClosed, TakenBy: w.sec.ID}
		require.NoError(t, w.db.Create(&rc).Error)
		st := model.AttAbsent
		if i == 4 {
			st = model.AttPresent
		}
		require.NoError(t, w.db.Create(&model.RollCallEntry{RollCallID: rc.ID, UserID: w.tom.ID, Status: st}).Error)
	}
	ps, err := Patterns(w.sec)
	require.NoError(t, err)
	all := ""
	for _, p := range ps {
		all += p.Text + "\n"
	}
	require.Contains(t, all, "tom T was absent from 3 of the last 4 meetings")
}
