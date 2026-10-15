package model

// M&E lessons (Monitoring and Evaluation, a permanent role): the home screen, the My Team overview, routine checks and the issues
// M&E is alerted about, Incident History, and the Transport and VIP reports. M&E only reads on these screens, so no step here points at
// a button that sends or changes anything. Same rules as catalog.go: real words from the real screens and the single verb "tap".
// The existing M&E lessons (who-checked-in, me-analytics) stay in catalog_field.go.

import guideModel "github.com/ksf-service/pkg/guide/model"

const catMERole = "Your role"

func init() {
	Lessons = append(Lessons, meLessons...)
}

var meLessons = []Lesson{
	{
		ID: "me-home", Title: "Your M&E home", Category: catMERole,
		Summary: "Read the counts, the tiles, the recent trigger events and the report rows on your home screen.",
		Minutes: 3, Audience: []string{guideModel.AudienceME},
		Steps: []Step{
			{ID: "stats", Kind: KindLook, Target: "me.stats", Screen: "dashboard",
				Text: "At the top are three counts: Alerts (incidents not yet resolved or closed), Blacklist (the entries on the record book) and Events (rules that have fired)."},
			{ID: "controls", Kind: KindLook, Target: "me.controls", Screen: "dashboard",
				Text: "“M&E Controls” are your tiles: Blacklist, Rule Engine, Compliance, Analytics, Operations, My Team, Check-ins, Routine Checks and Operation Map. Each one opens a screen to read."},
			{ID: "events", Kind: KindLook, Target: "me.recent_events", Screen: "dashboard",
				Text: "“Recent Trigger Events” shows the latest rules that fired, and who each one was sent to."},
			{ID: "quick", Kind: KindLook, Target: "me.quick_actions", Screen: "dashboard",
				Text: "“Quick Actions” are rows for the reports: View Trigger Logs, Export Compliance, Transport Reports, Incident History and VIP Report."},
			{ID: "bell", Kind: KindLook, Target: "header.notifications",
				Text: "The bell brings your alerts, including every issue found in a routine check."},
		},
		Quiz: []Question{
			{Text: "What does the Alerts count at the top show?", Choices: []string{"Incidents not yet resolved or closed", "People who are online", "Letters waiting"}, Correct: 0,
				Explanation: "Alerts counts incidents that are still open. Blacklist and Events sit beside it."},
			{Text: "Where are Incident History and VIP Report?", Choices: []string{"In Quick Actions", "In Settings", "In the chat list"}, Correct: 0,
				Explanation: "Quick Actions holds the report rows, and each one opens a screen for reading."},
		},
	},
	{
		ID: "me-my-team", Title: "See every team (My Team overview)", Category: catMERole,
		Summary: "Read the M&E team and the team on every running operation. It is read-only.",
		Minutes: 3, Audience: []string{guideModel.AudienceME},
		Steps: []Step{
			{ID: "tile", Kind: KindTap, Target: "team.my_team", Screen: "dashboard",
				Text: "Tap “My Team”.", Hint: "It is a tile under M&E Controls."},
			{ID: "here", Kind: KindScreen, Screen: "my-team",
				Text: "This is My Team for M&E: the M&E team, then every team on a running operation."},
			{ID: "mine", Kind: KindLook, Target: "me.team_card", Screen: "my-team",
				Text: "“M&E team” lists everyone who holds the M&E role. A dot beside a name shows who is online."},
			{ID: "ops", Kind: KindLook, Target: "me.operation_teams", Screen: "my-team",
				Text: "Below are the teams on each running operation, grouped by operation and then by role. A star beside a name marks the team lead."},
			{ID: "readonly", Kind: KindLook, Screen: "my-team",
				Text: "This is read-only. You see who is on each team, but you cannot add or remove anyone here. The Admin manages the rosters."},
		},
		Quiz: []Question{
			{Text: "Can you add people to a team from here?", Choices: []string{"No, this view is read-only", "Yes, with a + button", "Only at night"}, Correct: 0,
				Explanation: "M&E can see every team but cannot change a roster. The Admin does that."},
			{Text: "What does the star beside a name mean?", Choices: []string{"That person is the team lead", "That person is online", "That person is new"}, Correct: 0,
				Explanation: "A star marks the team lead. The dot is what shows who is online."},
		},
	},
	{
		ID: "me-routine-issues", Title: "Routine checks and issues you are alerted about", Category: catMERole,
		Summary: "Read the day’s routine checks, use Issues only, and know how you are alerted.",
		Minutes: 4, Audience: []string{guideModel.AudienceME},
		Steps: []Step{
			{ID: "alerted", Kind: KindLook, Screen: "dashboard",
				Text: "When someone on a running operation reports an issue in a routine check, you get a notification. Tap it and it opens that exact check."},
			{ID: "tile", Kind: KindTap, Target: "me.routine_tile", Screen: "dashboard",
				Text: "Tap “Routine Checks” to read the day.", Hint: "It is a tile under M&E Controls."},
			{ID: "here", Kind: KindScreen, Screen: "routine",
				Text: "This is the Routine Check screen. It lists the routine checks sent today, newest first."},
			{ID: "filters", Kind: KindLook, Target: "me.routine_filters", Screen: "routine",
				Text: "Choose the day, then use the buttons: All, Issues only and All OK only. If more than one operation is running, buttons for each operation appear too."},
			{ID: "cards", Kind: KindLook, Screen: "routine",
				Text: "Each card shows who sent it, the time, the operation and their note. A red mark is an issue and a green tick is OK. You read these; sending a check is for people on a running operation."},
		},
		Quiz: []Question{
			{Text: "Which button shows only the problems?", Choices: []string{"Issues only", "All OK only", "All"}, Correct: 0,
				Explanation: "Issues only hides the all-OK checks, so the problems stand out."},
			{Text: "How do you hear about a new issue?", Choices: []string{"A notification, and tapping it opens that check", "You must refresh the page every minute", "You are never told"}, Correct: 0,
				Explanation: "Every issue sends you a notification, and tapping it opens that exact check."},
		},
	},
	{
		ID: "me-incident-history", Title: "Incident History", Category: catMERole,
		Summary: "Search past incidents and filter them by how serious they were.",
		Minutes: 3, Audience: []string{guideModel.AudienceME},
		Steps: []Step{
			{ID: "row", Kind: KindTap, Target: "me.incident_history_row", Screen: "dashboard",
				Text: "Tap “Incident History” under Quick Actions.", Hint: "It is in the Quick Actions list further down the home screen."},
			{ID: "search", Kind: KindLook, Target: "me.incident_search",
				Text: "Type in “Search incident logs” to find an incident by what it says. Clear the box to see everything again."},
			{ID: "severity", Kind: KindLook, Target: "me.incident_severity",
				Text: "ALL, CRITICAL, MODERATE and MINOR narrow the list by how serious each incident was."},
			{ID: "cards", Kind: KindLook,
				Text: "Each card shows how serious the incident was, its code, what happened and who reported it. Closed incidents are marked as resolved."},
			{ID: "readonly", Kind: KindLook,
				Text: "This is a record for reading. Closing or reassigning an incident is done by the Admin and Gideon, not from this list."},
		},
		Quiz: []Question{
			{Text: "How do you see only the most serious incidents?", Choices: []string{"Tap CRITICAL", "Tap ALL", "Search for the word green"}, Correct: 0,
				Explanation: "CRITICAL shows only the most serious ones. ALL brings back the full list."},
			{Text: "Can you close an incident from Incident History?", Choices: []string{"No, it is a record for reading", "Yes, with the Close button", "Only on Fridays"}, Correct: 0,
				Explanation: "Incident History is read-only for you. The Admin and Gideon close incidents."},
		},
	},
	{
		ID: "me-reports", Title: "Transport and VIP reports", Category: catMERole,
		Summary: "Open the Transport Reports feed and the VIP Report, and read their counts.",
		Minutes: 4, Audience: []string{guideModel.AudienceME},
		Steps: []Step{
			{ID: "ttile", Kind: KindTap, Target: "me.transport_reports_row", Screen: "dashboard",
				Text: "Tap “Transport Reports” under Quick Actions.", Hint: "It is in the Quick Actions list further down the home screen."},
			{ID: "there", Kind: KindScreen, Screen: "me-transport",
				Text: "This is Transport Reports, the transport activity feed (programs, routes, vehicles and alerts). It is for reading only. If it says you may not see something, that is the rule, not a fault."},
			{ID: "vtile", Kind: KindTap, Target: "me.vip_report_row", Screen: "dashboard",
				Text: "Go back Home and tap “VIP Report” under Quick Actions.", Hint: "It is in the Quick Actions list, below Incident History."},
			{ID: "vhere", Kind: KindScreen, Screen: "me-vip",
				Text: "This is the VIP Report: how often each VIP visits and who is on site now."},
			{ID: "stats", Kind: KindLook, Target: "me.vip_stats", Screen: "me-vip",
				Text: "Three counts: VIPs (how many are on the book), On Site Now (who is at the venue this moment) and Total Visits."},
			{ID: "search", Kind: KindLook, Target: "me.vip_search", Screen: "me-vip",
				Text: "Type a name in “Search VIP name” to find one VIP. The refresh button reloads the report."},
			{ID: "readonly", Kind: KindLook, Screen: "me-vip",
				Text: "Each VIP shows their visits, last arrival and last exit. The report is read-only: you can look, but not change anything."},
		},
		Quiz: []Question{
			{Text: "What does On Site Now count?", Choices: []string{"VIPs who are at the venue at this moment", "All VIPs ever recorded", "Vehicles in the fleet"}, Correct: 0,
				Explanation: "On Site Now counts VIPs who have arrived and not yet left."},
			{Text: "Can you change anything in these reports?", Choices: []string{"No, they are for reading", "Yes, edit any line", "Only the search box"}, Correct: 0,
				Explanation: "Both reports are read-only for M&E."},
		},
	},
}
