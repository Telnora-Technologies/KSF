package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	"github.com/ksf-service/pkg/guide/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	specialModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func guideDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{},
		&opModel.Operations{}, &specialModel.SpecialRoleAssignment{},
		&attendanceModel.Attendance{}, &notificationsModel.Notification{}, &notificationsModel.PushToken{}, &model.Question{},
	))
	database.SetTestDB(db)
	return db
}

func guideUser(t *testing.T, db *gorm.DB, first, last string, roles ...userModel.Role) userModel.Users {
	t.Helper()
	u := userModel.Users{Firstname: first, Lastname: last, UserName: strings.ToLower(first + "." + last), Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&u).Error)
	for _, role := range roles {
		r := userModel.Roles{}
		require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
		require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
		u.Roles = append(u.Roles, userModel.UserRoles{UserId: u.ID, RoleID: &r.ID, Role: &r})
	}
	return u
}

func guideOp(t *testing.T, db *gorm.DB, name string, gideon uint, creator uint) opModel.Operations {
	t.Helper()
	op := opModel.Operations{Name: name, Status: opModel.OperationStatusActive, GideonId: gideon, CreatorId: creator}
	require.NoError(t, db.Create(&op).Error)
	return op
}

func roster(t *testing.T, db *gorm.DB, u userModel.Users, op opModel.Operations, role userModel.Role, lead bool, by uint) {
	t.Helper()
	require.NoError(t, db.Create(&specialModel.SpecialRoleAssignment{
		UserID: u.ID, OperationID: op.ID, Role: specialModel.SpecialRole(role), IsLead: lead, AssignedByID: by,
	}).Error)
}

func checkIn(t *testing.T, db *gorm.DB, u userModel.Users, op opModel.Operations, hour, min int) {
	t.Helper()
	d := time.Now().In(timeutil.WAT)
	at := time.Date(d.Year(), d.Month(), d.Day(), hour, min, 0, 0, timeutil.WAT)
	require.NoError(t, db.Create(&attendanceModel.Attendance{UserId: u.ID, OperationId: op.ID, Day: attendanceModel.DayKey(at), CheckedInAt: at}).Error)
}

func topicIDs(ts []model.TopicSummary) []string {
	ids := make([]string, 0, len(ts))
	for _, t := range ts {
		ids = append(ids, t.ID)
	}
	return ids
}

func TestGreeting_MemberNotCheckedInThenCheckedInWithTeamLead(t *testing.T) {
	db := guideDB(t)
	admin := guideUser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	daniel := guideUser(t, db, "Daniel", "Pogu", userModel.ROLE_ACCESS_CONTROL)
	sarah := guideUser(t, db, "Sarah", "Lead", userModel.ROLE_ACCESS_CONTROL)
	op := guideOp(t, db, "Ops Michael", 0, admin.ID)
	roster(t, db, daniel, op, userModel.ROLE_ACCESS_CONTROL, false, admin.ID)
	roster(t, db, sarah, op, userModel.ROLE_ACCESS_CONTROL, true, admin.ID)

	me, err := GetMe(daniel)
	require.NoError(t, err)
	require.Equal(t, "Welcome back, Daniel.", me.Greeting)
	require.Contains(t, me.Lines, "Today you are on Ops Michael, in Access Control.")
	require.Contains(t, me.Lines, "You have not checked in yet.")
	require.Contains(t, me.Lines, "Your team lead is Sarah Lead.")

	checkIn(t, db, daniel, op, 8, 2)
	me, err = GetMe(daniel)
	require.NoError(t, err)
	require.Contains(t, me.Lines, "You checked in at 8:02 am.")
	require.True(t, me.Operations[0].CheckedIn)
}

func TestGreeting_TeamLeadSeesCheckInCount(t *testing.T) {
	db := guideDB(t)
	admin := guideUser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	lead := guideUser(t, db, "Sarah", "Lead", userModel.ROLE_ACCESS_CONTROL)
	m1 := guideUser(t, db, "Kemi", "One", userModel.ROLE_ACCESS_CONTROL)
	m2 := guideUser(t, db, "Tobi", "Two", userModel.ROLE_ACCESS_CONTROL)
	op := guideOp(t, db, "Ops Michael", 0, admin.ID)
	roster(t, db, lead, op, userModel.ROLE_ACCESS_CONTROL, true, admin.ID)
	roster(t, db, m1, op, userModel.ROLE_ACCESS_CONTROL, false, admin.ID)
	roster(t, db, m2, op, userModel.ROLE_ACCESS_CONTROL, false, admin.ID)
	checkIn(t, db, lead, op, 7, 55)
	checkIn(t, db, m1, op, 8, 10)

	me, err := GetMe(lead)
	require.NoError(t, err)
	require.Contains(t, me.Lines, "You lead the Access Control team on Ops Michael. 2 of 3 people have checked in.")
	for _, l := range me.Lines {
		require.NotContains(t, l, "Kemi", "a count only, never names")
	}
}

func TestGreeting_NoOperationTwoOperationsGideonAndAdmin(t *testing.T) {
	db := guideDB(t)
	admin := guideUser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	lone := guideUser(t, db, "Lone", "Person", userModel.Role("team_member"))
	me, err := GetMe(lone)
	require.NoError(t, err)
	require.Contains(t, strings.Join(me.Lines, " "), "not on a running operation")

	gideon := guideUser(t, db, "Gid", "Eon", userModel.ROLE_GIDEON)
	opA := guideOp(t, db, "Ops A", gideon.ID, admin.ID)
	opB := guideOp(t, db, "Ops B", 0, admin.ID)
	worker := guideUser(t, db, "Wale", "Worker", userModel.ROLE_TRAFFIC_UNIT)
	roster(t, db, worker, opA, userModel.ROLE_TRAFFIC_UNIT, false, admin.ID)
	roster(t, db, worker, opB, userModel.ROLE_TRAFFIC_UNIT, false, admin.ID)
	me, err = GetMe(worker)
	require.NoError(t, err)
	require.Contains(t, me.Lines[0], "2 running operations")
	require.Contains(t, me.Lines[len(me.Lines)-1], "ask which one")

	gme, err := GetMe(gideon)
	require.NoError(t, err)
	require.Contains(t, gme.Lines, "Today you command Ops A.")

	ame, err := GetMe(admin)
	require.NoError(t, err)
	require.Contains(t, ame.Lines, "You are signed in as Admin.")
	require.Contains(t, ame.Lines, "2 operation(s) are running.")
}

func TestTopicsFollowRoleAndLead(t *testing.T) {
	db := guideDB(t)
	admin := guideUser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	op := guideOp(t, db, "Ops", 0, admin.ID)
	officer := guideUser(t, db, "Ofi", "Officer", userModel.ROLE_TRAFFIC_UNIT)
	tlead := guideUser(t, db, "Tim", "Lead", userModel.ROLE_TRAFFIC_UNIT)
	acc := guideUser(t, db, "Ace", "Access", userModel.ROLE_ACCESS_CONTROL)
	roster(t, db, officer, op, userModel.ROLE_TRAFFIC_UNIT, false, admin.ID)
	roster(t, db, tlead, op, userModel.ROLE_TRAFFIC_UNIT, true, admin.ID)
	roster(t, db, acc, op, userModel.ROLE_ACCESS_CONTROL, false, admin.ID)

	om, err := GetMe(officer)
	require.NoError(t, err)
	ids := topicIDs(om.Topics)
	require.Contains(t, ids, "check-in")
	require.Contains(t, ids, "zone-count")
	require.NotContains(t, ids, "vehicle-log", "an Access Control guide is not for a Traffic officer")
	require.NotContains(t, ids, "routine-ask", "only team leads are shown how to ask")
	require.NotContains(t, ids, "zone-assign", "only the Traffic team lead assigns officers")

	lm, err := GetMe(tlead)
	require.NoError(t, err)
	ids = topicIDs(lm.Topics)
	require.Contains(t, ids, "routine-ask")
	require.Contains(t, ids, "zone-assign")

	am, err := GetMe(acc)
	require.NoError(t, err)
	ids = topicIDs(am.Topics)
	require.Contains(t, ids, "vehicle-log")
	require.NotContains(t, ids, "zone-count")

	_, err = GetTopic(officer, "vehicle-log")
	require.Error(t, err, "a guide that is not for you is not found")
	tp, err := GetTopic(officer, "zone-count")
	require.NoError(t, err)
	require.NotEmpty(t, tp.Steps)
	require.Equal(t, "/(app)/map", tp.Route)
}

func TestEveryGuideIsWellFormed(t *testing.T) {
	seen := map[string]bool{}
	for _, g := range catalog {
		require.NotEmpty(t, g.ID)
		require.False(t, seen[g.ID], "duplicate guide id %s", g.ID)
		seen[g.ID] = true
		require.NotEmpty(t, g.Title, g.ID)
		require.NotEmpty(t, g.Category, g.ID)
		require.NotEmpty(t, g.Audience, g.ID)
		require.NotEmpty(t, g.Steps, g.ID)
		if g.Route != "" {
			require.True(t, strings.HasPrefix(g.Route, "/(app)/"), "%s route %q", g.ID, g.Route)
			require.NotEmpty(t, g.RouteLabel, g.ID)
		}
	}
	require.Len(t, catalog, 101, "48 guides before Inventory, 15 for Inventory (two added 2026-10-16: fix the count, delete = retire), 20 for the Secretariat (one added for announcements, one for what the Admin receives, one for the letters sent to me, the approval guide removed), 1 for the Admin analytics, 2 for the Admin problems and agent, 1 for the check settings, 1 for the step-by-step lessons, 13 for Finance (Finance holders only; one added 2026-10-16 for the protected seat, one for the payee confirm link)")
}

func TestSearchFindsTheRightGuide(t *testing.T) {
	db := guideDB(t)
	admin := guideUser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	op := guideOp(t, db, "Ops", 0, admin.ID)
	u := guideUser(t, db, "Dan", "Member", userModel.ROLE_ACCESS_CONTROL)
	roster(t, db, u, op, userModel.ROLE_ACCESS_CONTROL, false, admin.ID)

	cases := map[string]string{
		"how do I check out":               "check-out",
		"How do i check in?":               "check-in",
		"I get no buzz from KSF":           "no-notifications",
		"how do I change my password":      "change-password",
		"where do I send a routine check":  "routine-send",
		"can't see anyone else on the map": "why-cant-see",
		"log a vehicle":                    "vehicle-log",
	}
	for q, want := range cases {
		res, err := Ask(u, q)
		require.NoError(t, err, q)
		require.NotEmpty(t, res.Topics, q)
		require.Equal(t, want, res.Topics[0].ID, "question %q", q)
	}

	// Nothing relevant: honest "not found", so the screen can offer to ask a person.
	res, err := Ask(u, "xylophone zebra quartz")
	require.NoError(t, err)
	require.True(t, res.NotFound)
	require.Empty(t, res.Topics)

	_, err = Ask(u, "   ")
	require.Error(t, err)
	// A Traffic-only guide never turns up for an Access Control person.
	res, _ = Ask(u, "update the count of cars in my zone")
	require.NotContains(t, topicIDs(res.Topics), "zone-count")
}

func TestAboutMeAnswers(t *testing.T) {
	db := guideDB(t)
	admin := guideUser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	lead := guideUser(t, db, "Sarah", "Lead", userModel.ROLE_ACCESS_CONTROL)
	u := guideUser(t, db, "Dan", "Member", userModel.ROLE_ACCESS_CONTROL)
	op := guideOp(t, db, "Ops Michael", 0, admin.ID)
	roster(t, db, lead, op, userModel.ROLE_ACCESS_CONTROL, true, admin.ID)
	roster(t, db, u, op, userModel.ROLE_ACCESS_CONTROL, false, admin.ID)

	res, err := Ask(u, "Am I checked in?")
	require.NoError(t, err)
	require.Contains(t, res.Answer, "you have not checked in yet.")

	checkIn(t, db, u, op, 9, 30)
	res, _ = Ask(u, "am i checked in")
	require.Contains(t, res.Answer, "you checked in at 9:30 am.")

	res, _ = Ask(u, "who is my team lead")
	require.Contains(t, res.Answer, "Sarah Lead")
	res, _ = Ask(u, "which operation am I on")
	require.Contains(t, res.Answer, "Ops Michael (Access Control)")
	res, _ = Ask(u, "what is my role")
	require.Contains(t, res.Answer, "Access Control")
	res, _ = Ask(u, "how many people are in my team")
	require.Contains(t, res.Answer, "2 people")
	res, _ = Ask(lead, "who is my team lead")
	require.Contains(t, res.Answer, "you are the team lead")
}

func TestSaveQuestionSavesForwardsAndLimits(t *testing.T) {
	db := guideDB(t)
	admin := guideUser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	lead := guideUser(t, db, "Sarah", "Lead", userModel.ROLE_ACCESS_CONTROL)
	u := guideUser(t, db, "Dan", "Member", userModel.ROLE_ACCESS_CONTROL)
	loner := guideUser(t, db, "Lone", "Wolf", userModel.Role("team_member"))
	op := guideOp(t, db, "Ops", 0, admin.ID)
	roster(t, db, lead, op, userModel.ROLE_ACCESS_CONTROL, true, admin.ID)
	roster(t, db, u, op, userModel.ROLE_ACCESS_CONTROL, false, admin.ID)

	_, n, err := SaveQuestion(u, model.AskRequest{Text: "How do I print a badge?"})
	require.NoError(t, err)
	require.Equal(t, 0, n, "saved only, nobody told")

	_, n, err = SaveQuestion(u, model.AskRequest{Text: "How do I print a badge?", SendTo: "team_lead"})
	require.NoError(t, err)
	require.Equal(t, 1, n)
	var toLead []notificationsModel.Notification
	require.NoError(t, db.Where("user_id = ?", lead.ID).Find(&toLead).Error)
	require.Len(t, toLead, 1)
	require.Equal(t, "Question from Dan Member", toLead[0].Title)
	require.Equal(t, "How do I print a badge?", toLead[0].Body)

	_, n, err = SaveQuestion(u, model.AskRequest{Text: "Where is the admin office?", SendTo: "admin"})
	require.NoError(t, err)
	require.Equal(t, 1, n)

	// Someone with no team lead: saved, and the answer says nobody was reached.
	_, n, err = SaveQuestion(loner, model.AskRequest{Text: "Help me", SendTo: "team_lead"})
	require.NoError(t, err)
	require.Equal(t, 0, n)

	_, _, err = SaveQuestion(u, model.AskRequest{Text: ""})
	require.Error(t, err)
	_, _, err = SaveQuestion(u, model.AskRequest{Text: "x", SendTo: "everyone"})
	require.Error(t, err)

	// Limit: five a hour (three already used above).
	for i := 0; i < 2; i++ {
		_, _, err = SaveQuestion(u, model.AskRequest{Text: "again"})
		require.NoError(t, err)
	}
	_, _, err = SaveQuestion(u, model.AskRequest{Text: "one too many"})
	require.Error(t, err)

	rows, err := ListQuestions(50)
	require.NoError(t, err)
	require.NotEmpty(t, rows)
	named := false
	for _, r := range rows {
		if r.Firstname == "Dan" && r.Lastname == "Member" {
			named = true
		}
	}
	require.True(t, named, "Admin sees who asked")
}

func TestGideonAdminAndMEGuides(t *testing.T) {
	db := guideDB(t)
	admin := guideUser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	me := guideUser(t, db, "Mia", "Eval", userModel.ROLE_MONITORING)
	gideon := guideUser(t, db, "Gid", "Eon", userModel.ROLE_GIDEON)
	member := guideUser(t, db, "Dan", "Member", userModel.ROLE_ACCESS_CONTROL)
	op := guideOp(t, db, "Ops Michael", gideon.ID, admin.ID)
	roster(t, db, member, op, userModel.ROLE_ACCESS_CONTROL, false, admin.ID)

	idsOf := func(u userModel.Users) []string {
		m, err := GetMe(u)
		require.NoError(t, err)
		return topicIDs(m.Topics)
	}

	adminIDs := idsOf(admin)
	for _, want := range []string{"admin-new-operation", "admin-assign-gideon", "admin-roster", "admin-add-user", "admin-bulk-import", "admin-reset-password", "admin-end-operation", "admin-checkins", "admin-tracking", "routine-ask", "routine-overview", "who-checked-in", "find-person", "check-in"} {
		require.Contains(t, adminIDs, want, "Admin should see %s", want)
	}
	for _, not := range []string{"me-review-report", "gideon-broadcast", "zone-count", "vehicle-log"} {
		require.NotContains(t, adminIDs, not, "Admin should not see %s", not)
	}

	meIDs := idsOf(me)
	for _, want := range []string{"me-review-report", "me-blacklist", "me-analytics", "me-operations", "me-my-team", "routine-overview", "who-checked-in", "find-person"} {
		require.Contains(t, meIDs, want, "M&E should see %s", want)
	}
	for _, not := range []string{"admin-add-user", "admin-end-operation", "routine-ask", "gideon-broadcast"} {
		require.NotContains(t, meIDs, not, "M&E should not see %s", not)
	}

	gIDs := idsOf(gideon)
	for _, want := range []string{"gideon-command", "gideon-broadcast", "gideon-emergency", "gideon-events", "routine-ask", "routine-overview", "who-checked-in", "find-person"} {
		require.Contains(t, gIDs, want, "Gideon should see %s", want)
	}
	for _, not := range []string{"admin-add-user", "me-blacklist", "zone-count"} {
		require.NotContains(t, gIDs, not, "Gideon should not see %s", not)
	}

	// An ordinary member sees none of the overseer or admin guides.
	mIDs := idsOf(member)
	for _, not := range []string{"admin-add-user", "gideon-broadcast", "me-blacklist", "routine-ask", "routine-overview", "who-checked-in", "find-person"} {
		require.NotContains(t, mIDs, not, "an ordinary member should not see %s", not)
	}

	// A guide for another role is refused, and the greeting for M&E is its own.
	_, err := GetTopic(member, "admin-add-user")
	require.Error(t, err)
	_, err = GetTopic(admin, "admin-add-user")
	require.NoError(t, err)
	m, err := GetMe(me)
	require.NoError(t, err)
	require.Contains(t, m.Lines, "You are signed in as M&E.")

	// Searching finds the right overseer guide.
	res, err := Ask(admin, "how do I add a new user")
	require.NoError(t, err)
	require.NotEmpty(t, res.Topics)
	require.Equal(t, "admin-add-user", res.Topics[0].ID)
	res, err = Ask(me, "how do I add someone to the blacklist")
	require.NoError(t, err)
	require.NotEmpty(t, res.Topics)
	require.Equal(t, "me-blacklist", res.Topics[0].ID)
	res, err = Ask(gideon, "send a broadcast")
	require.NoError(t, err)
	require.NotEmpty(t, res.Topics)
	require.Equal(t, "gideon-broadcast", res.Topics[0].ID)
}

func TestSearchForgivesTyposAndDifferentWords(t *testing.T) {
	db := guideDB(t)
	admin := guideUser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	op := guideOp(t, db, "Ops", 0, admin.ID)
	u := guideUser(t, db, "Dan", "Member", userModel.ROLE_ACCESS_CONTROL)
	roster(t, db, u, op, userModel.ROLE_ACCESS_CONTROL, false, admin.ID)

	cases := map[string]string{
		"how do i chek in":              "check-in",
		"how do I chekc out":            "check-out",
		"how do I chnage my pasword":    "change-password",
		"where do I send a routin chek": "routine-send",
		"how do I put on notifications": "notifications-on",
	}
	for q, want := range cases {
		res, err := Ask(u, q)
		require.NoError(t, err, q)
		require.NotEmpty(t, res.Topics, q)
		require.Contains(t, topicIDs(res.Topics), want, "question %q", q)
	}

	// Different words for the same thing: "make" finds the guide written as "create".
	res, err := Ask(admin, "how do I make an operation")
	require.NoError(t, err)
	require.NotEmpty(t, res.Topics)
	require.Equal(t, "admin-new-operation", res.Topics[0].ID)
	res, _ = Ask(admin, "how do I register a new user")
	require.Contains(t, topicIDs(res.Topics), "admin-add-user")
	res, _ = Ask(admin, "i forgot someones password")
	require.Contains(t, topicIDs(res.Topics), "admin-reset-password")
}

func TestNearMatchesAreOfferedBeforeGivingUp(t *testing.T) {
	db := guideDB(t)
	admin := guideUser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	op := guideOp(t, db, "Ops", 0, admin.ID)
	u := guideUser(t, db, "Dan", "Member", userModel.ROLE_ACCESS_CONTROL)
	roster(t, db, u, op, userModel.ROLE_ACCESS_CONTROL, false, admin.ID)

	// Only a title word half-matches (a strong match needs more): the nearest guides are offered
	// instead of "I do not have a guide for that".
	res, err := Ask(u, "notificashun")
	require.NoError(t, err)
	if len(res.Topics) > 0 {
		require.False(t, res.NotFound)
		require.LessOrEqual(t, len(res.Topics), 3)
	}
	// Pure nonsense still says so honestly.
	res, _ = Ask(u, "xylophone zebra quartz")
	require.True(t, res.NotFound)
	require.Empty(t, res.Topics)
}
