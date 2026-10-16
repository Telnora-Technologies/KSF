package usecase

// Guides for Gideon, Admin and M&E (second release), plus one every overseer shares. Like the rest of
// the catalog, every step uses the real words on the real screens (checked against the app's code).

import "github.com/ksf-service/pkg/guide/model"

func init() {
	catalog = append(catalog, oversightGuides...)
}

var oversightGuides = []guideTopic{
	// ------------------------------------------------------- shared by overseers
	{Topic: model.Topic{
		ID: "routine-overview", Title: "How do I see the routine checks people have sent?", Category: catLead,
		Audience: []string{model.AudienceLead, model.AudienceGideon, model.AudienceAdmin, model.AudienceME},
		Keywords: []string{"routine checks", "see routine", "status reports", "field reports", "who sent", "issues", "periodic updates"},
		Intro:    "People send periodic updates as routine checks. You see the ones you are allowed to see.",
		Steps: []string{
			"Open “Routine Checks” (Status reports from the field) on your home screen, or the Routine Check screen.",
			"The list shows today’s checks. Use the buttons above the list to choose the day, the kind (all, issues or OK) and the operation.",
			"Read the note on each one. An Issue is highlighted so you can act on it.",
		},
		Tip:   "Admin and M&E see everyone’s. A Gideon sees the people on their operation. A team lead sees their own team.",
		Route: "/(app)/routineCheck", RouteLabel: "Open Routine Checks",
	}},

	// -------------------------------------------------------------------- Gideon
	{Topic: model.Topic{
		ID: "gideon-command", Title: "How do I see my operation and my people?", Category: catGideon, Audience: forGideon,
		Keywords: []string{"command", "my operation", "people", "roster", "who is here", "checked in", "map", "incidents", "overview"},
		Steps: []string{
			"Open your home screen (the Command screen). It shows your operation and its active incidents.",
			"On the Attendance card, tap “See who has checked in” to see who has arrived.",
			"Open the Operation Map card to see everyone on your operation. “FULL MAP” opens the bigger map.",
			"Use “Where is...? Type a name” on the Operation Map to find one person.",
		},
		Tip:   "You see the people on your own running operation only. When the operation is finished, its map and check-ins close.",
		Route: "/(app)/operationMap", RouteLabel: "Open the Operation Map",
	}},
	{Topic: model.Topic{
		ID: "gideon-broadcast", Title: "How do I send a broadcast to my people?", Category: catGideon, Audience: forGideon,
		Keywords: []string{"broadcast", "message", "orders", "announce", "tell everyone", "instructions", "voice", "text"},
		Steps: []string{
			"On your home screen, open “Broadcast” (Unit Orders).",
			"Choose “Text” or “Voice”.",
			"Type your message under “Enter tactical instructions...”.",
			"Tap “EXECUTE BROADCAST”.",
		},
		Tip:   "Your people get it as a notification on their phones.",
		Route: "/(app)/broadcast", RouteLabel: "Open Broadcast",
	}},
	{Topic: model.Topic{
		ID: "gideon-emergency", Title: "How do I send an emergency alert to QRF?", Category: catGideon, Audience: forGideon,
		Keywords: []string{"emergency", "qrf", "alert", "urgent", "push", "escalate", "help"},
		Steps: []string{
			"On your home screen, open “Emergency” (QRF Push).",
			"Type an “Emergency Title” and, if you like, an “Additional Message (Optional)”.",
			"Tap “SEND EMERGENCY ALERT”.",
		},
		Tip:   "Use this for real emergencies only. It alerts people straight away.",
		Route: "/(app)/emergencyPush", RouteLabel: "Open Emergency Push",
	}},
	{Topic: model.Topic{
		ID: "gideon-events", Title: "How do I see what has happened on my operation?", Category: catGideon, Audience: forGideon,
		Keywords: []string{"events", "action log", "incident history", "incidents", "what happened", "reports", "history"},
		Steps: []string{
			"On your home screen, open “Events” (Action Log).",
			"You see the incidents on your operation, newest first.",
			"Tap one to read its details and notes.",
		},
		Route: "/(app)/incidentHistory", RouteLabel: "Open Events",
	}},

	// --------------------------------------------------------------------- Admin
	{Topic: model.Topic{
		ID: "admin-new-operation", Title: "How do I create an operation?", Category: catAdmin, Audience: forAdmin,
		Keywords: []string{"create operation", "new operation", "add operation", "start operation", "activate", "venue", "deployment"},
		Steps: []string{
			"On your home screen, open “Manage Ops” (View & Schedule), then “New Operation” (Create & Setup).",
			"Fill in “Operation Title”, “Primary Venue” and “Deployment Date”.",
			"Set the “Start Time” and “End Time”. If it runs over several days, switch on “Multi-day Event” and choose the “End Date”.",
			"Tap “ACTIVATE OPERATION”.",
		},
		Tip:   "If the start time is still in the future, the operation is “Scheduled”: you can prepare it (Gideon, roster) and it starts by itself at its start time (Nigerian time); the roster and Gideon are reminded an hour before and told when it starts. “Start Now” starts it early. If the start time has already passed, it starts at once. It ends by itself at its end time, or you can end it with “End Now”.",
		Route: "/(app)/addOperation", RouteLabel: "Open New Operation",
	}},
	{Topic: model.Topic{
		ID: "admin-assign-gideon", Title: "How do I assign a Gideon to an operation?", Category: catAdmin, Audience: forAdmin,
		Keywords: []string{"assign gideon", "gideon", "commander", "appoint", "command", "leader"},
		Steps: []string{
			"On your home screen, open “Gideon” (Commanders), or “Assign Gideon” (Appoint Leader) in Manage Ops.",
			"Under “Select Gideon Officer”, choose the person.",
			"Under “Operational Command”, choose the operation.",
			"Tap “CONFIRM COMMANDER”, then confirm.",
		},
		Tip:   "A Gideon commands one running operation at a time. When it ends, the Gideon role goes with it.",
		Route: "/(app)/assignGideon", RouteLabel: "Open Assign Gideon",
	}},
	{Topic: model.Topic{
		ID: "admin-roster", Title: "How do I put people on an operation and make a team lead?", Category: catAdmin, Audience: forAdmin,
		Keywords: []string{"roster", "add to roster", "put people", "team lead", "star", "copy roster", "add personnel", "assign people"},
		Steps: []string{
			"Open “Manage Ops”, then “Roster” (Pick an operation, view its roster), and choose the operation.",
			"Tap “Add to Roster”.",
			"Pick a role, then tick everyone to add. “Search personnel…” helps you find them.",
			"To add the same people in the same roles as another operation, tap “Copy roster from another operation”.",
			"To make someone a team lead, tap the star next to their name (“Make … team lead”). Tap it again to remove it.",
		},
		Tip:   "Being on a running operation’s roster is what gives a person their role and their team. A person with no roster line has no role.",
		Route: "/(app)/rosterPicker", RouteLabel: "Open Roster",
	}},
	{Topic: model.Topic{
		ID: "admin-add-user", Title: "How do I add a user?", Category: catAdmin, Audience: forAdmin,
		Keywords: []string{"add user", "new user", "create user", "create account", "provision", "new account", "register"},
		Steps: []string{
			"On your home screen, open “Users” (Accounts), then “Add User” (Single entry).",
			"Fill in “First Name”, “Last Name”, “Username”, “Access Password (8 or more characters)” and “Confirm Password”. Phone, email and rank are optional.",
			"Tap “PROVISION ACCOUNT”.",
		},
		Tip:   "A new account has no role at first. Put the person on an operation’s roster to give them one.",
		Route: "/(app)/addUser", RouteLabel: "Open Add User",
	}},
	{Topic: model.Topic{
		ID: "admin-bulk-import", Title: "How do I add many users at once?", Category: catAdmin, Audience: forAdmin,
		Keywords: []string{"bulk", "import", "csv", "many users", "upload", "spreadsheet", "bulk import"},
		Steps: []string{
			"On your home screen, open “Users” (Accounts), then “Bulk Import” (CSV upload).",
			"Choose your CSV file and follow the prompts.",
			"When the temporary passwords appear, save them straight away.",
		},
		Tip:   "Temporary passwords are shown only once. People are asked to choose their own at first sign-in.",
		Route: "/(app)/bulkOperations", RouteLabel: "Open Bulk Import",
	}},
	{Topic: model.Topic{
		ID: "admin-reset-password", Title: "How do I reset someone’s password?", Category: catAdmin, Audience: forAdmin,
		Keywords: []string{"reset password", "forgot password", "new password", "change someone's password", "locked out", "edit user"},
		Steps: []string{
			"Open “Users” and find the person.",
			"Tap “Edit” next to their name.",
			"Type a new temporary password in the “Password” box.",
			"Tap “Save changes”, and give the person the new password.",
		},
		Tip:   "Only Admin can reset a password. The person is asked to choose their own the next time they sign in.",
		Route: "/(app)/users", RouteLabel: "Open Users",
	}},
	{Topic: model.Topic{
		ID: "admin-end-operation", Title: "How do I end, archive or delete an operation?", Category: catAdmin, Audience: forAdmin,
		Keywords: []string{"end operation", "archive", "delete operation", "cancel operation", "reactivate", "end now", "close operation", "remove operation"},
		Steps: []string{
			"On your home screen, open “Manage Ops” and find the operation.",
			"“End Now” ends a running operation straight away.",
			"“Cancel” stops one that should not go ahead. “Reactivate” brings a cancelled or archived one back.",
			"“Archive” hides it from everyday use and keeps all its records.",
			"“Delete” removes it for good. It is refused while other records (roster, check-ins, reports) still belong to it.",
		},
		Tip:   "When in doubt, Archive. Delete cannot be undone.",
		Route: "/(app)/operations", RouteLabel: "Open Manage Ops",
	}},
	{Topic: model.Topic{
		ID: "admin-checkins", Title: "How do I see check-ins and the daily summary?", Category: catAdmin, Audience: forAdmin,
		Keywords: []string{"check-ins", "check ins", "attendance", "daily summary", "roster and attendance", "who checked in", "export report"},
		Steps: []string{
			"On your home screen, open “Check-ins” (Who checked in, and where) to see who has arrived.",
			"Open “Daily Analytics” for attendance, late check-ins, incidents and routine checks, by day, week or month, with what stands out.",
			"Tap “EXPORT REPORT” to save the summary.",
			"“Daily Analytics” also lists check-ins that were turned away (not at the venue, or not on the person's registered phone): who, how far away, and when.",
			"If someone got a new phone and is turned away at check-in, open Users, tap Edit on that person and use “Reset phone” under Check-in phone (or “Reset phone” in the Check-ins turned away list). They can then check in from the new phone, which becomes their only phone.",
		},
		Tip:   "The summary appears once there is a running operation with a roster. Each person checks in from one phone (or one computer). Only the Admin can reset a phone, and it is recorded.",
		Route: "/(app)/attendance", RouteLabel: "Open Check-ins",
	}},
	{Topic: model.Topic{
		ID: "admin-tracking", Title: "How do I see where people are?", Category: catAdmin, Audience: forAdmin,
		Keywords: []string{"gps", "tracking", "live", "where are people", "positions", "map", "gps live"},
		Steps: []string{
			"On your home screen, open “GPS Live” (Tracking) to see live positions.",
			"Or open the Operation Map for an operation’s venue, people and incidents.",
			"To find one person, type a name under “Where is...? Type a name”.",
		},
		Tip:   "A position older than 15 minutes is marked as old, so you know it may have changed.",
		Route: "/(app)/tracking", RouteLabel: "Open GPS Live",
	}},

	// ----------------------------------------------------------------------- M&E
	{Topic: model.Topic{
		ID: "me-review-report", Title: "How do I review a report and link it to the blacklist?", Category: catME, Audience: forME,
		Keywords: []string{"review", "report", "blacklist link", "link to blacklist", "find an operation", "add note", "incident report"},
		Steps: []string{
			"Open “Reports” from your menu.",
			"Under “Find an Operation”, search for and open the operation.",
			"Tap a report to read it: who filed it, their team lead, when, where, the description and any evidence.",
			"To connect it to the blacklist, tap “Link to a Blacklist Entry” and choose the entry. “Remove Link” undoes it.",
			"Use “Add note” to write a note on the report.",
		},
		Tip:   "The blacklist is the record of outsiders barred from the organisation. It is not a list of app users.",
		Route: "/(app)/reports", RouteLabel: "Open Reports",
	}},
	{Topic: model.Topic{
		ID: "me-blacklist", Title: "How do I use the blacklist?", Category: catME, Audience: forME,
		Keywords: []string{"blacklist", "threat intel", "barred", "search individuals", "add to blacklist", "bulk import"},
		Steps: []string{
			"On your home screen, open “Blacklist” (Threat Intel).",
			"Under “Search individuals...”, type a name to find an entry.",
			"To record someone new, tap “ADD TO BLACKLIST”.",
			"“Bulk Import” adds many entries from a file.",
		},
		Tip:   "The blacklist is the record of outsiders barred from the organisation.",
		Route: "/(app)/blacklist", RouteLabel: "Open Blacklist",
	}},
	{Topic: model.Topic{
		ID: "me-analytics", Title: "How do I read Analytics and Compliance?", Category: catME, Audience: forME,
		Keywords: []string{"analytics", "compliance", "hotspots", "rising", "repeat subjects", "efficiency", "metrics", "csv", "export"},
		Steps: []string{
			"On your home screen, open “Analytics” (Efficiency).",
			"“INCIDENT HOTSPOTS” shows where incidents happen most. “RISING INCIDENT ZONES (LAST 14 DAYS)” shows zones getting worse.",
			"“REPEAT SUBJECTS (LAST 30 DAYS)” lists people who keep appearing. Tap “Suggest Review” on one to ask for a review.",
			"Use “SEND TO ADMIN”, “SUMMARY” or “RAW CSV” to share or save the figures.",
			"“Compliance” (Metrics) shows the compliance figures, with an “EXPORT REPORT” button.",
		},
		Route: "/(app)/analytics", RouteLabel: "Open Analytics",
	}},
	{Topic: model.Topic{
		ID: "me-operations", Title: "How do I look at an operation for assessment?", Category: catME, Audience: forME,
		Keywords: []string{"operations", "assessment", "assess", "operation history", "past operations", "roster", "review operation"},
		Steps: []string{
			"On your home screen, open “Operations” (For Assessment).",
			"Choose an operation to see how it went.",
			"Tap its roster link to see who was on it.",
		},
		Route: "/(app)/operationHistory", RouteLabel: "Open Operations",
	}},
	{Topic: model.Topic{
		ID: "me-my-team", Title: "How do I see the teams across operations?", Category: catME, Audience: forME,
		Keywords: []string{"my team", "teams", "oversight", "all teams", "running operations", "team members"},
		Steps: []string{
			"On your home screen, open “My Team” (Lead duties).",
			"You see the M&E team and the teams of every running operation.",
			"This view is read only: you look, you do not change rosters.",
		},
		Route: "/(app)/myLeadership", RouteLabel: "Open My Team",
	}},
}
