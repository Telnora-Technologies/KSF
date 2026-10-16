package usecase

// Guides for the Admin's problem watching and for what the Assistant can now do on its own.

import "github.com/ksf-service/pkg/guide/model"

func init() {
	catalog = append(catalog,
		guideTopic{Topic: model.Topic{
			ID: "admin-problems", Title: "How do I see what is going wrong?", Category: "Admin", Audience: []string{model.AudienceAdmin},
			Keywords: []string{"problems", "what is wrong", "findings", "alerts", "watch", "needs attention", "red flag", "monitor", "background check"},
			Intro:    "The system checks by itself every few minutes and tells you once when something needs you. You do not have to ask.",
			Steps: []string{
				"Open “Problems” from your home screen (or ask the Assistant: “any problems?”).",
				"Each problem says what it is, why it matters, and what to do. The list is ranked, and under each one you can see why it is ranked there.",
				"Tap “I have seen it” when you know about it. It stays on the list but stops counting as new.",
				"Tap “Close it” when it is fixed. If the problem is still really there, the next check opens it again and tells you again.",
				"Problems close by themselves when the cause goes away. “Check now” runs all the checks straight away.",
			},
			Tip:   "If the list says a background job has stopped, tell whoever looks after the server: it means a regular task such as reminders is not running.",
			Route: "/(app)/findings", RouteLabel: "Open Problems",
		}},
		guideTopic{Topic: model.Topic{
			ID: "admin-assistant-agent", Title: "What can the Assistant do for me now?", Category: "Admin", Audience: []string{model.AudienceAdmin},
			Keywords: []string{"assistant", "what can you do", "agent", "do it for me", "edit operation", "roster", "suspend", "incident", "recall broadcast", "blacklist"},
			Intro:    "Say what you want in your own words. The Assistant shows you what it will do, waits for your Yes, does it, then checks the saved record and tells you.",
			Steps: []string{
				"Operations and people: change an operation's name, date, venue or times; take someone off a roster; make or stop a team lead; edit or suspend a user; give or take away a permanent role; reset a check-in phone; create or reassign a shift.",
				"Incidents: “which incidents are open”, details, add a note, reassign to a team, close a report.",
				"Messages: recall a broadcast nobody has read, and see who has read one.",
				"Records: look up the blacklist, add or lift an entry, switch a rule on or off, see parking zones, the audit trail and lost and found.",
				"Store: edit an item or set its count, see equipment requests. (The Secretariat's own work, such as meetings, letters and actions, is done by the Secretary, not here.)",
				"Some things stay on the screens on purpose: uploads, the map pin, permanent delete, giving the Admin role, and emergency push.",
			},
			Tip: "Tapping Yes twice never does it twice. If something goes wrong half way, the Assistant tells you exactly what was done and what was not.",
		}},
	)
}
