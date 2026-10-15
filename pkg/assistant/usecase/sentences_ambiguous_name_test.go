package usecase

// Two people share a first name ("Bola Ade" and "Bola Obi"). The Guardian's hand-out sentences must not be refused:
// the Assistant asks "Which Bola?" with the two people as buttons and then carries on with the one chosen.

import (
	"strings"
	"testing"

	"github.com/ksf-service/pkg/assistant/model"
	"github.com/stretchr/testify/require"
)

func twoBolasWorld(t *testing.T) sentenceWorld {
	t.Helper()
	w := handoutWorld(t)
	asstUser(t, w.db, "Bola", "Ade", "bola.ade")
	asstUser(t, w.db, "Bola", "Obi", "bola.obi")
	return w
}

func TestSentencesTwoPeopleShareAFirstName(t *testing.T) {
	var rows []sentenceCase
	say := func(role, want string, texts ...string) {
		for _, s := range texts {
			rows = append(rows, sc(role, s, want))
		}
	}
	for _, role := range []string{"guardian", "admin"} {
		say(role, "inv2-handout",
			"bola collected 2 radios and a vest",
			"Bola collected two radios and one vest",
			"give bola 2 radios and 3 torches",
			"abeg give bola a radio and 2 vests",
			"bola don collect 2 radios and a vest",
			"bola collected 2 radios and a vesst",
			"bolla collected 2 radios and a vest")
		say(role, "inv-issue", "give bola 2 vests", "bola collected a radio", "issue 10 vests to Bola")
		say(role, "inv2-takeback", "bola returned the radios and the vests", "bola returned everything", "take back everything from bola")
		say(role, "inv-return", "bola returned the vest", "mark bola's radios returned")
		say(role, "inv-who-has", "what is bola holding", "what has bola collected", "wetin bola dey carry")
		// two DIFFERENT people, or an operation: where they always went
		say(role, "inv-issue", "issue 2 radios to Bola and 2 torches to Tom")
	}
	// nobody of that name: the old answer (no task starts for the hand-out)
	say("guardian", "", "zedekiah collected 2 radios and a vest", "what is zedekiah holding")
	// everyone else: nothing of the store starts
	for _, role := range []string{"secretary", "lead", "member", "me", "traffic"} {
		say(role, "", "bola collected 2 radios and a vest", "bola returned everything", "what is bola holding")
	}
	misses, todo, _ := runSentences(t, twoBolasWorld(t), rows)
	t.Logf("%d sentences, %d misses, %d todo", len(rows), len(misses), len(todo))
	if len(misses) > 0 {
		t.Errorf("%d sentence(s) reached the wrong task:\n  %s", len(misses), strings.Join(misses, "\n  "))
	}
}

func pickPerson(t *testing.T, r model.Response, label string) string {
	t.Helper()
	require.NotNil(t, r.Ask, said(r))
	require.Equal(t, model.KindPerson, r.Ask.Kind, said(r))
	for _, o := range r.Ask.Options {
		if strings.Contains(o.Label, label) {
			return o.Value
		}
	}
	t.Fatalf("no person button %q in %v", label, r.Ask.Options)
	return ""
}

func TestHandoutAsksWhichBolaAndGoesOn(t *testing.T) {
	w := twoBolasWorld(t)
	g := w.actors["guardian"]
	r := sayTo(t, g, "bola collected 2 radios and a vest")
	require.Equal(t, "inv2-handout", r.Flow, said(r))
	require.Contains(t, said(r), "Which Bola?")
	require.Len(t, r.Ask.Options, 2)
	id := pickPerson(t, r, "Obi")
	r = send(t, g, r, "", id, false)
	require.NotNil(t, r.Ask, said(r))
	require.Equal(t, "due", r.Ask.Field, "the sentence's items are kept; only the optional return date is left")
	r = send(t, g, r, "", model.Skip, false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, strings.Join(r.Summary, " "), "Bola Obi")
	require.Contains(t, strings.Join(r.Summary, " "), "2 Radio")
	require.Contains(t, strings.Join(r.Summary, " "), "1 Vest")
}

func TestReturnAsksWhichBolaThenTakesBackWhatTheyHold(t *testing.T) {
	w := twoBolasWorld(t)
	g := w.actors["guardian"]
	var obi, ade uint
	w.db.Table("users").Where("user_name = ?", "bola.obi").Select("id").Scan(&obi)
	w.db.Table("users").Where("user_name = ?", "bola.ade").Select("id").Scan(&ade)
	r := sayTo(t, g, "bola.obi collected 3 vests")
	require.Equal(t, "inv-issue", r.Flow, said(r))
	for r.Ask != nil && !r.NeedsConfirm {
		if r.Ask.Field == "due" {
			r = send(t, g, r, "", model.Skip, false)
		} else {
			t.Fatalf("unexpected question %q: %s", r.Ask.Field, said(r))
		}
	}
	r = yes(t, g, r)
	require.True(t, r.Done, said(r))

	r = sayTo(t, g, "bola returned the vest")
	require.Equal(t, "inv-return", r.Flow, said(r))
	require.Contains(t, said(r), "Which Bola?")
	require.NotNil(t, r.Ask)
	require.Equal(t, "person", r.Ask.Field, "the person comes first, the number is worked out after")
	r = send(t, g, r, "", pickPerson(t, r, "Obi"), false)
	require.Equal(t, "3", r.Fields["quantity"], said(r))
	if r.Ask != nil && r.Ask.Field == "condition" {
		r = send(t, g, r, "", model.Skip, false)
	}
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, strings.Join(r.Summary, " "), "Take back 3 Vest from Bola Obi")
}

func TestWhatIsBolaHoldingAsksWhichBola(t *testing.T) {
	w := twoBolasWorld(t)
	g := w.actors["guardian"]
	r := sayTo(t, g, "what is bola holding")
	require.Equal(t, "inv-who-has", r.Flow, said(r))
	require.Contains(t, said(r), "Which Bola?")
	require.Len(t, r.Ask.Options, 2)
	r = send(t, g, r, "", pickPerson(t, r, "Ade"), false)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "Bola Ade")
}
