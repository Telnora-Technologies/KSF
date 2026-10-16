package model

// One lesson for the Traffic officer's own Incident History ("History", Traffic Logs, on the Traffic home screen). It is a
// record for reading: nothing on it sends, saves or closes anything, so every step is look or tap. The two boxes on the
// screen are the ones the M&E lesson already uses (me.incident_search, me.incident_severity); only the home tile is new.

import guideModel "github.com/ksf-service/pkg/guide/model"

func init() {
	Lessons = append(Lessons, trafficHistoryLessons...)
}

var trafficHistoryLessons = []Lesson{
	{
		ID: "traffic-incident-history", Title: "Read the traffic incident history", Category: catFieldRole,
		Summary: "Open History, search the traffic reports and filter them by how serious they were.",
		Minutes: 3, Audience: []string{guideModel.AudienceTraffic},
		Steps: []Step{
			{ID: "tile", Kind: KindTap, Target: "traffic.history_tile", Screen: "dashboard",
				Text: "Under Operations, tap “History” (Traffic Logs).", Hint: "It is one of the tiles under Operations, next to Incidents."},
			{ID: "scope", Kind: KindLook,
				Text: "The title says “Incident History” and “Traffic Reports”. You see only the traffic reports, newest first. Reports from other teams are not in this list."},
			{ID: "search", Kind: KindLook, Target: "me.incident_search",
				Text: "Type in “Search incident logs” to find a report by its code, its type or what it says. Clear the box to see everything again."},
			{ID: "severity", Kind: KindLook, Target: "me.incident_severity",
				Text: "ALL, CRITICAL, MODERATE and MINOR narrow the list by how serious each report was."},
			{ID: "cards", Kind: KindLook,
				Text: "Each card shows how serious it was, its code, what happened, the time, who reported it and who responded. A closed report is marked RESOLVED. The heading shows how many reports match."},
			{ID: "readonly", Kind: KindLook,
				Text: "This is a record for reading only. Nothing here closes or changes a report. To report a new traffic incident, go back and tap “Incidents” (Report Traffic)."},
		},
		Quiz: []Question{
			{Text: "How do you see only the most serious traffic reports?", Choices: []string{"Tap CRITICAL", "Tap ALL", "Search for the word green"}, Correct: 0,
				Explanation: "CRITICAL shows only the most serious ones. ALL brings back the full list."},
			{Text: "Can you close a report from the History list?", Choices: []string{"No, it is a record for reading", "Yes, with a Close button", "Only the newest one"}, Correct: 0,
				Explanation: "History only reads. To report something new, use the Incidents tile on your home screen."},
		},
	},
}
