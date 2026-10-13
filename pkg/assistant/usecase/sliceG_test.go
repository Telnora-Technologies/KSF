package usecase

// Tests for the Assistant's side of the interactive tutor (sliceG_tutor.go, routing_0_tutor.go), through the real tutor
// package on SQLite. Lessons used (from the starter catalog): first-day (everyone, 5 steps, 2 questions), change-password
// (everyone), check-in (field roles, 6 steps, 2 questions), admin-problems and admin-assistant (Admin).

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	tutorModel "github.com/ksf-service/pkg/tutor/model"
	tutorUC "github.com/ksf-service/pkg/tutor/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func tutorWorld(t *testing.T) sentenceWorld {
	t.Helper()
	w := newSentenceWorld(t)
	require.NoError(t, w.db.AutoMigrate(&tutorModel.Progress{}, &tutorModel.Profile{}))
	return w
}

// sayTo sends one typed sentence as a fresh conversation (the speed limit and the memory are reset first).
func sayTo(t *testing.T, actor userModel.Users, text string) model.Response {
	t.Helper()
	forget(actor.ID)
	resetGuards()
	resetPlans()
	r, err := Message(actor, model.Request{Answer: text})
	require.NoError(t, err, text)
	return r
}

// tapOn taps a Follow button the way the app does: its Flow and Fields go back to the Assistant.
func tapOn(t *testing.T, actor userModel.Users, o model.Option) model.Response {
	t.Helper()
	require.NotEmpty(t, o.Flow, "button %q starts nothing", o.Label)
	resetGuards()
	r, err := Message(actor, model.Request{Flow: o.Flow, Fields: o.Fields})
	require.NoError(t, err, o.Label)
	return r
}

func button(t *testing.T, r model.Response, labelPart string) model.Option {
	t.Helper()
	for _, o := range r.Menu {
		if strings.Contains(o.Label, labelPart) {
			return o
		}
	}
	labels := []string{}
	for _, o := range r.Menu {
		labels = append(labels, o.Label)
	}
	t.Fatalf("no button containing %q in %v", labelPart, labels)
	return model.Option{}
}

func hasButton(r model.Response, labelPart string) bool {
	for _, o := range r.Menu {
		if strings.Contains(o.Label, labelPart) {
			return true
		}
	}
	return false
}

func activeOf(t *testing.T, actor userModel.Users) *tutorUC.ActiveView {
	t.Helper()
	av, err := tutorUC.Active(actor)
	require.NoError(t, err)
	return av
}

func TestTutorMenuListsOnlyTheLessonsForTheRole(t *testing.T) {
	w := tutorWorld(t)
	admin, member := w.actors["admin"], w.actors["member"]

	r := sayTo(t, admin, "teach me")
	require.Equal(t, "tutor-menu", r.Flow, said(r))
	require.True(t, r.Done)
	require.False(t, r.NeedsConfirm)
	require.Contains(t, said(r), "Watch for problems")
	require.Contains(t, said(r), "Do things with the Assistant")
	require.NotContains(t, said(r), "Check in and check out")
	require.Contains(t, said(r), "You have not finished a lesson yet")
	// the suggested lesson is first, and every lesson is a button that starts it
	require.Equal(t, "Your first day in KSF", r.Menu[0].Label)
	require.Equal(t, "tutor-start", r.Menu[0].Flow)
	require.Equal(t, "first-day", r.Menu[0].Fields["lesson"])
	require.True(t, hasButton(r, "Watch for problems"))

	r = sayTo(t, member, "what can i learn")
	require.Equal(t, "tutor-menu", r.Flow, said(r))
	require.Contains(t, said(r), "Check in and check out")
	require.NotContains(t, said(r), "Watch for problems")
	require.NotContains(t, said(r), "Do things with the Assistant")
	require.False(t, hasButton(r, "Watch for problems"))
	require.True(t, hasButton(r, "Check in and check out"))
}

func TestTutorMenuShowsStatusAndContinue(t *testing.T) {
	w := tutorWorld(t)
	m := w.actors["member"]
	_, err := tutorUC.Start(m, "check-in")
	require.NoError(t, err)
	_, err = tutorUC.Advance(m, "next")
	require.NoError(t, err)
	require.NoError(t, tutorUC.Stop(m))

	r := sayTo(t, m, "lessons")
	require.Equal(t, "tutor-menu", r.Flow, said(r))
	require.Contains(t, said(r), "in progress, 1 of 6 steps done")
	require.Contains(t, said(r), "You have “Check in and check out” in progress")
	require.True(t, hasButton(r, "Continue: Check in and check out"))
	require.True(t, hasButton(r, "Your first day in KSF"))
}

func TestTutorStartByTopicAndMoveThroughSteps(t *testing.T) {
	w := tutorWorld(t)
	m := w.actors["member"]

	r := sayTo(t, m, "teach me how to check in")
	require.Equal(t, "tutor-start", r.Flow, said(r))
	require.True(t, r.Done)
	require.False(t, r.NeedsConfirm, "starting a lesson needs no Yes")
	s := said(r)
	require.Contains(t, s, "Lesson: Check in and check out (6 steps, about 4 minutes)")
	require.Contains(t, s, "Look at the screen: I will point at things.")
	require.Contains(t, s, "Step 1 of 6: Open your home screen")
	require.Contains(t, s, "Go to that screen. I move on when you arrive, or say next.")
	require.Equal(t, "check-in", activeOf(t, m).LessonID)
	// the four controls are buttons (this first step has no hint)
	for _, b := range []string{"Next", "Repeat", "Stop"} {
		require.True(t, hasButton(r, b), b)
	}
	require.False(t, hasButton(r, "Hint"))

	r = sayTo(t, m, "next")
	require.Equal(t, "tutor-go", r.Flow, said(r))
	require.Contains(t, said(r), "Step 2 of 6")
	require.Contains(t, said(r), "Look at it, then say next.")
	require.Equal(t, 1, activeOf(t, m).StepIndex)

	r = sayTo(t, m, "say that again")
	require.Equal(t, "tutor-go", r.Flow)
	require.Contains(t, said(r), "Step 2 of 6")
	require.Equal(t, 1, activeOf(t, m).StepIndex)

	r = sayTo(t, m, "go back")
	require.Contains(t, said(r), "Step 1 of 6")
	require.Equal(t, 0, activeOf(t, m).StepIndex)

	r = sayTo(t, m, "back")
	require.Contains(t, said(r), "This is the first step.")
	require.Equal(t, 0, activeOf(t, m).StepIndex)

	r = sayTo(t, m, "skip this")
	require.Contains(t, said(r), "Skipped.")
	require.Contains(t, said(r), "Step 2 of 6")

	// a step with no hint says so kindly and stays where it is
	r = sayTo(t, m, "i am stuck")
	require.Equal(t, "tutor-go", r.Flow, said(r))
	require.Contains(t, said(r), "There is no hint for this step")
	require.Contains(t, said(r), "Step 2 of 6")

	r = sayTo(t, m, "next")
	require.Contains(t, said(r), "Step 3 of 6")
	require.Contains(t, said(r), "I will not ask you to press it. Read it, then say I understand.")
	require.True(t, hasButton(r, "I understand"))
	r = sayTo(t, m, "i understand")
	require.Equal(t, "tutor-go", r.Flow, said(r))
	require.Contains(t, said(r), "Step 4 of 6")
}

func TestTutorTapStepHintStopAndContinue(t *testing.T) {
	w := tutorWorld(t)
	m := w.actors["member"]

	r := sayTo(t, m, "show me around")
	require.Equal(t, "tutor-start", r.Flow, said(r))
	require.Contains(t, said(r), "Lesson: Your first day in KSF (5 steps, about 3 minutes)")
	require.Contains(t, said(r), "Tap “Notifications (the bell)” on the screen.")
	require.True(t, hasButton(r, "Hint"))

	r = tapOn(t, m, button(t, r, "Hint"))
	require.Equal(t, "tutor-go", r.Flow)
	require.Contains(t, said(r), "Hint: The bell is in the bar at the top")

	r = sayTo(t, m, "stop the lesson")
	require.Equal(t, "tutor-go", r.Flow, said(r))
	require.Contains(t, said(r), "I have paused “Your first day in KSF”. Your place is saved.")
	require.Nil(t, activeOf(t, m))

	// start again: it carries on, it does not start over
	_, err := tutorUC.Start(m, "first-day")
	require.NoError(t, err)
	_, err = tutorUC.Advance(m, "next")
	require.NoError(t, err)
	require.NoError(t, tutorUC.Stop(m))
	r = sayTo(t, m, "lessons")
	r = tapOn(t, m, button(t, r, "Continue: Your first day"))
	require.Equal(t, "tutor-start", r.Flow)
	require.Contains(t, said(r), "Welcome back")
	require.Contains(t, said(r), "Step 2 of 5")
}

func TestTutorControlButtonsWorkWithoutTyping(t *testing.T) {
	w := tutorWorld(t)
	m := w.actors["member"]
	r := sayTo(t, m, "teach me how to change my password")
	require.Equal(t, "tutor-start", r.Flow, said(r))
	require.Contains(t, said(r), "Lesson: Change your password")
	r = tapOn(t, m, button(t, r, "Next"))
	require.Contains(t, said(r), "Step 2 of 5")
	r = tapOn(t, m, button(t, r, "Repeat"))
	require.Contains(t, said(r), "Step 2 of 5")
	r = tapOn(t, m, button(t, r, "Stop"))
	require.Contains(t, said(r), "paused")
	require.Nil(t, activeOf(t, m))
}

func TestTutorQuizRightAndWrongAnswersAndTheScore(t *testing.T) {
	w := tutorWorld(t)
	m := w.actors["member"]
	sayTo(t, m, "start the first day lesson")
	require.Equal(t, "first-day", activeOf(t, m).LessonID)

	r := sayTo(t, m, "test me")
	require.Equal(t, "tutor-go", r.Flow, said(r))
	require.Contains(t, said(r), "Question 1 of 2: Where do you read what has been sent to you?")
	require.Contains(t, said(r), "A. The bell at the top")
	require.Contains(t, said(r), "C. The Check In button")
	require.Equal(t, 3, countWith(r.Menu, "tutor-go", "answer"))

	// a wrong answer is never a failure
	r = sayTo(t, m, "b")
	require.Equal(t, "tutor-go", r.Flow, said(r))
	require.Contains(t, said(r), "Good try. The right answer is “The bell at the top”.")
	require.NotContains(t, strings.ToLower(said(r)), "wrong")
	require.NotContains(t, strings.ToLower(said(r)), "fail")
	require.Contains(t, said(r), "Question 2 of 2")

	// the next question can be answered with its button
	r = tapOn(t, m, button(t, r, "B. Open the Guide"))
	require.Contains(t, said(r), "Yes! ")
	require.Contains(t, said(r), "Lesson finished: Your first day in KSF. You got 1 of 2.")
	require.Contains(t, said(r), "That is fine. You can do this lesson again any time.")
	require.Contains(t, said(r), fmt.Sprintf("You have finished 1 of %d lessons.", lessonCountFor(t, m)))
	require.Contains(t, said(r), "I suggest this next: “Change your password”")
	require.True(t, hasButton(r, "Start: Change your password"))
	require.Nil(t, activeOf(t, m))
}

func countWith(menu []model.Option, flow, action string) int {
	n := 0
	for _, o := range menu {
		if o.Flow == flow && o.Fields["action"] == action {
			n++
		}
	}
	return n
}

func TestTutorQuizPerfectScoreAndAnswersInWords(t *testing.T) {
	w := tutorWorld(t)
	m := w.actors["traffic"]
	sayTo(t, m, "teach me how to check in")
	r := sayTo(t, m, "quiz me")
	require.Contains(t, said(r), "Question 1 of 2: Where do you check in?")
	r = sayTo(t, m, "on the attendance card on your home screen") // the answer in words
	require.Equal(t, "tutor-go", r.Flow, said(r))
	require.Contains(t, said(r), "Yes! ")
	require.Contains(t, said(r), "Question 2 of 2")
	r = sayTo(t, m, "the first one")
	require.Contains(t, said(r), "Lesson finished: Check in and check out. You got 2 of 2.")
	require.Contains(t, said(r), "Well done.")
	require.NotContains(t, said(r), "That is fine")
}

func TestTutorQuizKindWordingForBadInput(t *testing.T) {
	w := tutorWorld(t)
	m := w.actors["member"]
	sayTo(t, m, "start the first day lesson")
	sayTo(t, m, "test me")

	r := sayTo(t, m, "next") // the questions must be answered first
	require.Equal(t, "tutor-go", r.Flow, said(r))
	require.Contains(t, said(r), "Answer the question to carry on.")
	require.Contains(t, said(r), "Question 1 of 2")

	r = sayTo(t, m, "d") // there is no D
	require.Equal(t, "tutor-go", r.Flow, said(r))
	require.Contains(t, said(r), "Please pick one of the answers, A to C.")
	require.Contains(t, said(r), "Question 1 of 2")

	r = sayTo(t, m, "hint")
	require.Contains(t, said(r), "There is no hint for a question")
}

func TestTutorLessonNotForTheRoleIsRefusedKindly(t *testing.T) {
	w := tutorWorld(t)
	m := w.actors["member"]
	r := sayTo(t, m, "teach me how to watch for problems")
	require.Equal(t, "tutor-start", r.Flow, said(r))
	require.Contains(t, said(r), "That lesson is not one of yours, so I cannot start it.")
	require.Contains(t, said(r), "These are the lessons for you")
	require.True(t, hasButton(r, "Check in and check out"))
	require.False(t, hasButton(r, "Watch for problems"))
	require.Nil(t, activeOf(t, m))

	// pressing the start button of a lesson that is not theirs, even if the app is made to send it
	r = tapOn(t, m, tutorStartButton("x", "admin-problems"))
	require.Contains(t, said(r), "not one of yours")
	require.Nil(t, activeOf(t, m))

	// and the other way round
	a := w.actors["admin"]
	r = sayTo(t, a, "teach me how to check in")
	require.Contains(t, said(r), "not one of yours")
	require.Nil(t, activeOf(t, a))
}

func TestTutorWordsSteerOnlyWhileALessonRuns(t *testing.T) {
	w := tutorWorld(t)
	m := w.actors["member"]
	words := []string{"next", "done", "stop", "repeat", "back", "skip", "hint", "help", "got it", "again", "a", "b", "quit", "enough", "continue"}
	for _, s := range words {
		r := sayTo(t, m, s)
		require.False(t, strings.HasPrefix(r.Flow, "tutor-"), "%q started %q with no lesson running: %s", s, r.Flow, said(r))
	}
	require.Nil(t, activeOf(t, m))
	// the same words with a lesson running
	_, err := tutorUC.Start(m, "check-in")
	require.NoError(t, err)
	for _, s := range []string{"next", "done", "repeat", "back", "got it", "again", "continue", "skip"} {
		r := sayTo(t, m, s)
		require.Equal(t, "tutor-go", r.Flow, "%q with a lesson running: %s", s, said(r))
	}
	// words about other things stay about other things even with a lesson running
	for _, s := range []string{"stop the operation", "stop the broadcast", "done with the roll call", "next meeting", "skip the shift"} {
		r := sayTo(t, m, s)
		require.NotEqual(t, "tutor-go", r.Flow, "%q was taken as a lesson word: %s", s, said(r))
	}
	// stop ends it, and then "next" is an ordinary word again
	r := sayTo(t, m, "stop")
	require.Equal(t, "tutor-go", r.Flow)
	require.Nil(t, activeOf(t, m))
	r = sayTo(t, m, "next")
	require.NotEqual(t, "tutor-go", r.Flow, said(r))
}

func TestTutorGoWithNoLessonSaysSo(t *testing.T) {
	w := tutorWorld(t)
	m := w.actors["member"]
	forget(m.ID)
	resetGuards()
	r, err := Message(m, model.Request{Flow: "tutor-go", Fields: map[string]string{"action": "next"}})
	require.NoError(t, err)
	require.Contains(t, said(r), "You are not in a lesson. Say teach me to see the lessons.")
	require.True(t, hasButton(r, "Show me the lessons"))
	require.False(t, r.NeedsConfirm)
}

func TestTutorLessonsAreEachPersonsOwn(t *testing.T) {
	w := tutorWorld(t)
	a, b := w.actors["member"], w.actors["traffic"]
	sayTo(t, a, "teach me how to check in")
	require.Nil(t, activeOf(t, b))
	r := sayTo(t, b, "next")
	require.NotEqual(t, "tutor-go", r.Flow)
	require.Equal(t, "check-in", activeOf(t, a).LessonID)
}

func TestTutorFirstDayOfferIsMadeOnceAndCanBeDismissed(t *testing.T) {
	w := tutorWorld(t)
	for _, who := range []string{"member", "admin", "secretary"} {
		a := w.actors[who]
		forget(a.ID)
		r, err := Message(a, model.Request{})
		require.NoError(t, err)
		offered := 0
		for _, m := range r.Messages {
			if strings.Contains(m, "New here? Say teach me and I will show you around, 5 minutes.") {
				offered++
			}
		}
		require.Equal(t, 1, offered, who+": "+said(r))
		require.True(t, hasButton(r, "Show me around"), who)
		// the second time nothing is added
		forget(a.ID)
		r, err = Message(a, model.Request{})
		require.NoError(t, err)
		require.NotContains(t, said(r), "New here?", who)
		require.False(t, hasButton(r, "Show me around"), who)
	}

	// "no thanks" right after the offer: the tour is never offered again
	a := w.actors["gideon"]
	forget(a.ID)
	_, err := Message(a, model.Request{})
	require.NoError(t, err)
	r := sayTo(t, a, "no thanks")
	require.Equal(t, "tutor-dismiss", r.Flow, said(r))
	require.Contains(t, said(r), "I will not offer the tour again")
	var p tutorModel.Profile
	require.NoError(t, w.db.Where("user_id = ?", a.ID).First(&p).Error)
	require.True(t, p.FirstDayDismissed)
	offer, err := tutorUC.ShouldOfferFirstDay(a)
	require.NoError(t, err)
	require.False(t, offer)
}

func TestTutorNoThanksMeansNothingUnlessTheOfferWasMade(t *testing.T) {
	w := tutorWorld(t)
	m := w.actors["lead"]
	r := sayTo(t, m, "no thanks") // never offered
	require.NotEqual(t, "tutor-dismiss", r.Flow, said(r))
	var n int64
	w.db.Model(&tutorModel.Profile{}).Where("user_id = ? AND first_day_dismissed = ?", m.ID, true).Count(&n)
	require.Zero(t, n)

	// an old offer (more than a day ago) is not on the table any more
	a := w.actors["guardian"]
	old := time.Now().Add(-48 * time.Hour)
	require.NoError(t, w.db.Create(&tutorModel.Profile{UserID: a.ID, FirstDayOfferedAt: &old}).Error)
	r = sayTo(t, a, "not now")
	require.NotEqual(t, "tutor-dismiss", r.Flow, said(r))
}

func TestTutorNoOfferForSomeoneWhoHasStarted(t *testing.T) {
	w := tutorWorld(t)
	m := w.actors["me"]
	_, err := tutorUC.Start(m, "first-day")
	require.NoError(t, err)
	require.NoError(t, tutorUC.Stop(m))
	forget(m.ID)
	r, err := Message(m, model.Request{})
	require.NoError(t, err)
	require.NotContains(t, said(r), "New here?")
}

func TestTutorOpeningStaysQuietWhereTheTablesDoNotExist(t *testing.T) {
	// the ordinary test database has no tutor tables: the opening must be exactly as before
	w := newSentenceWorld(t)
	a := w.actors["member"]
	forget(a.ID)
	r, err := Message(a, model.Request{})
	require.NoError(t, err)
	require.NotContains(t, said(r), "New here?")
	require.NotEmpty(t, r.Menu)
	r = sayTo(t, a, "next")
	require.False(t, strings.HasPrefix(r.Flow, "tutor-"))
}

func TestTutorProgressForEveryoneAndTheAdminSummary(t *testing.T) {
	w := tutorWorld(t)
	m, a := w.actors["member"], w.actors["admin"]

	r := sayTo(t, m, "how am i doing")
	require.Equal(t, "tutor-progress", r.Flow, said(r))
	require.Contains(t, said(r), "You have not finished a lesson yet")
	require.Contains(t, said(r), "Still to learn: ")

	// finish the first-day lesson as the member, then ask again
	sayTo(t, m, "start the first day lesson")
	sayTo(t, m, "test me")
	sayTo(t, m, "a")
	sayTo(t, m, "b")
	require.Nil(t, activeOf(t, m))
	_, err := tutorUC.Start(m, "check-in")
	require.NoError(t, err)
	require.NoError(t, tutorUC.Stop(m))

	r = sayTo(t, m, "my progress")
	require.Equal(t, "tutor-progress", r.Flow, said(r))
	require.Contains(t, said(r), fmt.Sprintf("You have finished 1 of %d lessons.", lessonCountFor(t, m)))
	require.Contains(t, said(r), "Finished: Your first day in KSF.")
	require.Contains(t, said(r), "In progress: Check in and check out (0 of 6 steps).")
	require.Contains(t, said(r), "Still to learn: Change your password")

	// the Admin sees who has done what
	r = sayTo(t, a, "who has finished the first day lesson")
	require.Equal(t, "tutor-admin-progress", r.Flow, said(r))
	require.Contains(t, said(r), "Your first day in KSF: 1 finished, 0 in progress.")
	require.Contains(t, said(r), "Finished: Kemi One")
	require.NotContains(t, said(r), "Change your password")
	require.Contains(t, said(r), "people have not started any lesson.")

	r = sayTo(t, a, "tutor progress")
	require.Equal(t, "tutor-admin-progress", r.Flow, said(r))
	require.Contains(t, said(r), "Check in and check out: 0 finished, 1 in progress.")
	require.Contains(t, said(r), "Change your password: 0 finished, 0 in progress.")

	r = sayTo(t, a, "who has not started the lessons")
	require.Equal(t, "tutor-admin-progress", r.Flow, said(r))
	require.Regexp(t, `\d+ of \d+ active people have not started any lesson\.`, said(r))
}

func TestTutorAdminSummaryCapsTheNames(t *testing.T) {
	w := tutorWorld(t)
	a := w.actors["admin"]
	for i := 0; i < 20; i++ {
		u := asstUser(t, w.db, "Person", string(rune('A'+i)), "pp"+string(rune('a'+i)))
		now := time.Now()
		require.NoError(t, w.db.Create(&tutorModel.Progress{UserID: u.ID, LessonID: "first-day", Status: tutorModel.StatusDone, FinishedAt: &now, StartedAt: now}).Error)
	}
	r := sayTo(t, a, "who has finished the first day lesson")
	require.Equal(t, "tutor-admin-progress", r.Flow, said(r))
	require.Contains(t, said(r), "20 finished")
	require.Contains(t, said(r), "and 5 more.")
	require.Equal(t, 15, strings.Count(said(r), "Person "))
}

func TestTutorAdminSummaryIsAdminOnly(t *testing.T) {
	w := tutorWorld(t)
	for _, who := range []string{"member", "secretary", "guardian", "gideon", "lead", "me"} {
		a := w.actors[who]
		r := sayTo(t, a, "who has finished the first day lesson")
		require.NotEqual(t, "tutor-admin-progress", r.Flow, who+": "+said(r))
		require.NotContains(t, said(r), "Finished: ", who)
		// even by name, the server refuses
		resetGuards()
		_, err := Message(a, model.Request{Flow: "tutor-admin-progress"})
		require.Error(t, err, who)
		require.Contains(t, err.Error(), "not something your role can do")
	}
	// "training progress" from a plain member is their own progress, not a report
	r := sayTo(t, w.actors["member"], "training progress")
	require.Equal(t, "tutor-progress", r.Flow, said(r))
}

func TestTutorStartWithNothingNamedUsesTheLessonInProgressOrTheSuggestedOne(t *testing.T) {
	w := tutorWorld(t)
	m := w.actors["member"]
	r := sayTo(t, m, "start a lesson")
	require.Equal(t, "tutor-start", r.Flow, said(r))
	require.Equal(t, "first-day", activeOf(t, m).LessonID) // the suggested one

	m = w.actors["traffic"]
	_, err := tutorUC.Start(m, "check-in")
	require.NoError(t, err)
	_, err = tutorUC.Advance(m, "next")
	require.NoError(t, err)
	require.NoError(t, tutorUC.Stop(m))
	r = sayTo(t, m, "continue my lesson")
	require.Equal(t, "tutor-start", r.Flow, said(r))
	require.Equal(t, "check-in", activeOf(t, m).LessonID) // the one in progress
	require.Contains(t, said(r), "Welcome back")
}

func TestTutorExistingHowToQuestionsStillGoToTheGuide(t *testing.T) {
	w := tutorWorld(t)
	m := w.actors["member"]
	for _, s := range []string{"how do i check in", "how do i change my password", "how can i see my team"} {
		r := sayTo(t, m, s)
		require.False(t, strings.HasPrefix(r.Flow, "tutor-"), "%q: %s", s, said(r))
	}
	require.Nil(t, activeOf(t, m))
}

func TestTutorFlowsAreNotOnTheShortMenusExceptTeachMe(t *testing.T) {
	w := tutorWorld(t)
	for who, a := range w.actors {
		forget(a.ID)
		r, err := Message(a, model.Request{})
		require.NoError(t, err)
		for _, o := range r.Menu {
			if o.Flow == "tutor-menu" {
				require.NotEqual(t, "admin", who, "the Admin's short menu does not grow")
				continue
			}
			if strings.HasPrefix(o.Flow, "tutor-") {
				require.Equal(t, "tutor-start", o.Flow, "%s: only the first-day offer button may appear", who)
			}
		}
	}
}


// lessonCountFor is how many lessons this person may take (the catalog grows, so tests never hard-code it).
func lessonCountFor(t *testing.T, actor userModel.Users) int {
	t.Helper()
	ls, err := tutorUC.ListLessons(actor)
	require.NoError(t, err)
	return len(ls)
}
