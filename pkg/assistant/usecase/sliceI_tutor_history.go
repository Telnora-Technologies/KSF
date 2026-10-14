package usecase

// Lesson history for everyone: "my lesson history", "what lessons did i finish", "when did i do the check in lesson",
// "show my scores". Reads the person's own tutor progress through tutorUC.History, so nobody sees anybody else's. Dates are
// shown in Nigerian time (WAT, UTC+1, no summer time). Rule-based, no AI, nothing here needs a Yes.
//
// Flow: tutor-history. The phrase rules that reach it are in routing_0_tutor_history.go.

import (
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	tutorModel "github.com/ksf-service/pkg/tutor/model"
	tutorUC "github.com/ksf-service/pkg/tutor/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// nigeriaTime is West Africa Time: UTC+1 all year.
var nigeriaTime = time.FixedZone("WAT", 60*60)

func tutorDate(t time.Time) string { return t.In(nigeriaTime).Format("2 Jan 2006") }

func tutorHistoryLine(h tutorUC.HistoryItem) string {
	score := ""
	if h.QuizAnswered > 0 {
		score = fmt.Sprintf("you got %d of %d", h.QuizCorrect, h.QuizAnswered)
	}
	if h.Status == tutorModel.StatusDone && h.FinishedAt != nil {
		s := fmt.Sprintf("%s: finished %s", h.Title, tutorDate(*h.FinishedAt))
		if score != "" {
			s += ", " + score
		}
		return s + "."
	}
	s := fmt.Sprintf("%s: in progress, %d of %d steps (started %s)", h.Title, h.StepsDone, h.StepsTotal, tutorDate(h.StartedAt))
	if h.FinishedAt != nil {
		s += fmt.Sprintf("; last finished %s", tutorDate(*h.FinishedAt))
	}
	return s + "."
}

func preTutorHistory(db *gorm.DB, text string, f fields) []string {
	delete(f, "lesson")
	if id := tutorLessonInAs(spoken(normalise(text)), tutorHoldsFinance(adminActor(db, f))); id != "" {
		f["lesson"] = id
	}
	return nil
}

func lookupTutorHistory(_ *gorm.DB, actor userModel.Users, f fields) (result, error) {
	hist, err := tutorUC.History(actor)
	if err != nil {
		return result{Messages: []string{"I could not read your lesson history just now. Please try again in a moment."}}, nil
	}
	only := strings.TrimSpace(f["lesson"])
	if only != "" {
		for _, h := range hist {
			if h.LessonID == only {
				return result{Messages: []string{tutorHistoryLine(h)}, Follow: []model.Option{tutorMenuButton()}}, nil
			}
		}
		title := only
		for _, l := range tutorModel.Lessons {
			if l.ID == only {
				title = l.Title
			}
		}
		return result{Messages: []string{fmt.Sprintf("You have not started “%s” yet.", title)},
			Follow: []model.Option{tutorStartButton("Start: "+title, only), tutorMenuButton()}}, nil
	}
	if len(hist) == 0 {
		return result{Messages: []string{"You have not started a lesson yet. Say teach me and I will show you around."},
			Follow: []model.Option{tutorMenuButton()}}, nil
	}
	done := 0
	for _, h := range hist {
		if h.Status == tutorModel.StatusDone {
			done++
		}
	}
	msgs := []string{fmt.Sprintf("You have finished %s and have %s in progress.", tutorPlural(done, "lesson", "lessons"), fmt.Sprint(len(hist)-done))}
	var follow []model.Option
	for _, h := range hist {
		msgs = append(msgs, tutorHistoryLine(h))
		if h.Status == tutorModel.StatusInProgress && len(follow) < 3 {
			follow = append(follow, tutorStartButton("Continue: "+h.Title, h.LessonID))
		}
	}
	return result{Messages: msgs, Follow: append(follow, tutorMenuButton())}, nil
}

func init() {
	// the history rules go to the very front (see routing_0_tutor_history.go for why)
	phraseRules = append(tutorHistoryRules(), phraseRules...)
	flows = append(flows, flowDef{
		ID: "tutor-history", Title: "My lesson history", Who: everyoneWho,
		Fields: []fieldDef{
			{Key: "lesson", Kind: model.KindChoice, Prompt: "Which lesson?", Options: tutorLessonOptions, Silent: true},
		},
		Pre:    preTutorHistory,
		Lookup: lookupTutorHistory,
	})
}
