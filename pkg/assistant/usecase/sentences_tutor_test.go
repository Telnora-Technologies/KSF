package usecase

// THE SENTENCE TEST for the tutor: what people say to start a lesson, to see their progress, and to steer a lesson that is
// running. Same idea as sentences_harness_test.go (only the first reply is looked at, so no action is ever carried out), but
// a row can first put the person in a lesson:
//
//	Setup ""             no lesson running
//	Setup "step"         first-day lesson, on its first step
//	Setup "quiz"         first-day lesson, at its first question
//	Want  "!tutor"       the sentence must NOT start any tutor flow (it keeps going wherever it went before)
//
// Run:  go test ./pkg/assistant/usecase -run TestSentencesTutor -v

import (
	"fmt"
	"sort"
	"strings"
	"testing"

	"github.com/ksf-service/pkg/assistant/model"
	tutorUC "github.com/ksf-service/pkg/tutor/usecase"
	"github.com/stretchr/testify/require"
)

type tutorRow struct {
	Role  string
	Text  string
	Want  string
	Setup string
}

func tr(role, text, want string) tutorRow { return tutorRow{Role: role, Text: text, Want: want} }
func trStep(role, text, want string) tutorRow {
	return tutorRow{Role: role, Text: text, Want: want, Setup: "step"}
}
func trQuiz(role, text, want string) tutorRow {
	return tutorRow{Role: role, Text: text, Want: want, Setup: "quiz"}
}
func trNot(role, text string) tutorRow { return tutorRow{Role: role, Text: text, Want: "!tutor"} }
func trNotStep(role, text string) tutorRow {
	return tutorRow{Role: role, Text: text, Want: "!tutor", Setup: "step"}
}

// checkSentencesWithLesson runs the rows; before each one the person's lesson state is cleared and the row's Setup is done.
func checkSentencesWithLesson(t *testing.T, rows []tutorRow) {
	t.Helper()
	w := tutorWorld(t)
	var misses []string
	for _, c := range rows {
		actor, ok := w.actors[c.Role]
		require.True(t, ok, "unknown role %q", c.Role)
		require.NoError(t, w.db.Exec("DELETE FROM tutor_progress").Error)
		require.NoError(t, w.db.Exec("DELETE FROM tutor_profile").Error)
		switch c.Setup {
		case "step", "quiz":
			_, err := tutorUC.Start(actor, "first-day")
			require.NoError(t, err)
			if c.Setup == "quiz" {
				for i := 0; i < 5; i++ {
					_, err := tutorUC.Advance(actor, "next")
					require.NoError(t, err)
				}
			}
		}
		forget(actor.ID)
		resetGuards()
		resetPlans()
		got := ""
		r, err := Message(actor, model.Request{Answer: c.Text})
		if err != nil {
			got = "ERROR: " + err.Error()
		} else {
			got = r.Flow
		}
		okMatch := false
		switch {
		case c.Want == "":
			okMatch = got == ""
		case c.Want == "!tutor":
			okMatch = !strings.HasPrefix(got, "tutor-") && !strings.HasPrefix(got, "ERROR")
		default:
			for _, alt := range strings.Split(c.Want, "|") {
				if got == strings.TrimSpace(alt) {
					okMatch = true
				}
			}
		}
		if !okMatch {
			misses = append(misses, fmt.Sprintf("[%s/%s] %q  wanted %q  got %q", c.Role, c.Setup, c.Text, c.Want, got))
		}
	}
	sort.Strings(misses)
	t.Logf("%d sentences, %d misses", len(rows), len(misses))
	if len(misses) > 0 {
		t.Errorf("%d sentence(s) reached the wrong task:\n  %s", len(misses), strings.Join(misses, "\n  "))
	}
}

func many2(role, want, setup string, texts ...string) []tutorRow {
	out := make([]tutorRow, 0, len(texts))
	for _, s := range texts {
		out = append(out, tutorRow{Role: role, Text: s, Want: want, Setup: setup})
	}
	return out
}

func TestSentencesTutor(t *testing.T) {
	var rows []tutorRow
	add := func(r ...tutorRow) { rows = append(rows, r...) }

	// ---- the list of lessons (no lesson running), plain, polite, Nigerian English, typos
	add(many2("member", "tutor-menu", "",
		"teach me", "please teach me", "can you teach me", "abeg teach me", "teach me please", "lessons", "show me the lessons",
		"what can i learn", "i want to learn", "train me", "how do i learn the app", "tutorial", "tutorials", "my lessons",
		"i need to learn", "list the lessons", "what lessons are there", "learn the app", "i am new here")...)
	add(many2("admin", "tutor-menu", "", "teach me", "lessons", "what can i learn", "tutorial")...)
	add(many2("secretary", "tutor-menu", "", "teach me", "show me the lessons")...)
	add(many2("traffic", "tutor-menu", "", "i want to learn", "train me")...)
	add(many2("gideon", "tutor-menu", "", "tutorial", "lessons")...)
	add(many2("guardian", "tutor-menu", "", "teach me", "what can i learn")...)
	add(many2("me", "tutor-menu", "", "lessons", "train me")...)

	// ---- start a lesson by its topic
	add(many2("member", "tutor-start", "",
		"teach me how to check in", "show me how to check in", "walk me through checking in", "please teach me how to check in",
		"can you show me how to check out", "teach me about attendance", "teach me how to change my password",
		"show me how to change my password", "walk me through the password", "start the first day lesson",
		"begin the check in lesson", "take me through the first day", "show me around", "i want to learn how to check in",
		"start the lesson", "start a lesson", "continue my lesson", "resume the lesson", "teach me the app")...)
	add(many2("traffic", "tutor-start", "", "teach me how to check in", "show me how to check in", "teach me how to checkin")...)
	add(many2("lead", "tutor-start", "", "teach me how to check in", "walk me through changing my password")...)
	add(many2("admin", "tutor-start", "",
		"teach me how to watch for problems", "show me how to use the assistant", "walk me through the problems page",
		"teach me the assistant", "start the problems lesson", "teach me how to change my password",
		"teach me how to check in" /* not an Admin lesson: refused kindly, but still the tutor answering */)...)
	add(many2("secretary", "tutor-start", "", "teach me how to change my password", "show me around")...)
	add(many2("gideon", "tutor-start", "", "teach me how to check in", "walk me through the first day")...)
	add(many2("me", "tutor-start", "", "show me how to change my password", "teach me the first day")...)
	add(many2("guardian", "tutor-start", "", "start the first day lesson", "teach me about passwords")...)

	// ---- progress
	add(many2("member", "tutor-progress", "", "how am i doing", "my progress", "what have i finished",
		"what lessons have i finished", "my lesson progress", "training progress", "what should i learn next", "what is left to learn")...)
	add(many2("traffic", "tutor-progress", "", "my progress", "how am i doing")...)
	add(many2("admin", "tutor-progress", "", "my progress", "how am i doing")...)
	add(many2("admin", "tutor-admin-progress", "",
		"who has finished the check in lesson", "tutor progress", "who has not started the lessons", "training progress",
		"who has completed the training", "how many people have finished the lessons", "lesson report", "who has done the first day lesson",
		"who finished the lessons", "who has started the lessons", "lesson progress", "learning progress")...)

	// ---- the same sentences from people who are not Admin never open the report
	add(trNot("member", "who has finished the check in lesson"), trNot("secretary", "who has not started the lessons"),
		trNot("guardian", "who has completed the training"), tr("gideon", "tutor progress", "tutor-progress"))

	// ---- plain how-to questions still go where they went before (the Guide), with or without the tutor tables
	add(trNot("member", "how do i check in"), trNot("member", "how do i change my password"), trNot("member", "how can i see my team"),
		trNot("admin", "how do i change my password"), trNot("traffic", "how do i check out"))

	// ---- steering words with a lesson running
	add(many2("member", "tutor-go", "step",
		"next", "continue", "go on", "ok next", "okay next", "done", "got it", "i understand", "i see", "okay", "next please", "nxt",
		"proceed", "move on", "next step", "carry on", "yes", "i have done it", "understood", "go next", "please continue",
		"abeg next", "ok", "alright")...)
	add(many2("member", "tutor-go", "step",
		"again", "repeat", "say that again", "one more time", "repeat that", "pardon", "say it again", "what did you say", "come again", "repeet")...)
	add(many2("member", "tutor-go", "step", "back", "previous", "go back", "previous step", "step back")...)
	add(many2("member", "tutor-go", "step", "skip", "skip it", "skip this", "skip this step", "skip that")...)
	add(many2("member", "tutor-go", "step",
		"stop", "stop the lesson", "quit", "pause", "exit lesson", "enough", "end the lesson", "that is enough", "stop please", "leave the lesson")...)
	add(many2("member", "tutor-go", "step",
		"hint", "help", "i am stuck", "stuck", "i dont know", "show me", "give me a hint", "help me", "i cant find it", "where is it")...)
	add(many2("member", "tutor-go", "step", "test me", "quiz me", "start the quiz", "skip to the quiz", "i am ready for the quiz")...)
	add(many2("admin", "tutor-go", "step", "next", "repeat", "stop", "hint", "done")...)
	add(many2("secretary", "tutor-go", "step", "next", "back", "stop")...)
	add(many2("traffic", "tutor-go", "step", "got it", "again", "quit")...)

	// ---- the same lesson running: asking for the lessons or a topic still works
	add(tr("member", "teach me", "tutor-menu"), tr("member", "lessons", "tutor-menu"))
	add(tutorRow{Role: "member", Text: "teach me how to check in", Want: "tutor-start", Setup: "step"})
	add(tutorRow{Role: "member", Text: "how am i doing", Want: "tutor-progress", Setup: "step"})
	add(tutorRow{Role: "member", Text: "lessons", Want: "tutor-menu", Setup: "step"})
	add(tutorRow{Role: "admin", Text: "teach me", Want: "tutor-menu", Setup: "step"})

	// ---- words about other things stay about other things, even with a lesson running
	add(trNotStep("member", "stop the operation"), trNotStep("member", "stop the broadcast"), trNotStep("member", "done with the roll call"),
		trNotStep("admin", "next meeting"), trNotStep("admin", "skip the shift"), trNotStep("admin", "any problems?"),
		trNotStep("member", "who is my team lead"), trNotStep("admin", "create an operation"))

	// ---- quiz answers: letters, numbers, order words, the answer in words
	add(many2("member", "tutor-go", "quiz",
		"a", "b", "c", "d", "answer b", "option c", "the first one", "second", "third", "1", "2", "3", "number 2", "choice a", "i think b",
		"the answer is a", "b please", "the bell at the top", "settings page", "the check in button")...)
	add(many2("member", "tutor-go", "quiz", "next", "stop", "repeat", "hint", "back", "i dont know")...)
	add(many2("admin", "tutor-go", "quiz", "a", "c", "the first one")...)

	// ---- the same words with NO lesson running keep their old meaning (no tutor flow starts)
	for _, s := range []string{"next", "continue", "go on", "done", "got it", "i understand", "again", "repeat", "back", "skip", "stop", "quit", "pause",
		"enough", "hint", "help", "i am stuck", "show me", "test me", "a", "b", "c", "the first one", "2", "answer b", "ok", "okay", "yes"} {
		add(trNot("member", s))
	}
	for _, s := range []string{"next", "done", "stop", "a", "hint"} {
		add(trNot("admin", s), trNot("guardian", s))
	}
	add(trNot("member", "no thanks"), trNot("member", "not now"), trNot("member", "maybe later"))

	require.GreaterOrEqual(t, len(rows), 80)
	checkSentencesWithLesson(t, rows)
}
