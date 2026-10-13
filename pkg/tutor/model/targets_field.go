package model

// Tutor targets added for the field lessons (notifications, chat, routine check, reporting, My Team, leading a team,
// Gideon's day, Traffic zones, M&E analytics). Each one is marked on BOTH the website (data-tour) and the phone (<TourTarget>).
// Risky means pressing it sends or changes something, so a lesson only uses it with kind "understand".
func init() {
	Targets = append(Targets,
		Target{ID: "notifications.mark_all_read", Label: "Mark all read", Screen: "notifications", Platforms: bothPlatforms, Where: "Notifications screen, the Mark all read button (marks the person's own list as read; deletes nothing)"},
		Target{ID: "notifications.clear_read", Label: "Clear read", Screen: "notifications", Platforms: bothPlatforms, Where: "Notifications screen, the Clear read button (hides read ones in Cleared; Restore brings them back)"},
		Target{ID: "chat.new_button", Label: "New chat", Screen: "chat", Platforms: bothPlatforms, Where: "Chats screen, the New chat button (only opens the Start chat box)"},
		Target{ID: "attendance.see_who_button", Label: "See who has checked in", Screen: "dashboard", Platforms: bothPlatforms, Where: "Home screen: the See who has checked in link on the Attendance card; on the M&E home it is the Check-ins tile. Both only open the Attendance list"},
		Target{ID: "routine.request_banner", Label: "Banner: someone asked for a routine check", Screen: "routine", Platforms: bothPlatforms, Where: "Routine Check screen, the first banner at the top (only there while a request is waiting for the person)"},
		Target{ID: "routine.requests_list", Label: "A request you made", Screen: "routine", Platforms: bothPlatforms, Where: "Routine Check screen, Requests section, the first request card (shows N of M answered)"},
		Target{ID: "team.members", Label: "Your team", Screen: "my-team", Platforms: bothPlatforms, Where: "My Team screen, the row of team member names under Team (a star marks the team lead)"},
		Target{ID: "broadcast.send_button", Label: "EXECUTE BROADCAST", Screen: "broadcast", Platforms: bothPlatforms, Risky: true, Where: "Gideon Broadcast screen, the EXECUTE BROADCAST button (sends a notification to the people)"},
		Target{ID: "zone.status_section", Label: "Zone Status", Screen: "zones", Platforms: bothPlatforms, Where: "Parking Zones screen, the Zone Status section"},
		Target{ID: "zone.update_count_button", Label: "Update count", Screen: "zones", Platforms: bothPlatforms, Risky: true, Where: "Zone Status, the Update count button of the first zone (opens a box that saves the parked count)"},
		Target{ID: "zone.mark_full_button", Label: "Mark full", Screen: "zones", Platforms: bothPlatforms, Risky: true, Where: "Zone Status, the Mark full button of the first zone (opens a box that marks the zone FULL and alerts people)"},
		Target{ID: "analytics.tile", Label: "Analytics", Screen: "dashboard", Platforms: bothPlatforms, Where: "M&E home, the Analytics tile (Efficiency)"},
		Target{ID: "analytics.hotspots", Label: "Incident hotspots", Screen: "analytics", Platforms: bothPlatforms, Where: "Analytics screen, the INCIDENT HOTSPOTS card"},
	)
}
