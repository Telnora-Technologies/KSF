package model

// Targets for the M&E lessons (home, My Team overview, routine checks, incident history, transport and VIP reports). Marked on
// BOTH the website (data-tour) and the phone (<TourTarget> or tourId). Screen is a logical key (see
// web/src/components/tutor/extra_me.ts and frontend/src/features/tutor/extra_me.ts). None of them is risky: M&E only reads here.
func init() {
	Targets = append(Targets,
		Target{ID: "me.stats", Label: "Alerts, Blacklist, Events", Screen: "dashboard", Platforms: bothPlatforms, Where: "M&E home, the three counts at the top"},
		Target{ID: "me.controls", Label: "M&E Controls", Screen: "dashboard", Platforms: bothPlatforms, Where: "M&E home, the M&E Controls section (the tiles)"},
		Target{ID: "me.recent_events", Label: "Recent Trigger Events", Screen: "dashboard", Platforms: bothPlatforms, Where: "M&E home, the Recent Trigger Events section"},
		Target{ID: "me.quick_actions", Label: "Quick Actions", Screen: "dashboard", Platforms: bothPlatforms, Where: "M&E home, the Quick Actions section (the report rows)"},
		Target{ID: "me.routine_tile", Label: "Routine Checks", Screen: "dashboard", Platforms: bothPlatforms, Where: "M&E home, the Routine Checks tile (only opens the Routine Check screen)"},
		Target{ID: "me.transport_reports_row", Label: "Transport Reports", Screen: "dashboard", Platforms: bothPlatforms, Where: "M&E home, Quick Actions, the Transport Reports row"},
		Target{ID: "me.incident_history_row", Label: "Incident History", Screen: "dashboard", Platforms: bothPlatforms, Where: "M&E home, Quick Actions, the Incident History row"},
		Target{ID: "me.vip_report_row", Label: "VIP Report", Screen: "dashboard", Platforms: bothPlatforms, Where: "M&E home, Quick Actions, the VIP Report row"},
		Target{ID: "me.team_card", Label: "M&E team", Screen: "my-team", Platforms: bothPlatforms, Where: "M&E My Team, the M&E team card at the top"},
		Target{ID: "me.operation_teams", Label: "Teams on a running operation", Screen: "my-team", Platforms: bothPlatforms, Where: "M&E My Team, the first running operation's card (groups by role)"},
		Target{ID: "me.routine_filters", Label: "Day and filters", Screen: "routine", Platforms: bothPlatforms, Where: "Routine Check screen, the day picker (website: also the All / Issues only / All OK only buttons; phone: the day arrows, with the filter buttons just below)"},
		Target{ID: "me.incident_search", Label: "Search incident logs", Screen: "", Platforms: bothPlatforms, Where: "Incident History, the search box"},
		Target{ID: "me.incident_severity", Label: "Severity filters", Screen: "", Platforms: bothPlatforms, Where: "Incident History, the ALL / CRITICAL / MODERATE / MINOR buttons"},
		Target{ID: "me.vip_stats", Label: "VIP counts", Screen: "me-vip", Platforms: bothPlatforms, Where: "VIP Report, the three counts (VIPs, On Site Now, Total Visits)"},
		Target{ID: "me.vip_search", Label: "Search VIP name", Screen: "me-vip", Platforms: bothPlatforms, Where: "VIP Report, the search box"},
	)
}
