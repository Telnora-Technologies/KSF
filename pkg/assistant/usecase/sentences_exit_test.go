package usecase

// The way out of a half-finished task: "cancel", "stop", "leave it", "forget it", "never mind", "abeg stop", "no let it
// go", "start over", "new question" (typos too) stop the task for every role, but only when that is the WHOLE message.
// A note or title that merely contains the word ("stop the generator") is still taken as the answer.

import (
	userModel "github.com/ksf-service/pkg/users/model"
	"strings"
	"testing"

	"github.com/ksf-service/pkg/assistant/model"
	"github.com/stretchr/testify/require"
)

var exitSentences = []string{
	"cancel", "Cancel", "cancel.", "cancel that", "cancle", "canel", "stop", "Stop!", "stpo", "sotp", "stop it", "leave it", "leave it alone", "leav it",
	"forget it", "forgt it", "forget about it", "never mind", "nevermind", "nevr mind", "never mnd", "abeg stop", "abeg cancel", "abeg leave it",
	"no let it go", "no, let it go", "let it go", "start over", "Start over!", "new question", "new quesion", "please stop", "no stop", "ok forget it",
	"drop it", "abort",
}

func TestEveryRoleCanLeaveAHalfFinishedTask(t *testing.T) {
	w := newFinanceWorld(t)
	checked := map[string]int{}
	for role, actor := range w.actors {
		started := 0
		for _, fl := range flowsFor(w.db, actor) {
			if fl.Lookup != nil || len(fl.Fields) == 0 || started >= 2 || fl.ID == "tutor-go" {
				continue
			}
			forget(actor.ID)
			resetGuards()
			first, err := Message(actor, model.Request{Flow: fl.ID})
			require.NoError(t, err)
			if first.Ask == nil || first.Ask.Kind == model.KindChoice && len(first.Ask.Options) > 0 && hasOptionWord(first.Ask.Options) {
				continue
			}
			started++
			for _, s := range exitSentences {
				resetGuards()
				r, err := Message(actor, model.Request{Flow: first.Flow, Fields: first.Fields, Answer: s})
				require.NoError(t, err)
				require.True(t, r.Done, "%s in %s: %q must leave the task, got %s", role, fl.ID, s, said(r))
				require.Equal(t, []string{exitMessage}, r.Messages, "%s in %s: %q", role, fl.ID, s)
				require.Empty(t, r.Fields, "%s in %s: %q", role, fl.ID, s)
				require.Nil(t, r.Ask)
			}
			checked[role]++
		}
	}
	for _, role := range []string{"admin", "secretary", "guardian", "fin1", "fin2"} {
		require.Greater(t, checked[role], 0, "no task could be started for %s", role)
	}
	t.Logf("tasks left per role: %v", checked)
}

// hasOptionWord: a question whose buttons are the exit words themselves (an "action" choice with Cancel) is an answer.
func hasOptionWord(opts []model.Option) bool {
	for _, o := range opts {
		if isExitPhrase(normalise(o.Label)) || isExitPhrase(normalise(o.Value)) {
			return true
		}
	}
	return false
}

func TestAWordOfTheAnswerIsNotAWayOut(t *testing.T) {
	w := newSecAsstWorld(t)
	r := say(t, w.sec, "plan a meeting")
	require.Equal(t, "sec-plan-meeting", r.Flow, said(r))
	require.Equal(t, "title", r.Ask.Field)
	for _, title := range []string{"stop the generator", "Cancel culture workshop", "leave it on the table", "never mind the weather briefing", "start over with the gate plan", "new question time"} {
		next := send(t, w.sec, r, title, "", false)
		require.False(t, next.Done, "%q was taken as a way out: %s", title, said(next))
		require.Equal(t, title, next.Fields["title"], "%q is a title, not a way out", title)
	}
	// the exact word, as the whole message, is the way out
	next := send(t, w.sec, r, "stop", "", false)
	require.True(t, next.Done)
	require.Equal(t, exitMessage, said(next))
}

func TestACancelButtonThatIsAnAnswerStaysAnAnswer(t *testing.T) {
	w := newSentenceWorld(t)
	admin := w.actors["admin"]
	r, err := Message(admin, model.Request{Flow: "change-operation"})
	require.NoError(t, err)
	require.NotNil(t, r.Ask, said(r))
	require.Equal(t, "action", r.Ask.Field)
	r = send(t, admin, r, "cancel", "", false)
	require.False(t, r.Done, "Cancel is one of the choices here: %s", said(r))
	require.Equal(t, "cancel", r.Fields["action"])
}

func TestExitPhraseAloneOutsideATaskIsNotSwallowed(t *testing.T) {
	// no task is waiting: nothing to stop, nothing is cancelled
	w := newSentenceWorld(t)
	forget(w.actors["admin"].ID)
	r, err := Message(w.actors["admin"], model.Request{Answer: "leave it"})
	require.NoError(t, err)
	require.NotEqual(t, exitMessage, said(r))
}

func TestFinanceAssistantOffersOnlyFinanceButtons(t *testing.T) {
	w := newFinanceWorld(t)
	both := asstUser(t, w.db, "Sade", "Both", "sadeboth", userModel.ROLE_FINANCE, userModel.ROLE_SECRETARIAT)
	for _, who := range []string{"fin1", "fin2"} {
		forget(w.actors[who].ID)
		for _, req := range []model.Request{{}, {Answer: "hello there"}, {Answer: "how is the weather"}} {
			r, err := Message(w.actors[who], req)
			require.NoError(t, err)
			require.NotEmpty(t, r.Menu)
			for _, o := range r.Menu {
				require.True(t, isFinanceFlow(o.Flow) || o.Flow == "tutor-menu", "%s sees a button that is not for Finance: %q (%s)", who, o.Label, o.Flow)
			}
			require.NotContains(t, said(r), "not on a running operation")
		}
	}
	// someone who is in Finance AND another office keeps that office's buttons
	r, err := Message(both, model.Request{})
	require.NoError(t, err)
	var fin, sec bool
	for _, o := range r.Menu {
		fin = fin || isFinanceFlow(o.Flow)
		sec = sec || (len(o.Flow) > 4 && o.Flow[:4] == "sec-")
	}
	require.True(t, fin && sec, "Finance and Secretary buttons both expected, got %v", r.Menu)
	// everyone else never gets a Finance button
	for _, role := range nonFinanceRoles {
		forget(w.actors[role].ID)
		r, err := Message(w.actors[role], model.Request{})
		require.NoError(t, err)
		for _, o := range r.Menu {
			require.False(t, isFinanceFlow(o.Flow), "%s: %s", role, o.Flow)
		}
	}
}

func TestANoteWithTheWordStopIsStoredInAFinanceTask(t *testing.T) {
	w := newFinanceWorld(t)
	r := w.start(t, "fin1", "record a payment")
	require.Equal(t, "fin-pay", r.Flow, all(r))
	// answer questions until a free-text one (a note or reason) comes up, or the summary
	for i := 0; i < 8 && r.Ask != nil && r.Ask.Kind != model.KindText; i++ {
		if r.Ask.Optional {
			r = w.tap(t, "fin1", r, model.Skip)
		} else {
			break
		}
	}
	if r.Ask == nil || r.Ask.Kind != model.KindText {
		t.Skip("no free-text question reached in this flow without more setup")
	}
	field := r.Ask.Field
	r = w.say(t, "fin1", r, "stop the generator and pay the mechanic")
	if r.Ask != nil && r.Ask.Field == field {
		t.Skip("that free-text question checks its own format")
	}
	require.False(t, r.Done, all(r))
	require.Equal(t, "stop the generator and pay the mechanic", strings.ToLower(r.Fields[field]))
}
