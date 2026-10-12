package usecase

// Slice B, rule triggers: see them and switch one on or off. Nothing is created or deleted here, and
// only the on/off switch changes (name, type, threshold and who is alerted are left alone).

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	ruleModel "github.com/ksf-service/pkg/rule_engine/model"
	ruleUsecase "github.com/ksf-service/pkg/rule_engine/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

func sbConditionWords(c ruleModel.ConditionType) string {
	switch c {
	case ruleModel.CONDITION_BLACKLIST_MATCH:
		return "a blacklisted name appears in a report"
	case ruleModel.CONDITION_GPS_ANOMALY:
		return "someone's phone position looks wrong"
	case ruleModel.CONDITION_INCIDENT_FREQUENCY:
		return "too many incidents in a short time"
	case ruleModel.CONDITION_MISSED_CHECKIN:
		return "someone misses a check-in"
	}
	return string(c)
}

func sbReadTrigger(db *gorm.DB, id string) (ruleModel.Trigger, bool) {
	n, ok := num(id)
	if !ok {
		return ruleModel.Trigger{}, false
	}
	var t ruleModel.Trigger
	if err := db.First(&t, n).Error; err != nil {
		return ruleModel.Trigger{}, false
	}
	return t, true
}

func sbTriggerOptions(limit int) func(db *gorm.DB, f fields) []model.Option {
	return func(db *gorm.DB, f fields) []model.Option {
		var rows []ruleModel.Trigger
		db.Order("id").Limit(limit).Find(&rows)
		out := make([]model.Option, 0, len(rows))
		for _, t := range rows {
			out = append(out, model.Option{Value: idText(t.ID), Label: fmt.Sprintf("%s (%s, %s)", sbCut(t.Name, 40), t.ConditionType, sbYesNoWord(t.IsActive))})
		}
		return out
	}
}

func lookupSBRules(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
	if err := sbAdminOnly(actor); err != nil {
		return result{}, err
	}
	list, err := ruleUsecase.ListTriggers()
	if err != nil {
		return result{}, err
	}
	if len(list) == 0 {
		return result{Messages: []string{"There are no rule triggers set up yet."}}, nil
	}
	msgs := []string{fmt.Sprintf("%d rule trigger(s):", len(list))}
	for _, t := range list {
		state := "ON"
		if !t.IsActive {
			state = "OFF"
		}
		line := fmt.Sprintf("• %s: %s. Fires when %s", t.Name, state, sbConditionWords(t.ConditionType))
		if t.ThresholdValue != "" {
			line += ", threshold " + t.ThresholdValue
		}
		if t.EscalationTarget != "" {
			line += ". Alerts " + t.EscalationTarget
		}
		msgs = append(msgs, line+".")
	}
	var logs []struct {
		CreatedAt time.Time
		Details   string
		Name      string
	}
	db.Table("trigger_logs").
		Select("trigger_logs.created_at AS created_at, trigger_logs.details AS details, COALESCE(triggers.name, '') AS name").
		Joins("LEFT JOIN triggers ON triggers.id = trigger_logs.trigger_id").
		Order("trigger_logs.id DESC").Limit(5).Scan(&logs)
	if len(logs) == 0 {
		msgs = append(msgs, "No rule has fired yet.")
	} else {
		msgs = append(msgs, "The last times a rule fired (Nigerian time):")
		for _, l := range logs {
			msgs = append(msgs, fmt.Sprintf("• %s, %s: %s", l.CreatedAt.In(timeutil.WAT).Format("Mon 2 Jan 3:04 pm"), l.Name, sbCut(l.Details, 140)))
		}
	}
	return result{Messages: msgs}, nil
}

func sbRuleFlows() []flowDef {
	return []flowDef{
		{
			ID: "adm-rules-list", Title: "Rule triggers: what is on and what fired",
			Keywords: []string{"rule triggers", "list the rules", "list rules", "show the rules", "show rules", "rule engine", "which rules are on", "which rules are active", "what rules", "trigger log", "triggers log", "which rules fired", "rules that fired", "automatic alerts", "alert rules"},
			Lookup:   lookupSBRules,
		},
		{
			ID: "adm-rule-toggle", Title: "Switch a rule trigger on or off",
			Keywords: []string{"switch off the rule", "switch on the rule", "turn off the rule", "turn on the rule", "disable the rule", "enable the rule", "disable a rule", "enable a rule", "disable the trigger", "enable the trigger", "pause the rule", "stop the rule", "switch the rule", "toggle the rule", "turn the rule", "rule off", "rule on"},
			Fields: []fieldDef{
				{Key: "trigger", Kind: model.KindChoice, Prompt: "Which rule?", Options: sbTriggerOptions(30), Match: sbTriggerOptions(100)},
				{Key: "state", Kind: model.KindChoice, Prompt: "Switch it on or off?", Options: sbFixed(
					model.Option{Value: "on", Label: "Switch it on"},
					model.Option{Value: "off", Label: "Switch it off"},
				), Why: "Only the on/off switch changes. The rule's settings stay as they are, and it can be switched back at any time."},
			},
			Summary: func(db *gorm.DB, f fields) []string {
				t, _ := sbReadTrigger(db, f["trigger"])
				word := "ON"
				if f["state"] == "off" {
					word = "OFF"
				}
				lines := []string{
					fmt.Sprintf("Switch the rule “%s” %s.", t.Name, word),
					fmt.Sprintf("It fires when %s", sbConditionWords(t.ConditionType)) + sbThresholdSuffix(t) + ".",
				}
				if f["state"] == "off" {
					lines = append(lines, "While it is off, nothing is checked for this and nobody is alerted about it automatically.")
				} else {
					lines = append(lines, "From now on it is checked again, and "+sbTarget(t)+" is alerted when it fires.")
				}
				if t.ID != 0 && t.IsActive == (f["state"] == "on") {
					lines = append(lines, "Warning: it is already "+sbYesNoWord(t.IsActive)+", so nothing will change.")
				}
				return lines
			},
			Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				if err := sbAdminOnly(actor); err != nil {
					return result{}, err
				}
				t, ok := sbReadTrigger(db, f["trigger"])
				if !ok {
					return result{}, errors.New("I could not find that rule")
				}
				want := f["state"] == "on"
				if t.IsActive == want {
					return result{}, errors.New("that rule is already " + sbYesNoWord(want) + ", so there is nothing to change")
				}
				// Only the switch is sent. Name and type are included so the same check the create screen
				// runs also passes here; sending them back unchanged alters nothing.
				req := ruleModel.CreateTriggerRequest{Name: t.Name, ConditionType: t.ConditionType, IsActive: &want}
				if err := req.Validate(); err != nil {
					return result{}, fmt.Errorf("this rule has a problem (%s), so the system will not save a change to it. Open it on the Rules page", err.Error())
				}
				if _, err := ruleUsecase.UpdateTrigger(t.ID, req, actor); err != nil {
					return result{}, err
				}
				return result{Messages: []string{"Done. The rule “" + t.Name + "” is now " + strings.ToUpper(sbYesNoWord(want)) + "."}}, nil
			},
			Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
				t, ok := sbReadTrigger(db, f["trigger"])
				if !ok {
					return []string{"Problem: I cannot find that rule any more."}
				}
				want := f["state"] == "on"
				if t.IsActive != want {
					return []string{"Problem: the rule “" + t.Name + "” shows as " + sbYesNoWord(t.IsActive) + ", not " + sbYesNoWord(want) + "."}
				}
				return []string{"the rule “" + t.Name + "” is " + sbYesNoWord(t.IsActive) + ". It fires when " + sbConditionWords(t.ConditionType) + sbThresholdSuffix(t) + " and alerts " + sbTarget(t) + "."}
			},
		},
	}
}

func sbThresholdSuffix(t ruleModel.Trigger) string {
	if t.ThresholdValue != "" {
		return ", threshold " + t.ThresholdValue
	}
	return ""
}

func sbTarget(t ruleModel.Trigger) string {
	if t.EscalationTarget != "" {
		return t.EscalationTarget
	}
	return "the people it is set to alert"
}

func init() { sbAppend(sbRuleFlows()...) }
