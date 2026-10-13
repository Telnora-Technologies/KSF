package usecase

// Guide for changing what the system watches for (the problem checks and the daily morning summary).

import "github.com/ksf-service/pkg/guide/model"

func init() {
	catalog = append(catalog,
		guideTopic{Topic: model.Topic{
			ID: "admin-checks-settings", Title: "How do I change what the system watches for?", Category: "Admin", Audience: []string{model.AudienceAdmin},
			Keywords: []string{"problem checks", "turn off a check", "check limits", "limits", "settings", "morning summary", "daily summary", "morning notification", "warn after", "what the system watches", "switch off check"},
			Intro:    "The system runs 13 problem checks by itself. You can switch any of them off, change how soon they warn you, and choose whether a short summary reaches you every morning.",
			Steps: []string{
				"Open “Problems”, then go to the Settings section.",
				"To switch a check off, use its switch. While it is off the system stops looking for that kind of problem, and problems of that kind that are open now close themselves at the next round (within 5 minutes).",
				"To change a limit, open the check and type a new number, for example warn after 30 minutes. The screen tells you the lowest and highest number allowed. An “urgent” limit cannot be lower than the “warning” limit.",
				"To go back to the usual limits, tap “Put back to standard” on that check. It also switches the check on again.",
				"The daily summary is one setting for all Admins: turn it on or off and choose the hour (4 am to 12 noon, Nigerian time).",
				"Or just ask the Assistant: “turn off the equipment check”, “set the unassigned incident limit to 30 minutes”, “send my morning summary at 8”, “which checks are on?”.",
			},
			Tip:   "Nothing changes until you change it: the usual limits are what the system always used. Every change is written in the audit trail.",
			Route: "/(app)/findings", RouteLabel: "Open Problems",
		}},
	)
}
