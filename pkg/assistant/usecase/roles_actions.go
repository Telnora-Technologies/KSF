package usecase

// Actions for people who are not the Admin. Each one reuses the app's own use case (so its own rules
// and permission checks apply again), asks one question at a time, shows a summary, and acts only
// after "Yes". Only safe, everyday things are here: send a routine check, ask a team for one (team
// leads and Gideon), ask a team lead or the Admin a question.

import (
	"errors"
	"fmt"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	guideModel "github.com/ksf-service/pkg/guide/model"
	guideUsecase "github.com/ksf-service/pkg/guide/usecase"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	rcUsecase "github.com/ksf-service/pkg/routine_check/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func init() {
	flows = append(flows, roleActionFlows()...)
}

func hasPlace(db *gorm.DB, actor userModel.Users, keep func(myPlace) bool) bool {
	for _, p := range myPlaces(db, actor) {
		if keep(p) {
			return true
		}
	}
	return false
}

func onAnOperation(db *gorm.DB, actor userModel.Users) bool {
	return !isAdmin(actor) && hasPlace(db, actor, func(myPlace) bool { return true })
}

// canAskTeam: a team lead or the Gideon of a running operation.
func canAskTeam(db *gorm.DB, actor userModel.Users) bool {
	return !isAdmin(actor) && hasPlace(db, actor, func(p myPlace) bool { return p.IsLead || p.Gideon })
}

// placeOptions are the running operations the asker is on (that pass keep), as buttons.
func placeOptions(keep func(myPlace) bool) func(db *gorm.DB, f fields) []model.Option {
	return func(db *gorm.DB, f fields) []model.Option {
		var opts []model.Option
		seen := map[uint]bool{}
		for _, p := range myPlaces(db, actorOf(f)) {
			if seen[p.OperationID] || !keep(p) {
				continue
			}
			seen[p.OperationID] = true
			opts = append(opts, model.Option{Value: idText(p.OperationID), Label: p.Name})
		}
		return opts
	}
}

func roleActionFlows() []flowDef {
	anyPlace := func(myPlace) bool { return true }
	askerPlace := func(p myPlace) bool { return p.IsLead || p.Gideon }
	return []flowDef{
		{
			ID: "send-routine-check", Title: "Send a routine check", Who: onAnOperation,
			Keywords: []string{"send a routine check", "send routine check", "report status", "send a status", "report an issue", "report a problem", "all is well", "send my report"},
			Fields: []fieldDef{
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation is this for?", Options: placeOptions(anyPlace)},
				{Key: "status", Kind: model.KindChoice, Prompt: "How are things?", Options: func(*gorm.DB, fields) []model.Option {
					return []model.Option{{Value: rcModel.StatusOK, Label: "All is well"}, {Value: rcModel.StatusIssue, Label: "There is a problem"}}
				}},
				{Key: "notes", Kind: model.KindText, Prompt: "Write a short note about what is going on.", Check: checkName(rcModel.MaxNotesLength, "note")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				word := "All is well"
				if f["status"] == rcModel.StatusIssue {
					word = "There is a problem"
				}
				lines := []string{"Send a routine check for " + opName(db, f["operation"]) + ": " + word + ".", "Your note: " + f["notes"]}
				if f["status"] == rcModel.StatusIssue {
					lines = append(lines, "A problem is passed on to the operation's Gideon straight away.")
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				oid, _ := num(f["operation"])
				// the app's own use case re-checks that the person is on the operation
				v, err := rcUsecase.Create(actor, rcModel.CreateRequest{OperationId: oid, Status: f["status"], Notes: f["notes"]})
				if err != nil {
					return result{}, err
				}
				msg := "Done. Your routine check was sent."
				if v.Alerted {
					msg += " The Gideon has been told about the problem."
				}
				return result{Messages: []string{msg}}, nil
			},
		},
		{
			ID: "ask-team-routine", Title: "Ask my team for a routine check", Who: canAskTeam,
			Keywords: []string{"ask my team for a routine check", "ask my team", "ask the team for an update", "ask for a routine check", "request routine check", "ask for a status update", "ask everyone"},
			Fields: []fieldDef{
				{Key: "operation", Kind: model.KindChoice, Prompt: "Which operation?", Options: placeOptions(askerPlace)},
				{Key: "note", Kind: model.KindText, Prompt: "Add a short note for them? (optional)", Optional: true, SkipLabel: "No note",
					Check: checkName(rcModel.MaxRequestMessageLength, "note")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				who := "your team"
				if isGideonOf(db, f) {
					who = "everyone on the operation"
				}
				lines := []string{"Ask " + who + " on " + opName(db, f["operation"]) + " to send a routine check now."}
				if n := f["note"]; n != "" && n != model.Skip {
					lines = append(lines, "Your note: "+n)
				}
				return append(lines, "They get a notification until they send one. It stays open for 48 hours.")
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				oid, _ := num(f["operation"])
				note := f["note"]
				if note == model.Skip {
					note = ""
				}
				scope := rcModel.ScopeTeam
				for _, p := range myPlaces(db, actor) {
					if p.OperationID == oid && p.Gideon {
						scope = rcModel.ScopeEveryone
					}
				}
				v, err := rcUsecase.CreateRequest(actor, rcModel.CreateRequestRequest{OperationId: oid, Scope: scope, Message: note})
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. I asked %s for a routine check.", peopleCount(len(v.Targets)))}}, nil
			},
		},
		{
			ID: "ask-a-person-in-charge", Title: "Ask my team lead or the Admin a question", Who: notAdmin,
			Keywords: []string{"ask my team lead", "ask my lead", "ask the admin", "ask admin", "message my team lead", "send a question", "i have a question", "tell my team lead", "tell the admin"},
			Fields: []fieldDef{
				{Key: "to", Kind: model.KindChoice, Prompt: "Who should get it?", Options: func(*gorm.DB, fields) []model.Option {
					return []model.Option{{Value: "team_lead", Label: "My team lead"}, {Value: "admin", Label: "The Admin"}}
				}},
				{Key: "text", Kind: model.KindText, Prompt: "Write your question or message.", Check: checkName(guideModel.MaxQuestionLength, "message")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				who := "your team lead"
				if f["to"] == "admin" {
					who = "the Admin"
				}
				return []string{"Send this to " + who + ":", f["text"]}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				_, sent, err := guideUsecase.SaveQuestion(actor, guideModel.AskRequest{Text: f["text"], SendTo: f["to"]})
				if err != nil {
					return result{}, err
				}
				if sent == 0 {
					return result{}, errors.New("I could not find anyone to send it to. Ask your Admin directly")
				}
				return result{Messages: []string{fmt.Sprintf("Done. Your message was sent to %s.", peopleCount(sent))}}, nil
			},
		},
	}
}

func isGideonOf(db *gorm.DB, f fields) bool {
	oid, _ := num(f["operation"])
	for _, p := range myPlaces(db, actorOf(f)) {
		if p.OperationID == oid && p.Gideon {
			return true
		}
	}
	return false
}

var _ = strings.TrimSpace
