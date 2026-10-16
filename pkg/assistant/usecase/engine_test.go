package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	broadcastModel "github.com/ksf-service/pkg/Broadcast/model"
	"github.com/ksf-service/pkg/assistant/model"
	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	guideModel "github.com/ksf-service/pkg/guide/model"
	invModel "github.com/ksf-service/pkg/inventory/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	tcModel "github.com/ksf-service/pkg/traffic_control/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func asstDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &userModel.Audit{},
		&opModel.OperationalZones{}, &opModel.Operations{}, &srModel.SpecialRoleAssignment{},
		&attendanceModel.Attendance{}, &notificationsModel.Notification{}, &notificationsModel.PushToken{},
		&rcModel.RoutineCheck{}, &rcModel.Request{}, &rcModel.RequestTarget{},
		&incidentModel.IncidentLocation{}, &incidentModel.Incident{},
		&broadcastModel.Broadcast{}, &broadcastModel.BroadcastTarget{},
		&tcModel.ParkingZone{}, &tcModel.ZoneOfficerAssignment{}, &guideModel.Question{},
		&invModel.Location{}, &invModel.Item{}, &invModel.Move{}, &invModel.Request{}, &invModel.RequestLine{}, &invModel.Kit{}, &invModel.KitLine{},
		&invModel.NeedRule{}, &invModel.StockTake{}, &invModel.Purchase{},
		&secModel.Counter{}, &secModel.Meeting{}, &secModel.MeetingPerson{}, &secModel.Minute{}, &secModel.Decision{}, &secModel.Action{},
		&secModel.Document{}, &secModel.DocumentRecipient{}, &secModel.Notice{}, &secModel.NoticeRecipient{}, &secModel.RegisterEntry{}, &secModel.LibraryItem{}, &secModel.Matter{}, &secModel.RollCall{}, &secModel.RollCallEntry{},
	))
	database.SetTestDB(db)
	// every test starts a fresh conversation
	memoryStore.Lock()
	memoryStore.byUser = map[convoKey]*convoMemory{}
	memoryStore.Unlock()
	resetGuards()
	resetPlans()
	return db
}

func asstUser(t *testing.T, db *gorm.DB, first, last, username string, roles ...userModel.Role) userModel.Users {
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

func send(t *testing.T, actor userModel.Users, prev model.Response, answer, choice string, confirm bool) model.Response {
	t.Helper()
	resp, err := Message(actor, model.Request{Flow: prev.Flow, Fields: prev.Fields, Answer: answer, Choice: choice, Confirm: confirm})
	require.NoError(t, err)
	return resp
}

func said(r model.Response) string { return strings.Join(r.Messages, " | ") }

func TestEveryoneMayOpenTheAssistantButOnlyAdminGetsAdminActions(t *testing.T) {
	db := asstDB(t)
	member := asstUser(t, db, "Dan", "Member", "dan", userModel.ROLE_ACCESS_CONTROL)
	r, err := Message(member, model.Request{})
	require.NoError(t, err)
	for _, o := range r.Menu {
		require.NotEqual(t, "create-operation", o.Flow, "an Admin action must never be offered to a team member")
	}
	// asking for an Admin action by flow name, or by typing it, is refused
	_, err = Message(member, model.Request{Flow: "create-operation"})
	require.Error(t, err)
	r, err = Message(member, model.Request{Answer: "reset password for dan"})
	require.NoError(t, err)
	require.Contains(t, said(r), "cannot do that one for your role")
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	_, err = Message(admin, model.Request{})
	require.NoError(t, err)
}

func TestStartRecognisesWhatTheAdminWantsOrOffersTheMenu(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)

	r := send(t, admin, model.Response{}, "", "", false)
	require.True(t, r.Done)
	require.Len(t, r.Menu, 30, "11 actions and 14 look-ups, plus two entry points to the store, one (my actions) from the Secretariat and two to the analytics, are offered to the Admin")
	require.Regexp(t, `Good|Hello`, said(r))

	cases := map[string]string{
		"create an operation":              "create-operation",
		"I want to add a new user":         "add-user",
		"reset password for someone":       "reset-password",
		"assign a gideon":                  "assign-gideon",
		"add someone to the roster":        "add-roster",
		"who has checked in today":         "who-checked-in",
		"any routine check issues":         "routine-issues",
		"where is Daniel":                  "where-is",
		"archive the operation":            "change-operation",
		"ask everyone for a routine check": "ask-routine-check",
		"how many people are on Ops":       "roster-count",
	}
	for text, want := range cases {
		r = send(t, admin, model.Response{}, text, "", false)
		require.Equal(t, want, r.Flow, text)
		if want != "routine-issues" && want != "where-is" { // a look-up with nothing left to ask answers straight away
			require.False(t, r.Done, text)
		}
	}

	r = send(t, admin, model.Response{}, "make me a sandwich", "", false)
	require.True(t, r.Done)
	require.NotEmpty(t, r.Menu, "not understood: the menu is offered, nothing is guessed")

	// Delete is never offered: archive is, and the Assistant says why.
	r = send(t, admin, model.Response{}, "delete an operation", "", false)
	require.Equal(t, "change-operation", r.Flow)
	require.Contains(t, said(r), "do not delete")
	require.Equal(t, "archive", r.Fields["action"])
}

func TestCreateOperationWalkthrough(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	require.NoError(t, db.Create(&opModel.Operations{Name: "Ops Michael", Venue: "v", EventDate: "2030-01-01", CreatorId: admin.ID, Status: "active"}).Error)

	r := send(t, admin, model.Response{}, "create an operation", "", false)
	require.Equal(t, "name", r.Ask.Field)

	r = send(t, admin, r, "ops michael", "", false)
	require.Contains(t, said(r), "already exists")
	require.Equal(t, "name", r.Ask.Field, "asked again, not moved on")

	r = send(t, admin, r, "Ops Haven", "", false)
	require.Equal(t, "venue", r.Ask.Field)
	r = send(t, admin, r, "Convention Center", "", false)
	require.Equal(t, "date", r.Ask.Field)
	require.Len(t, r.Ask.Options, 2, "Today and Tomorrow buttons")

	r = send(t, admin, r, "not a date", "", false)
	require.Equal(t, "date", r.Ask.Field)
	r = send(t, admin, r, "1/1/2020", "", false)
	require.Equal(t, "date", r.Ask.Field, "a past date is refused")
	r = send(t, admin, r, "", "tomorrow", false)
	require.Equal(t, "end_date", r.Ask.Field)
	require.True(t, r.Ask.Optional)
	r = send(t, admin, r, "", model.Skip, false)
	require.Equal(t, "start_time", r.Ask.Field)

	r = send(t, admin, r, "25:00", "", false)
	require.Equal(t, "start_time", r.Ask.Field)
	r = send(t, admin, r, "8am", "", false)
	require.Equal(t, "08:00", r.Fields["start_time"])
	require.Equal(t, "end_time", r.Ask.Field)
	r = send(t, admin, r, "7:00 am", "", false)
	require.Contains(t, said(r), "before the start time")
	r = send(t, admin, r, "5 pm", "", false)
	require.Equal(t, "17:00", r.Fields["end_time"])

	require.True(t, r.NeedsConfirm)
	require.Contains(t, strings.Join(r.Summary, "\n"), "08:00 to 17:00")
	require.Contains(t, strings.Join(r.Summary, "\n"), "scheduled and start by itself")
	var n int64
	db.Model(&opModel.Operations{}).Where("name = ?", "Ops Haven").Count(&n)
	require.Zero(t, n, "nothing is created until the Admin confirms")

	r = send(t, admin, r, "", "", true)
	require.True(t, r.Done)
	require.Contains(t, said(r), "has been created")
	var op opModel.Operations
	require.NoError(t, db.Where("name = ?", "Ops Haven").First(&op).Error)
	require.Equal(t, "08:00", op.StartTime)
	require.Equal(t, "17:00", op.EndTime)
	require.Equal(t, "Convention Center", op.Venue)
	require.Equal(t, "scheduled", op.Status, "tomorrow's start: it waits for its start time")
	require.Contains(t, said(r), "scheduled")

	// The next steps are on offer, with the new operation already chosen.
	var follow []string
	for _, o := range r.Menu {
		if o.Flow != "" && o.Fields["operation"] != "" {
			follow = append(follow, o.Flow)
		}
	}
	require.ElementsMatch(t, []string{"assign-gideon", "add-roster"}, follow)
}

func TestMultiDayOperationNeedsALaterEndDate(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	r := send(t, admin, model.Response{}, "new operation", "", false)
	r = send(t, admin, r, "Summit", "", false)
	r = send(t, admin, r, "Hall", "", false)
	r = send(t, admin, r, "", "tomorrow", false)
	// A last day before the first day is refused.
	r = send(t, admin, r, "2020-01-01", "", false)
	require.Equal(t, "end_date", r.Ask.Field)
	require.Contains(t, said(r), "cannot be before")
	later := time.Now().In(timeutil.WAT).AddDate(0, 0, 3).Format("2006-01-02")
	r = send(t, admin, r, later, "", false)
	require.Equal(t, later, r.Fields["end_date"])
	r = send(t, admin, r, "9:00", "", false)
	// Over several days an end time earlier in the day is fine.
	r = send(t, admin, r, "6:00 am", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, strings.Join(r.Summary, "\n"), " to ")
}

func TestPeopleAreFoundByNameAndOnlyRealOnesAccepted(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	daniel := asstUser(t, db, "Daniel", "Pogu", "d.pogu")
	asstUser(t, db, "Danielle", "Obi", "d.obi")
	r := send(t, admin, model.Response{}, "reset password", "", false)
	require.Equal(t, "person", r.Ask.Field)

	r = send(t, admin, r, "nobody called this", "", false)
	require.Contains(t, said(r), "could not find anyone")

	r = send(t, admin, r, "daniel", "", false)
	require.Len(t, r.Ask.Options, 2, "both Daniel and Danielle are offered")
	require.Contains(t, said(r), "Tap the right one")

	r = send(t, admin, r, "", "99999", false)
	require.Contains(t, said(r), "could not find that person")
	r = send(t, admin, r, "", numStr(daniel.ID), false)
	require.True(t, r.NeedsConfirm)
	require.Contains(t, strings.Join(r.Summary, " "), "Daniel Pogu")
}

func numStr(id uint) string {
	return strings.TrimSpace(strings.Replace(time.Duration(id).String(), "ns", "", 1))
}

func TestAddUserChecksTheUsername(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	asstUser(t, db, "Taken", "Name", "taken.name")
	r := send(t, admin, model.Response{}, "add a user", "", false)
	r = send(t, admin, r, "Sade", "", false)
	r = send(t, admin, r, "Bello", "", false)
	require.Equal(t, "username", r.Ask.Field)
	r = send(t, admin, r, "ab", "", false)
	require.Contains(t, said(r), "3 to 50")
	r = send(t, admin, r, "has space", "", false)
	require.Contains(t, said(r), "no spaces")
	r = send(t, admin, r, "Taken.Name", "", false)
	require.Contains(t, said(r), "already taken")
	r = send(t, admin, r, "s.bello", "", false)
	require.Equal(t, "phone", r.Ask.Field)
	require.True(t, r.Ask.Optional)
	r = send(t, admin, r, "", model.Skip, false)
	require.True(t, r.NeedsConfirm)
	require.Contains(t, strings.Join(r.Summary, "\n"), "temporary password")
}

func TestATamperedConfirmationIsCaught(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	require.NoError(t, db.Create(&opModel.Operations{Name: "Old Op", Venue: "v", EventDate: "2020-01-01", CreatorId: admin.ID, Status: "archived"}).Error)
	var old opModel.Operations
	require.NoError(t, db.Where("name = ?", "Old Op").First(&old).Error)

	// The app claims an archived operation was chosen for "end it now": only running ones are allowed.
	resp, err := Message(admin, model.Request{Flow: "change-operation",
		Fields: map[string]string{"action": "end", "operation": numStr(old.ID)}, Confirm: true})
	require.NoError(t, err)
	// A Yes that skipped the summary is not trusted: the summary is shown first, nothing is done.
	require.False(t, resp.Done, "it must not act")
	require.True(t, resp.NeedsConfirm, "a Yes without a shown summary only brings the summary")
	// Even after the summary, the answers are checked again and the false choice is refused.
	resp, err = Message(admin, model.Request{Flow: "change-operation", Fields: resp.Fields, Confirm: true})
	require.NoError(t, err)
	require.False(t, resp.Done, "it must not act")
	require.Contains(t, said(resp), "One answer needs to change")
	require.Equal(t, "operation", resp.Ask.Field)

	// Garbage answers and field names are ignored, never trusted.
	resp, err = Message(admin, model.Request{Flow: "create-operation", Fields: map[string]string{"Bad Key!": "x", "name": strings.Repeat("a", 900)}})
	require.NoError(t, err)
	require.Equal(t, "name", resp.Ask.Field, "an over-long value was dropped, so the name is asked for again")
}

func TestArchiveAndLookupsWork(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	lead := asstUser(t, db, "Sarah", "Lead", "s.lead", userModel.ROLE_ACCESS_CONTROL)
	m1 := asstUser(t, db, "Kemi", "One", "k.one", userModel.ROLE_ACCESS_CONTROL)
	m2 := asstUser(t, db, "Tobi", "Two", "t.two", userModel.ROLE_TRAFFIC_UNIT)
	op := opModel.Operations{Name: "Ops Michael", Venue: "v", EventDate: "2030-01-01", CreatorId: admin.ID, Status: "active"}
	require.NoError(t, db.Create(&op).Error)
	for _, a := range []srModel.SpecialRoleAssignment{
		{UserID: lead.ID, OperationID: op.ID, Role: "access_control", IsLead: true, AssignedByID: admin.ID},
		{UserID: m1.ID, OperationID: op.ID, Role: "access_control", AssignedByID: admin.ID},
		{UserID: m2.ID, OperationID: op.ID, Role: "traffic_unit", AssignedByID: admin.ID},
	} {
		require.NoError(t, db.Create(&a).Error)
	}
	d := time.Now().In(timeutil.WAT)
	at := time.Date(d.Year(), d.Month(), d.Day(), 8, 2, 0, 0, timeutil.WAT)
	require.NoError(t, db.Create(&attendanceModel.Attendance{UserId: m1.ID, OperationId: op.ID, Day: attendanceModel.DayKey(at), CheckedInAt: at}).Error)
	opID := numStr(op.ID)

	r := send(t, admin, model.Response{}, "who has checked in", "", false)
	r = send(t, admin, r, "", opID, false)
	require.True(t, r.Done)
	text := said(r)
	require.Contains(t, text, "1 of 3 people on the roster have checked in")
	require.Contains(t, text, "Kemi One, 8:02 am")
	require.Contains(t, text, "Not yet:")
	require.Contains(t, text, "Sarah Lead")

	r = send(t, admin, model.Response{}, "how many people are on the roster", "", false)
	r = send(t, admin, r, "", opID, false)
	text = said(r)
	require.Contains(t, text, "has 3 people on its roster")
	require.Contains(t, text, "Access Control: 2 (team lead: Sarah Lead)")
	require.Contains(t, text, "Traffic Unit: 1")

	r = send(t, admin, model.Response{}, "any routine check issues today", "", false)
	require.True(t, r.Done)
	require.Contains(t, said(r), "No routine check issues")

	// Archive: it reads the action from the sentence, then asks for the operation, then confirm.
	r = send(t, admin, model.Response{}, "archive an operation", "", false)
	require.Equal(t, "archive", r.Fields["action"], "the action was read from the sentence")
	require.Equal(t, "operation", r.Ask.Field)
	require.Len(t, r.Ask.Options, 1)
	r = send(t, admin, r, "", opID, false)
	require.True(t, r.NeedsConfirm)
	require.Contains(t, strings.Join(r.Summary, " "), "keeps all its records")
	r = send(t, admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "is now archived")
	var after opModel.Operations
	require.NoError(t, db.First(&after, op.ID).Error)
	require.Equal(t, "archived", after.Status)
}
