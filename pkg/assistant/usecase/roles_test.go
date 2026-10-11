package usecase

import (
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

type roleWorld struct {
	db                          *gorm.DB
	admin, gideon, lead, member userModel.Users
	other                       userModel.Users // another team, same operation
	op                          opModel.Operations
}

func newRoleWorld(t *testing.T) roleWorld {
	db := asstDB(t)
	w := roleWorld{db: db}
	w.admin = asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	w.gideon = asstUser(t, db, "Gid", "Eon", "gid", userModel.ROLE_GIDEON)
	w.lead = asstUser(t, db, "Leo", "Lead", "leo", userModel.ROLE_ACCESS_CONTROL)
	w.member = asstUser(t, db, "Mia", "Member", "mia", userModel.ROLE_ACCESS_CONTROL)
	w.other = asstUser(t, db, "Tom", "Traffic", "tom", userModel.ROLE_TRAFFIC_UNIT)
	lat, lng, rad := 6.5, 3.3, uint(120)
	today := time.Now().In(timeutil.WAT).Format("2006-01-02")
	w.op = opModel.Operations{Name: "Ops Alpha", Venue: "Grand Hall", EventDate: today, StartTime: "08:00", EndTime: "23:59",
		CreatorId: w.admin.ID, Status: "active", GideonId: w.gideon.ID, VenueLatitude: &lat, VenueLongitude: &lng, VenueRadiusM: &rad}
	require.NoError(t, db.Create(&w.op).Error)
	for _, a := range []srModel.SpecialRoleAssignment{
		{UserID: w.lead.ID, OperationID: w.op.ID, Role: "access_control", AssignedByID: w.admin.ID, IsLead: true},
		{UserID: w.member.ID, OperationID: w.op.ID, Role: "access_control", AssignedByID: w.admin.ID},
		{UserID: w.other.ID, OperationID: w.op.ID, Role: "traffic_unit", AssignedByID: w.admin.ID},
	} {
		require.NoError(t, db.Create(&a).Error)
	}
	return w
}

func ask(t *testing.T, who userModel.Users, text string) model.Response {
	t.Helper()
	r, err := Message(who, model.Request{Answer: text})
	require.NoError(t, err)
	return r
}

func TestEachRoleOnlySeesItsOwnThings(t *testing.T) {
	w := newRoleWorld(t)
	has := func(r model.Response, flow string) bool {
		for _, o := range r.Menu {
			if o.Flow == flow {
				return true
			}
		}
		return false
	}
	mem := ask(t, w.member, "")
	require.True(t, has(mem, "my-day"))
	require.True(t, has(mem, "my-hours"))
	require.False(t, has(mem, "team-checkins"), "a plain member does not see the team list")
	require.False(t, has(mem, "create-operation"))

	// team lead and Gideon see the team's check-ins
	require.True(t, has(ask(t, w.lead, ""), "team-checkins"))
	require.True(t, has(ask(t, w.gideon, ""), "team-checkins"))

	// Admin keeps the Admin menu and does not get the personal ones
	adm := ask(t, w.admin, "")
	require.True(t, has(adm, "create-operation"))
	require.False(t, has(adm, "my-day"))
}

func TestMyDayHoursVenueAndTeam(t *testing.T) {
	w := newRoleWorld(t)
	day := ask(t, w.member, "what is my day")
	require.Contains(t, said(day), "Ops Alpha")

	// hours
	in := time.Now().Add(-5 * time.Hour)
	out := time.Now().Add(-1 * time.Hour)
	require.NoError(t, w.db.Create(&attendanceModel.Attendance{UserId: w.member.ID, OperationId: w.op.ID, Day: attendanceModel.DayKey(in),
		CheckedInAt: in, CheckedOutAt: &out, HoursWorked: 4}).Error)
	require.Contains(t, said(ask(t, w.member, "my hours")), "4.0 h")

	venue := said(ask(t, w.member, "where is the venue"))
	require.Contains(t, venue, "Grand Hall")
	require.Contains(t, venue, "120 m")

	team := said(ask(t, w.member, "who is my team lead"))
	require.Contains(t, team, "Leo Lead")
	require.Contains(t, team, "Gid Eon")
	require.Contains(t, said(ask(t, w.lead, "my team")), "You are the team lead")
	require.Contains(t, said(ask(t, w.gideon, "my team")), "you are the Gideon")
}

func TestTeamCheckInsAreScopedLikeTheApp(t *testing.T) {
	w := newRoleWorld(t)
	now := time.Now()
	for _, u := range []userModel.Users{w.member, w.other} {
		require.NoError(t, w.db.Create(&attendanceModel.Attendance{UserId: u.ID, OperationId: w.op.ID, Day: attendanceModel.DayKey(now), CheckedInAt: now}).Error)
	}
	g := said(ask(t, w.gideon, "who has checked in"))
	require.Contains(t, g, "Mia")
	require.Contains(t, g, "Tom")
	l := said(ask(t, w.lead, "who has checked in"))
	require.Contains(t, l, "Mia")
	require.NotContains(t, l, "Tom", "a team lead sees only their own team")
	// a plain member asking for it is told it is not for their role
	require.Contains(t, said(ask(t, w.member, "who has checked in")), "cannot do that one for your role")
}

func TestWhyWasMyCheckInRefused(t *testing.T) {
	w := newRoleWorld(t)
	require.NoError(t, w.db.AutoMigrate(&attendanceModel.CheckAttempt{}))
	require.Contains(t, said(ask(t, w.member, "why was my check in refused")), "no refused check-ins")
	d := 340.0
	require.NoError(t, w.db.Create(&attendanceModel.CheckAttempt{UserId: w.member.ID, OperationId: w.op.ID, Kind: "in", Reason: "outside_venue",
		Message: "You are 340 m from the venue.", DistanceM: &d}).Error)
	r := said(ask(t, w.member, "why can't i check in"))
	require.Contains(t, r, "340 m")
	require.Contains(t, r, "Go to the venue")
	// someone else's refusals are never shown
	require.Contains(t, said(ask(t, w.other, "check in refused")), "no refused check-ins")
}

func TestRoutineChecksAreScoped(t *testing.T) {
	w := newRoleWorld(t)
	day := attendanceModel.DayKey(time.Now())
	require.NoError(t, w.db.Create(&rcModel.RoutineCheck{UserId: w.member.ID, OperationId: w.op.ID, Day: day, Status: "ok", Notes: "fine"}).Error)
	require.NoError(t, w.db.Create(&rcModel.RoutineCheck{UserId: w.other.ID, OperationId: w.op.ID, Day: day, Status: "issue", Notes: "gate stuck"}).Error)
	g := said(ask(t, w.gideon, "routine checks"))
	require.Contains(t, g, "2 routine check")
	m := said(ask(t, w.member, "routine checks"))
	require.NotContains(t, m, "Tom", "a member does not see another team's routine checks")
}
