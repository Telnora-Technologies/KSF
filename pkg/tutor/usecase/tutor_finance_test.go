package usecase

// OWNER RULE for the Finance lessons: only a person who holds the Finance role sees, starts, or is counted on them. The Admin and
// everyone else see nothing: no title in a list, no id that answers, no number in the Admin report.

import (
	"testing"

	"github.com/ksf-service/pkg/tutor/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func finishLesson(t *testing.T, u userModel.Users, id string) {
	t.Helper()
	_, err := Start(u, id)
	require.NoError(t, err)
	for i := 0; i < 40; i++ {
		a, err := Active(u)
		require.NoError(t, err)
		if a == nil || a.Phase != PhaseStep {
			break
		}
		_, err = Advance(u, "next")
		require.NoError(t, err)
	}
	for i := 0; i < 3; i++ {
		if a, _ := Active(u); a != nil && a.Phase == PhaseQuiz {
			_, err := Answer(u, a.Question.Index, 0)
			require.NoError(t, err)
		}
	}
}

func TestFinanceLessonsExistAndAreOnlyForFinance(t *testing.T) {
	want := []string{"fin-desk", "fin-money-in", "fin-payment", "fin-advance", "fin-reversal", "fin-budgets",
		"fin-count-and-bank", "fin-month-close", "fin-warnings", "fin-documents", "fin-assistant", "fin-seat"}
	require.ElementsMatch(t, want, model.FinanceLessonIDs())
	for _, id := range want {
		l, ok := lessonByID(id)
		require.True(t, ok, id)
		require.Equal(t, []string{"finance"}, l.Audience, "%s must be for the Finance role only", id)
	}
}

func TestFinanceHolderSeesAllFinanceLessonsOthersSeeNone(t *testing.T) {
	db := tutorDB(t)
	admin := mkUser(t, db, "Ada", userModel.ROLE_ADMIN)
	fin := mkUser(t, db, "Fola", userModel.ROLE_FINANCE)
	plain := mkUser(t, db, "Pat")
	sec := mkUser(t, db, "Sade", userModel.ROLE_SECRETARIAT)
	me := mkUser(t, db, "Mia", userModel.ROLE_MONITORING)

	ls, err := ListLessons(fin)
	require.NoError(t, err)
	got := ids(ls)
	for _, id := range model.FinanceLessonIDs() {
		require.Contains(t, got, id, "a Finance holder sees %s", id)
	}
	require.Contains(t, got, "first-day")

	for name, u := range map[string]userModel.Users{"admin": admin, "plain": plain, "secretary": sec, "m&e": me} {
		ls, err := ListLessons(u)
		require.NoError(t, err)
		for _, id := range model.FinanceLessonIDs() {
			require.NotContains(t, ids(ls), id, "%s must not see %s", name, id)
		}
		for _, l := range ls {
			require.NotEqual(t, "Finance", l.Category, "%s must not see the Finance category", name)
		}
		// the Assistant's progress line counts only the lessons that are theirs
		line, err := Progress(u)
		require.NoError(t, err)
		require.NotContains(t, line, "of 45")
		sug, err := Suggested(u)
		require.NoError(t, err)
		if sug != nil {
			require.False(t, model.IsFinanceLessonID(sug.ID), "%s was suggested a Finance lesson", name)
		}
	}
}

func TestNonHolderCannotStartOrReadAFinanceLessonById(t *testing.T) {
	db := tutorDB(t)
	admin := mkUser(t, db, "Ada", userModel.ROLE_ADMIN)
	plain := mkUser(t, db, "Pat")
	for _, u := range []userModel.Users{admin, plain} {
		for _, id := range model.FinanceLessonIDs() {
			_, err := Start(u, id)
			require.ErrorIs(t, err, ErrNotFound, id)
			_, err = GetLesson(u, id)
			require.ErrorIs(t, err, ErrNotFound, id)
		}
		// the refusal is the same plain sentence as for a lesson that does not exist at all
		_, e1 := Start(u, "fin-desk")
		_, e2 := Start(u, "no-such-lesson")
		require.Equal(t, e2.Error(), e1.Error())
	}
	var n int64
	require.NoError(t, db.Model(&model.Progress{}).Count(&n).Error)
	require.Zero(t, n, "a refused start leaves no progress behind")
}

func TestFinanceLessonRunsForTheHolderAndStopsWhenTheRoleIsGone(t *testing.T) {
	db := tutorDB(t)
	fin := mkUser(t, db, "Fola", userModel.ROLE_FINANCE)
	av, err := Start(fin, "fin-desk")
	require.NoError(t, err)
	require.Equal(t, PhaseStep, av.Phase)
	require.NotNil(t, av.Step)

	// the person stops being a Finance holder (a copy of the same user with no roles)
	gone := fin
	gone.Roles = nil
	a, err := Active(gone)
	require.NoError(t, err)
	require.Nil(t, a, "the running Finance lesson is no longer theirs")
	_, err = Advance(gone, "next")
	require.ErrorIs(t, err, ErrNotFound)
	h, err := History(gone)
	require.NoError(t, err)
	require.Empty(t, h, "history does not list a Finance lesson for someone who is not a holder")
	h, err = History(fin)
	require.NoError(t, err)
	require.Len(t, h, 1)
}

func TestAdminReportLeavesOutFinanceLessonsAndHolders(t *testing.T) {
	db := tutorDB(t)
	admin := mkUser(t, db, "Ada", userModel.ROLE_ADMIN)
	fin := mkUser(t, db, "Fola", userModel.ROLE_FINANCE)
	mkUser(t, db, "Idle")

	before, err := GetAdminSummary(admin)
	require.NoError(t, err)

	// the Finance holder finishes every Finance lesson
	for _, id := range model.FinanceLessonIDs() {
		finishLesson(t, fin, id)
	}
	h, err := History(fin)
	require.NoError(t, err)
	done := 0
	for _, x := range h {
		if x.Status == model.StatusDone {
			done++
		}
	}
	require.Equal(t, len(model.FinanceLessonIDs()), done, "the holder really finished them")

	s, err := GetAdminSummary(admin)
	require.NoError(t, err)
	for _, l := range s.Lessons {
		require.False(t, model.IsFinanceLessonID(l.LessonID), "the report lists Finance lesson %s", l.LessonID)
		require.NotContains(t, l.Title, "Finance desk")
		for _, n := range l.Finished {
			require.NotEqual(t, "Fola Tester", n, "a Finance holder's name appears under %s", l.LessonID)
		}
	}
	require.Len(t, s.Lessons, len(model.Lessons)-len(model.FinanceLessonIDs()))
	// the shared counts do not move because of Finance progress: the holder still counts as "not started"
	require.Equal(t, before.NotStartedPeople, s.NotStartedPeople)
	require.Equal(t, before.TotalPeople, s.TotalPeople)

	// ...and once the holder starts an ordinary lesson they are counted there, like anybody else
	finishLesson(t, fin, "first-day")
	s2, err := GetAdminSummary(admin)
	require.NoError(t, err)
	require.Equal(t, before.NotStartedPeople-1, s2.NotStartedPeople)
	require.Equal(t, 1, s2.Lessons[0].Done)
}
