package usecase

import (
	"strings"
	"testing"
	"time"

	acModel "github.com/ksf-service/pkg/access_control/model"
	"github.com/ksf-service/pkg/assistant/model"
	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	guideModel "github.com/ksf-service/pkg/guide/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	tcModel "github.com/ksf-service/pkg/traffic_control/model"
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

func runFlow(t *testing.T, who userModel.Users, text string, answers ...string) model.Response {
	t.Helper()
	r := ask(t, who, text)
	for _, a := range answers {
		if r.Ask != nil && len(r.Ask.Options) > 0 && a != "" && r.Ask.Kind == model.KindChoice {
			matched := ""
			for _, o := range r.Ask.Options {
				if o.Value == a || o.Label == a {
					matched = o.Value
				}
			}
			r = send(t, who, r, "", matched, false)
		} else {
			r = send(t, who, r, a, "", false)
		}
	}
	return r
}

func TestMemberSendsARoutineCheckAndAProblemAlertsTheGideon(t *testing.T) {
	w := newRoleWorld(t)
	r := runFlow(t, w.member, "send a routine check", "Ops Alpha", "There is a problem", "Gate is jammed")
	require.True(t, r.NeedsConfirm, said(r))
	r = send(t, w.member, r, "", "", true)
	require.Contains(t, said(r), "Done. Your routine check was sent")
	var n int64
	w.db.Model(&rcModel.RoutineCheck{}).Where("user_id = ? AND status = ?", w.member.ID, "issue").Count(&n)
	require.EqualValues(t, 1, n)
}

func TestAskTeamForRoutineCheckIsForLeadsAndGideonOnly(t *testing.T) {
	w := newRoleWorld(t)
	_, err := Message(w.member, model.Request{Flow: "ask-team-routine"})
	require.Error(t, err)

	// the lead asks their own team (one other person: Mia)
	r := runFlow(t, w.lead, "ask my team for a routine check", "Ops Alpha", model.Skip)
	require.True(t, r.NeedsConfirm, said(r))
	r = send(t, w.lead, r, "", "", true)
	require.Contains(t, said(r), "Done. I asked")
	// the Gideon asks everyone
	r = runFlow(t, w.gideon, "ask for a routine check", "Ops Alpha", model.Skip)
	require.Contains(t, strings.Join(r.Summary, " "), "everyone on the operation")
}

func TestAskTeamLeadOrAdminAQuestion(t *testing.T) {
	w := newRoleWorld(t)
	r := runFlow(t, w.member, "i have a question", "My team lead", "Where do I park?")
	require.True(t, r.NeedsConfirm, said(r))
	r = send(t, w.member, r, "", "", true)
	require.Contains(t, said(r), "Done. Your message was sent")
}

func TestAChoiceOutsideMyOwnOperationsIsRefused(t *testing.T) {
	w := newRoleWorld(t)
	lat, lng := 6.6, 3.4
	secret := opModel.Operations{Name: "Secret Op", Venue: "x", EventDate: "2026-10-12", StartTime: "08:00", EndTime: "23:59", CreatorId: w.admin.ID, Status: "active", VenueLatitude: &lat, VenueLongitude: &lng}
	require.NoError(t, w.db.Create(&secret).Error)
	// the Secret Op is never offered to Mia...
	r := ask(t, w.member, "send a routine check")
	for _, o := range r.Ask.Options {
		require.NotEqual(t, "Secret Op", o.Label)
	}
	// ...and forging its id in the answers is refused
	forged := model.Request{Flow: "send-routine-check", Fields: map[string]string{"operation": idText(secret.ID), "status": "ok", "notes": "hi", "actor_id": idText(w.admin.ID)}, Confirm: true}
	resp, err := Message(w.member, forged)
	require.NoError(t, err)
	require.False(t, resp.Done && len(resp.Messages) > 0 && resp.Messages[0] == "Done. Your routine check was sent.", said(resp))
	var n int64
	w.db.Model(&rcModel.RoutineCheck{}).Where("operation_id = ?", secret.ID).Count(&n)
	require.EqualValues(t, 0, n)
}

func TestZoneStatusIsForTrafficGideonAndME(t *testing.T) {
	w := newRoleWorld(t)
	require.NoError(t, w.db.Create(&tcModel.ParkingZone{Name: "Zone A", Address: "x", CreatorId: w.admin.ID, Capacity: 50, Occupied: 50, IsOpen: true, IsFull: true, FullNote: "no space"}).Error)
	// a Traffic officer sees only the zone they are posted on (none until posted)
	require.NotContains(t, said(ask(t, w.other, "zone status")), "Zone A")
	var z tcModel.ParkingZone
	require.NoError(t, w.db.First(&z).Error)
	require.NoError(t, w.db.Create(&tcModel.ZoneOfficerAssignment{ZoneID: z.ID, OfficerID: w.other.ID, AssignedBy: w.admin.ID, IsActive: true}).Error)
	require.Contains(t, said(ask(t, w.other, "zone status")), "Zone A: 50 parked of 50 (FULL)")
	require.Contains(t, said(ask(t, w.gideon, "parking zones")), "Zone A")
	require.NotContains(t, said(ask(t, w.member, "zone status")), "Zone A", "an Access Control member is not offered zones")
}

func TestOpeningShowsWhatNeedsAttention(t *testing.T) {
	w := newRoleWorld(t)
	now := time.Now()
	require.NoError(t, w.db.Create(&attendanceModel.Attendance{UserId: w.member.ID, OperationId: w.op.ID, Day: attendanceModel.DayKey(now), CheckedInAt: now}).Error)
	req := rcModel.Request{RequesterId: w.lead.ID, OperationId: w.op.ID, Scope: "team", RequesterRole: "team_lead"}
	require.NoError(t, w.db.Create(&req).Error)
	require.NoError(t, w.db.Create(&rcModel.RequestTarget{RequestId: req.ID, UserId: w.member.ID}).Error)

	m := said(ask(t, w.member, ""))
	require.Contains(t, m, "1 routine check request(s) are waiting for you")
	require.Contains(t, m, ", Mia.")
	l := ask(t, w.lead, "")
	require.Contains(t, said(l), "1 people you can see have checked in today")
	// a fix button comes first
	require.Equal(t, "team-checkins", l.Menu[0].Flow)
}

func TestLeadAndGideonMessageTheirOwnPeopleOnly(t *testing.T) {
	w := newRoleWorld(t)
	_, err := Message(w.member, model.Request{Flow: "message-my-people"})
	require.Error(t, err, "a plain member cannot broadcast")

	// the lead's people are only Mia (same team); not Tom (traffic) and not the Gideon
	require.Equal(t, []uint{w.member.ID}, myPeopleIDs(w.db, w.lead, w.op.ID))
	// the Gideon reaches everybody on the roster
	require.ElementsMatch(t, []uint{w.lead.ID, w.member.ID, w.other.ID}, myPeopleIDs(w.db, w.gideon, w.op.ID))

	r := runFlow(t, w.lead, "tell my team", "Ops Alpha", "Briefing at 9")
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, strings.Join(r.Summary, " "), "1 person")
	// The send itself runs inside the app's broadcast transaction, which needs a second database
	// connection; these tests use one connection, so the real send is checked on MySQL instead.
}

func TestVipOnSiteAndAdminReports(t *testing.T) {
	w := newRoleWorld(t)
	require.NoError(t, w.db.AutoMigrate(&acModel.VipMember{}, &acModel.VipVisit{}, &attendanceModel.CheckAttempt{}))
	vip := acModel.VipMember{FirstName: "Vera", LastName: "Important", Title: "Chief", CreatedById: w.admin.ID}
	require.NoError(t, w.db.Create(&vip).Error)
	require.NoError(t, w.db.Create(&acModel.VipVisit{VipMemberId: vip.ID, CheckInTime: time.Now().Add(-time.Hour), CheckedInById: w.member.ID}).Error)
	require.Contains(t, said(ask(t, w.member, "vips on site")), "Vera Important (Chief)")
	require.NotContains(t, said(ask(t, w.other, "vips on site")), "Vera", "a Traffic officer is not offered the VIP list")

	require.NoError(t, w.db.Create(&attendanceModel.CheckAttempt{UserId: w.member.ID, OperationId: w.op.ID, Kind: "in", Reason: "wrong_phone", Message: "m"}).Error)
	r := said(ask(t, w.admin, "who was refused"))
	require.Contains(t, r, "Mia Member")
	require.NotContains(t, r, "phone reset")
	require.Contains(t, r, "older phone rule")
	// the admin look-ups are Admin only
	require.Contains(t, said(ask(t, w.member, "who was refused")), "cannot do that one for your role")
	require.Contains(t, said(ask(t, w.lead, "what did people ask")), "cannot do that one for your role")
}

func TestEverydaySentencesFindTheRightThing(t *testing.T) {
	w := newRoleWorld(t)
	cases := []struct {
		who  userModel.Users
		text string
		flow string
	}{
		{w.member, "what am i supposed to do today", "my-day"},
		{w.member, "am i checked in?", "my-day"},
		{w.member, "how many hours did i work this week", "my-hours"},
		{w.member, "my hours pls", "my-hours"},
		{w.member, "where is the venue", "my-venue"},
		{w.member, "what time does it end", "my-venue"},
		{w.member, "who is my team lead", "my-team"},
		{w.member, "who do i report to", "my-team"},
		{w.member, "my check in is not working", "why-refused"},
		{w.member, "why cant i check in", "why-refused"},
		{w.member, "any incidents", "my-incidents"},
		{w.member, "i want to send my report", "send-routine-check"},
		{w.member, "report a problem", "send-routine-check"},
		{w.member, "i have a question for the admin", "ask-a-person-in-charge"},
		{w.member, "ask my lead something", "ask-a-person-in-charge"},
		{w.lead, "who is in", "team-checkins"},
		{w.lead, "who has checked in today", "team-checkins"},
		{w.lead, "ask my team for an update", "ask-team-routine"},
		{w.lead, "tell my team there is a briefing", "message-my-people"},
		{w.gideon, "announce something to everyone", "message-my-people"},
		{w.other, "which zones have room", "zone-status"},
		{w.other, "is the zone full", "zone-status"},
		{w.admin, "what are people asking", "what-people-asked"},
		{w.admin, "who was turned away", "refused-checkins"},
	}
	for _, c := range cases {
		got := matchFlow(w.db, c.who, c.text)
		name := ""
		if got != nil {
			name = got.ID
		}
		if name != c.flow {
			t.Errorf("%s: %q -> %q, wanted %q", c.who.Firstname, c.text, name, c.flow)
		}
	}
}

func TestUnknownSentenceGoesToTheGuideOrIsSaved(t *testing.T) {
	w := newRoleWorld(t)
	r := ask(t, w.member, "purple elephants dancing quietly")
	require.Contains(t, said(r), "I do not know that one yet")
	var n int64
	w.db.Model(&guideModel.Question{}).Where("user_id = ?", w.member.ID).Count(&n)
	require.EqualValues(t, 1, n, "the unanswered question is saved for the Admin")
	// the Admin sees it
	require.Contains(t, said(ask(t, w.admin, "what are people asking")), "purple elephants")
	// the menu is still offered
	require.NotEmpty(t, r.Menu)
}
