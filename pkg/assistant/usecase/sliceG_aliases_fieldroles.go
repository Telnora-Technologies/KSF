package usecase

// Plain words people use for the lessons of the field roles' own screens (see tutorAliases in sliceG_tutor.go): Access Control,
// Surveillance, Crowd Control, QRF, Traffic and Gideon, plus the emergency-alert and Blacklist lessons they share. A lesson is
// found by these words or by the words of its title; longer phrases win, so the phrases below are several words long where a
// single word would also fit an older lesson ("zone" belongs to traffic-zone, "incident history" to the M&E lesson).
//
// A sentence is judged for ONE lesson whichever role says it. A role that does not have the lesson is told kindly it is not
// theirs (tutor-start answers it, nothing starts), so "teach me how to check a vehicle" starts the lesson only for Access Control.
func init() {
	// ---- shared by the field roles
	tutorAliases["field-emergency-alert"] = []string{"emergency alert", "emergency alerts", "send an emergency alert", "send emergency alert", "sos", "raise the alarm", "raise an alarm", "call for backup", "request backup", "panic button", "red alert button", "alert qrf"}
	tutorAliases["field-blacklist"] = []string{"blacklist", "the blacklist", "black list", "check the blacklist", "check blacklist", "barred list", "banned list", "banned people", "who is not allowed in", "people not allowed in"}

	// ---- Access Control
	tutorAliases["ac-vehicle-log"] = []string{"vehicle log", "the vehicle log", "log a vehicle", "log vehicles", "log a car", "log the vehicles", "check a vehicle", "check a car", "check in a vehicle", "check in a car", "vehicle registry", "vehicle at my gate", "vehicles at my gate", "new entry log", "license plate", "number plate", "plate number", "gate log"}
	tutorAliases["ac-vip"] = []string{"vip", "vips", "the vip directory", "vip directory", "manage vips", "find a vip", "check a vip", "check in a vip", "vip check in", "vip pass", "check a vip pass", "vip list", "visitor", "visitors", "check a visitor", "check in a visitor", "log the people at my gate", "log people at my gate", "check people in at my gate"}
	tutorAliases["ac-call-for-help"] = []string{"call for help", "call for help from my gate", "call for help from the gate", "contact command", "call command", "urgent qrf request", "urgent qrf", "ask for help at my gate"}

	// ---- Surveillance
	tutorAliases["surv-log"] = []string{"surveillance log", "my surveillance log", "keep the surveillance log", "keep my surveillance log", "surveillance", "recent observations", "eyes on the field", "my observations", "my reports", "track my reports"}
	tutorAliases["surv-report"] = []string{"escalation level", "escalation levels", "report what i saw", "report what i see", "report what the monitors show", "report what the cameras show", "what the cameras show", "what the monitors show", "observation details", "choose who is told"}

	// ---- Crowd Control
	tutorAliases["cc-personnel"] = []string{"my personnel", "see my personnel", "see all personnel", "personnel status", "unit personnel", "see my unit", "who is on my unit"}
	tutorAliases["cc-field-map"] = []string{"field map", "my field map", "read the field map", "read my field map", "crowd map", "map legend", "unit locations"}
	tutorAliases["cc-incident-log"] = []string{"incident log", "the incident log", "incident logging", "work an incident", "resolve an incident", "quick incident report", "add a note to an incident"}
	tutorAliases["cc-unit-alert"] = []string{"force alert", "send a force alert", "alert my unit", "alert the unit", "unit alert", "unit alerts", "alert my team and command", "alerts for my unit"}

	// ---- Quick Response (QRF)
	tutorAliases["qrf-queue"] = []string{"escalation queue", "qrf queue", "qrf escalation queue", "escalated incident", "escalated incidents", "accept an incident", "accept incidents", "accept an escalated incident", "respond to an alert", "respond to alerts"}
	tutorAliases["qrf-respond"] = []string{"workflow actions", "en route", "on scene", "mark en route", "mark on scene", "respond to an incident", "respond to incidents", "release an incident", "accept to close", "incident details"}
	tutorAliases["qrf-map-history"] = []string{"tactical map", "central map", "read the central map", "read the tactical map", "find an incident on the map"}

	// ---- Traffic Unit
	tutorAliases["traffic-home"] = []string{"traffic home", "traffic home screen", "my traffic home", "traffic dashboard", "vehicles in", "slots left", "my zone card"}
	tutorAliases["traffic-reroute"] = []string{"reroute", "re route", "reroute cars", "send cars to other zones", "send cars to another zone", "send cars elsewhere", "where cars can go", "zone is full", "my zone is full", "zone history", "full zone"}
	tutorAliases["traffic-vip-vehicles"] = []string{"vip vehicles", "vip vehicle", "vip cars", "vip car", "track vip vehicles", "vip entry and exit"}
	tutorAliases["traffic-incident-history"] = []string{"traffic logs", "traffic reports history", "past traffic incidents", "past traffic reports", "traffic incident history", "traffic history"}
	tutorAliases["traffic-lead-zones"] = []string{"create a zone", "create zones", "create a parking zone", "assign officers", "assign my officers", "assign officers to zones", "assign my team to zones", "assign team to zones", "assign zone officers"}

	// ---- Gideon
	tutorAliases["gideon-broadcast"] = []string{"broadcast to my operation", "broadcast to my people", "broadcast to my team", "command broadcast", "execute broadcast", "send a broadcast to my operation", "gideon broadcast", "team leads only", "who read my broadcast"}
	tutorAliases["gideon-people"] = []string{"everyone on my operation", "see everyone on my operation", "all members", "see all members", "see all my members", "team coordination", "my operation members", "who is on my operation", "people on my operation", "personnel on my operation"}
	tutorAliases["gideon-incidents"] = []string{"incidents on my operation", "watch incidents", "watch the incidents", "watch incidents on my operation", "incident oversight", "real time feed", "recently resolved", "escalation inbox", "reassign an incident", "escalate an incident"}
	tutorAliases["gideon-op-report"] = []string{"operation report", "the operation report", "send the operation report", "send an operation report", "send my operation report", "operation report to admin", "report to admin"}
}
