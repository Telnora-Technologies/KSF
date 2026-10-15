package model

// Tutor targets for the lessons that belong to ONE field role: Access Control, Surveillance, Crowd Control, QRF, Traffic and
// Gideon, plus the two lessons those roles share (the emergency alert and the Blacklist). Each one is marked on BOTH the website
// (data-tour="<id>") and the phone (<TourTarget id="<id>"> or a tourId on a tile). Risky means pressing it sends or changes
// something, so a lesson only uses it with kind "understand". The same ids are listed in
// web/src/components/tutor/extra_field_roles.ts and frontend/src/features/tutor/extra_field_roles.ts.
func init() {
	Targets = append(Targets,
		// ---- shared: the emergency alert and the Blacklist
		Target{ID: "emergency.reach", Label: "Who the alert reaches", Screen: "emergency-push", Platforms: bothPlatforms, Where: "Emergency Push screen, the line that says who will be told (the red warning box on the phone, the line under the title on the website)"},
		Target{ID: "emergency.send_button", Label: "SEND EMERGENCY ALERT", Screen: "emergency-push", Platforms: bothPlatforms, Risky: true, Where: "Emergency Push screen, the SEND EMERGENCY ALERT button (tells the people named above at once)"},
		Target{ID: "nav.blacklist", Label: "Blacklist (menu)", Screen: "", Platforms: bothPlatforms, Where: "Main menu entry for the Blacklist (the phone side menu, the website sidebar)"},
		Target{ID: "blacklist.search", Label: "Search the Blacklist", Screen: "blacklist", Platforms: bothPlatforms, Where: "Blacklist screen, the Search individuals box"},
		Target{ID: "blacklist.entry", Label: "A Blacklist entry", Screen: "blacklist", Platforms: bothPlatforms, Where: "Blacklist screen, the first entry card (opens its details, read only)"},

		// ---- Access Control
		Target{ID: "ac.vip_tile", Label: "Manage VIPs", Screen: "dashboard", Platforms: bothPlatforms, Where: "Access Control home, Core Functions, the Manage VIPs tile (opens the VIP directory)"},
		Target{ID: "ac.vehicle_log_tile", Label: "Vehicle Log", Screen: "dashboard", Platforms: bothPlatforms, Where: "Access Control home, Core Functions, the Vehicle Log tile (Entry/Exit)"},
		Target{ID: "ac.contact_command", Label: "CONTACT COMMAND", Screen: "dashboard", Platforms: bothPlatforms, Risky: true, Where: "Access Control home, the red CONTACT COMMAND button at the bottom (sends a message to Admin and Gideon at once)"},
		Target{ID: "ac.entry_form", Label: "New Entry Log", Screen: "ac-vehicles", Platforms: bothPlatforms, Where: "Vehicle Registry, the New Entry Log card (License Plate, VIP / Owner Name, Vehicle Description)"},
		Target{ID: "ac.log_entry_button", Label: "Log Entry", Screen: "ac-vehicles", Platforms: bothPlatforms, Risky: true, Where: "Vehicle Registry, the Log Entry button (records the arrival)"},
		Target{ID: "ac.recent_activity", Label: "Recent Activity", Screen: "ac-vehicles", Platforms: bothPlatforms, Where: "Vehicle Registry, the Recent Activity list (Clear and Block sit on each card)"},
		Target{ID: "ac.qrf_request", Label: "URGENT QRF REQUEST", Screen: "ac-vehicles", Platforms: bothPlatforms, Risky: true, Where: "Vehicle Registry, the red URGENT QRF REQUEST button at the bottom (alerts QRF at once)"},
		Target{ID: "ac.vip_search", Label: "Search the VIP directory", Screen: "ac-vip", Platforms: bothPlatforms, Where: "VIP directory, the Search name, title, contact box"},
		Target{ID: "ac.vip_card", Label: "A VIP on the list", Screen: "ac-vip", Platforms: bothPlatforms, Where: "VIP directory, the first VIP (name, PRESENT or AWAY tag, Check In or Check Out)"},

		// ---- Surveillance
		Target{ID: "surv.stats", Label: "My Reports and Critical", Screen: "dashboard", Platforms: bothPlatforms, Where: "Surveillance Log home, the My Reports and Critical boxes"},
		Target{ID: "surv.report_tile", Label: "Report (Log Incident)", Screen: "dashboard", Platforms: bothPlatforms, Where: "Surveillance Log home, Report & Escalate, the Report tile (opens the report form)"},
		Target{ID: "surv.my_reports_tile", Label: "My Reports (Track Status)", Screen: "dashboard", Platforms: bothPlatforms, Where: "Surveillance Log home, Report & Escalate, the My Reports tile"},
		Target{ID: "surv.recent", Label: "Recent Observations", Screen: "dashboard", Platforms: bothPlatforms, Where: "Surveillance Log home, the Recent Observations list"},
		Target{ID: "surv.escalation", Label: "Escalation Level", Screen: "incidents", Platforms: bothPlatforms, Where: "Surveillance report form, the Escalation Level choices (Level 1, 2 and 3)"},

		// ---- Crowd Control
		Target{ID: "cc.stats", Label: "Team and Reports boxes", Screen: "dashboard", Platforms: bothPlatforms, Where: "Unit Command home, the three boxes at the top"},
		Target{ID: "cc.log_tile", Label: "Incident Log", Screen: "dashboard", Platforms: bothPlatforms, Where: "Unit Command home, Quick Actions, the Incident Log tile (Manage & resolve)"},
		Target{ID: "cc.map_tile", Label: "Live Map", Screen: "dashboard", Platforms: bothPlatforms, Where: "Unit Command home, Quick Actions, the Live Map tile (opens the Field Map)"},
		Target{ID: "cc.alerts_tile", Label: "Alerts", Screen: "dashboard", Platforms: bothPlatforms, Where: "Unit Command home, Quick Actions, the Alerts tile (Unit wide)"},
		Target{ID: "cc.force_alert_tile", Label: "Broadcast (Force alert)", Screen: "dashboard", Platforms: bothPlatforms, Where: "Unit Command home, Quick Actions, the Broadcast tile (opens the Force Alert screen)"},
		Target{ID: "cc.personnel", Label: "Personnel Status", Screen: "dashboard", Platforms: bothPlatforms, Where: "Unit Command home, the Personnel Status list"},
		Target{ID: "cc.see_all_button", Label: "See All Personnel", Screen: "dashboard", Platforms: bothPlatforms, Where: "Unit Command home, the See All Personnel button under Personnel Status"},
		Target{ID: "cc.quick_report", Label: "Quick Incident Report", Screen: "cc-log", Platforms: bothPlatforms, Where: "Incident Logging screen, the Quick Incident Report card"},
		Target{ID: "cc.force_alert_send", Label: "SEND FORCE ALERT", Screen: "", Platforms: bothPlatforms, Risky: true, Where: "Force Alert screen, the SEND FORCE ALERT button (website: Send Force Alert, then Confirm Send)"},

		// ---- Quick Response (QRF)
		Target{ID: "qrf.queue", Label: "QRF Escalation Queue", Screen: "dashboard", Platforms: bothPlatforms, Where: "QRF Operations home, the QRF Escalation Queue section (each card has an ACCEPT button that makes the incident yours; the lesson only explains it)"},
		Target{ID: "qrf.assignments", Label: "Critical Assignments", Screen: "dashboard", Platforms: bothPlatforms, Where: "QRF Operations home, the Critical Assignments section"},
		Target{ID: "qrf.map_tile", Label: "Central Map", Screen: "dashboard", Platforms: bothPlatforms, Where: "QRF Operations home, Quick Links, the Central Map tile"},
		Target{ID: "qrf.history_tile", Label: "Incident History", Screen: "dashboard", Platforms: bothPlatforms, Where: "QRF Operations home, Quick Links, the Incident History tile (Past Incidents)"},
		Target{ID: "qrf.workflow", Label: "Workflow Actions", Screen: "qrf-incident", Platforms: bothPlatforms, Risky: true, Where: "Incident Details, the Workflow Actions block (Accept, En Route, On Scene, Close, Release)"},

		// ---- Traffic Unit
		Target{ID: "traffic.stats", Label: "Vehicles In, Slots Left, Alerts", Screen: "dashboard", Platforms: bothPlatforms, Where: "Traffic Unit home, the three boxes at the top"},
		Target{ID: "traffic.vip_tile", Label: "VIP Vehicles", Screen: "dashboard", Platforms: bothPlatforms, Where: "Traffic Unit home, Operations, the VIP Vehicles tile (Entry & Exit)"},
		Target{ID: "traffic.assign_tile", Label: "Assign Team", Screen: "dashboard", Platforms: bothPlatforms, Where: "Traffic Unit home, Operations, the Assign Team tile (only the Traffic team lead sees it)"},
		Target{ID: "traffic.parking_list", Label: "Parking Zones list", Screen: "dashboard", Platforms: bothPlatforms, Where: "Traffic Unit home, the Parking Zones list at the bottom"},
		Target{ID: "traffic.vip_search", Label: "Search VIP vehicles", Screen: "traffic-vip", Platforms: bothPlatforms, Where: "VIP Vehicles screen, the Search plate, owner, make box"},
		Target{ID: "traffic.zone_history", Label: "History of a zone", Screen: "zones", Platforms: bothPlatforms, Where: "Zone Status, the History button of the first zone (only reads)"},

		// ---- Gideon
		Target{ID: "gideon.report_row", Label: "Send Operation Report", Screen: "dashboard", Platforms: bothPlatforms, Where: "Gideon Command, Quick Actions, the Send Operation Report row"},
		Target{ID: "gideon.incidents_row", Label: "Reports (Incident management)", Screen: "dashboard", Platforms: bothPlatforms, Where: "Gideon Command, Quick Actions, the Reports row (opens Incident Oversight)"},
		Target{ID: "gideon.escalations_row", Label: "Escalations", Screen: "dashboard", Platforms: bothPlatforms, Where: "Gideon Command, Quick Actions, the Escalations row (the Escalation Inbox)"},
		Target{ID: "gideon.team_list", Label: "Team Coordination", Screen: "dashboard", Platforms: bothPlatforms, Where: "Gideon Command, the Team Coordination list"},
		Target{ID: "gideon.see_all_button", Label: "See All Members", Screen: "dashboard", Platforms: bothPlatforms, Where: "Gideon Command, Team Coordination, the See All N Members button (only there when more than five people)"},
		Target{ID: "gideon.priority_filters", Label: "Priority filters", Screen: "", Platforms: bothPlatforms, Where: "Incident Oversight, the All, Critical, Medium, Low chips"},
		Target{ID: "gideon.report_send", Label: "Send Report to Admin", Screen: "gideon-report", Platforms: bothPlatforms, Risky: true, Where: "Send Operation Report screen, the Send Report to Admin button"},
		Target{ID: "gideon.broadcast_targets", Label: "Target Recipients", Screen: "broadcast", Platforms: bothPlatforms, Where: "Gideon Broadcast screen, the Target Recipients section"},
		Target{ID: "gideon.broadcast_history", Label: "Recent History", Screen: "broadcast", Platforms: bothPlatforms, Where: "Gideon Broadcast screen, the Recent History list"},
	)
}
