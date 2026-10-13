package usecase

// THE SENTENCE TEST for the lesson history ("my lesson history", "when did i do the check in lesson", "show my scores").
// Same harness as sentences_tutor_test.go. The sentences about progress ("my progress", "how am i doing", "what have i
// finished") must keep going to tutor-progress, so they are repeated here as a guard.
//
// Run:  go test ./pkg/assistant/usecase -run TestSentencesTutorHistory -v

import (
	"testing"
	"time"

	tutorUC "github.com/ksf-service/pkg/tutor/usecase"
	"github.com/stretchr/testify/require"
)

func TestSentencesTutorHistory(t *testing.T) {
	var rows []tutorRow
	add := func(r ...tutorRow) { rows = append(rows, r...) }
	hist := func(role string, texts ...string) { add(many2(role, "tutor-history", "", texts...)...) }

	hist("member", "my lesson history", "lesson history", "show my lesson history", "what lessons did i finish",
		"what lessons did i complete", "which lessons did i finish", "what have i learned", "what did i learn",
		"what have i learnt so far", "when did i do the check in lesson", "when did i finish the first day lesson",
		"when did i complete the password lesson", "when did i do the check in tutorial", "show my scores",
		"show me my scores", "what are my scores", "my quiz scores", "check my lesson scores", "see my marks in the lessons",
		"how did i do in the lessons", "how did i do in the check in lesson", "what did i score in the quiz",
		"my learning history", "my training history", "history of my lessons", "have i done the check in lesson",
		"have i finished the first day lesson", "when did i last do the password lesson")
	hist("lead", "my lesson history", "when did i do the check in lesson", "show my scores", "what lessons did i finish",
		"what have i learned", "what did i learn")
	hist("traffic", "lesson history", "what lessons did i finish", "when did i finish the check in lesson", "show my scores",
		"what have i learned", "my learning history")
	hist("gideon", "my lesson history", "what have i learned", "show my scores", "when did i do the first day lesson")
	hist("me", "my lesson history", "what lessons did i finish", "what did i learn", "show my quiz scores")
	hist("admin", "my lesson history", "what lessons did i finish", "what have i learned", "show my scores",
		"when did i do the problems lesson", "when did i finish the assistant lesson")
	hist("secretary", "my lesson history", "what have i learned", "show my scores", "what lessons did i complete")
	hist("guardian", "my lesson history", "what have i learned", "what did i learn", "show my scores")
	// Nigerian English and typos
	hist("member", "abeg show me my lesson history", "wetin i learn", "wetin i don learn", "pls show my scores",
		"lesson histry", "my lessn history", "when did i do di check in lesson", "show my scors")
	hist("traffic", "abeg what lessons did i finish", "what did i lern")

	// ---- progress stays with tutor-progress
	add(many2("member", "tutor-progress", "", "my progress", "how am i doing", "what have i finished", "what have i done",
		"what is left to learn", "what should i learn next", "my lesson progress", "what have i completed")...)
	add(many2("admin", "tutor-progress", "", "my progress", "how am i doing", "what have i finished")...)
	add(many2("traffic", "tutor-progress", "", "my progress", "how am i doing")...)
	// ---- the Admin's report and the menu are not taken
	add(tr("admin", "who has finished the check in lesson", "tutor-admin-progress"), tr("admin", "tutor progress", "tutor-admin-progress|tutor-progress"),
		tr("member", "lessons", "tutor-menu"), tr("member", "teach me how to check in", "tutor-start"),
		trNot("member", "show my attendance history"), trNot("member", "when did i check in"), trNot("member", "show my incident history"),
		trNot("member", "what scores did the team get"))

	checkSentencesWithLesson(t, rows)
}

// The reply: nothing started, then a finished lesson with its score, an in-progress one, Nigerian dates, one-lesson look-up.
func TestTutorHistoryReply(t *testing.T) {
	w := tutorWorld(t)
	actor := w.actors["member"]
	r := sayTo(t, actor, "my lesson history")
	require.Equal(t, "tutor-history", r.Flow)
	require.Contains(t, said(r), "You have not started a lesson yet.")

	_, err := tutorUC.Start(actor, "first-day")
	require.NoError(t, err)
	r = sayTo(t, actor, "my lesson history")
	require.Contains(t, said(r), "in progress, 0 of")
	require.Contains(t, said(r), "started")

	// a finished lesson at 23:30 UTC on 12 Oct is 13 Oct in Nigeria
	require.NoError(t, w.db.Exec("UPDATE tutor_progress SET status='done', quiz_answered=2, quiz_correct=2, finished_at=? WHERE user_id=?",
		time.Date(2026, 10, 12, 23, 30, 0, 0, time.UTC), actor.ID).Error)
	r = sayTo(t, actor, "when did i do the first day lesson")
	require.Equal(t, "tutor-history", r.Flow)
	require.Contains(t, said(r), "finished 13 Oct 2026, you got 2 of 2")

	r = sayTo(t, actor, "when did i do the check in lesson")
	require.Contains(t, said(r), "You have not started")

	// nobody else's history shows up
	other := w.actors["traffic"]
	r = sayTo(t, other, "my lesson history")
	require.Contains(t, said(r), "You have not started a lesson yet.")
}
