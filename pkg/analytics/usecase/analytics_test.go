package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/analytics/model"
	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func anDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &userModel.Audit{},
		&opModel.OperationalZones{}, &opModel.Operations{}, &srModel.SpecialRoleAssignment{}, &attendanceModel.Attendance{}, &attendanceModel.CheckAttempt{},
		&rcModel.RoutineCheck{}, &incidentModel.IncidentLocation{}, &incidentModel.Incident{}))
	database.SetTestDB(db)
	return db
}

func anUser(t *testing.T, db *gorm.DB, first, last, username string, roles ...userModel.Role) userModel.Users {
	t.Helper()
	u := userModel.Users{Firstname: first, Lastname: last, UserName: username, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&u).Error)
	for _, role := range roles {
		r := userModel.Roles{}
		require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
		require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
		u.Roles = append(u.Roles, userModel.UserRoles{UserId: u.ID, RoleID: &r.ID, Role: &r})
	}
	return u
}

var incSeq int

func anIncident(t *testing.T, db *gorm.DB, op uint, sev, status string, ago time.Duration, acceptedAfter, resolvedAfter time.Duration, by uint) {
	t.Helper()
	incSeq++
	oid := op
	in := incidentModel.Incident{IncidentCode: "AN-" + string(rune('A'+incSeq%26)) + time.Now().Format("150405.000000000") + string(rune('a'+incSeq%26)),
		Title: "Gate " + sev, Type: "access", Severity: sev, Status: status, CreatorId: by, OperationId: &oid}
	require.NoError(t, db.Create(&in).Error)
	created := time.Now().Add(-ago)
	// "Today" starts at midnight Nigerian time. Shortly after midnight "three hours ago" is yesterday, so an incident that
	// is meant to be today's is kept inside today: the test no longer depends on the hour it is run.
	if floor := watToday().Add(time.Minute); created.Before(floor) {
		created = floor
	}
	upd := map[string]interface{}{"created_at": created}
	if acceptedAfter > 0 {
		upd["time_accepted"] = created.Add(acceptedAfter)
	}
	if resolvedAfter > 0 {
		upd["time_resolved"] = created.Add(resolvedAfter)
	}
	require.NoError(t, db.Model(&incidentModel.Incident{}).Where("id = ?", in.ID).Updates(upd).Error)
}

func watToday() time.Time {
	n := time.Now().In(timeutil.WAT)
	return time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, timeutil.WAT)
}

type anWorld struct {
	db               *gorm.DB
	admin, g         userModel.Users
	u1, u2, u3, u4   userModel.Users
	today, yesterday string
	opA, opB         opModel.Operations
}

func newAnWorld(t *testing.T) anWorld {
	t.Helper()
	db := anDB(t)
	w := anWorld{db: db}
	w.admin = anUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	w.g = anUser(t, db, "Gid", "Eon", "gid")
	w.u1 = anUser(t, db, "Una", "One", "u.one")
	w.u2 = anUser(t, db, "Uche", "Two", "u.two")
	w.u3 = anUser(t, db, "Uma", "Three", "u.three")
	w.u4 = anUser(t, db, "Udo", "Four", "u.four")
	today := watToday()
	w.today, w.yesterday = today.Format("2006-01-02"), today.AddDate(0, 0, -1).Format("2006-01-02")
	w.opA = opModel.Operations{Name: "Ops Alpha", Venue: "v", EventDate: w.today, StartTime: "08:00", EndTime: "23:59", CreatorId: w.admin.ID, Status: "active", GideonId: w.g.ID}
	w.opB = opModel.Operations{Name: "Ops Bravo", Venue: "v", EventDate: w.yesterday, StartTime: "08:00", EndTime: "18:00", CreatorId: w.admin.ID, Status: "completed"}
	require.NoError(t, db.Create(&w.opA).Error)
	require.NoError(t, db.Create(&w.opB).Error)
	for _, a := range []srModel.SpecialRoleAssignment{
		{UserID: w.u1.ID, OperationID: w.opA.ID, Role: "access_control", AssignedByID: w.admin.ID},
		{UserID: w.u2.ID, OperationID: w.opA.ID, Role: "access_control", AssignedByID: w.admin.ID},
		{UserID: w.u3.ID, OperationID: w.opA.ID, Role: "traffic_unit", AssignedByID: w.admin.ID},
		{UserID: w.u4.ID, OperationID: w.opA.ID, Role: "traffic_unit", AssignedByID: w.admin.ID},
		{UserID: w.u1.ID, OperationID: w.opB.ID, Role: "access_control", AssignedByID: w.admin.ID},
		{UserID: w.u3.ID, OperationID: w.opB.ID, Role: "traffic_unit", AssignedByID: w.admin.ID},
	} {
		require.NoError(t, db.Create(&a).Error)
	}
	at := func(u userModel.Users, op uint, day time.Time, h, m int) {
		when := time.Date(day.Year(), day.Month(), day.Day(), h, m, 0, 0, timeutil.WAT)
		require.NoError(t, db.Create(&attendanceModel.Attendance{UserId: u.ID, OperationId: op, Day: day.Format("2006-01-02"), CheckedInAt: when}).Error)
	}
	// today on Alpha: Una 08:05, Uche 09:00 (late), Uma 08:10, the Gideon 07:55; Udo never checks in
	at(w.u1, w.opA.ID, today, 8, 5)
	at(w.u2, w.opA.ID, today, 9, 0)
	at(w.u3, w.opA.ID, today, 8, 10)
	at(w.g, w.opA.ID, today, 7, 55)
	// yesterday on Bravo: both present
	at(w.u1, w.opB.ID, today.AddDate(0, 0, -1), 8, 0)
	at(w.u3, w.opB.ID, today.AddDate(0, 0, -1), 8, 5)
	// routine checks today: Una ok, Uma an issue
	require.NoError(t, db.Create(&rcModel.RoutineCheck{UserId: w.u1.ID, OperationId: w.opA.ID, Day: w.today, Status: "ok", Notes: "fine"}).Error)
	require.NoError(t, db.Create(&rcModel.RoutineCheck{UserId: w.u3.ID, OperationId: w.opA.ID, Day: w.today, Status: "issue", Notes: "gate"}).Error)
	// incidents today
	anIncident(t, db, w.opA.ID, "critical", "Open", time.Hour, 0, 0, w.u1.ID)
	anIncident(t, db, w.opA.ID, "high", "Resolved", 3*time.Hour, 10*time.Minute, time.Hour, w.u1.ID)
	anIncident(t, db, w.opA.ID, "low", "Closed", 2*time.Hour, 4*time.Minute, 30*time.Minute, w.u3.ID)
	return w
}

func kpiByID(o model.Overview, id string) model.KPI {
	for _, k := range o.KPIs {
		if k.ID == id {
			return k
		}
	}
	return model.KPI{}
}

func TestOnlyAdminMaySeeAnalytics(t *testing.T) {
	w := newAnWorld(t)
	_, err := Overview(w.u1, model.Request{Period: "today"})
	require.Error(t, err)
	_, err = Overview(w.admin, model.Request{Period: "today"})
	require.NoError(t, err)
}

func TestTodayNumbersAreComputedFromRealCheckIns(t *testing.T) {
	w := newAnWorld(t)
	o, err := Overview(w.admin, model.Request{Period: "today"})
	require.NoError(t, err)
	require.True(t, o.HasData)
	require.Equal(t, 1, o.Range.Days)
	require.True(t, o.Range.IncludesToday)

	att := kpiByID(o, "attendance")
	require.True(t, att.HasValue)
	require.InDelta(t, 80.0, att.Value, 0.001, "4 of 5 expected (4 rostered + the Gideon) checked in")
	require.Equal(t, "4 of 5 checked in", att.Detail)
	require.InDelta(t, 1.0, kpiByID(o, "missed").Value, 0.001)
	require.InDelta(t, 1.0, kpiByID(o, "late").Value, 0.001, "only Uche checked in after 08:15")
	require.InDelta(t, 40.0, kpiByID(o, "routine").Value, 0.001, "2 of 5 sent")
	require.InDelta(t, 1.0, kpiByID(o, "operations").Value, 0.001)
	require.InDelta(t, 4.0, kpiByID(o, "onduty").Value, 0.001)
	require.Equal(t, 4, o.OnDutyNow)

	// yesterday is the comparison: Bravo had 2 of 2
	require.True(t, att.HasPrev)
	require.InDelta(t, 100.0, att.Prev, 0.001)

	// teams, worst first, with who is missing
	require.Len(t, o.Teams, 3)
	require.Equal(t, "traffic_unit", o.Teams[0].Role)
	require.InDelta(t, 50.0, o.Teams[0].Rate, 0.001)
	require.Len(t, o.Teams[0].Missing, 1)
	require.Equal(t, "Udo Four", o.Teams[0].Missing[0].Name)
	require.Equal(t, "Ops Alpha", o.Teams[0].Missing[0].Operation)

	// the hour of day (Nigerian time): Una and Uma at 8, Uche at 9, the Gideon at 7
	require.Equal(t, 2, o.Hourly[8])
	require.Equal(t, 1, o.Hourly[9])
	require.Equal(t, 1, o.Hourly[7])

	// the operation row
	require.Len(t, o.Operations, 1)
	op := o.Operations[0]
	require.Equal(t, "Ops Alpha", op.Name)
	require.Equal(t, "Gid Eon", op.Gideon)
	require.Equal(t, 5, op.Rostered)
	require.Equal(t, 4, op.Present)
	require.Equal(t, 3, op.Incidents)
	require.Equal(t, 1, op.OpenIncidents)
	require.True(t, op.HasRoutineRate)

	// routine checks
	require.Equal(t, 2, o.Routine.Sent)
	require.Equal(t, 1, o.Routine.Issues)
	require.GreaterOrEqual(t, len(o.Routine.Missing), 3)
}

func TestIncidentFiguresAndInsights(t *testing.T) {
	w := newAnWorld(t)
	o, err := Overview(w.admin, model.Request{Period: "today"})
	require.NoError(t, err)
	in := o.Incidents
	require.Equal(t, 3, in.Total)
	require.Equal(t, 1, in.Open)
	require.Equal(t, 2, in.Serious)
	require.True(t, in.HasResponse)
	require.InDelta(t, 7.0, in.AvgResponseMin, 0.01, "10 and 4 minutes")
	require.Equal(t, 1, in.ResponseBuckets[0].Count)
	require.Equal(t, 1, in.ResponseBuckets[1].Count)
	require.Len(t, in.OpenList, 1)
	require.Equal(t, "critical", in.OpenList[0].Severity)
	// the open critical incident is an hour old, unless the test runs shortly after midnight and it was kept inside today
	wantMinutes := int(time.Since(watToday().Add(time.Minute)).Minutes())
	if wantMinutes > 59 {
		wantMinutes = 59
	}
	require.GreaterOrEqual(t, in.OpenList[0].MinutesOpen, wantMinutes)
	require.Equal(t, "critical", in.BySeverity[0].Label)

	var texts []string
	for _, i := range o.Insights {
		texts = append(texts, i.Text)
	}
	all := strings.Join(texts, "\n")
	require.Contains(t, all, "Attendance is 80%")
	require.Contains(t, all, "serious incident(s) are still open")
	require.NotContains(t, all, "lowest attendance", "a team of 2 is too small to single out")
	// today's incidents show up on today's chart point
	require.Equal(t, 3, o.Daily[0].Incidents)
	require.Equal(t, 2, o.Daily[0].Serious)
}

func TestFiltersNarrowTheNumbers(t *testing.T) {
	w := newAnWorld(t)
	o, err := Overview(w.admin, model.Request{Period: "today", Role: "traffic_unit"})
	require.NoError(t, err)
	require.InDelta(t, 50.0, kpiByID(o, "attendance").Value, 0.001, "Uma in, Udo out")
	require.Equal(t, "traffic_unit", o.Filters.Role)

	o, err = Overview(w.admin, model.Request{Period: "7d", OperationID: w.opB.ID})
	require.NoError(t, err)
	require.Len(t, o.Operations, 1)
	require.Equal(t, "Ops Bravo", o.Operations[0].Name)
	require.InDelta(t, 100.0, kpiByID(o, "attendance").Value, 0.001)
	require.Equal(t, 0, o.Incidents.Total, "Bravo had no incidents")

	_, err = Overview(w.admin, model.Request{Period: "today", Role: "not_a_team"})
	require.Error(t, err)
}

func TestRangesYesterdaySevenDaysAndCustom(t *testing.T) {
	w := newAnWorld(t)
	o, err := Overview(w.admin, model.Request{Period: "yesterday"})
	require.NoError(t, err)
	require.False(t, o.Range.IncludesToday)
	require.Equal(t, w.yesterday, o.Range.From)
	require.Len(t, o.Operations, 1)
	require.Equal(t, "Ops Bravo", o.Operations[0].Name)
	require.Empty(t, kpiByIDOrNil(o, "onduty"), "'on duty now' only exists when the range includes today")

	o, err = Overview(w.admin, model.Request{Period: "7d"})
	require.NoError(t, err)
	require.Equal(t, 7, o.Range.Days)
	require.Len(t, o.Daily, 7)
	require.Len(t, o.Operations, 2)
	// person-days over the week: Alpha 5, Bravo 2 expected; 4 + 2 present
	require.InDelta(t, 6.0/7.0*100, kpiByID(o, "attendance").Value, 0.01)

	o, err = Overview(w.admin, model.Request{Period: "custom", From: w.yesterday, To: w.today})
	require.NoError(t, err)
	require.Equal(t, 2, o.Range.Days)
	require.Contains(t, o.Range.Label, " to ")

	_, err = Overview(w.admin, model.Request{Period: "custom", From: "nonsense", To: w.today})
	require.Error(t, err)
	_, err = Overview(w.admin, model.Request{Period: "custom", From: w.today, To: w.yesterday})
	require.Error(t, err)
	tomorrow := watToday().AddDate(0, 0, 2).Format("2006-01-02")
	_, err = Overview(w.admin, model.Request{Period: "custom", From: tomorrow, To: tomorrow})
	require.Error(t, err)
	long := watToday().AddDate(0, 0, -200).Format("2006-01-02")
	_, err = Overview(w.admin, model.Request{Period: "custom", From: long, To: w.today})
	require.Error(t, err)
}

func kpiByIDOrNil(o model.Overview, id string) []model.KPI {
	for _, k := range o.KPIs {
		if k.ID == id {
			return []model.KPI{k}
		}
	}
	return nil
}

func TestAnEmptySystemSaysSoInsteadOfZeros(t *testing.T) {
	db := anDB(t)
	admin := anUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	o, err := Overview(admin, model.Request{Period: "today"})
	require.NoError(t, err)
	require.False(t, o.HasData)
	require.False(t, kpiByID(o, "attendance").HasValue, "no roster: a dash, not 0%")
	require.Len(t, o.Insights, 1)
	require.Contains(t, o.Insights[0].Text, "nothing to measure")
	require.NotNil(t, o.Teams)
	require.NotNil(t, o.Operations)
	require.NotNil(t, o.Incidents.OpenList)
}

func TestScheduledAndCancelledOperationsDoNotCount(t *testing.T) {
	w := newAnWorld(t)
	later := opModel.Operations{Name: "Ops Later", Venue: "v", EventDate: w.today, StartTime: "20:00", CreatorId: w.admin.ID, Status: "scheduled"}
	gone := opModel.Operations{Name: "Ops Gone", Venue: "v", EventDate: w.today, CreatorId: w.admin.ID, Status: "cancelled"}
	require.NoError(t, w.db.Create(&later).Error)
	require.NoError(t, w.db.Create(&gone).Error)
	for _, op := range []opModel.Operations{later, gone} {
		require.NoError(t, w.db.Create(&srModel.SpecialRoleAssignment{UserID: w.u4.ID, OperationID: op.ID, Role: "traffic_unit", AssignedByID: w.admin.ID}).Error)
	}
	o, err := Overview(w.admin, model.Request{Period: "today"})
	require.NoError(t, err)
	require.Len(t, o.Operations, 1)
	require.InDelta(t, 80.0, kpiByID(o, "attendance").Value, 0.001)
}

func TestRefusedAttemptsAreListed(t *testing.T) {
	w := newAnWorld(t)
	d := 340.0
	for i := 0; i < 3; i++ {
		require.NoError(t, w.db.Create(&attendanceModel.CheckAttempt{UserId: w.u1.ID, OperationId: w.opA.ID, Kind: "in", Reason: "outside_venue", Message: "far", DistanceM: &d}).Error)
	}
	require.NoError(t, w.db.Create(&attendanceModel.CheckAttempt{UserId: w.u2.ID, OperationId: w.opA.ID, Kind: "in", Reason: "weak_signal", Message: "weak"}).Error)
	// a row from the one-device rule is listed too (and a retired fingerprint row is not)
	require.NoError(t, w.db.Create(&attendanceModel.CheckAttempt{UserId: w.u2.ID, OperationId: w.opA.ID, Kind: "in", Reason: "not_verified", Message: "old"}).Error)
	require.NoError(t, w.db.Create(&attendanceModel.CheckAttempt{UserId: w.u2.ID, OperationId: w.opA.ID, Kind: "in", Reason: "wrong_phone", Message: "other phone"}).Error)
	o, err := Overview(w.admin, model.Request{Period: "today"})
	require.NoError(t, err)
	require.Equal(t, 5, o.Refused.Total)
	require.Equal(t, 2, o.Refused.People)
	require.Len(t, o.Refused.List, 5)
	// the Reset phone button shows only while the refused-against phone is still registered
	canReset := func() bool {
		o2, e := Overview(w.admin, model.Request{Period: "today"})
		require.NoError(t, e)
		for _, r := range o2.Refused.List {
			if r.Reason == "not their registered phone" {
				return r.CanReset
			}
		}
		return false
	}
	require.False(t, canReset(), "no phone registered, nothing to reset")
	require.NoError(t, w.db.AutoMigrate(&attendanceModel.UserDevice{}))
	require.NoError(t, w.db.Exec("INSERT INTO user_devices (user_id, device_id, registered_at) VALUES (?, 'abc', ?)", w.u2.ID, time.Now().Add(-time.Hour)).Error)
	require.True(t, canReset())
	require.NoError(t, w.db.Exec("DELETE FROM user_devices WHERE user_id = ?", w.u2.ID).Error)
	require.False(t, canReset(), "after the Admin resets, the button goes away")
	said := false
	for _, i := range o.Insights {
		if strings.Contains(i.Text, "were turned away") {
			said = true
			require.Contains(t, i.Text, "outside the venue, with a weak GPS signal, a fake location or not on their registered phone")
			require.NotContains(t, i.Text, "not verified")
		}
	}
	require.True(t, said)
	found := false
	for _, i := range o.Insights {
		if i.Level == "bad" && strings.Contains(i.Text, "turned away 3 times") {
			found = true
		}
	}
	require.True(t, found)
}

func TestACheckInMadeEarlierCountsOnLaterDaysOfTheOperation(t *testing.T) {
	w := newAnWorld(t)
	// Ops Alpha becomes a three-day operation (two days ago to tomorrow); Una checked in on its first day and
	// has not checked out. Her one check-in must count her present today too, and not as late or in today's hours.
	start := watToday().AddDate(0, 0, -2)
	require.NoError(t, w.db.Model(&w.opA).Updates(map[string]interface{}{"event_date": start.Format("2006-01-02"), "end_date": watToday().AddDate(0, 0, 1).Format("2006-01-02")}).Error)
	require.NoError(t, w.db.Where("user_id = ? AND operation_id = ?", w.u1.ID, w.opA.ID).Delete(&attendanceModel.Attendance{}).Error)
	in := time.Date(start.Year(), start.Month(), start.Day(), 8, 0, 0, 0, timeutil.WAT)
	require.NoError(t, w.db.Create(&attendanceModel.Attendance{UserId: w.u1.ID, OperationId: w.opA.ID, Day: start.Format("2006-01-02"), CheckedInAt: in}).Error)

	o, err := Overview(w.admin, model.Request{Period: "today"})
	require.NoError(t, err)
	require.Equal(t, "4 of 5 checked in", kpiByID(o, "attendance").Detail, "Una is still present on day 3")
	require.Equal(t, 1, o.Hourly[8], "her check-in hour is counted on the day she checked in, not again today")
}
