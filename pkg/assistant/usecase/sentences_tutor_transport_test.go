package usecase

// THE SENTENCE TEST for the Transport and M&E lessons. A transport person (or M&E) asks to be taught and the Assistant starts the
// lesson for THEIR role; nobody else is ever given one. First reply only, one fresh conversation per sentence.
//
// Run:  go test ./pkg/assistant/usecase -run TestSentencesTutorTransport -v

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	tutorModel "github.com/ksf-service/pkg/tutor/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

func transportTutorWorld(t *testing.T) sentenceWorld {
	t.Helper()
	w := tutorWorld(t)
	w.actors["tlead"] = asstUser(t, w.db, "Tess", "Lead", "tess", userModel.ROLE_TRANSPORT_LEAD)
	w.actors["tdisp"] = asstUser(t, w.db, "Dara", "Dispatch", "dara", userModel.ROLE_TRANSPORT_DISPATCHER)
	w.actors["tcoord"] = asstUser(t, w.db, "Cora", "Coord", "cora", userModel.ROLE_TRANSPORT_COORDINATOR)
	w.actors["tcond"] = asstUser(t, w.db, "Cody", "Cond", "cody", userModel.ROLE_TRANSPORT_CONDUCTOR)
	return w
}

// Each row: who says it, what they say, and the lesson that must start.
func TestSentencesTutorTransport(t *testing.T) {
	w := transportTutorWorld(t)
	rows := []struct{ who, text, lesson string }{
		// the shared home screen
		{"tlead", "teach me the transport home screen", "trn-home"}, {"tdisp", "show me how to use my transport home", "trn-home"},
		{"tcoord", "walk me through the transport dashboard", "trn-home"}, {"tcond", "teach me about transport basics", "trn-home"},
		{"tlead", "abeg teach me the transport home", "trn-home"},
		// Lead: programs and routes
		{"tlead", "teach me how to create a program", "trn-lead-program"}, {"tlead", "show me how to plan a transport program", "trn-lead-program"},
		{"tlead", "walk me through how to add a route", "trn-lead-program"}, {"tlead", "teach me how to creat a program", "trn-lead-program"},
		{"tlead", "teach me how to make a program", "trn-lead-program"},
		// Lead: vehicles and seats ; Dispatcher: the same words reach the Dispatcher's own lesson
		{"tlead", "teach me how to assign a vehicle", "trn-lead-vehicles"}, {"tlead", "show me how to read the seat counts", "trn-lead-vehicles"},
		{"tlead", "walk me through the fleet", "trn-lead-vehicles"}, {"tlead", "teach me how to split a route", "trn-lead-vehicles"},
		{"tlead", "teach me how to asign a vehicle", "trn-lead-vehicles"},
		{"tdisp", "teach me how to assign a vehicle", "trn-disp-queue"}, {"tdisp", "show me how to read the seat counts", "trn-disp-queue"},
		// Lead: the team
		{"tlead", "teach me how to build my transport team", "trn-lead-team"}, {"tlead", "show me how to add a dispatcher", "trn-lead-team"},
		{"tlead", "walk me through the transport team", "trn-lead-team"},
		// Lead and Dispatcher: alerts, the log, broadcast
		{"tlead", "teach me how to resolve an alert", "trn-alerts-log"}, {"tdisp", "teach me how to resolve an alert", "trn-alerts-log"},
		{"tlead", "walk me through the operations log", "trn-alerts-log"}, {"tdisp", "show me how to use the operations log", "trn-alerts-log"},
		{"tdisp", "teach me about alerts and tasks", "trn-alerts-log"},
		{"tlead", "teach me how to broadcast to routes", "trn-broadcast"}, {"tdisp", "show me how to alert the transport team", "trn-broadcast"},
		{"tlead", "teach me how to send a broadcast", "trn-broadcast"}, {"tdisp", "walk me through how to broadcast an alert", "trn-broadcast"},
		// Dispatcher
		{"tdisp", "teach me how to fulfill a vehicle request", "trn-disp-queue"}, {"tdisp", "walk me through the action queue", "trn-disp-queue"},
		{"tdisp", "show me how to watch the active routes", "trn-disp-queue"}, {"tdisp", "teach me how to fulfil vehicle requests", "trn-disp-queue"},
		{"tlead", "show me how to see the vehicle requests", "trn-lead-vehicles"},
		// Coordinator
		{"tcoord", "teach me how to run my mission", "trn-coord-mission"}, {"tcoord", "show me how to do the update report", "trn-coord-mission"},
		{"tcoord", "walk me through the confirmed count", "trn-coord-mission"}, {"tcoord", "teach me the current task", "trn-coord-mission"},
		// Conductor
		{"tcond", "teach me how to board my vehicle", "trn-cond-trip"}, {"tcond", "show me how to do the headcount", "trn-cond-trip"},
		{"tcond", "walk me through the conductor day", "trn-cond-trip"}, {"tcond", "teach me how to mark as dispatched", "trn-cond-trip"},
		{"tcond", "teach me how to bord my vehicle", "trn-cond-trip"},
	}
	require.GreaterOrEqual(t, len(rows), 40)
	var misses []string
	for _, r := range rows {
		clearTutor(t, w)
		resp := sayTo(t, w.actors[r.who], r.text)
		av := activeOf(t, w.actors[r.who])
		if resp.Flow != "tutor-start" || av == nil || av.LessonID != r.lesson {
			got := ""
			if av != nil {
				got = av.LessonID
			}
			misses = append(misses, "["+r.who+"] "+r.text+"  wanted "+r.lesson+"  flow "+resp.Flow+"  lesson "+got)
		}
	}
	require.Empty(t, misses, strings.Join(misses, "\n"))
}

func TestSentencesTutorME(t *testing.T) {
	w := transportTutorWorld(t)
	rows := []struct{ text, lesson string }{
		{"teach me my m and e home", "me-home"}, {"show me how to use the m e dashboard", "me-home"}, {"walk me through the monitoring home", "me-home"},
		{"teach me the team overview", "me-my-team"}, {"show me how to see every team", "me-my-team"}, {"teach me my team", "me-my-team"},
		{"walk me through teams on running operations", "me-my-team"},
		{"teach me how to read the routine checks", "me-routine-issues"}, {"show me how to use issues only", "me-routine-issues"},
		{"teach me about routine checks", "me-routine-issues"}, {"walk me through the issues i am alerted about", "me-routine-issues"},
		{"teach me incident history", "me-incident-history"}, {"show me how to search incidents", "me-incident-history"},
		{"walk me through past incidents", "me-incident-history"}, {"teach me incidnt history", "me-incident-history"},
		{"teach me the vip report", "me-reports"}, {"show me how to read the transport reports", "me-reports"}, {"walk me through transport and vip reports", "me-reports"},
		{"teach me analytics", "me-analytics"},
	}
	for _, r := range rows {
		clearTutor(t, w)
		resp := sayTo(t, w.actors["me"], r.text)
		av := activeOf(t, w.actors["me"])
		require.Equal(t, "tutor-start", resp.Flow, r.text)
		require.NotNil(t, av, r.text)
		require.Equal(t, r.lesson, av.LessonID, r.text)
	}
}

// Nobody outside the right role is given a transport or M&E lesson, whatever they say.
func TestSentencesTutorTransportNotForOthers(t *testing.T) {
	w := transportTutorWorld(t)
	transportTexts := []string{
		"teach me the transport home screen", "teach me how to create a program", "teach me how to assign a vehicle", "teach me how to build my transport team",
		"teach me how to resolve an alert", "teach me how to broadcast to routes", "teach me how to fulfill a vehicle request", "walk me through the action queue",
		"teach me how to run my mission", "teach me how to board my vehicle", "show me how to do the headcount", "show me how to use the operations log",
	}
	for _, who := range []string{"admin", "member", "lead", "secretary", "guardian", "gideon", "traffic", "me"} {
		for _, text := range transportTexts {
			clearTutor(t, w)
			sayTo(t, w.actors[who], text)
			if av := activeOf(t, w.actors[who]); av != nil {
				require.False(t, strings.HasPrefix(av.LessonID, "trn-"), "[%s] %q was given the transport lesson %s", who, text, av.LessonID)
			}
		}
	}
	// a transport person is never given a lesson meant for another transport role
	only := map[string]string{"trn-lead-program": "tlead", "trn-lead-vehicles": "tlead", "trn-lead-team": "tlead", "trn-disp-queue": "tdisp",
		"trn-coord-mission": "tcoord", "trn-cond-trip": "tcond"}
	for _, who := range []string{"tlead", "tdisp", "tcoord", "tcond"} {
		for _, text := range transportTexts {
			clearTutor(t, w)
			sayTo(t, w.actors[who], text)
			if av := activeOf(t, w.actors[who]); av != nil {
				if owner, one := only[av.LessonID]; one {
					require.Equal(t, who, owner, "[%s] %q was given %s", who, text, av.LessonID)
				}
			}
		}
	}
	// the M&E lessons are for M&E alone
	meTexts := []string{"teach me my m and e home", "teach me the team overview", "teach me incident history", "teach me the vip report", "teach me issues only",
		"walk me through transport and vip reports", "teach me about routine checks"}
	for _, who := range []string{"admin", "member", "lead", "secretary", "guardian", "gideon", "traffic", "tlead", "tdisp", "tcoord", "tcond"} {
		for _, text := range meTexts {
			clearTutor(t, w)
			sayTo(t, w.actors[who], text)
			if av := activeOf(t, w.actors[who]); av != nil {
				require.False(t, strings.HasPrefix(av.LessonID, "me-"), "[%s] %q was given the M&E lesson %s", who, text, av.LessonID)
			}
		}
	}
	// the Admin's lesson list and progress answers never show a transport or M&E-only lesson
	for _, title := range func() []string {
		var out []string
		for _, l := range tutorModel.Lessons {
			if strings.HasPrefix(l.ID, "trn-") {
				out = append(out, l.Title)
			}
		}
		return out
	}() {
		clearTutor(t, w)
		r := sayTo(t, w.actors["admin"], "teach me")
		all := strings.ToLower(said(r))
		for _, o := range r.Menu {
			all += " " + strings.ToLower(o.Label+" "+o.Value)
		}
		require.NotContains(t, all, strings.ToLower(title), "the Admin's lesson list showed %q", title)
	}
}
