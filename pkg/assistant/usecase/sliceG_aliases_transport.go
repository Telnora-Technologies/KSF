package usecase

// Plain words for the Transport lessons (pkg/tutor/model/catalog_transport.go) and the M&E lessons (catalog_me.go), so a person can
// say "teach me how to assign a vehicle" or "walk me through the vehicle requests" and get the lesson for THEIR role.
//
// The lessons are for exact roles only (the Transport Lead, Dispatcher, Coordinator and Conductor, and M&E). Two people can use the
// same words and need different lessons ("assign a vehicle": the Lead assigns directly, the Dispatcher fulfils requests), so the
// words that more than one role would use are listed in tutorLessonVariants (sliceG_aliases_recent.go): the lesson named is the
// person's own when they have it, otherwise its sibling that they do have. Everybody else (the Admin, field roles...) is never given
// a transport or M&E lesson: the tutor tells them kindly that it is not one of theirs.
func init() {
	// ---- Transport
	tutorAliases["trn-home"] = []string{"transport home", "transport home screen", "my transport home", "transport dashboard", "transport basics",
		"transport tour", "transport overview", "transport screen", "trasport home", "transprt home"}
	tutorAliases["trn-lead-program"] = []string{"plan a program", "create a program", "add a program", "new program", "transport program", "transport programs",
		"plan a transport program", "add a route", "create a route", "plan a route", "new route", "make a program", "start a program",
		"creat a program", "add a progrm", "ad a route"}
	tutorAliases["trn-lead-vehicles"] = []string{"vehicles and seats", "seats", "seat counts", "seat count", "shortage", "shortages", "split a route",
		"split route", "fleet", "my fleet", "add a vehicle", "add vehicle", "assign a vehicle", "assign vehicles", "assign vehicle",
		"who is on which vehicle", "which vehicle", "vehicles", "vehicle", "seat shortage", "asign a vehicle", "assing a vehicle", "fleet overview"}
	tutorAliases["trn-lead-team"] = []string{"transport team", "my transport team", "build my transport team", "add a dispatcher", "add a coordinator",
		"add a conductor", "put people on a program", "program team", "transport staff", "who is on which program", "add people to a program",
		"transport tem", "add a dispatchr"}
	tutorAliases["trn-alerts-log"] = []string{"transport alerts", "alerts and tasks", "operations log", "the operations log", "activity log", "resolve an alert",
		"resolve alerts", "transport log", "transport activity", "alerts log", "operation log", "oprations log", "resolve a alert", "transport alert"}
	tutorAliases["trn-broadcast"] = []string{"broadcast to routes", "transport broadcast", "broadcast to the transport team", "alert my transport team",
		"alert the transport team", "broadcast an alert", "broadcast alert", "brodcast to routes", "broadcast to my routes"}
	tutorAliases["trn-disp-queue"] = []string{"vehicle requests", "vehicle request", "fulfill a request", "fulfil a request", "fulfill vehicle requests",
		"fulfil vehicle requests", "fulfill a vehicle request", "fulfil a vehicle request", "action queue", "my action queue", "active routes",
		"dispatch vehicles", "dispatch a vehicle", "send vehicles to a route", "watch my routes", "dispatcher day", "dispatcher", "fulfill", "fulfil",
		"fulfil a vehicle requst", "fulfill a vehicel request"}
	tutorAliases["trn-coord-mission"] = []string{"run my mission", "my mission", "start a mission", "mission report", "send my mission report", "update report",
		"confirmed count", "passenger count", "current task", "route overview", "coordinator", "coordinator day", "mission stage",
		"report my stage", "run my misson", "confirmd count"}
	tutorAliases["trn-cond-trip"] = []string{"board my vehicle", "board a vehicle", "check in to my vehicle", "im on this vehicle", "i am on this vehicle", "headcount",
		"my headcount", "mark as dispatched", "report each stage", "conductor", "conductor day", "my vehicle", "my trip", "my route", "mark a stage",
		"trip stages", "end of trip", "end of trip report", "hedcount", "bord my vehicle"}

	// ---- M&E
	tutorAliases["me-home"] = []string{"m and e home", "m e home", "monitoring home", "evaluation home", "my dashboards", "m and e dashboard", "m e dashboard",
		"my monitoring home", "monitoring and evaluation home"}
	tutorAliases["me-my-team"] = []string{"team overview", "my team overview", "see every team", "all the teams", "every team", "teams on running operations",
		"running operation teams", "m and e team", "oversight", "see all the teams", "teem overview"}
	tutorAliases["me-routine-issues"] = []string{"routine checks and issues", "issues i am alerted about", "alerted about", "read routine checks", "read the routine checks",
		"routine check issues", "issues only", "routine issues", "see routine checks", "routin check issues"}
	tutorAliases["me-incident-history"] = []string{"incident history", "past incidents", "old incidents", "search incidents", "incident search", "incident logs",
		"read incident history", "incidnt history", "incident histroy"}
	tutorAliases["me-reports"] = []string{"vip report", "vip reports", "the vip report", "vip visits",
		"on site now", "read the reports", "vip repot"}

	// Words that more than one role would say: the lesson named is the person's own, else its sibling that they have.
	for id, alts := range map[string][]string{
		// "vehicles" is also what an Access Control officer logs at the gate and a Traffic officer tracks: they get their own.
		"trn-lead-vehicles": {"trn-disp-queue", "ac-vehicle-log", "traffic-vip-vehicles"},
		// "incident history" is the M&E lesson's name too: the field roles get the lesson about their own incident screens.
		"me-incident-history": {"qrf-map-history", "surv-log", "cc-incident-log", "gideon-incidents", "traffic-incident-history"},
		"trn-disp-queue":    {"trn-lead-vehicles"},
		"trn-coord-mission": {"trn-cond-trip"},
		"trn-cond-trip":     {"trn-coord-mission"},
		"admin-broadcast":   {"trn-broadcast"},
		"my-team":           {"me-my-team"},
		"routine-check":     {"me-routine-issues"},
	} {
		tutorLessonVariants[id] = append(tutorLessonVariants[id], alts...)
	}
}
