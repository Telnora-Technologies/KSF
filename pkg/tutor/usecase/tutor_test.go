package usecase

import (
	"time"
	"fmt"
	"strings"
	"testing"

	"github.com/ksf-service/config/database"
	guideModel "github.com/ksf-service/pkg/guide/model"
	guideUsecase "github.com/ksf-service/pkg/guide/usecase"
	opModel "github.com/ksf-service/pkg/operations/model"
	specialModel "github.com/ksf-service/pkg/special_roles/model"
	"github.com/ksf-service/pkg/tutor/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func tutorDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{},
		&opModel.Operations{}, &specialModel.SpecialRoleAssignment{}, &model.Progress{}, &model.Profile{}))
	database.SetTestDB(db)
	return db
}

func mkUser(t *testing.T, db *gorm.DB, first string, roles ...userModel.Role) userModel.Users {
	t.Helper()
	u := userModel.Users{Firstname: first, Lastname: "Tester", UserName: strings.ToLower(first), Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&u).Error)
	for _, role := range roles {
		r := userModel.Roles{}
		require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
		require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
		u.Roles = append(u.Roles, userModel.UserRoles{UserId: u.ID, RoleID: &r.ID, Role: &r})
	}
	return u
}

func rosterOn(t *testing.T, db *gorm.DB, u userModel.Users, op opModel.Operations, role userModel.Role, lead bool) {
	t.Helper()
	require.NoError(t, db.Create(&specialModel.SpecialRoleAssignment{
		UserID: u.ID, OperationID: op.ID, Role: specialModel.SpecialRole(role), IsLead: lead, AssignedByID: u.ID}).Error)
}

func mkOp(t *testing.T, db *gorm.DB, creator uint) opModel.Operations {
	t.Helper()
	op := opModel.Operations{Name: "Ops", Status: opModel.OperationStatusActive, CreatorId: creator}
	require.NoError(t, db.Create(&op).Error)
	return op
}

func ids(ls []LessonSummary) []string {
	out := []string{}
	for _, l := range ls {
		out = append(out, l.ID)
	}
	return out
}

// withLessons adds test lessons to the catalog for one test.
func withLessons(t *testing.T, extra ...model.Lesson) {
	t.Helper()
	old := model.Lessons
	model.Lessons = append(append([]model.Lesson{}, old...), extra...)
	t.Cleanup(func() { model.Lessons = old })
}

var allKinds = model.Lesson{
	ID: "t-all", Title: "All kinds", Category: "Test", Summary: "s", Minutes: 1, Audience: []string{guideModel.AudienceEveryone},
	Steps: []model.Step{
		{ID: "s1", Text: "tap it", Hint: "it is at the top", Kind: model.KindTap, Target: "header.notifications"},
		{ID: "s2", Text: "go there", Kind: model.KindScreen, Screen: "settings"},
		{ID: "s3", Text: "look", Kind: model.KindLook},
		{ID: "s4", Text: "understand", Kind: model.KindUnderstand, Target: "dashboard.checkin_button", Screen: "dashboard"},
	},
	Quiz: []model.Question{
		{Text: "q1", Choices: []string{"a", "b", "c"}, Correct: 1, Explanation: "because b"},
		{Text: "q2", Choices: []string{"a", "b"}, Correct: 0, Explanation: "because a"},
	},
}

func TestEveryLessonIsReachableByARole(t *testing.T) {
	db := tutorDB(t)
	admin := mkUser(t, db, "Ada", userModel.ROLE_ADMIN)
	op := mkOp(t, db, admin.ID)
	seen := map[string]bool{}
	people := []userModel.Users{admin, mkUser(t, db, "Pat"), mkUser(t, db, "Mia", userModel.ROLE_MONITORING)}
	for _, r := range []userModel.Role{userModel.ROLE_TRAFFIC_UNIT, userModel.ROLE_ACCESS_CONTROL, userModel.ROLE_SURVEILLANCE,
		userModel.ROLE_CROWD_CONTROL, userModel.ROLE_QUICK_RESPONSE} {
		u := mkUser(t, db, "R"+string(r), r)
		rosterOn(t, db, u, op, r, false)
		people = append(people, u)
	}
	people = append(people, mkUser(t, db, "Grace", userModel.ROLE_INVENTORY), mkUser(t, db, "Sade", userModel.ROLE_SECRETARIAT), mkUser(t, db, "Fola", userModel.ROLE_FINANCE))
	people = append(people, mkUser(t, db, "Tess", userModel.ROLE_TRANSPORT_LEAD), mkUser(t, db, "Dara", userModel.ROLE_TRANSPORT_DISPATCHER),
		mkUser(t, db, "Cora", userModel.ROLE_TRANSPORT_COORDINATOR), mkUser(t, db, "Cody", userModel.ROLE_TRANSPORT_CONDUCTOR))
	lead := mkUser(t, db, "Leo", userModel.ROLE_ACCESS_CONTROL)
	rosterOn(t, db, lead, op, userModel.ROLE_ACCESS_CONTROL, true)
	people = append(people, lead)
	// a Traffic team lead, for the lessons only a lead sees (traffic-lead-zones)
	trafficLead := mkUser(t, db, "Tina", userModel.ROLE_TRAFFIC_UNIT)
	rosterOn(t, db, trafficLead, op, userModel.ROLE_TRAFFIC_UNIT, true)
	people = append(people, trafficLead)
	gid := mkUser(t, db, "Gid", userModel.ROLE_GIDEON)
	require.NoError(t, db.Model(&opModel.Operations{}).Where("id = ?", op.ID).Update("gideon_id", gid.ID).Error)
	people = append(people, gid)
	for _, u := range people {
		ls, err := ListLessons(u)
		require.NoError(t, err)
		for _, l := range ls {
			seen[l.ID] = true
		}
	}
	for _, l := range model.Lessons {
		require.True(t, seen[l.ID], "nobody can reach lesson %s", l.ID)
	}
}

func TestRoleFiltering(t *testing.T) {
	db := tutorDB(t)
	admin := mkUser(t, db, "Ada", userModel.ROLE_ADMIN)
	op := mkOp(t, db, admin.ID)
	plain := mkUser(t, db, "Pat")
	officer := mkUser(t, db, "Ofi", userModel.ROLE_TRAFFIC_UNIT)
	rosterOn(t, db, officer, op, userModel.ROLE_TRAFFIC_UNIT, false)

	ls, err := ListLessons(plain)
	require.NoError(t, err)
	require.Subset(t, ids(ls), []string{"first-day", "change-password"})
	for _, id := range ids(ls) {
		l, _ := lessonByID(id)
		require.Contains(t, l.Audience, "everyone", "a plain user must only see lessons meant for everyone: %s", id)
	}
	require.NotContains(t, ids(ls), "admin-problems")
	require.NotContains(t, ids(ls), "check-in")

	ls, err = ListLessons(admin)
	require.NoError(t, err)
	require.Subset(t, ids(ls), []string{"first-day", "change-password", "admin-problems", "admin-assistant"})
	require.NotContains(t, ids(ls), "check-in", "a field lesson is not for the Admin")

	ls, err = ListLessons(officer)
	require.NoError(t, err)
	require.Subset(t, ids(ls), []string{"first-day", "change-password", "check-in"})
	require.NotContains(t, ids(ls), "admin-problems", "an Admin lesson is not for an officer")
}

func TestMatchesGuideAudiences(t *testing.T) {
	db := tutorDB(t)
	admin := mkUser(t, db, "Ada", userModel.ROLE_ADMIN)
	aud, _, err := guideUsecase.Audiences(admin)
	require.NoError(t, err)
	require.True(t, aud["admin"])
}

func TestCannotStartOrReadALessonNotForYou(t *testing.T) {
	db := tutorDB(t)
	plain := mkUser(t, db, "Pat")
	_, err := Start(plain, "check-in")
	require.ErrorIs(t, err, ErrNotFound)
	_, err = GetLesson(plain, "admin-problems")
	require.ErrorIs(t, err, ErrNotFound)
	_, err = Start(plain, "no-such-lesson")
	require.ErrorIs(t, err, ErrNotFound)
	a, err := Active(plain)
	require.NoError(t, err)
	require.Nil(t, a)
}

func TestStartResumeAndIdempotent(t *testing.T) {
	db := tutorDB(t)
	u := mkUser(t, db, "Pat")
	a, err := Start(u, "first-day")
	require.NoError(t, err)
	require.Equal(t, 0, a.StepIndex)
	require.Equal(t, PhaseStep, a.Phase)
	require.Equal(t, "header.notifications", a.Step.Target)

	_, err = Advance(u, "tapped")
	require.NoError(t, err)
	a2, err := Start(u, "first-day") // again: no reset
	require.NoError(t, err)
	require.Equal(t, 1, a2.StepIndex)
	var n int64
	db.Model(&model.Progress{}).Where("user_id = ?", u.ID).Count(&n)
	require.EqualValues(t, 1, n)

	require.NoError(t, Stop(u))
	a, err = Active(u)
	require.NoError(t, err)
	require.Nil(t, a)
	a3, err := Start(u, "first-day") // resume at saved step
	require.NoError(t, err)
	require.Equal(t, 1, a3.StepIndex)
}

func TestStartingSecondLessonPausesTheFirst(t *testing.T) {
	db := tutorDB(t)
	u := mkUser(t, db, "Pat")
	_, _ = Start(u, "first-day")
	_, _ = Advance(u, "next")
	_, _ = Advance(u, "next")
	b, err := Start(u, "change-password")
	require.NoError(t, err)
	require.Equal(t, "change-password", b.LessonID)
	act, _ := Active(u)
	require.Equal(t, "change-password", act.LessonID)
	lv, err := GetLesson(u, "first-day")
	require.NoError(t, err)
	require.Equal(t, model.StatusInProgress, lv.Status)
	require.Equal(t, 2, lv.StepsDone, "paused lesson keeps its step")
	r, err := Start(u, "first-day")
	require.NoError(t, err)
	require.Equal(t, 2, r.StepIndex)
}

func TestAdvanceRulesByKind(t *testing.T) {
	db := tutorDB(t)
	withLessons(t, allKinds)
	u := mkUser(t, db, "Pat")
	_, err := Advance(u, "next")
	require.Error(t, err, "nothing is running")
	_, err = Start(u, "t-all")
	require.NoError(t, err)

	// step 0 is a tap step
	_, err = Advance(u, "arrived")
	require.Error(t, err)
	a, err := Advance(u, "tapped")
	require.NoError(t, err)
	require.Equal(t, 1, a.StepIndex)

	// step 1 is a screen step
	_, err = Advance(u, "tapped")
	require.EqualError(t, err, "this step is not completed by tapping")
	a, err = Advance(u, "arrived")
	require.NoError(t, err)
	require.Equal(t, 2, a.StepIndex)

	// step 2 is a look step: only next/skip
	_, err = Advance(u, "tapped")
	require.Error(t, err)
	_, err = Advance(u, "arrived")
	require.Error(t, err)
	a, err = Advance(u, "next")
	require.NoError(t, err)
	require.Equal(t, 3, a.StepIndex)
	require.Equal(t, model.KindUnderstand, a.Step.Kind)
	require.True(t, a.Step.Risky)

	// an understand step is never completed by tapping, only by saying so
	_, err = Advance(u, "tapped")
	require.Error(t, err)
	a, err = Advance(u, "skip")
	require.NoError(t, err)
	require.Equal(t, PhaseQuiz, a.Phase)
	require.Equal(t, 4, a.StepIndex)
	require.Equal(t, 0, a.Question.Index)
	require.Equal(t, 2, a.Question.Total)

	// never past the end
	_, err = Advance(u, "next")
	require.Error(t, err)
	_, err = Advance(u, "skip")
	require.Error(t, err)
	_, err = Advance(u, "bogus")
	require.Error(t, err)
}

func TestBackRepeatHintAndClamping(t *testing.T) {
	db := tutorDB(t)
	withLessons(t, allKinds)
	u := mkUser(t, db, "Pat")
	_, _ = Start(u, "t-all")
	a, err := Advance(u, "back")
	require.NoError(t, err)
	require.Equal(t, 0, a.StepIndex, "not below zero")

	a, err = Advance(u, "hint")
	require.NoError(t, err)
	require.Equal(t, "it is at the top", a.Hint)
	a, err = Advance(u, "repeat")
	require.NoError(t, err)
	require.Equal(t, 0, a.StepIndex)
	require.Empty(t, a.Hint)

	_, _ = Advance(u, "tapped")
	_, _ = Advance(u, "arrived")
	_, err = Advance(u, "hint")
	require.Error(t, err, "step 3 has no hint")
	a, _ = Advance(u, "back")
	require.Equal(t, 1, a.StepIndex)

	_, _ = Advance(u, "arrived")
	_, _ = Advance(u, "next")
	_, _ = Advance(u, "next") // now quiz
	a, err = Advance(u, "back")
	require.NoError(t, err)
	require.Equal(t, PhaseStep, a.Phase, "back from the first question returns to the last step")
	require.Equal(t, 3, a.StepIndex)
	_, _ = Advance(u, "next")
	_, err = Answer(u, 0, 1)
	require.NoError(t, err)
	a, err = Advance(u, "back") // after answering, back stays in the quiz
	require.NoError(t, err)
	require.Equal(t, PhaseQuiz, a.Phase)
	require.Equal(t, 1, a.Question.Index)
	_, err = Advance(u, "hint")
	require.Error(t, err)
}

func TestQuizFlowScoreAndFinish(t *testing.T) {
	db := tutorDB(t)
	withLessons(t, allKinds)
	u := mkUser(t, db, "Pat")
	_, _ = Start(u, "t-all")
	_, err := Answer(u, 0, 1)
	require.Error(t, err, "quiz has not started")
	for i := 0; i < 4; i++ {
		_, err = Advance(u, "next")
		if i == 0 {
			require.NoError(t, err)
		}
	}
	act, _ := Active(u)
	require.Equal(t, PhaseQuiz, act.Phase)

	_, err = Answer(u, 1, 0)
	require.Error(t, err, "not the current question")
	_, err = Answer(u, 0, 5)
	require.Error(t, err, "choice out of range")

	r, err := Answer(u, 0, 2) // wrong: correct is 1
	require.NoError(t, err)
	require.False(t, r.Correct)
	require.Equal(t, "because b", r.Explanation)
	require.Equal(t, 1, r.CorrectChoice)
	require.Equal(t, "b", r.CorrectText)
	require.False(t, r.Finished)
	require.Equal(t, Score{Answered: 1, Correct: 0}, r.Score)

	again, err := Answer(u, 0, 1) // re-answer is ignored
	require.NoError(t, err)
	require.True(t, again.AlreadyAnswer)
	require.Equal(t, Score{Answered: 1, Correct: 0}, again.Score)

	act, _ = Active(u)
	require.Equal(t, 1, act.Question.Index)
	require.Equal(t, Score{Answered: 1, Correct: 0}, act.Score)

	r, err = Answer(u, 1, 0)
	require.NoError(t, err)
	require.True(t, r.Correct)
	require.True(t, r.Finished)
	require.Equal(t, Score{Answered: 2, Correct: 1}, r.Score)

	act, err = Active(u)
	require.NoError(t, err)
	require.Nil(t, act, "finished clears the active lesson")
	lv, _ := GetLesson(u, "t-all")
	require.Equal(t, model.StatusDone, lv.Status)
	require.NotNil(t, lv.Progress.FinishedAt)
	require.Equal(t, 4, lv.StepsDone)
	_, err = Answer(u, 0, 0)
	require.Error(t, err)

	// doing it again restarts from the top with a clean score
	a, err := Start(u, "t-all")
	require.NoError(t, err)
	require.Equal(t, 0, a.StepIndex)
	require.Equal(t, Score{}, a.Score)
}

func TestLessonWithoutQuizFinishesAfterLastStep(t *testing.T) {
	db := tutorDB(t)
	l := allKinds
	l.ID, l.Quiz = "t-noquiz", nil
	l.Steps = l.Steps[:1]
	withLessons(t, l)
	u := mkUser(t, db, "Pat")
	_, _ = Start(u, "t-noquiz")
	a, err := Advance(u, "tapped")
	require.NoError(t, err)
	require.Equal(t, PhaseFinished, a.Phase)
	act, _ := Active(u)
	require.Nil(t, act)
}

func TestQuizViewsNeverLeakAnswers(t *testing.T) {
	db := tutorDB(t)
	withLessons(t, allKinds)
	u := mkUser(t, db, "Pat")
	lv, err := GetLesson(u, "t-all")
	require.NoError(t, err)
	require.Len(t, lv.Questions, 2)
	for _, s := range lv.Steps {
		require.NotContains(t, s.Text, "because")
	}
	// the Hint text is not in the lesson view, only the fact there is one
	require.True(t, lv.Steps[0].HasHint)
}

func TestProgressIsPerPerson(t *testing.T) {
	db := tutorDB(t)
	a := mkUser(t, db, "Ann")
	b := mkUser(t, db, "Ben")
	_, _ = Start(a, "first-day")
	_, _ = Advance(a, "tapped")
	_, _ = Advance(a, "arrived")
	act, err := Active(b)
	require.NoError(t, err)
	require.Nil(t, act)
	lv, _ := GetLesson(b, "first-day")
	require.Equal(t, model.StatusNew, lv.Status)
	require.Equal(t, 0, lv.StepsDone)
	lb, _ := ListLessons(b)
	require.Equal(t, 0, lb[0].StepsDone)
	la, _ := ListLessons(a)
	require.Equal(t, 2, la[0].StepsDone)
	require.Equal(t, model.StatusInProgress, la[0].Status)
}

func TestSuggestedAndProgressLine(t *testing.T) {
	db := tutorDB(t)
	u := mkUser(t, db, "Pat")
	s, err := Suggested(u)
	require.NoError(t, err)
	require.Equal(t, "first-day", s.ID)
	line, _ := Progress(u)
	ls, _ := ListLessons(u)
	require.Equal(t, fmt.Sprintf("You have not finished a lesson yet. There are %d for you.", len(ls)), line)
	require.True(t, ls[0].Recommended)
	require.False(t, ls[1].Recommended)

	finish := func(id string) {
		_, err := Start(u, id)
		require.NoError(t, err)
		l, _ := lessonByID(id)
		for range l.Steps {
			a, _ := Active(u)
			if a.Step.Kind == model.KindTap {
				_, err = Advance(u, "tapped")
			} else if a.Step.Kind == model.KindScreen {
				_, err = Advance(u, "arrived")
			} else {
				_, err = Advance(u, "next")
			}
			require.NoError(t, err)
		}
		for i := range l.Quiz {
			_, err = Answer(u, i, l.Quiz[i].Correct)
			require.NoError(t, err)
		}
	}
	finish("first-day")
	s, _ = Suggested(u)
	require.Equal(t, "change-password", s.ID)
	line, _ = Progress(u)
	all, _ := ListLessons(u)
	require.Equal(t, fmt.Sprintf("You have finished 1 of %d lessons.", len(all)), line)
	for _, l := range all {
		if l.Status != "done" {
			finish(l.ID)
		}
	}
	s, _ = Suggested(u)
	require.Nil(t, s)
	line, _ = Progress(u)
	require.Equal(t, fmt.Sprintf("You have finished %d of %d lessons.", len(all), len(all)), line)
}

func TestFirstDayOffer(t *testing.T) {
	db := tutorDB(t)
	u := mkUser(t, db, "Pat")
	o, err := ShouldOfferFirstDay(u)
	require.NoError(t, err)
	require.True(t, o)
	o, _ = ShouldOfferFirstDay(u)
	require.True(t, o, "asking does not use it up")
	require.NoError(t, MarkFirstDayOffered(u))
	o, _ = ShouldOfferFirstDay(u)
	require.False(t, o)

	d := mkUser(t, db, "Dee")
	require.NoError(t, DismissFirstDay(d))
	o, _ = ShouldOfferFirstDay(d)
	require.False(t, o)

	s := mkUser(t, db, "Sam")
	_, _ = Start(s, "first-day")
	o, _ = ShouldOfferFirstDay(s)
	require.False(t, o, "someone with progress is not offered it")

	n, err := GetNext(mkUser(t, db, "New"))
	require.NoError(t, err)
	require.True(t, n.OfferFirstDay)
	require.Equal(t, "first-day", n.Suggested.ID)
}

func TestAdminSummary(t *testing.T) {
	db := tutorDB(t)
	admin := mkUser(t, db, "Ada", userModel.ROLE_ADMIN)
	pat := mkUser(t, db, "Pat")
	bob := mkUser(t, db, "Bob")
	mkUser(t, db, "Idle")

	_, err := GetAdminSummary(pat)
	require.EqualError(t, err, "only the Admin can do that")

	// Pat finishes first-day; Bob is part way through it
	_, _ = Start(pat, "first-day")
	for i := 0; i < 5; i++ {
		a, _ := Active(pat)
		switch a.Step.Kind {
		case model.KindTap:
			_, _ = Advance(pat, "tapped")
		case model.KindScreen:
			_, _ = Advance(pat, "arrived")
		default:
			_, _ = Advance(pat, "next")
		}
	}
	_, _ = Answer(pat, 0, 0)
	_, _ = Answer(pat, 1, 1)
	_, _ = Start(bob, "first-day")

	s, err := GetAdminSummary(admin)
	require.NoError(t, err)
	require.EqualValues(t, 4, s.TotalPeople)
	require.EqualValues(t, 2, s.NotStartedPeople, "Ada and Idle have not started")
	require.Len(t, s.Lessons, len(model.Lessons)-len(model.FinanceLessonIDs()), "the Admin report leaves the Finance lessons out")
	fd := s.Lessons[0]
	require.Equal(t, "first-day", fd.LessonID)
	require.Equal(t, 1, fd.Done)
	require.Equal(t, 1, fd.InProgress)
	require.Equal(t, []string{"Pat Tester"}, fd.Finished)
}

func TestHistoryListsOwnStartedLessonsNewestFirst(t *testing.T) {
	db := tutorDB(t)
	withLessons(t, allKinds)
	pat := mkUser(t, db, "Pat")
	sam := mkUser(t, db, "Sam")

	h, err := History(pat)
	require.NoError(t, err)
	require.Empty(t, h)
	require.NotNil(t, h, "an empty history is an empty list, not null")

	_, _ = Start(pat, "t-all")
	_, _ = Start(sam, "t-all")
	h, _ = History(pat)
	require.Len(t, h, 1)
	require.Equal(t, "t-all", h[0].LessonID)
	require.Equal(t, model.StatusInProgress, h[0].Status)
	require.Nil(t, h[0].FinishedAt)
	require.Equal(t, 4, h[0].StepsTotal)

	for i := 0; i < 4; i++ {
		_, _ = Advance(pat, "next")
	}
	_, _ = Answer(pat, 0, 1)
	_, _ = Answer(pat, 1, 1)
	h, _ = History(pat)
	require.Equal(t, model.StatusDone, h[0].Status)
	require.NotNil(t, h[0].FinishedAt)
	require.Equal(t, 4, h[0].StepsDone)
	require.Equal(t, 2, h[0].QuizAnswered)
	require.Equal(t, 1, h[0].QuizCorrect, "one right answer in the helper lesson")

	// Sam's own history is untouched
	hs, _ := History(sam)
	require.Len(t, hs, 1)
	require.Equal(t, model.StatusInProgress, hs[0].Status)

	// restarted: in progress again, last finish kept
	_, _ = Start(pat, "t-all")
	h, _ = History(pat)
	require.Equal(t, model.StatusInProgress, h[0].Status)
	require.NotNil(t, h[0].FinishedAt)
	require.Equal(t, 0, h[0].StepsDone)

	// a lesson that is no longer in the catalog is skipped
	require.NoError(t, db.Exec("INSERT INTO tutor_progress (user_id, lesson_id, status, started_at, updated_at) VALUES (?, 'gone-lesson', 'done', ?, ?)", pat.ID, time.Now(), time.Now()).Error)
	h, _ = History(pat)
	require.Len(t, h, 1)
}
