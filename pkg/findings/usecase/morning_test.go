package usecase

import (
	"encoding/json"
	"strings"
	"sync"
	"testing"
	"time"

	attModel "github.com/ksf-service/pkg/attendance/model"
	"github.com/ksf-service/pkg/findings/model"
	incModel "github.com/ksf-service/pkg/incident/model"
	invModel "github.com/ksf-service/pkg/inventory/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// 07:30 in Nigeria on 13 October 2026.
func morningNow() time.Time { return time.Date(2026, 10, 13, 6, 30, 0, 0, time.UTC) }

func morningCount(db *gorm.DB) int64 {
	var n int64
	db.Model(&notificationsModel.Notification{}).Where("type = ?", string(NotifMorningSummary)).Count(&n)
	return n
}

func TestMorningOnAnEmptyDatabaseSaysNothingNeedsYou(t *testing.T) {
	_, admin, _ := baseTest(t)
	s, err := Morning(admin)
	require.NoError(t, err)
	require.Equal(t, 0, s.Problems.Total)
	require.Empty(t, s.StartingToday)
	require.NotNil(t, s.StartingToday)
	require.NotNil(t, s.Problems.Top)
	require.NotNil(t, s.Overdue.Lines)
	require.Contains(t, s.Lines, "Nothing needs you today.")
	require.True(t, strings.HasPrefix(s.Lines[0], "Good "))
	require.LessOrEqual(t, len(s.Lines), 10)
	require.GreaterOrEqual(t, len(s.Lines), 2)
	require.Len(t, s.Date, 10)
	// it is JSON the screens can use
	raw, err := json.Marshal(s)
	require.NoError(t, err)
	var m map[string]interface{}
	require.NoError(t, json.Unmarshal(raw, &m))
	for _, k := range []string{"date", "greeting_time_of_day", "problems", "starting_today", "overdue", "yesterday", "lines"} {
		require.Contains(t, m, k)
	}
	require.Equal(t, []interface{}{}, m["starting_today"])
	require.Equal(t, []interface{}{}, m["problems"].(map[string]interface{})["top"])
	for _, k := range []string{"equipment_holders", "routine_unanswered", "lines"} {
		require.Contains(t, m["overdue"], k)
	}
	for _, k := range []string{"incidents", "critical_incidents", "check_ins", "refused_check_ins"} {
		require.Contains(t, m["yesterday"], k)
	}
}

func TestMorningListsARealisticWorld(t *testing.T) {
	db, admin, _ := baseTest(t)
	now := morningNow()
	gid := fuser(t, db, "Gabriel", "Gideon")

	// today: one operation with nobody in command and nobody rostered; one already running with a Gideon and a roster
	fop(t, db, "Dawn March", "scheduled", now.Add(2*time.Hour+30*time.Minute), 0) // 10:00 WAT
	running := fop(t, db, "Long Parade", "active", now.Add(-30*time.Hour), gid.ID)
	require.NoError(t, db.Create(&srModel.SpecialRoleAssignment{Role: "access_control", UserID: admin.ID, OperationID: running.ID, AssignedByID: admin.ID}).Error)
	// an operation on another day is not listed
	fop(t, db, "Next Week", "scheduled", now.Add(7*24*time.Hour), 0)

	// overdue things (the Secretariat rows below must NOT show: the Admin only receives from the Secretariat)
	require.NoError(t, db.Create(&secModel.Action{Text: "Send the permit", Status: secModel.ActionOpen, OwnerID: admin.ID, DueDate: "2026-10-10", CreatedBy: admin.ID, CreatedAt: now.Add(-100 * time.Hour)}).Error)
	require.NoError(t, db.Create(&secModel.Action{Text: "Not yet due", Status: secModel.ActionOpen, OwnerID: admin.ID, DueDate: "2026-10-20", CreatedBy: admin.ID, CreatedAt: now.Add(-1 * time.Hour)}).Error)
	require.NoError(t, db.Create(&secModel.RegisterEntry{Direction: secModel.DirIn, RefCode: "IN/9", Party: "Ministry", Subject: "Permit", Status: secModel.RegWith,
		WithUserID: admin.ID, ReplyDue: "2026-10-11", CreatedBy: admin.ID, CreatedAt: now.Add(-100 * time.Hour)}).Error)
	require.NoError(t, db.Create(&secModel.RegisterEntry{Direction: secModel.DirIn, RefCode: "IN/10", Party: "Ministry", Subject: "Old", Status: secModel.RegAnswered,
		WithUserID: admin.ID, ReplyDue: "2026-10-01", CreatedBy: admin.ID, CreatedAt: now.Add(-300 * time.Hour)}).Error)
	holder := fuser(t, db, "Hank", "Holder")
	item := invModel.Item{Name: "Radio", Code: "RAD-1"}
	require.NoError(t, db.Create(&item).Error)
	due := now.Add(-48 * time.Hour)
	require.NoError(t, db.Create(&invModel.Move{ItemID: item.ID, Kind: invModel.MoveIssue, Quantity: 2, StoreDelta: -2, HolderDelta: 2,
		HolderType: invModel.HolderUser, HolderID: holder.ID, ActorID: admin.ID, DueAt: &due}).Error)

	// an unassigned critical incident, two hours old
	require.NoError(t, db.Create(&incModel.Incident{IncidentCode: "INC-7", Title: "Fight at gate", Type: "fight", Severity: "critical", Status: "Open",
		CreatorId: 1, CreatedAt: now.Add(-2 * time.Hour)}).Error)
	// and yesterday (Nigerian day 12 October): an incident, a check-in, a refused attempt
	yest := time.Date(2026, 10, 12, 11, 0, 0, 0, time.UTC)
	require.NoError(t, db.Create(&incModel.Incident{IncidentCode: "INC-6", Title: "Theft", Type: "theft", Severity: "critical", Status: "Resolved", CreatorId: 1, CreatedAt: yest}).Error)
	require.NoError(t, db.Create(&attModel.Attendance{UserId: admin.ID, OperationId: running.ID, Day: "2026-10-12", CheckedInAt: yest}).Error)
	require.NoError(t, db.Create(&attModel.CheckAttempt{UserId: holder.ID, OperationId: running.ID, Kind: "in", Reason: attModel.ReasonOutside, CreatedAt: yest}).Error)

	runAllAt(db, Detectors(), now)
	before := notifCount(db)
	s, err := Morning(admin) // uses the real clock; build with the fixed one for exact checks
	require.NoError(t, err)
	require.NotEmpty(t, s.Date)
	s, err = buildMorning(db, now)
	require.NoError(t, err)
	require.Equal(t, before, notifCount(db), "building the summary sends nothing")

	require.Equal(t, "2026-10-13", s.Date)
	require.Equal(t, "morning", s.GreetingTime)

	require.Len(t, s.StartingToday, 2)
	// ordered by start time: the running one started earlier in the day than 10:00
	byName := map[string]MorningOp{}
	for _, o := range s.StartingToday {
		byName[o.Name] = o
	}
	dawn := byName["Dawn March"]
	require.Equal(t, "no Gideon yet and nobody on the roster yet", dawn.Needs)
	require.Equal(t, "", dawn.Gideon)
	require.Equal(t, 0, dawn.RosterCount)
	require.Equal(t, "10:00", dawn.StartTime)
	require.Equal(t, "scheduled", dawn.Status)
	lp := byName["Long Parade"]
	require.Equal(t, "Gabriel Gideon", lp.Gideon)
	require.Equal(t, 1, lp.RosterCount)
	require.Equal(t, "", lp.Needs)

	require.Equal(t, 1, s.Overdue.EquipmentHolders)
	require.Equal(t, 0, s.Overdue.RoutineUnanswered)
	require.Len(t, s.Overdue.Lines, 1, "overdue Secretariat actions and letters are not shown to the Admin")

	require.Greater(t, s.Problems.Total, 0)
	require.Greater(t, s.Problems.Critical, 0)
	require.LessOrEqual(t, len(s.Problems.Top), 3)
	require.NotEmpty(t, s.Problems.Top[0].ScoreReason)
	require.Equal(t, "critical", s.Problems.Top[0].Severity)

	require.Equal(t, MorningYesterday{Incidents: 1, CriticalIncidents: 1, CheckIns: 1, RefusedCheckIns: 1}, s.Yesterday)

	all := strings.Join(s.Lines, "\n")
	require.True(t, strings.HasPrefix(s.Lines[0], "Good morning"))
	require.Contains(t, all, "Dawn March at 10:00")
	require.Contains(t, all, "Dawn March has no Gideon yet and nobody on the roster yet.")
	require.Contains(t, all, "equipment that should already be back")
	require.NotContains(t, all, "action is past its due date")
	require.NotContains(t, all, "action")
	require.NotContains(t, all, "letter")
	require.Contains(t, all, "Yesterday: 1 incident (1 critical), 1 check-in, 1 refused check-in.")
	require.NotContains(t, all, "Nothing needs you today.", "things do need the Admin")
	require.LessOrEqual(t, len(s.Lines), 10)
}

func TestMorningWithMissingTablesGivesZerosNotErrors(t *testing.T) {
	db, _, _ := baseTest(t)
	require.NoError(t, db.Migrator().DropTable(&secModel.Action{}, &secModel.RegisterEntry{}, &invModel.Move{}, &incModel.Incident{}, &attModel.Attendance{}, &attModel.CheckAttempt{}, &srModel.SpecialRoleAssignment{}))
	s, err := buildMorning(db, morningNow())
	require.NoError(t, err)
	require.Contains(t, s.Lines, "Nothing needs you today.")
	require.Equal(t, MorningYesterday{}, s.Yesterday)
}

func TestMorningCountsRoutineUnansweredWithTheConfiguredHours(t *testing.T) {
	db, admin, now := baseTest(t)
	rop := fop(t, db, "Day Shift", "active", now.Add(-10*time.Hour), 9)
	rq := rcModel.Request{RequesterId: admin.ID, OperationId: rop.ID, Scope: "all", CreatedAt: now.Add(-7 * time.Hour)}
	require.NoError(t, db.Create(&rq).Error)
	require.NoError(t, db.Create(&rcModel.RequestTarget{RequestId: rq.ID, UserId: 11}).Error)
	s, err := buildMorning(db, now)
	require.NoError(t, err)
	require.Equal(t, 1, s.Overdue.RoutineUnanswered)
	params(t, admin, KindRoutineUnanswered, map[string]float64{"hours": 12})
	s, err = buildMorning(db, now)
	require.NoError(t, err)
	require.Equal(t, 0, s.Overdue.RoutineUnanswered)
}

func twoAdmins(t *testing.T, db *gorm.DB) (userModel.Users, userModel.Users) {
	a := fuser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	b := fuser(t, db, "Bola", "Admin", userModel.ROLE_ADMIN)
	// neither a non-Admin nor a suspended Admin gets it
	fuser(t, db, "Dan", "Member", userModel.ROLE_ACCESS_CONTROL)
	s := fuser(t, db, "Sam", "Suspended", userModel.ROLE_ADMIN)
	require.NoError(t, db.Model(&userModel.Users{}).Where("id = ?", s.ID).Update("status", "inactive").Error)
	return a, b
}

func TestDigestSendsOncePerDayPerAdmin(t *testing.T) {
	db := fdb(t)
	twoAdmins(t, db)
	now := morningNow()
	sent, err := RunMorningDigest(db, now)
	require.NoError(t, err)
	require.Equal(t, 2, sent)
	require.EqualValues(t, 2, morningCount(db))

	var n notificationsModel.Notification
	require.NoError(t, db.Where("type = ?", string(NotifMorningSummary)).First(&n).Error)
	require.Equal(t, "morning_summary", n.ReferenceType)
	require.Nil(t, n.ReferenceId)
	require.True(t, strings.HasPrefix(n.Title, "Good morning: "), n.Title)
	require.Contains(t, n.Title, "nothing needs you today")
	require.LessOrEqual(t, len([]rune(n.Body)), 500)
	require.Contains(t, n.Body, "Nothing needs you today.")

	// the same day again, later in the day, or after a "restart": nothing more
	for _, later := range []time.Duration{time.Minute, 5 * time.Hour, 12 * time.Hour} {
		sent, err = RunMorningDigest(db, now.Add(later))
		require.NoError(t, err)
		require.Equal(t, 0, sent)
	}
	require.EqualValues(t, 2, morningCount(db))

	// the next day it goes out again
	sent, err = RunMorningDigest(db, now.Add(24*time.Hour))
	require.NoError(t, err)
	require.Equal(t, 2, sent)
	require.EqualValues(t, 4, morningCount(db))
}

func TestDigestWaitsForTheHour(t *testing.T) {
	db := fdb(t)
	twoAdmins(t, db)
	early := time.Date(2026, 10, 13, 5, 59, 0, 0, time.UTC) // 06:59 in Nigeria
	sent, err := RunMorningDigest(db, early)
	require.NoError(t, err)
	require.Equal(t, 0, sent)
	var rows int64
	db.Model(&model.FindingDigestLog{}).Count(&rows)
	require.EqualValues(t, 0, rows, "too early leaves no mark, so the real run still happens")
	sent, err = RunMorningDigest(db, early.Add(2*time.Minute)) // 07:01
	require.NoError(t, err)
	require.Equal(t, 2, sent)
}

func TestDigestHonoursTheChosenHourAndTheSwitch(t *testing.T) {
	db := fdb(t)
	a, _ := twoAdmins(t, db)
	_, err := SetDigest(a, nil, intp(9))
	require.NoError(t, err)
	sent, err := RunMorningDigest(db, morningNow()) // 07:30
	require.NoError(t, err)
	require.Equal(t, 0, sent)
	sent, err = RunMorningDigest(db, morningNow().Add(90*time.Minute)) // 09:00
	require.NoError(t, err)
	require.Equal(t, 2, sent)

	// switched off: nothing, on any day
	_, err = SetDigest(a, boolp(false), nil)
	require.NoError(t, err)
	sent, err = RunMorningDigest(db, morningNow().Add(48*time.Hour))
	require.NoError(t, err)
	require.Equal(t, 0, sent)
	d, err := GetDigest(a)
	require.NoError(t, err)
	require.False(t, d.Enabled)
	require.Equal(t, 9, d.Hour)
	// and on again
	_, err = SetDigest(a, boolp(true), nil)
	require.NoError(t, err)
	sent, err = RunMorningDigest(db, morningNow().Add(48*time.Hour+2*time.Hour))
	require.NoError(t, err)
	require.Equal(t, 2, sent)
}

func intp(n int) *int { return &n }

func TestDigestSettingsValidationAndState(t *testing.T) {
	db := fdb(t)
	a, _ := twoAdmins(t, db)
	d, err := GetDigest(a)
	require.NoError(t, err)
	require.Equal(t, DigestState{Enabled: true, Hour: 7, SentToday: false}, d)
	for _, bad := range []int{3, 13, 0, -1, 24} {
		_, err = SetDigest(a, nil, intp(bad))
		require.ErrorContains(t, err, "must be between 4 and 12", "hour %d", bad)
	}
	_, err = SetDigest(a, nil, nil)
	require.ErrorContains(t, err, "Nothing to change")
	for _, ok := range []int{4, 12} {
		d, err = SetDigest(a, nil, intp(ok))
		require.NoError(t, err)
		require.Equal(t, ok, d.Hour)
	}
	_, err = SetDigest(a, nil, intp(7))
	require.NoError(t, err)
	_, err = RunMorningDigest(db, time.Now().Add(0))
	require.NoError(t, err)
	// "sent today" is judged on today's Nigerian date
	day := time.Now().In(WAT).Format("2006-01-02")
	if time.Now().In(WAT).Hour() >= 7 {
		d, _ = GetDigest(a)
		require.True(t, d.SentToday, day)
	}
}

func TestDigestSixAtOnceSendOnce(t *testing.T) {
	db := fdb(t)
	twoAdmins(t, db)
	now := morningNow()
	var wg sync.WaitGroup
	var mu sync.Mutex
	total := 0
	for i := 0; i < 6; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			n, err := RunMorningDigest(db, now)
			mu.Lock()
			defer mu.Unlock()
			if err == nil {
				total += n
			}
		}()
	}
	wg.Wait()
	require.Equal(t, 2, total, "one run sent to the two Admins, the other five did nothing")
	require.EqualValues(t, 2, morningCount(db))
	var rows int64
	db.Model(&model.FindingDigestLog{}).Count(&rows)
	require.EqualValues(t, 1, rows)
}

func TestDigestWithNoAdminLeavesNoMark(t *testing.T) {
	db := fdb(t)
	sent, err := RunMorningDigest(db, morningNow())
	require.NoError(t, err)
	require.Equal(t, 0, sent)
	var rows int64
	db.Model(&model.FindingDigestLog{}).Count(&rows)
	require.EqualValues(t, 0, rows, "nobody was told, so a later run (after an Admin exists) may still send")
}

func TestDigestCarriesTheRealPicture(t *testing.T) {
	db, admin, _ := baseTest(t)
	now := morningNow()
	fop(t, db, "Dawn March", "scheduled", now.Add(2*time.Hour), 0)
	sent, err := RunMorningDigest(db, now)
	require.NoError(t, err)
	require.Equal(t, 1, sent)
	var n notificationsModel.Notification
	require.NoError(t, db.Where("type = ? AND user_id = ?", string(NotifMorningSummary), admin.ID).First(&n).Error)
	require.Contains(t, n.Title, "operation needs attention")
	require.Contains(t, n.Body, "Dawn March has no Gideon yet")
	require.NotContains(t, n.Body, "Nothing needs you today.")
}
