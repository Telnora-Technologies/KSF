package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"github.com/stretchr/testify/require"
)

func TestAndTrafficOnlyFollowsTheLastQuestion(t *testing.T) {
	w := newLookupWorld(t)
	r := send(t, w.admin, model.Response{}, "who has checked in on ops michael", "", false)
	require.Equal(t, "who-checked-in", r.Flow, said(r))
	require.Contains(t, said(r), "1 of 3 people on the roster have checked in")

	r = send(t, w.admin, model.Response{}, "and traffic only?", "", false)
	require.Equal(t, "who-checked-in", r.Flow, said(r))
	require.True(t, r.Done, said(r))
	text := said(r)
	require.Contains(t, text, "From what we were just talking about: Operation: Ops Michael")
	require.Contains(t, text, "Ops Michael (Traffic Unit team)")
	require.Contains(t, text, "0 of 1 person on the roster have checked in")
	require.NotContains(t, text, "Kemi One")

	// and the other team, still on the same operation
	r = send(t, w.admin, model.Response{}, "what about access control", "", false)
	require.Contains(t, said(r), "Ops Michael (Access Control team)")
	require.Contains(t, said(r), "1 of 2 people on the roster have checked in")
}

func TestWhatAboutYesterdayKeepsTheOperation(t *testing.T) {
	w := newLookupWorld(t)
	w.incident(t, w.michael.ID, "high", "Open", time.Hour)
	// yesterday at noon, whatever the time of day the test runs
	nowWAT := time.Now().In(timeutil.WAT)
	yesterdayNoon := time.Date(nowWAT.Year(), nowWAT.Month(), nowWAT.Day()-1, 12, 0, 0, 0, timeutil.WAT)
	w.incident(t, w.michael.ID, "low", "Resolved", nowWAT.Sub(yesterdayNoon))

	r := send(t, w.admin, model.Response{}, "incidents on ops michael today", "", false)
	require.Contains(t, said(r), "1 incident(s) on Ops Michael today")
	r = send(t, w.admin, model.Response{}, "what about yesterday?", "", false)
	require.Equal(t, "incidents-summary", r.Flow, said(r))
	require.Contains(t, said(r), "1 incident(s) on Ops Michael yesterday")
	// a bare word is enough
	r = send(t, w.admin, model.Response{}, "this week", "", false)
	require.Contains(t, said(r), "2 incident(s) on Ops Michael in the last 7 days")
}

func TestAskThemForARoutineCheckKnowsWhoThemIs(t *testing.T) {
	w := newLookupWorld(t)
	send(t, w.admin, model.Response{}, "who hasnt sent a routine check on ops michael", "", false)

	r := send(t, w.admin, model.Response{}, "ask them for a routine check", "", false)
	require.Equal(t, "ask-routine-check", r.Flow, said(r))
	require.Equal(t, numStr(w.michael.ID), r.Fields["operation"], "the operation came from the conversation")
	require.Contains(t, said(r), "From what we were just talking about: Operation: Ops Michael")
	require.Equal(t, "note", r.Ask.Field, "only the optional note is left")
	r = send(t, w.admin, r, "", model.Skip, false)
	require.True(t, r.NeedsConfirm, "an action still shows its summary and waits for Yes")
	require.Contains(t, strings.Join(r.Summary, " "), "Ops Michael")
}

func TestHisAndHeRefersToThePersonJustDiscussed(t *testing.T) {
	w := newLookupWorld(t)
	send(t, w.admin, model.Response{}, "tell me about kemi", "", false)

	r := send(t, w.admin, model.Response{}, "reset his password", "", false)
	require.Equal(t, "reset-password", r.Flow, said(r))
	require.Equal(t, numStr(w.kemi.ID), r.Fields["person"])
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, strings.Join(r.Summary, " "), "Kemi One")

	send(t, w.admin, model.Response{}, "tell me about tobi", "", false)
	r = send(t, w.admin, model.Response{}, "where is he", "", false)
	require.Equal(t, "where-is", r.Flow, said(r))
	require.Contains(t, said(r), "Tobi Two")
}

func TestWithoutMemoryAPronounIsAskedNotGuessed(t *testing.T) {
	w := newLookupWorld(t)
	r := send(t, w.admin, model.Response{}, "reset his password", "", false)
	require.Equal(t, "reset-password", r.Flow, said(r))
	require.Equal(t, "person", r.Ask.Field, "nobody was discussed, so it asks who")
	require.False(t, r.NeedsConfirm)
}

func TestOpeningTheAssistantFreshForgetsTheConversation(t *testing.T) {
	w := newLookupWorld(t)
	send(t, w.admin, model.Response{}, "who has checked in on ops michael", "", false)
	send(t, w.admin, model.Response{}, "", "", false) // opened afresh
	r := send(t, w.admin, model.Response{}, "and traffic only?", "", false)
	require.NotEqual(t, "who-checked-in", r.Flow, "the earlier question is gone")
	require.True(t, r.Done)
	require.NotEmpty(t, r.Menu)
}

func TestMemoryExpiresAndBelongsToOneAdmin(t *testing.T) {
	w := newLookupWorld(t)
	other := asstUser(t, w.db, "Bea", "Admin", "bea", userModel.ROLE_ADMIN)
	send(t, w.admin, model.Response{}, "who has checked in on ops michael", "", false)

	// another Admin's conversation is separate
	r := send(t, other, model.Response{}, "and traffic only?", "", false)
	require.NotEqual(t, "who-checked-in", r.Flow, said(r))

	// old memory is dropped
	memoryStore.Lock()
	memoryStore.byUser[convoKey{ID: w.admin.ID}].updated = time.Now().Add(-2 * memoryTTL)
	memoryStore.Unlock()
	r = send(t, w.admin, model.Response{}, "and traffic only?", "", false)
	require.NotEqual(t, "who-checked-in", r.Flow, said(r))
}

func TestAQuestionInTheMiddleOfAnActionIsAnsweredThenTheActionContinues(t *testing.T) {
	w := newLookupWorld(t)
	r := send(t, w.admin, model.Response{}, "assign a gideon", "", false)
	require.Equal(t, "assign-gideon", r.Flow)
	require.Equal(t, "operation", r.Ask.Field)

	// instead of choosing, the Admin asks something else
	r = send(t, w.admin, r, "who has checked in on ops michael", "", false)
	text := said(r)
	require.Contains(t, text, "1 of 3 people on the roster have checked in")
	require.Contains(t, text, "Back to your question:")
	require.Equal(t, "assign-gideon", r.Flow, "still in the action")
	require.Equal(t, "operation", r.Ask.Field, "and asking the same question again")
	require.False(t, r.Done)
}

func TestATypedWrongAnswerIsStillJustAWrongAnswer(t *testing.T) {
	w := newLookupWorld(t)
	r := send(t, w.admin, model.Response{}, "assign a gideon", "", false)
	r = send(t, w.admin, r, "banana", "", false)
	require.Contains(t, said(r), "Please tap one of the choices")
	require.NotContains(t, said(r), "Back to your question")
}
