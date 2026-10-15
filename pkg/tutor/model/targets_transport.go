package model

// Targets for the Transport lessons (Lead, Dispatcher, Coordinator, Conductor). Every one is marked on BOTH the website
// (data-tour="<id>") and the phone (<TourTarget id="<id>"> or tourId). Screen is a logical key (see
// web/src/components/tutor/extra_transport.ts and frontend/src/features/tutor/extra_transport.ts). Risky means pressing it sends
// or changes something, so a lesson only uses it with kind "understand".
func init() {
	Targets = append(Targets,
		// ---- Home (the dashboard of each transport role)
		Target{ID: "trn.add_program_tile", Label: "Add Program", Screen: "dashboard", Platforms: bothPlatforms, Where: "Transport Lead home, Quick Actions, the Add Program tile (only opens the program form)"},
		Target{ID: "trn.add_route_tile", Label: "Add Route", Screen: "dashboard", Platforms: bothPlatforms, Where: "Transport Lead home, Quick Actions, the Add Route tile (only opens the route form)"},
		Target{ID: "trn.ops_log_tile", Label: "Operations Log", Screen: "dashboard", Platforms: bothPlatforms, Where: "Transport Lead and Dispatcher home, the Operations Log tile (opens the activity feed, read only)"},
		Target{ID: "trn.emergency_button", Label: "EMERGENCY ALERT", Screen: "dashboard", Platforms: bothPlatforms, Risky: true, Where: "Red EMERGENCY ALERT button at the top of the transport home screens (opens the alert form; the website Conductor page has none)"},
		Target{ID: "trn.resolutions", Label: "Command Resolutions Required", Screen: "dashboard", Platforms: bothPlatforms, Where: "Transport Lead home, the Command Resolutions Required section (routes short of seats, with Split Route / Add Vehicle)"},
		Target{ID: "trn.action_queue", Label: "Action Queue", Screen: "dashboard", Platforms: bothPlatforms, Where: "Transport Dispatcher home, the Action Queue section (Critical, Pending, Messages)"},
		Target{ID: "trn.vehicle_requests", Label: "Vehicle Requests", Screen: "dashboard", Platforms: bothPlatforms, Where: "Transport Dispatcher home, the Vehicle Requests section (called Pending Vehicle Requests on the website)"},
		Target{ID: "trn.fulfill_button", Label: "Fulfill", Screen: "dashboard", Platforms: bothPlatforms, Risky: true, Where: "Vehicle Requests, the Fulfill button of the first request (sends free vehicles to the route)"},
		Target{ID: "trn.programs_overview", Label: "Programs Overview", Screen: "dashboard", Platforms: bothPlatforms, Where: "Transport Lead home, the Programs Overview section"},
		Target{ID: "trn.alerts_section", Label: "Alerts", Screen: "dashboard", Platforms: bothPlatforms, Where: "Transport Lead and Coordinator home, the Alerts - N Critical / N Pending section"},
		Target{ID: "trn.active_routes", Label: "Active Routes Monitor", Screen: "dashboard", Platforms: bothPlatforms, Where: "Transport Dispatcher home, the Active Routes Monitor section (Seats, Expected, Alerts per route)"},
		// ---- Coordinator
		Target{ID: "trn.current_task", Label: "Current Task", Screen: "dashboard", Platforms: bothPlatforms, Where: "Coordinator home, the big Current Task button (Start Mission ...). Only opens the report form; on the website it scrolls to it"},
		Target{ID: "trn.route_overview", Label: "Route Overview", Screen: "dashboard", Platforms: bothPlatforms, Where: "Coordinator home, the Route Overview section"},
		Target{ID: "trn.confirmed_count", Label: "Confirmed Count", Screen: "", Platforms: bothPlatforms, Where: "Coordinator report form, the Confirmed Count box (the Update Report screen on the phone, the same page on the website)"},
		Target{ID: "trn.send_report", Label: "Send Report", Screen: "", Platforms: bothPlatforms, Risky: true, Where: "Coordinator report form, the Send Report button (phone: the row with Cancel and Send Report)"},
		// ---- Conductor
		Target{ID: "trn.my_route", Label: "My Route", Screen: "dashboard", Platforms: bothPlatforms, Where: "Conductor home (My Vehicle), the My Route section"},
		Target{ID: "trn.board_vehicle", Label: "I'm on this vehicle", Screen: "dashboard", Platforms: bothPlatforms, Risky: true, Where: "Conductor My Route, the I'm on this vehicle button (records the conductor on that vehicle)"},
		Target{ID: "trn.assigned_vehicles", Label: "Assigned Vehicles", Screen: "dashboard", Platforms: bothPlatforms, Where: "Conductor home, the Assigned Vehicles section"},
		Target{ID: "trn.headcount", Label: "Current Headcount", Screen: "dashboard", Platforms: bothPlatforms, Where: "Conductor Assigned Vehicles, the Current Headcount box of the first vehicle"},
		Target{ID: "trn.advance_status", Label: "Mark as (next stage)", Screen: "dashboard", Platforms: bothPlatforms, Risky: true, Where: "Conductor Assigned Vehicles, the green Mark as ... button (moves the trip to its next stage and tells the team)"},
		// ---- Lead: programs and routes
		Target{ID: "trn.program_page", Label: "Create Transport Program", Screen: "trn-program", Platforms: bothPlatforms, Where: "Program page: the header of Transport Programs on the website; the Create Transport Program title on the phone"},
		Target{ID: "trn.program_save", Label: "Create Program", Screen: "trn-program", Platforms: bothPlatforms, Risky: true, Where: "Create Program form, the Create Program button (saves the program; phone: the row with Cancel and Create Program)"},
		Target{ID: "trn.routes_list", Label: "Routes Overview", Screen: "trn-routes", Platforms: bothPlatforms, Where: "Routes Management, the Routes Overview heading row"},
		Target{ID: "trn.add_route_button", Label: "Add Route", Screen: "trn-routes", Platforms: bothPlatforms, Where: "Routes Management, the Add Route button (only opens the form)"},
		Target{ID: "trn.routes_broadcast", Label: "Broadcast to Routes", Screen: "trn-routes", Platforms: bothPlatforms, Where: "Routes Management, the Broadcast to Routes button at the bottom (only opens the alert form)"},
		Target{ID: "trn.fleet_utilization", Label: "Fleet Utilization", Screen: "trn-fleet", Platforms: bothPlatforms, Where: "Fleet Overview, the Fleet Utilization heading"},
		Target{ID: "trn.add_vehicle_button", Label: "Add Vehicle", Screen: "trn-fleet", Platforms: bothPlatforms, Where: "Fleet Overview, the Add Vehicle button (only opens the form; shown to people who may manage the fleet)"},
		// ---- Alerts, log, team, broadcast
		Target{ID: "trn.alerts_list", Label: "Alerts list", Screen: "trn-alerts", Platforms: bothPlatforms, Where: "Alerts & Tasks: the Pending / Resolved tabs on the phone; the Critical Alerts block on the website"},
		Target{ID: "trn.alert_resolve", Label: "Resolve", Screen: "trn-alerts", Platforms: bothPlatforms, Risky: true, Where: "Alerts & Tasks, the Resolve button of the first alert (asks for a note and closes the alert)"},
		Target{ID: "trn.oplog_tabs", Label: "Log tabs", Screen: "trn-oplog", Platforms: bothPlatforms, Where: "Operations Log, the row of tabs (ALL, PROGRAMS, ROUTES, VEHICLES, ALERTS, RETURNS)"},
		Target{ID: "trn.team_groups", Label: "Program teams", Screen: "trn-team", Platforms: bothPlatforms, Where: "Transport My Team, the first program block (Dispatchers, Coordinators, Conductors)"},
		Target{ID: "trn.team_add", Label: "Add to a group (+)", Screen: "trn-team", Platforms: bothPlatforms, Risky: true, Where: "Transport My Team, the + beside a group (opens a list; picking a person puts them on the program)"},
		Target{ID: "trn.broadcast_send", Label: "Send the alert", Screen: "", Platforms: bothPlatforms, Risky: true, Where: "The transport Broadcast form, the red send button (ForceAlertScreen on the phone, Emergency Push on the website). Sends at once"},
	)
}
