package usecase

// Words that are also the name of another role's lesson ("vehicles" is a Transport lesson and the Access Control vehicle
// log; "incident history" is the M&E lesson and the field roles' own incident screens): the lesson that is started is one
// the person who asked is allowed to take, never "that is not one of yours" when a lesson of theirs fits.

import (
	"testing"

	"github.com/ksf-service/pkg/assistant/model"
	tutorUC "github.com/ksf-service/pkg/tutor/usecase"
	"github.com/stretchr/testify/require"
)

func TestSharedWordsStartTheAskersOwnLesson(t *testing.T) {
	w, actors := frActors(t)
	cases := []struct {
		who, say, lesson string
	}{
		{"member", "teach me about vehicles", "ac-vehicle-log"},
		{"member", "teach me how to use the fleet", "ac-vehicle-log"},
		{"tdisp", "teach me about vehicles", "trn-lead-vehicles"}, // the Dispatcher's own: the sibling they have
		{"tlead", "teach me about incident history", "traffic-incident-history"},
		{"traffic", "teach me about incident history", "traffic-incident-history"},
		{"traffic", "teach me about past incidents", "traffic-incident-history"},
		{"qrf", "teach me about incident history", "qrf-map-history"},
		{"qrf", "teach me how to search incidents", "qrf-map-history"},
		{"surv", "teach me about past incidents", "surv-log"},
		{"crowd", "teach me about incident history", "cc-incident-log"},
		{"gideon", "teach me about incident history", "gideon-incidents"},
		{"me", "teach me about incident history", "me-incident-history"},
	}
	for _, c := range cases {
		actor, ok := actors[c.who]
		if !ok {
			t.Logf("no %q in this world: skipped %q", c.who, c.say)
			continue
		}
		require.NoError(t, w.db.Exec("DELETE FROM tutor_progress").Error)
		require.NoError(t, w.db.Exec("DELETE FROM tutor_profile").Error)
		forget(actor.ID)
		resetGuards()
		resetPlans()
		r, err := Message(actor, model.Request{Answer: c.say})
		require.NoError(t, err, c.say)
		require.Equal(t, "tutor-start", r.Flow, "[%s] %q -> %s", c.who, c.say, said(r))
		av, err := tutorUC.Active(actor)
		require.NoError(t, err)
		running := ""
		if av != nil {
			running = av.LessonID
		}
		if c.lesson == "" {
			continue // a role with no incident lesson of its own: kindly told, nothing started
		}
		require.Equal(t, c.lesson, running, "[%s] %q", c.who, c.say)
	}
}
