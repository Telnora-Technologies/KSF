package usecase

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// incidentSeq gives every test incident its own code (the automatic one is time-based and can repeat).
var incidentSeq int

type lookupWorld struct {
	db        *gorm.DB
	admin     userModel.Users
	michael   opModel.Operations
	harvest   opModel.Operations
	sarah     userModel.Users
	kemi      userModel.Users
	tobi      userModel.Users
	today     string
	opMichael uint
}

func newLookupWorld(t *testing.T) lookupWorld {
	t.Helper()
	db := asstDB(t)
	w := lookupWorld{db: db}
	w.admin = asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	w.michael = opModel.Operations{Name: "Ops Michael", Venue: "v", EventDate: "2030-01-01", CreatorId: w.admin.ID, Status: "active"}
	w.harvest = opModel.Operations{Name: "Harvest Night", Venue: "v", EventDate: "2030-02-02", StartTime: "09:00", EndTime: "17:00", CreatorId: w.admin.ID, Status: opModel.OperationStatusScheduled}
	require.NoError(t, db.Create(&w.michael).Error)
	require.NoError(t, db.Create(&w.harvest).Error)
	w.sarah = asstUser(t, db, "Sarah", "Lead", "s.lead", userModel.ROLE_ACCESS_CONTROL)
	w.kemi = asstUser(t, db, "Kemi", "One", "k.one", userModel.ROLE_ACCESS_CONTROL)
	w.tobi = asstUser(t, db, "Tobi", "Two", "t.two", userModel.ROLE_TRAFFIC_UNIT)
	for _, a := range []srModel.SpecialRoleAssignment{
		{UserID: w.sarah.ID, OperationID: w.michael.ID, Role: "access_control", IsLead: true, AssignedByID: w.admin.ID},
		{UserID: w.kemi.ID, OperationID: w.michael.ID, Role: "access_control", AssignedByID: w.admin.ID},
		{UserID: w.tobi.ID, OperationID: w.michael.ID, Role: "traffic_unit", AssignedByID: w.admin.ID},
	} {
		require.NoError(t, db.Create(&a).Error)
	}
	at := time.Now().In(timeutil.WAT)
	w.today = attendanceModel.DayKey(at)
	require.NoError(t, db.Create(&attendanceModel.Attendance{UserId: w.kemi.ID, OperationId: w.michael.ID, Day: w.today, CheckedInAt: at}).Error)
	require.NoError(t, db.Create(&rcModel.RoutineCheck{UserId: w.kemi.ID, OperationId: w.michael.ID, Day: w.today, Status: "ok", Notes: "all fine"}).Error)
	return w
}

func (w lookupWorld) incident(t *testing.T, op uint, severity, status string, ago time.Duration) {
	t.Helper()
	oid := op
	incidentSeq++
	in := incidentModel.Incident{IncidentCode: fmt.Sprintf("T-%d", incidentSeq), Title: "Gate " + severity, Type: "access", Severity: severity, Status: status, CreatorId: w.admin.ID, OperationId: &oid}
	require.NoError(t, w.db.Create(&in).Error)
	// "an hour ago" must still be today (Nigerian time) even when the test runs just after midnight
	if ago <= 3*time.Hour {
		n := time.Now().In(timeutil.WAT)
		sinceMidnight := n.Sub(time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, timeutil.WAT))
		if ago > sinceMidnight/2 {
			ago = sinceMidnight / 2
		}
	}
	require.NoError(t, w.db.Model(&incidentModel.Incident{}).Where("id = ?", in.ID).Update("created_at", time.Now().Add(-ago)).Error)
}

func TestIncidentsSummaryByPeriodAndOperation(t *testing.T) {
	w := newLookupWorld(t)
	w.incident(t, w.michael.ID, "critical", "Open", time.Hour)
	w.incident(t, w.michael.ID, "low", "Resolved", 2*time.Hour)
	w.incident(t, w.harvest.ID, "high", "In Progress", time.Hour)
	w.incident(t, w.michael.ID, "medium", "Open", 3*24*time.Hour) // three days ago: not "today"

	r := send(t, w.admin, model.Response{}, "incidents today", "", false)
	require.Equal(t, "incidents-summary", r.Flow, said(r))
	require.True(t, r.Done, "a sentence is enough: nothing else is asked. "+said(r))
	text := said(r)
	require.Contains(t, text, "3 incident(s) today, 2 still open")
	require.Contains(t, text, "By severity: critical 1, high 1, low 1")
	require.Contains(t, text, "By operation:")
	require.Contains(t, text, "Ops Michael: 2")
	require.Contains(t, text, "Harvest Night: 1")
	require.Contains(t, text, "Still open:")
	require.Contains(t, text, "critical")

	// One operation, a longer period (typo in the name is forgiven).
	r = send(t, w.admin, model.Response{}, "incidents on ops michel this week", "", false)
	require.True(t, r.Done, said(r))
	text = said(r)
	require.Contains(t, text, "on Ops Michael in the last 7 days")
	require.Contains(t, text, "3 incident(s)")
	require.NotContains(t, text, "By operation:", "it is about one operation")

	// Nothing to report.
	r = send(t, w.admin, model.Response{}, "incidents yesterday", "", false)
	require.Contains(t, said(r), "No incidents yesterday")

	// From the menu (no sentence) it asks, and the operation can be skipped.
	r = send(t, w.admin, model.Response{Flow: "incidents-summary", Fields: map[string]string{}}, "", "", false)
	require.Equal(t, "operation", r.Ask.Field)
	require.True(t, r.Ask.Optional)
}

func TestWhoHasNotSentARoutineCheck(t *testing.T) {
	w := newLookupWorld(t)
	r := send(t, w.admin, model.Response{}, "who hasnt sent a routine check on ops michael", "", false)
	require.Equal(t, "overdue-routine", r.Flow, said(r))
	require.True(t, r.Done, said(r))
	text := said(r)
	require.Contains(t, text, "1 of 3 people on the roster have sent a routine check")
	require.Contains(t, text, "Not yet:")
	require.Contains(t, text, "Sarah Lead")
	require.Contains(t, text, "Tobi Two")
	require.NotContains(t, text, "Kemi One")
	var fix bool
	for _, o := range r.Menu {
		if o.Flow == "ask-routine-check" && o.Fields["operation"] == numStr(w.michael.ID) {
			fix = true
		}
	}
	require.True(t, fix, "a button to ask everyone for one")
}

func TestTeamLeadsOfEveryOperationAndOfOne(t *testing.T) {
	w := newLookupWorld(t)
	r := send(t, w.admin, model.Response{}, "who are the team leads", "", false)
	require.Equal(t, "team-leads", r.Flow, said(r))
	require.True(t, r.Done)
	text := said(r)
	require.Contains(t, text, "Ops Michael (running): no Gideon yet")
	require.Contains(t, text, "Access Control: Sarah Lead")
	require.Contains(t, text, "Traffic Unit: no team lead yet")
	require.Contains(t, text, "Harvest Night (scheduled)")
	require.Contains(t, text, "nobody on the roster yet")

	r = send(t, w.admin, model.Response{}, "who leads what on harvest night", "", false)
	text = said(r)
	require.Contains(t, text, "Harvest Night")
	require.NotContains(t, text, "Ops Michael")
}

func TestListOperationsByState(t *testing.T) {
	w := newLookupWorld(t)
	r := send(t, w.admin, model.Response{}, "which operations are running", "", false)
	require.Equal(t, "list-operations", r.Flow, said(r))
	text := said(r)
	require.Contains(t, text, "Running operations (1)")
	require.Contains(t, text, "Ops Michael")
	require.Contains(t, text, "3 people on the roster")
	require.Contains(t, text, "no Gideon")
	require.NotContains(t, text, "Harvest Night")

	r = send(t, w.admin, model.Response{}, "show upcoming operations", "", false)
	text = said(r)
	require.Contains(t, text, "Scheduled operations (1)")
	require.Contains(t, text, "Harvest Night")
	require.Contains(t, text, "09:00 to 17:00")

	r = send(t, w.admin, model.Response{}, "list all operations", "", false)
	require.Contains(t, said(r), "Harvest Night [scheduled]")
	require.Contains(t, said(r), "Ops Michael [running]")
}

func TestCheckinsByTeamShowsTheWorstTeamFirst(t *testing.T) {
	w := newLookupWorld(t)
	r := send(t, w.admin, model.Response{}, "check ins by team on ops michael", "", false)
	require.Equal(t, "checkins-by-team", r.Flow, said(r))
	require.True(t, r.Done, said(r))
	text := said(r)
	// Access Control: Sarah + Kemi, Kemi in (1 of 2). Traffic: Tobi, nobody in (0 of 1).
	require.Contains(t, text, "Access Control: 1 of 2 checked in")
	require.Contains(t, text, "Traffic Unit: 0 of 1 checked in")
	require.Less(t, strings.Index(text, "Access Control"), strings.Index(text, "Traffic Unit"), "equal gaps keep a stable order")
}

func TestTellMeAboutAPerson(t *testing.T) {
	w := newLookupWorld(t)
	r := send(t, w.admin, model.Response{}, "tell me about kemi", "", false)
	require.Equal(t, "person-info", r.Flow, said(r))
	require.True(t, r.Done, said(r))
	text := said(r)
	require.Contains(t, text, "Kemi One (k.one)")
	require.Contains(t, text, "Access Control on Ops Michael (running)")
	require.Contains(t, text, "Checked in")
	require.Contains(t, text, "Has not signed in yet")

	r = send(t, w.admin, model.Response{}, "tell me about sarah", "", false)
	require.Contains(t, said(r), "team lead")
	require.Contains(t, said(r), "Has not checked in yet")
	var buttons []string
	for _, o := range r.Menu {
		if o.Flow != "" && o.Fields != nil && (o.Fields["person"] != "" || o.Fields["name"] != "") {
			buttons = append(buttons, o.Flow)
		}
	}
	require.ElementsMatch(t, []string{"where-is", "reset-password"}, buttons)
}

func TestRecentActivityListsTheLatestActions(t *testing.T) {
	w := newLookupWorld(t)
	require.NoError(t, w.db.Create(&userModel.Audit{UserId: w.admin.ID, Action: "operation", Details: "admin created a new operation: Ops Michael"}).Error)
	r := send(t, w.admin, model.Response{}, "what changed recently", "", false)
	require.Equal(t, "recent-activity", r.Flow, said(r))
	require.Contains(t, said(r), "Ada Admin: admin created a new operation: Ops Michael")
}

// The Admin never reads the Secretary's own trail (action "secretariat").
func TestRecentActivityHidesTheSecretariatsTrail(t *testing.T) {
	w := newLookupWorld(t)
	require.NoError(t, w.db.Create(&userModel.Audit{UserId: w.admin.ID, Action: "operation", Details: "admin created a new operation: Ops Michael"}).Error)
	require.NoError(t, w.db.Create(&userModel.Audit{UserId: w.admin.ID, Action: "secretariat", Details: "drafted letter: Secret Disciplinary Matter"}).Error)
	r := send(t, w.admin, model.Response{}, "what changed recently", "", false)
	require.Equal(t, "recent-activity", r.Flow, said(r))
	require.Contains(t, said(r), "Ops Michael")
	require.NotContains(t, said(r), "Disciplinary")
}

func TestAUsernameInsideAnotherWordIsNotAMatch(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	asstUser(t, db, "Local", "Boss", "admin")
	target := asstUser(t, db, "Zed", "Lookadmin", "z.look")
	// "admin" is a username, but here it is only the end of "lookadmin".
	r := send(t, admin, model.Response{}, "tell me about zed lookadmin", "", false)
	require.Equal(t, "person-info", r.Flow, said(r))
	require.Contains(t, said(r), "Zed Lookadmin")
	require.NotContains(t, said(r), "Local Boss")
	// ...but typed as a whole word it is the username.
	r = send(t, admin, model.Response{}, "tell me about admin", "", false)
	require.Contains(t, said(r), "Local Boss")
	_ = target
}
