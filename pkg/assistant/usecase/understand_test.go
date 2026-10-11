package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"github.com/stretchr/testify/require"
)

func TestFuzzyWordsForgiveTyposButNotShortWords(t *testing.T) {
	require.True(t, fuzzyEq("michel", "michael"))
	require.True(t, fuzzyEq("danty", "dante"))
	require.True(t, fuzzyEq("operaton", "operation"))
	require.False(t, fuzzyEq("ada", "ade"), "three-letter words must match exactly")
	require.False(t, fuzzyEq("traffic", "graphic"))
	require.False(t, fuzzyEq("roster", "poster12"))
}

func TestACompleteSentenceFillsInEveryQuestion(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	dante := asstUser(t, db, "Dante", "Pogu", "d.pogu")
	op := opModel.Operations{Name: "Ops Michael", Venue: "v", EventDate: "2030-01-01", CreatorId: admin.ID, Status: "active"}
	require.NoError(t, db.Create(&op).Error)

	r := send(t, admin, model.Response{}, "put Dante Pogu on Ops Michael as traffic team lead", "", false)
	require.Equal(t, "add-roster", r.Flow)
	require.True(t, r.NeedsConfirm, "everything was in the sentence: straight to the summary. "+said(r))
	require.Equal(t, numStr(op.ID), r.Fields["operation"])
	require.Equal(t, "traffic_unit", r.Fields["role"])
	require.Equal(t, numStr(dante.ID), r.Fields["person"])
	require.Equal(t, "yes", r.Fields["lead"])
	require.Contains(t, said(r), "I understood:")
	require.Contains(t, strings.Join(r.Summary, " "), "Dante Pogu")

	var n int64
	db.Model(&srModel.SpecialRoleAssignment{}).Count(&n)
	require.Zero(t, n, "nothing happens until the Admin says Yes")
}

func TestOnlyWhatIsMissingIsAsked(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	asstUser(t, db, "Dante", "Pogu", "d.pogu")
	op := opModel.Operations{Name: "Ops Michael", Venue: "v", EventDate: "2030-01-01", CreatorId: admin.ID, Status: "active"}
	require.NoError(t, db.Create(&op).Error)

	r := send(t, admin, model.Response{}, "add dante to ops michael surveillance", "", false)
	require.Equal(t, "add-roster", r.Flow)
	require.Equal(t, "lead", r.Ask.Field, "only the team-lead question is left")
	require.Equal(t, "surveillance", r.Fields["role"])
}

func TestTyposAreForgiven(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	dante := asstUser(t, db, "Dante", "Pogu", "d.pogu")
	op := opModel.Operations{Name: "Ops Michael", Venue: "v", EventDate: "2030-01-01", CreatorId: admin.ID, Status: "active"}
	require.NoError(t, db.Create(&op).Error)

	r := send(t, admin, model.Response{}, "asign danty pogu to ops michel as traffic leed", "", false)
	require.Equal(t, "add-roster", r.Flow, said(r))
	require.Equal(t, numStr(dante.ID), r.Fields["person"])
	require.Equal(t, numStr(op.ID), r.Fields["operation"])
	require.Equal(t, "traffic_unit", r.Fields["role"])

	// A typed, misspelt name in a name question offers near matches.
	r = send(t, admin, model.Response{}, "reset password", "", false)
	r = send(t, admin, r, "danty", "", false)
	require.Contains(t, said(r), "Did you mean")
	require.Len(t, r.Ask.Options, 1)
	require.Contains(t, r.Ask.Options[0].Label, "Dante Pogu")
}

func TestAmbiguousNameOffersTheCandidates(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	asstUser(t, db, "Daniel", "One", "d.one")
	asstUser(t, db, "Daniel", "Two", "d.two")
	r := send(t, admin, model.Response{}, "reset password for daniel", "", false)
	require.Equal(t, "reset-password", r.Flow)
	require.Equal(t, "person", r.Ask.Field)
	require.Len(t, r.Ask.Options, 2, "both Daniels are offered at once")
	require.Contains(t, said(r), "Tap the right one")
}

func TestCreateOperationFromOneSentence(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	day := time.Now().In(timeutil.WAT).AddDate(0, 0, 3)
	date := day.Format("2006-01-02")

	r := send(t, admin, model.Response{}, `create an operation called "Harvest Night" at Convention Center on `+date+` from 9am to 5pm`, "", false)
	require.Equal(t, "create-operation", r.Flow, said(r))
	require.Equal(t, "Harvest Night", r.Fields["name"])
	require.Equal(t, "Convention Center", r.Fields["venue"])
	require.Equal(t, date, r.Fields["date"])
	require.Equal(t, "09:00", r.Fields["start_time"])
	require.Equal(t, "17:00", r.Fields["end_time"])
	require.Equal(t, "end_date", r.Ask.Field, "only whether it runs past one day is left to ask")
	r = send(t, admin, r, "", model.Skip, false)
	require.True(t, r.NeedsConfirm)
}

func TestDatesAndTimesInSentences(t *testing.T) {
	x := extractFacts("starts tomorrow, from 8:30 am to 6 pm")
	require.Len(t, x.dates, 1)
	require.Equal(t, time.Now().In(timeutil.WAT).AddDate(0, 0, 1).Format("2006-01-02"), x.dates[0].date)
	require.Equal(t, "08:30", x.startTime)
	require.Equal(t, "18:00", x.endTime)

	x = extractFacts("from 12 october 2031 to 14 october 2031")
	require.Len(t, x.dates, 2)
	require.Equal(t, "2031-10-12", x.dates[0].date)
	require.Equal(t, "2031-10-14", x.dates[1].date)

	x = extractFacts("on friday at 7pm")
	require.Len(t, x.dates, 1)
	require.Equal(t, time.Friday, mustWeekday(t, x.dates[0].date))
	require.Equal(t, "19:00", x.startTime)
}

func mustWeekday(t *testing.T, d string) time.Weekday {
	t.Helper()
	tm, err := time.Parse("2006-01-02", d)
	require.NoError(t, err)
	return tm.Weekday()
}

func TestAddUserFromASentence(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	r := send(t, admin, model.Response{}, "add a user Sade Bello username s.bello phone 08031234567", "", false)
	require.Equal(t, "add-user", r.Flow)
	require.Equal(t, "Sade", r.Fields["firstname"])
	require.Equal(t, "Bello", r.Fields["lastname"])
	require.Equal(t, "s.bello", r.Fields["username"])
	require.Equal(t, "08031234567", r.Fields["phone"])
	require.True(t, r.NeedsConfirm, said(r))
}

func TestWhereIsAnswersInOneGo(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	asstUser(t, db, "Dante", "Pogu", "d.pogu")
	r := send(t, admin, model.Response{}, "where is dante", "", false)
	require.True(t, r.Done, "a look-up whose question was in the sentence answers at once: "+said(r))
	require.Contains(t, said(r), "Dante Pogu")
}

func TestTheActionIsReadFromTheSentenceWithATypo(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	op := opModel.Operations{Name: "Ops Michael", Venue: "v", EventDate: "2030-01-01", CreatorId: admin.ID, Status: "active"}
	require.NoError(t, db.Create(&op).Error)
	r := send(t, admin, model.Response{}, "archived the operation ops michel", "", false)
	require.Equal(t, "change-operation", r.Flow, said(r))
	require.Equal(t, "archive", r.Fields["action"])
	require.True(t, r.NeedsConfirm, said(r))
}

func TestBriefingShowsWhatNeedsAttentionWithFixButtons(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)

	// Nothing wrong yet.
	r := send(t, admin, model.Response{}, "", "", false)
	require.Contains(t, said(r), "Nothing needs your attention")

	tomorrow := time.Now().In(timeutil.WAT).AddDate(0, 0, 1).Format("2006-01-02")
	soon := opModel.Operations{Name: "Ops Soon", Venue: "v", EventDate: tomorrow, StartTime: "09:00", EndTime: "17:00", CreatorId: admin.ID, Status: opModel.OperationStatusScheduled}
	running := opModel.Operations{Name: "Ops Running", Venue: "v", EventDate: time.Now().In(timeutil.WAT).Format("2006-01-02"), StartTime: "00:00", EndTime: "23:59", CreatorId: admin.ID, Status: opModel.OperationStatusActive}
	require.NoError(t, db.Create(&soon).Error)
	require.NoError(t, db.Create(&running).Error)
	member := asstUser(t, db, "Kemi", "One", "k.one", userModel.ROLE_ACCESS_CONTROL)
	other := asstUser(t, db, "Tobi", "Two", "t.two", userModel.ROLE_ACCESS_CONTROL)
	for _, u := range []userModel.Users{member, other} {
		require.NoError(t, db.Create(&srModel.SpecialRoleAssignment{UserID: u.ID, OperationID: running.ID, Role: "access_control", AssignedByID: admin.ID}).Error)
	}
	at := time.Now().In(timeutil.WAT)
	require.NoError(t, db.Create(&attendanceModel.Attendance{UserId: member.ID, OperationId: running.ID, Day: attendanceModel.DayKey(at), CheckedInAt: at}).Error)

	r = send(t, admin, model.Response{}, "", "", false)
	text := said(r)
	require.Contains(t, text, "Ops Soon is scheduled to start")
	require.Contains(t, text, "no Gideon yet")
	require.Contains(t, text, "nobody on the roster")
	require.Contains(t, text, "Ops Running is running with no Gideon")
	require.Contains(t, text, "Ops Running: 1 of 2 people on the roster have not checked in yet")

	var flowsOffered []string
	for _, o := range r.Menu {
		if strings.HasPrefix(o.Value, "fix-") || strings.HasPrefix(o.Value, "who-") {
			flowsOffered = append(flowsOffered, o.Flow+":"+o.Fields["operation"])
		}
	}
	require.Contains(t, flowsOffered, "assign-gideon:"+numStr(soon.ID))
	require.Contains(t, flowsOffered, "assign-gideon:"+numStr(running.ID))
	require.Contains(t, flowsOffered, "who-checked-in:"+numStr(running.ID))

	// Asking for it by name gives the same picture.
	r = send(t, admin, model.Response{}, "what needs my attention", "", false)
	require.Equal(t, "briefing", r.Flow)
	require.True(t, r.Done)
	require.Contains(t, said(r), "need your attention")

	// A fix button starts the action with the operation already chosen.
	r = send(t, admin, model.Response{Flow: "assign-gideon", Fields: map[string]string{"operation": numStr(soon.ID)}}, "", "", false)
	require.Equal(t, "person", r.Ask.Field)
	_ = model.Skip
}

func TestAnOperationNameIsNeverMistakenForAnAction(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	op := opModel.Operations{Name: "Smart Show", Venue: "v", EventDate: "2030-01-01", CreatorId: admin.ID, Status: "active"}
	require.NoError(t, db.Create(&op).Error)
	// "smart" is one letter away from "start": it is part of the operation's name, not an action.
	r := send(t, admin, model.Response{}, "archved smart show", "", false)
	require.Equal(t, "change-operation", r.Flow, said(r))
	require.Equal(t, "archive", r.Fields["action"])
	require.Equal(t, numStr(op.ID), r.Fields["operation"])
}
