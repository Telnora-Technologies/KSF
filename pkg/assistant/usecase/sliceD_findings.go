package usecase

// The Assistant's side of the proactive watching (pkg/findings): "any problems?" lists what the system found on its
// own, ranked with the reason for the order; the Admin can mark one as seen, close one by hand, or ask for a fresh check.
// Admin only, like everything in this file. Nothing is deleted: a finding is acknowledged or resolved, and the next
// check can open it again if the problem is still there.

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	findings "github.com/ksf-service/pkg/findings/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func findingOptions(status string) func(db *gorm.DB, f fields) []model.Option {
	return func(db *gorm.DB, f fields) []model.Option {
		actor := adminActor(db, f)
		views, err := findings.ListViews(actor, status, "", 15)
		if err != nil {
			return nil
		}
		out := make([]model.Option, 0, len(views))
		for _, v := range views {
			label := fmt.Sprintf("%s: %s", strings.Title(v.Severity), v.Title) //nolint:staticcheck
			out = append(out, model.Option{Value: strconv.FormatUint(uint64(v.ID), 10), Label: label})
		}
		return out
	}
}

// adminActor rebuilds the person from the stamped id with their roles, because the findings package checks the Admin role
// itself and a choice list is built without the full actor.
func adminActor(db *gorm.DB, f fields) userModel.Users {
	id, _ := num(f["actor_id"])
	var u userModel.Users
	if err := db.First(&u, id).Error; err != nil {
		return userModel.Users{ID: id}
	}
	u.ActingRole = userModel.Role(f["acting_role"])
	u.GetRoles()
	return u
}

func findingLine(v findings.View) string {
	return fmt.Sprintf("• [%s] %s (%s). %s", v.Severity, v.Title, v.ScoreReason, v.Why)
}

func lookupAttention(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	if err := sbAdminOnly(actor); err != nil {
		return result{}, err
	}
	sum, err := findings.Summary(actor)
	if err != nil {
		return result{}, err
	}
	views, err := findings.ListViews(actor, "", "", 8)
	if err != nil {
		return result{}, err
	}
	msgs := []string{}
	if len(views) == 0 {
		msgs = append(msgs, "Nothing is wrong that I can see. The system checks by itself every few minutes.")
	} else {
		msgs = append(msgs, fmt.Sprintf("I am watching %d open %s (%d critical, %d warning). The most important first, with the reason for the order:",
			sum.Open+sum.Acknowledged, map[bool]string{true: "problem", false: "problems"}[sum.Open+sum.Acknowledged == 1], sum.Critical, sum.Warning))
		for _, v := range views {
			msgs = append(msgs, findingLine(v))
			if v.Suggestion != "" {
				msgs = append(msgs, "   What to do: "+v.Suggestion)
			}
		}
	}
	if !sum.JobsOK {
		bad := []string{}
		for _, j := range sum.Jobs {
			if j.Status == "stale" || j.Status == "failing" {
				bad = append(bad, j.Name+" ("+j.Status+")")
			}
		}
		if len(bad) > 0 {
			msgs = append(msgs, "Background jobs that need a look: "+strings.Join(bad, ", ")+".")
		}
	}
	follow := []model.Option{}
	if len(views) > 0 {
		follow = append(follow,
			model.Option{Value: "adm-finding-ack", Label: "I have seen one", Flow: "adm-finding-ack"},
			model.Option{Value: "adm-finding-resolve", Label: "Close one", Flow: "adm-finding-resolve"})
	}
	follow = append(follow, model.Option{Value: "adm-run-checks", Label: "Check again now", Flow: "adm-run-checks"})
	return result{Messages: msgs, Follow: follow}, nil
}

func findingName(db *gorm.DB, f fields) string {
	id, ok := num(f["finding"])
	if !ok {
		return "that problem"
	}
	if v, err := findings.Get(adminActor(db, f), id); err == nil {
		return "“" + v.Title + "”"
	}
	return "that problem"
}

func init() {
	flows = append(flows,
		flowDef{
			ID: "adm-attention", Title: "Any problems? What needs attention, and why",
			Keywords: []string{"any problems", "what is wrong", "whats wrong", "what should i worry about", "findings", "watch list", "what needs attention and why", "red flags", "what are you watching", "problems found"},
			Lookup:   lookupAttention,
		},
		flowDef{
			ID: "adm-finding-ack", Title: "Mark a problem as seen",
			Keywords: []string{"i have seen", "mark as seen", "acknowledge", "noted the problem", "i know about it"},
			Fields: []fieldDef{
				{Key: "finding", Kind: model.KindChoice, Prompt: "Which problem have you seen?", Options: findingOptions("open"),
					Why: "Only problems that are still open can be marked as seen."},
				{Key: "inote", Kind: model.KindText, Prompt: "Add a short note? (optional)", Optional: true, SkipLabel: "No note", Check: checkName(300, "note")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{"Mark " + findingName(db, f) + " as seen.", "It stays on the list but is not shown as new, and I will not nag about it. If the problem goes away it closes by itself."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := sbAdminOnly(actor); err != nil {
					return result{}, err
				}
				id, _ := num(f["finding"])
				note := f["inote"]
				if note == model.Skip {
					note = ""
				}
				v, err := findings.Acknowledge(actor, id, note)
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. “" + v.Title + "” is marked as seen."}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				id, _ := num(f["finding"])
				v, err := findings.Get(actor, id)
				if err != nil || v.Status != "acknowledged" {
					return []string{"Problem: the record does not show it as seen."}
				}
				return []string{"it now shows as seen."}
			},
		},
		flowDef{
			ID: "adm-finding-resolve", Title: "Close a problem",
			Keywords: []string{"close the problem", "resolve the problem", "mark as fixed", "problem is fixed", "close the finding", "resolve the finding"},
			Fields: []fieldDef{
				{Key: "finding", Kind: model.KindChoice, Prompt: "Which problem is fixed?", Options: findingOptions("")},
				{Key: "inote", Kind: model.KindText, Prompt: "What was done? (optional)", Optional: true, SkipLabel: "No note", Check: checkName(300, "note")},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{"Close " + findingName(db, f) + " as fixed.",
					"If the problem is still really there, the next check will open it again and tell you again."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := sbAdminOnly(actor); err != nil {
					return result{}, err
				}
				id, _ := num(f["finding"])
				note := f["inote"]
				if note == model.Skip {
					note = ""
				}
				v, err := findings.Resolve(actor, id, note)
				if err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. “" + v.Title + "” is closed."}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				id, _ := num(f["finding"])
				v, err := findings.Get(actor, id)
				if err != nil || v.Status != "resolved" {
					return []string{"Problem: the record does not show it as closed."}
				}
				return []string{"it now shows as closed."}
			},
		},
		flowDef{
			ID: "adm-run-checks", Title: "Check for problems now",
			Keywords: []string{"check for problems", "run the checks", "check again now", "scan now", "look for problems"},
			Summary: func(db *gorm.DB, f fields) []string {
				return []string{"Run all the problem checks now instead of waiting for the next automatic round.", "If something new is found, you are told once, as usual."}
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := sbAdminOnly(actor); err != nil {
					return result{}, err
				}
				r, err := findings.RunNow(actor)
				if err != nil {
					return result{}, err
				}
				msgs := []string{fmt.Sprintf("Done. I ran %d checks: %d new, %d came back, %d closed by themselves.", r.Detectors, r.Opened, r.Reopened, r.Resolved)}
				if len(r.Failed) > 0 {
					msgs = append(msgs, "These checks could not run: "+strings.Join(r.Failed, ", ")+".")
				}
				return result{Messages: msgs, Follow: []model.Option{{Value: "adm-attention", Label: "Show the problems", Flow: "adm-attention"}}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				sum, err := findings.Summary(actor)
				if err != nil {
					return []string{"Problem: I could not read the list of problems afterwards."}
				}
				return []string{fmt.Sprintf("the list now holds %d open and %d seen problems.", sum.Open, sum.Acknowledged)}
			},
		},
	)

	re := regexp.MustCompile
	mine := []intentRule{
		{re: re(`\bany (problems?|red flags)\b|\bwhat('?s| is) wrong\b|\bwhat should i (worry|be worried) about\b|\bwhat are you (watching|monitoring)\b|\bproblems? (found|you found|so far)\b|\bwhat needs attention and why\b|\bshow (the )?findings\b`),
			flows: []string{"adm-attention"}, not: re(`\b(routine|check in|checkin|incident|incidents|equipment|password|login|sign in)\b`)},
		{re: re(`\b(check|scan|look) for problems\b|\brun (the )?checks\b|\bcheck again now\b`), flows: []string{"adm-run-checks"}},
	}
	intentList = append(mine, intentList...)
}
