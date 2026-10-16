package usecase

// THE SENTENCE TEST for the Finance lessons. A Finance holder asks to be taught and the Assistant starts the right lesson; nobody
// else is ever told such lessons exist (OWNER RULE: the Admin and everyone else see nothing about Finance).
//
// Run:  go test ./pkg/assistant/usecase -run TestSentencesTutorFinance -v

import (
	"strings"
	"testing"

	"github.com/ksf-service/pkg/assistant/model"
	tutorModel "github.com/ksf-service/pkg/tutor/model"
	tutorUC "github.com/ksf-service/pkg/tutor/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func financeTutorWorld(t *testing.T) (sentenceWorld, userModel.Users) {
	t.Helper()
	w := tutorWorld(t)
	steward := asstUser(t, w.db, "Fola", "Steward", "fola", userModel.ROLE_FINANCE)
	w.actors["steward"] = steward
	return w, steward
}

func clearTutor(t *testing.T, w sentenceWorld) {
	t.Helper()
	require.NoError(t, w.db.Exec("DELETE FROM tutor_progress").Error)
	require.NoError(t, w.db.Exec("DELETE FROM tutor_profile").Error)
}

func financeTitles() []string {
	var out []string
	for _, l := range tutorModel.Lessons {
		if tutorModel.IsFinanceLesson(l) {
			out = append(out, l.Title)
		}
	}
	return out
}

// Each row: what the Steward says, and the lesson that must start.
func TestSentencesTutorFinance(t *testing.T) {
	w, steward := financeTutorWorld(t)
	rows := []struct{ text, lesson string }{
		// your desk
		{"teach me the finance desk", "fin-desk"}, {"please walk me through my finance desk", "fin-desk"}, {"teach me about the balances", "fin-desk"},
		// money in
		{"teach me how to record money that comes in", "fin-money-in"}, {"show me how to add money in", "fin-money-in"},
		{"abeg teach me how to record money in", "fin-money-in"}, {"teach me how to recrod money in", "fin-money-in"}, {"start the money in lesson", "fin-money-in"},
		// payments
		{"teach me how to record a payment", "fin-payment"}, {"show me how to pay someone", "fin-payment"}, {"teach me how to recrod a payment", "fin-payment"},
		{"can you walk me through recording a payment", "fin-payment"}, {"i want to learn how to record a payment", "fin-payment"},
		// advances
		{"teach me how to give an advance", "fin-advance"}, {"abeg teach me how to give an advance", "fin-advance"}, {"teach me how to giv an advance", "fin-advance"},
		{"walk me through advances", "fin-advance"}, {"please show me how to give an advanse", "fin-advance"}, {"start the advance lesson", "fin-advance"},
		// reversals
		{"teach me how to reverse a payment", "fin-reversal"}, {"show me how to fix a mistake", "fin-reversal"}, {"teach me how to revers a payment", "fin-reversal"},
		// budgets
		{"teach me about budgets", "fin-budgets"}, {"walk me through the church allocation", "fin-budgets"}, {"teach me how to set a budget", "fin-budgets"},
		// cash and bank
		{"teach me how to count the cash", "fin-count-and-bank"}, {"show me how to check the bank", "fin-count-and-bank"}, {"teach me how to cound the cash", "fin-count-and-bank"},
		{"walk me through reconciliation", "fin-count-and-bank"},
		// month close
		{"walk me through the month close", "fin-month-close"}, {"teach me how to close the month", "fin-month-close"}, {"teach me how to clos the month", "fin-month-close"},
		{"teach me about the report for koinonia global", "fin-month-close"}, {"start the month close lesson", "fin-month-close"},
		// warnings
		{"teach me about warnings", "fin-warnings"}, {"walk me through the warnings", "fin-warnings"}, {"show me how to use can we afford this", "fin-warnings"},
		// documents
		{"teach me about documents", "fin-documents"}, {"show me how to print a receipt", "fin-documents"}, {"walk me through vouchers and slips", "fin-documents"},
		// the assistant
		{"teach me how to use the assistant for money", "fin-assistant"}, {"walk me through the assistant for money", "fin-assistant"},
		// the protected seat
		{"teach me about the finance seat", "fin-seat"}, {"walk me through my seat code", "fin-seat"}, {"show me how to keep my seat safe", "fin-seat"}, {"start the finance seat lesson", "fin-seat"},
	}
	require.GreaterOrEqual(t, len(rows), 40)
	var misses []string
	for _, r := range rows {
		clearTutor(t, w)
		resp := sayTo(t, steward, r.text)
		av := activeOf(t, steward)
		if resp.Flow != "tutor-start" || av == nil || av.LessonID != r.lesson {
			got := ""
			if av != nil {
				got = av.LessonID
			}
			misses = append(misses, r.text+"  wanted "+r.lesson+"  flow "+resp.Flow+"  lesson "+got)
		}
	}
	require.Empty(t, misses, strings.Join(misses, "\n"))
}

// The Steward's own list shows the Finance lessons; the other roles' lists do not.
func TestFinanceLessonsOnlyInTheStewardsMenu(t *testing.T) {
	w, steward := financeTutorWorld(t)
	r := sayTo(t, steward, "teach me")
	require.Equal(t, "tutor-menu", r.Flow)
	for _, l := range tutorModel.Lessons {
		if tutorModel.IsFinanceLesson(l) {
			require.True(t, hasButton(r, l.Title), "the Steward's menu is missing %s", l.Title)
		}
	}
	for _, who := range []string{"admin", "member", "lead", "secretary", "guardian", "gideon", "traffic", "me"} {
		for _, text := range []string{"teach me", "my lessons", "how am i doing with the lessons", "my lesson history"} {
			clearTutor(t, w)
			r := sayTo(t, w.actors[who], text)
			all := strings.ToLower(said(r))
			for _, o := range r.Menu {
				all += " " + strings.ToLower(o.Label+" "+o.Value)
			}
			for _, title := range financeTitles() {
				require.NotContains(t, all, strings.ToLower(title), "[%s] %q showed the Finance lesson %q", who, text, title)
			}
			require.NotContains(t, all, "tutor-start-fin-", "[%s] %q", who, text)
		}
	}
}

// A person who is not a Finance holder is never given a Finance lesson, and is never told one exists.
func TestSentencesTutorFinanceNotForOthers(t *testing.T) {
	w, _ := financeTutorWorld(t)
	texts := []string{
		"teach me how to record a payment", "teach me how to give an advance", "walk me through the month close", "teach me how to reverse a payment",
		"teach me how to count the cash", "teach me about the finance desk", "teach me about budgets", "show me how to add money in",
		"teach me about warnings", "start the month close lesson", "start the advance lesson",
		"abeg teach me how to give an advance", "teach me how to recrod a payment",
	}
	for _, who := range []string{"admin", "member", "lead", "secretary", "guardian", "gideon", "traffic", "me"} {
		actor := w.actors[who]
		for _, text := range texts {
			clearTutor(t, w)
			r := sayTo(t, actor, text)
			all := strings.ToLower(said(r))
			for _, o := range r.Menu {
				all += " " + strings.ToLower(o.Label+" "+o.Value)
			}
			for _, title := range financeTitles() {
				require.NotContains(t, all, strings.ToLower(title), "[%s] %q named a Finance lesson", who, text)
			}
			require.NotContains(t, all, "tutor-start-fin-", "[%s] %q offered a Finance lesson", who, text)
			require.NotContains(t, all, "not one of yours", "[%s] %q hinted that a lesson exists but is not theirs", who, text)
			require.Nil(t, activeOf(t, actor), "[%s] %q started a lesson", who, text)
			var n int64
			require.NoError(t, w.db.Raw("SELECT COUNT(*) FROM tutor_progress").Scan(&n).Error)
			require.Zero(t, n, "[%s] %q left progress behind", who, text)
		}
	}
}

// Pressing a Finance lesson button by id (the app sends Flow and Fields) does nothing for a non-holder.
func TestFinanceLessonButtonByIdRefusedForOthers(t *testing.T) {
	w, steward := financeTutorWorld(t)
	for _, who := range []string{"admin", "member", "secretary"} {
		clearTutor(t, w)
		resp, err := Message(w.actors[who], modelRequestStart("fin-advance"))
		require.NoError(t, err)
		require.Nil(t, activeOf(t, w.actors[who]), who)
		all := strings.ToLower(said(resp))
		for _, title := range financeTitles() {
			require.NotContains(t, all, strings.ToLower(title), who)
		}
	}
	clearTutor(t, w)
	_, err := Message(steward, modelRequestStart("fin-advance"))
	require.NoError(t, err)
	av := activeOf(t, steward)
	require.NotNil(t, av)
	require.Equal(t, "fin-advance", av.LessonID)
}

// The Admin's "who has finished the lessons" never shows a Finance lesson or a Finance holder's progress on it.
func TestAdminProgressAnswerLeavesOutFinance(t *testing.T) {
	w, steward := financeTutorWorld(t)
	clearTutor(t, w)
	for _, l := range tutorModel.Lessons {
		if tutorModel.IsFinanceLesson(l) {
			finishFinanceLesson(t, steward, l.ID)
		}
	}
	for _, text := range []string{"who has finished the lessons", "lesson progress report", "who has finished the advance lesson", "who has done the month close lesson",
		"how many people finished the lessons"} {
		r := sayTo(t, w.actors["admin"], text)
		all := strings.ToLower(said(r))
		for _, title := range financeTitles() {
			require.NotContains(t, all, strings.ToLower(title), "%q", text)
		}
		require.NotContains(t, all, "fola", "%q named the Finance holder", text)
	}
}

func finishFinanceLesson(t *testing.T, u userModel.Users, id string) {
	t.Helper()
	_, err := tutorUC.Start(u, id)
	require.NoError(t, err)
	for i := 0; i < 40; i++ {
		a, err := tutorUC.Active(u)
		require.NoError(t, err)
		if a == nil || a.Phase != tutorUC.PhaseStep {
			break
		}
		_, err = tutorUC.Advance(u, "next")
		require.NoError(t, err)
	}
	for i := 0; i < 3; i++ {
		if a, _ := tutorUC.Active(u); a != nil && a.Phase == tutorUC.PhaseQuiz {
			_, err := tutorUC.Answer(u, a.Question.Index, 0)
			require.NoError(t, err)
		}
	}
}

func modelRequestStart(id string) model.Request {
	return model.Request{Flow: "tutor-start", Fields: map[string]string{"lesson": id}}
}
