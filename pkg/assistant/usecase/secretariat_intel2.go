package usecase

// More of the Secretary's intelligence: what matters most today (ranked, with reasons), repeated-delay patterns,
// the history of a matter, starting a matter, and saying one action waits for another. Also the approval briefing
// shown to the Admin before a letter is approved. Rules and records only (no AI).

import (
	"fmt"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	secUsecase "github.com/ksf-service/pkg/secretariat/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func init() {
	flows = append(flows, secretariatIntelFlows2()...)
	// The Admin sees the approval briefing before approving a letter.
	if fl := findFlow("sec-approve"); fl != nil {
		orig := fl.Summary
		fl.Summary = func(db *gorm.DB, f fields) []string {
			base := orig(db, f)
			if f["decision"] == "back" {
				return base
			}
			b, err := secUsecase.PreviewApprovalBrief(secIDOf(f, "doc"))
			if err != nil {
				return base
			}
			lines := append([]string{}, b.Lines...)
			for _, fl := range b.Flags {
				lines = append(lines, "Check: "+fl)
			}
			return append(lines, base...)
		}
	}
	// "Which actions are open?" now says what is blocked and what to do next.
	if fl := findFlow("sec-open-actions"); fl != nil {
		fl.Lookup = func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			as, err := secUsecase.ListActions(actor, secUsecase.ActionFilter{})
			if err != nil {
				return result{}, err
			}
			if len(as) == 0 {
				return result{Messages: []string{"No action is open. Everything given out has been done."}}, nil
			}
			msgs := []string{fmt.Sprintf("%d action(s) are open:", len(as))}
			for i, a := range as {
				if i >= 15 {
					msgs = append(msgs, fmt.Sprintf("…and %d more (see Actions).", len(as)-15))
					break
				}
				line := fmt.Sprintf("• %s: %s%s", a.OwnerName, a.Text, secDue(a.DueDate))
				if a.Overdue {
					line += fmt.Sprintf("  (OVERDUE %d day(s))", a.DaysOverdue)
				}
				if a.Blocked {
					line += "  (waiting for " + a.BlockerText + ")"
				}
				msgs = append(msgs, line)
				if a.NextStep != "" && (a.Overdue || a.Blocked) {
					msgs = append(msgs, "   Next step: "+a.NextStep)
				}
			}
			return result{Messages: msgs}, nil
		}
	}
}

func secOpenActionOptions(db *gorm.DB, f fields) []model.Option {
	return openActionOptions(db, "")
}

// secAfterOptions is the same list without the action already chosen (it cannot wait for itself).
func secAfterOptions(db *gorm.DB, f fields) []model.Option {
	return openActionOptions(db, f["action"])
}

func openActionOptions(db *gorm.DB, except string) []model.Option {
	var as []secModel.Action
	db.Where("status = ?", secModel.ActionOpen).Order("due_date").Limit(25).Find(&as)
	out := make([]model.Option, 0, len(as))
	for _, a := range as {
		if except != "" && except == idText(a.ID) {
			continue
		}
		who := a.OwnerText
		if a.OwnerID != 0 {
			who = personName(db, idText(a.OwnerID))
		}
		out = append(out, model.Option{Value: idText(a.ID), Label: fmt.Sprintf("%s: %s", strings.TrimSpace(who), a.Text)})
	}
	return out
}

func secretariatIntelFlows2() []flowDef {
	return []flowDef{
		{
			ID: "sec-priorities", Title: "What matters most today?", Who: secretaryWho,
			Keywords: []string{"what matters most", "what is most urgent", "top priorities", "what should i do first", "where do i start", "what needs me first", "priorities"},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				ps, err := secUsecase.Priorities(actor)
				if err != nil {
					return result{}, err
				}
				if len(ps) == 0 {
					return result{Messages: []string{"Nothing is pressing. No late work, no waiting letters, no unanswered invitations."}}, nil
				}
				msgs := []string{fmt.Sprintf("Most important first (%d things):", len(ps))}
				var follow []model.Option
				for i, p := range ps {
					msgs = append(msgs, fmt.Sprintf("%d. %s", i+1, p.Title), "   Why: "+p.Why)
					if p.Flow != "" && len(follow) < 3 {
						follow = append(follow, model.Option{Value: fmt.Sprintf("fix-prio-%d", i), Label: "Deal with: " + shortText(p.Title, 38), Flow: p.Flow, Fields: p.Fields})
					}
				}
				return result{Messages: msgs, Follow: follow}, nil
			},
			Explain: func(db *gorm.DB, f fields) []string {
				return []string{"Each item gets a score from fixed rules: how late it is, how many people it holds up, how soon a meeting starts, how long a letter has waited.",
					"Things only the Admin can fix (an operation with no Gideon, serious incidents) are added for the Admin."}
			},
		},
		{
			ID: "sec-patterns", Title: "What keeps slipping? (repeated delays)", Who: secretaryWho,
			Keywords: []string{"patterns", "what keeps slipping", "who keeps missing deadlines", "repeated delays", "who is always late", "keeps being late", "keeps missing"},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				ps, err := secUsecase.Patterns(actor)
				if err != nil {
					return result{}, err
				}
				if len(ps) == 0 {
					return result{Messages: []string{"No repeated delays found: nobody keeps missing deadlines, no date keeps moving, no item keeps being carried over."}}, nil
				}
				msgs := []string{fmt.Sprintf("%d repeated-delay pattern(s):", len(ps))}
				for i, p := range ps {
					if i >= 10 {
						break
					}
					msgs = append(msgs, "• "+p.Text)
				}
				return result{Messages: msgs}, nil
			},
		},
		{
			ID: "sec-matter-history", Title: "The history of a subject (matter)", Who: secretaryWho,
			Keywords: []string{"history of", "trace the", "everything about", "everything on", "what has happened with", "full story", "timeline of", "background on"},
			Fields:   []fieldDef{{Key: "q", Kind: model.KindText, Prompt: "Which subject? (for example: Lekki gate)", Check: checkName(160, "subject")}},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				var keep []string
				for _, w := range strings.Fields(normalise(text)) {
					if len(w) >= 3 && !stopTokens[w] && !topicStop[w] && !questionStop[w] && !historyStop[w] {
						keep = append(keep, w)
					}
				}
				if len(keep) > 0 {
					f["q"] = strings.Join(keep, " ")
				}
				return nil
			},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				v, found, err := secUsecase.MatterByWords(actor, f["q"])
				if err != nil {
					return result{}, err
				}
				if !found {
					hits, _ := secUsecase.Search(actor, f["q"])
					msgs := []string{"There is no matter with that name yet."}
					if len(hits) > 0 {
						msgs = append(msgs, "These records mention it:")
						for i, h := range hits {
							if i >= 5 {
								break
							}
							msgs = append(msgs, "• "+h.Title)
						}
					}
					return result{Messages: append(msgs, "I can open a matter for it so every meeting, decision, action and letter about it is gathered in one place."),
						Follow: []model.Option{{Value: "sec-open-matter", Label: "Open this matter", Flow: "sec-matter-start", Fields: map[string]string{"title": titleCase(f["q"])}}}}, nil
				}
				return result{Messages: v.Lines}, nil
			},
		},
		{
			ID: "sec-matter-start", Title: "Open a matter (a thread on one subject)", Who: secretaryWho,
			Keywords: []string{"open a matter", "start a matter", "new matter", "create a matter", "start a thread"},
			Fields:   []fieldDef{{Key: "title", Kind: model.KindText, Prompt: "What is the matter called? (a few words, for example Lekki gate arrangements)", Check: checkName(160, "name"), Why: "The name is how new records find their way into the matter automatically."}},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{"Open the matter “" + f["title"] + "”.", "Records already in the system that match its name are gathered into it, and new ones join it by themselves."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				_, msg, err := secUsecase.CreateMatter(actor, f["title"], "", 0)
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. " + msg}, Follow: []model.Option{{Value: "sec-open-history", Label: "Show its history", Flow: "sec-matter-history", Fields: map[string]string{"q": f["title"]}}}}, nil
			},
		},
		{
			ID: "sec-block", Title: "Say that one action waits for another", Who: secretaryWho,
			Keywords: []string{"blocked by", "depends on", "cannot start until", "can not start until", "cant start until", "only after", "wait for the other action"},
			Fields: []fieldDef{
				{Key: "action", Kind: model.KindChoice, Prompt: "Which action cannot start yet?", Options: secOpenActionOptions},
				{Key: "after", Kind: model.KindChoice, Prompt: "It must wait for which action?", Options: secAfterOptions, Why: "While it waits, its owner is not chased: the person holding it up is."},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{"The first action will wait until the second one is done.", "Until then the first owner is not chased; the second owner is told someone is waiting. When the second is done, the first owner is told they can start."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				v, err := secUsecase.SetDependency(actor, secIDOf(f, "action"), secIDOf(f, "after"))
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{fmt.Sprintf("Done. “%s” now waits for %s.", v.Text, v.BlockerText)}}, nil
			},
		},
	}
}

var historyStop = map[string]bool{"history": true, "trace": true, "everything": true, "happened": true, "story": true, "timeline": true,
	"background": true, "full": true, "with": true, "about": true}

func shortText(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n]) + "…"
	}
	return s
}

func titleCase(s string) string {
	parts := strings.Fields(s)
	for i, p := range parts {
		parts[i] = strings.ToUpper(p[:1]) + p[1:]
	}
	return strings.Join(parts, " ")
}
