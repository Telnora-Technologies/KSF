package usecase

// The KSF Guide's how-to guides. Every step uses the real words on the real screens (checked against
// the app's code). Guides live here on the server, so a wording fix needs a backend deploy but no new
// phone app. Routes are phone screens for the "Take me there" button.

import "github.com/ksf-service/pkg/guide/model"

const (
	catEveryone = "For everyone"
	catLead     = "Leading and overseeing"
	catTraffic  = "Traffic Unit"
	catAccess   = "Access Control"
	catSurv     = "Surveillance"
	catCrowd    = "Crowd Control"
	catQRF      = "QRF"
	catGideon   = "Gideon"
	catAdmin    = "Admin"
	catME       = "M&E"
)

var (
	forEveryone = []string{model.AudienceEveryone}
	forLead     = []string{model.AudienceLead}
	forTraffic  = []string{model.AudienceTraffic}
	forAccess   = []string{model.AudienceAccess}
	forSurv     = []string{model.AudienceSurv}
	forCrowd    = []string{model.AudienceCrowd}
	forQRF      = []string{model.AudienceQRF}
	forGideon   = []string{model.AudienceGideon}
	forAdmin    = []string{model.AudienceAdmin}
	forME       = []string{model.AudienceME}
	// Who can see people's positions, check-ins and routine checks across an operation.
	forOversight = []string{model.AudienceLead, model.AudienceGideon, model.AudienceAdmin, model.AudienceME}
	// Who can ask people for a routine check.
	forAskers = []string{model.AudienceLead, model.AudienceGideon, model.AudienceAdmin}
)

// guideTopic is a catalog entry; LeadOnly narrows a role guide to that team's lead.
type guideTopic struct {
	model.Topic
	LeadOnly bool
}

var catalog = []guideTopic{
	// ------------------------------------------------------------------ everyone
	{Topic: model.Topic{
		ID: "check-in", Title: "How do I check in?", Category: catEveryone, Audience: forEveryone,
		Keywords: []string{"check in", "checkin", "arrive", "arrival", "start shift", "attendance", "clock in", "on duty", "begin"},
		Intro:    "Check in when your shift starts. It tells your team lead you have arrived.",
		Steps: []string{
			"Open your home screen (the first screen after you sign in).",
			"Find the Attendance card. It says NOT CHECKED IN.",
			"If you are on more than one running operation, tap the one you are checking in for.",
			"Tap “Check In”. If the phone asks to use your location, tap Allow.",
			"KSF records the time and where you are, and shows how far you are from the venue. You will see “Checked in ✓” and your status changes to On duty.",
			"If KSF asks “Share your location while on duty?”, tap Allow, then choose “Allow all the time” so your team can still see you when the screen is locked.",
		},
		Tip:   "You check in once for each operation, on whichever day of it you arrive: the date and time are saved, and you stay checked in until you check out. You must be on a running operation and inside its venue to check in. If you are away, KSF tells you how far you are. You can check in from ONE phone (or one computer) per person; a new phone needs an Admin reset.",
		Route: "/(app)/dashboard", RouteLabel: "Open my home screen",
	}},
	{Topic: model.Topic{
		ID: "check-out", Title: "How do I check out?", Category: catEveryone, Audience: forEveryone,
		Keywords: []string{"check out", "checkout", "leave", "end shift", "finish", "clock out", "hours worked", "off duty"},
		Intro:    "Check out when your shift ends.",
		Steps: []string{
			"Open your home screen.",
			"On the Attendance card (it says On duty), tap “Check Out”.",
			"KSF shows “Checked out ✓”, the time, and the hours you worked.",
			"Sharing your location stops.",
		},
		Tip:   "You check out once for each operation, from the venue. After that you cannot check in again on the same operation.",
		Route: "/(app)/dashboard", RouteLabel: "Open my home screen",
	}},
	{Topic: model.Topic{
		ID: "routine-send", Title: "How do I send a routine check?", Category: catEveryone, Audience: forEveryone,
		Keywords: []string{"routine check", "send", "report", "update", "status", "issue", "all ok", "periodic", "note", "send update"},
		Intro:    "Everyone is to send periodic updates on how things are going. That is what a routine check is.",
		Steps: []string{
			"Open your home screen.",
			"On the Routine Check card, tap “Send Routine Check”.",
			"Choose “All OK” if all is well, or “Issue” if something needs attention.",
			"Write a short note about what is going on. A note is required.",
			"Tap “Send Routine Check”.",
		},
		Tip:   "If you choose Issue, your team lead, your Gideon and Admin are alerted straight away. You must be on a running operation.",
		Route: "/(app)/routineCheck", RouteLabel: "Open Routine Check",
	}},
	{Topic: model.Topic{
		ID: "routine-asked", Title: "Someone asked me for a routine check. What do I do?", Category: catEveryone, Audience: forEveryone,
		Keywords: []string{"asked", "request", "requested", "waiting", "banner", "red", "routine check"},
		Steps: []string{
			"Look for the red banner on the Routine Check card. It says, for example, “1 request is waiting for you”.",
			"Tap “Send Routine Check”.",
			"Choose All OK or Issue, write a short note, and send it.",
			"Sending a routine check on that operation answers the request for you.",
		},
		Tip:   "A request stays open for 48 hours. You also get a notification when someone asks.",
		Route: "/(app)/routineCheck", RouteLabel: "Open Routine Check",
	}},
	{Topic: model.Topic{
		ID: "notifications-on", Title: "How do I turn on notifications?", Category: catEveryone, Audience: forEveryone,
		Keywords: []string{"notification", "notifications", "turn on", "allow", "buzz", "alerts", "push", "sound"},
		Steps: []string{
			"Open Settings in the app and find “Notifications”. Make sure it is on.",
			"When the phone asks to allow notifications, tap Allow.",
			"On your phone, open Settings › Apps › KSF › Notifications and make sure they are allowed.",
			"Set KSF’s battery to “Unrestricted” (Settings › Apps › KSF › Battery).",
			"On Infinix, Tecno and Itel phones, also allow auto-start for KSF if your phone has that setting.",
		},
		Tip:   "Use the KSF app (the APK) on your Android phone, not the website. Notifications and location sharing work properly only in the app.",
		Route: "/(app)/settings", RouteLabel: "Open Settings",
	}},
	{Topic: model.Topic{
		ID: "location-always", Title: "How do I allow my location “all the time”?", Category: catEveryone, Audience: forEveryone,
		Keywords: []string{"location", "gps", "all the time", "allow all the time", "tracking", "share location", "position", "background"},
		Intro:    "KSF shares your location only while you are checked in, about once a minute. “All the time” lets it keep working when your screen is locked.",
		Steps: []string{
			"Check in. When KSF asks “Share your location while on duty?”, tap Allow.",
			"Your phone may open a settings page. Choose “Allow all the time”.",
			"If you missed it, open your phone’s Settings › Apps › KSF › Permissions › Location and choose “Allow all the time”.",
			"Keep Location switched on, and set KSF’s battery to “Unrestricted”.",
			"Do not force-stop KSF. If you did, open KSF again.",
		},
		Tip:   "While sharing is on you will see a notice, “KSF is sharing your location”. Check out to stop it.",
		Route: "/(app)/settings", RouteLabel: "Open Settings",
	}},
	{Topic: model.Topic{
		ID: "no-notifications", Title: "I get no notifications. What do I do?", Category: catEveryone, Audience: forEveryone,
		Keywords: []string{"no notification", "not receiving", "not getting", "missed", "no alert", "no buzz", "no sound", "notifications not working"},
		Steps: []string{
			"Check that notifications are on: Settings › Apps › KSF › Notifications.",
			"Check KSF’s battery is “Unrestricted”, and that auto-start is allowed if your phone has that setting.",
			"Make sure you are using the KSF app (the APK), not the website, and that it is the latest version.",
			"Still nothing? Clear KSF’s data: Settings › Apps › KSF › Storage › Clear data.",
			"Open KSF, sign in again, and tap Allow when it asks about notifications.",
		},
		Tip: "Clearing data signs you out and resets your PIN. Nothing is lost on the server.",
	}},
	{Topic: model.Topic{
		ID: "change-password", Title: "How do I change my password?", Category: catEveryone, Audience: forEveryone,
		Keywords: []string{"password", "change password", "new password", "forgot", "reset"},
		Steps: []string{
			"Open Settings.",
			"Tap “Change Account Password”.",
			"Follow the prompts: enter your current password and choose a new one.",
			"Save it.",
		},
		Tip:   "Choose a password only you know. If you forget it, ask Admin to reset it.",
		Route: "/(app)/settings", RouteLabel: "Open Settings",
	}},
	{Topic: model.Topic{
		ID: "change-pin", Title: "How do I change my PIN?", Category: catEveryone, Audience: forEveryone,
		Keywords: []string{"pin", "change pin", "pin lock", "lock", "code"},
		Steps: []string{
			"Open Settings.",
			"Under “PIN Lock”, make sure it is on.",
			"Tap “Change PIN” and follow the prompts.",
		},
		Tip:   "The PIN protects the app if someone else picks up your phone.",
		Route: "/(app)/settings", RouteLabel: "Open Settings",
	}},
	{Topic: model.Topic{
		ID: "switch-role", Title: "How do I switch role?", Category: catEveryone, Audience: forEveryone,
		Keywords: []string{"switch role", "change role", "role", "another role", "different role"},
		Steps: []string{
			"Open Settings.",
			"Tap “Switch Role”.",
			"Choose the role you want to work in.",
		},
		Tip:   "You only see the roles you have. If a role is missing, ask Admin.",
		Route: "/(app)/settings", RouteLabel: "Open Settings",
	}},
	{Topic: model.Topic{
		ID: "operation-map", Title: "How do I use the Operation Map?", Category: catEveryone, Audience: forEveryone,
		Keywords: []string{"map", "operation map", "venue", "distance", "where am i", "how far"},
		Steps: []string{
			"On your home screen, open the Operation Map card.",
			"You see the venue and how far you are from it.",
			"A team lead also sees their team. The Gideon and Admin see everyone on the operation.",
		},
		Tip:   "The map works only while the operation is running.",
		Route: "/(app)/operationMap", RouteLabel: "Open the Operation Map",
	}},
	{Topic: model.Topic{
		ID: "why-cant-see", Title: "Why can’t I see something?", Category: catEveryone, Audience: forEveryone,
		Keywords: []string{"why can't i see", "cannot see", "can't see", "missing", "hidden", "not showing", "who sees", "privacy"},
		Steps: []string{
			"On the map, an ordinary team member sees only themselves. A team lead sees their own team. The Gideon and Admin see everyone on the operation.",
			"Reports: you see the ones you filed or were given. Team leads also see their operation’s Crowd Control reports.",
			"Parking zones: a Traffic officer sees only the zone they were assigned to.",
			"When an operation is finished, its map, check-ins and most reports close.",
			"If you think you should see something, ask your team lead or Admin.",
		},
	}},
	{Topic: model.Topic{
		ID: "notifications-open", Title: "How do I open my notifications?", Category: catEveryone, Audience: forEveryone,
		Keywords: []string{"notification", "bell", "open notification", "read notification", "messages", "inbox"},
		Steps: []string{
			"Open Notifications (the bell at the top of the screen).",
			"Tap a notification to open its full detail.",
			"A notification about a chat, a parking zone or a routine check takes you to the right place.",
		},
		Route: "/(app)/notifications", RouteLabel: "Open Notifications",
	}},

	// ---------------------------------------------------------------- team leads
	{Topic: model.Topic{
		ID: "routine-ask", Title: "How do I ask someone for a routine check?", Category: catLead, Audience: forAskers,
		Keywords: []string{"ask", "request", "routine check", "ask for", "one person", "whole team", "team"},
		Steps: []string{
			"Open the Routine Check card on your home screen.",
			"Find “Ask for a routine check”.",
			"If you are on more than one operation, tap the one you mean.",
			"Choose “One person” and tap their name, or “Whole team”.",
			"Add a short note if you like, then send the request.",
		},
		Tip:   "The people you ask get a notification and a red banner on their Routine Check card. You can ask people on your own team.",
		Route: "/(app)/routineCheck", RouteLabel: "Open Routine Check",
	}},
	{Topic: model.Topic{
		ID: "my-team", Title: "How do I see my team?", Category: catLead, Audience: forLead,
		Keywords: []string{"my team", "team", "members", "lead duties", "who is on my team", "team members"},
		Steps: []string{
			"On your home screen, open “My Team” (Lead duties).",
			"You see your team members, who is online, and your team’s reports.",
		},
		Route: "/(app)/myLeadership", RouteLabel: "Open My Team",
	}},
	{Topic: model.Topic{
		ID: "who-checked-in", Title: "How do I see who has checked in?", Category: catLead, Audience: forOversight,
		Keywords: []string{"who checked in", "checked in", "attendance", "check ins", "who is on duty"},
		Steps: []string{
			"On the Attendance card, tap “See who has checked in”.",
			"You see who has checked in today, and where.",
		},
		Route: "/(app)/attendance", RouteLabel: "Open Check-ins",
	}},
	{Topic: model.Topic{
		ID: "find-person", Title: "How do I find a person?", Category: catLead, Audience: forOversight,
		Keywords: []string{"find", "where is", "locate", "search", "person", "who is where", "position"},
		Steps: []string{
			"Open the Operation Map.",
			"In the box that says “Where is...? Type a name”, type a name and press search.",
			"You see their last known position and how old it is.",
		},
		Tip:   "A team lead can find people on their own team. A Gideon can find people on their operation, and Admin and M&E anyone.",
		Route: "/(app)/operationMap", RouteLabel: "Open the Operation Map",
	}},

	// ------------------------------------------------------------------- traffic
	{Topic: model.Topic{
		ID: "zone-count", Title: "How do I update the count in my zone?", Category: catTraffic, Audience: forTraffic,
		Keywords: []string{"count", "update count", "cars", "parked", "parking", "zone", "capacity", "how many"},
		Steps: []string{
			"On your Traffic home screen, open “Live Map” (Parking Zones).",
			"Scroll to “Zone Status”.",
			"On your zone, tap “Update count”.",
			"Type how many cars are parked now, add a note if you like, and tap “Save count”.",
		},
		Tip:   "You can type more cars than the zone holds: enter the real number. The zone shows OVER by N and your team lead is told.",
		Route: "/(app)/map", RouteLabel: "Open Parking Zones",
	}},
	{Topic: model.Topic{
		ID: "zone-full-reopen", Title: "How do I mark my zone full, and reopen it?", Category: catTraffic, Audience: forTraffic,
		Keywords: []string{"full", "mark full", "reopen", "open again", "space", "zone full", "send cars"},
		Steps: []string{
			"Open Zone Status as in “How do I update the count”.",
			"To say your zone is full, tap “Mark full”, add a note, choose where cars can go, then tap “Mark zone full”.",
			"When there is space again, tap “Reopen”, type how many cars are parked now, then tap “Reopen zone”.",
		},
		Tip:   "A zone also becomes FULL by itself when its count reaches capacity. It cannot be reopened while it is still at capacity: enter the new count.",
		Route: "/(app)/map", RouteLabel: "Open Parking Zones",
	}},
	{Topic: model.Topic{
		ID: "zone-over", Title: "My zone is over capacity. What now?", Category: catTraffic, Audience: forTraffic,
		Keywords: []string{"over capacity", "over by", "too many", "more cars", "overflow", "exceeded"},
		Steps: []string{
			"“OVER by N” means more cars are parked than the capacity your team lead set.",
			"Keep entering the real count so the numbers stay true.",
			"Your team lead and Admin are alerted. They may raise the capacity or send cars to another zone.",
			"The alert and your zone card name the other zones that still have room.",
		},
		Route: "/(app)/map", RouteLabel: "Open Parking Zones",
	}},
	{LeadOnly: true, Topic: model.Topic{
		ID: "zone-assign", Title: "How do I assign officers to zones, and create a zone?", Category: catTraffic, Audience: forTraffic,
		Keywords: []string{"assign", "assign team", "create zone", "officers", "new zone", "put officers"},
		Steps: []string{
			"Open “Live Map” (Parking Zones).",
			"To add a zone, tap “Create Zone”.",
			"To put officers on zones, tap “Assign Team”, pick a zone, then tap an officer.",
			"An officer covers one zone at a time: assigning them to a new zone moves them.",
		},
		Tip:   "The officer is notified, and then sees only their own zone.",
		Route: "/(app)/trafficAssignZoneOfficers", RouteLabel: "Open Assign Team",
	}},

	// ------------------------------------------------------------ access control
	{Topic: model.Topic{
		ID: "vehicle-log", Title: "How do I log a vehicle going in or out?", Category: catAccess, Audience: forAccess,
		Keywords: []string{"vehicle", "vehicle log", "plate", "car", "entry", "exit", "log entry", "clear", "block"},
		Steps: []string{
			"On your home screen, open “Vehicle Log” (Entry/Exit).",
			"Type the vehicle’s plate number and its description under “Vehicle Description”.",
			"Tap “Log Entry”.",
			"Use “Clear” or “Block” next to a vehicle to change its status.",
			"Past entries are under “Activity History”.",
		},
		Route: "/(app)/vehicles", RouteLabel: "Open Vehicle Log",
	}},
	{Topic: model.Topic{
		ID: "report-access", Title: "How do I report an incident?", Category: catAccess, Audience: forAccess,
		Keywords: []string{"report", "incident", "report incident", "tag", "draft", "file"},
		Steps: []string{
			"On your home screen, open “Report Incident” (Create New). The screen is called Incident Tagging.",
			"Choose what happened and add the details.",
			"KSF records the incident location. It says “Fetching location...” while it finds you.",
			"Send the report. If you are not ready, tap “Save as Draft”.",
		},
		Tip:   "You can only file a report while you are on a running operation.",
		Route: "/(app)/reports", RouteLabel: "Open Report Incident",
	}},
	{Topic: model.Topic{
		ID: "alert-qrf", Title: "How do I alert QRF?", Category: catAccess, Audience: forAccess,
		Keywords: []string{"alert", "qrf", "escalate", "emergency", "urgent", "help", "push"},
		Steps: []string{
			"On your home screen, open “Escalate” (Alert QRF).",
			"On the Emergency Push screen, type an “Emergency Title” and, if you like, an “Additional Message”.",
			"Tap “SEND EMERGENCY ALERT”.",
		},
		Tip:   "Use this for real emergencies only. It alerts people straight away.",
		Route: "/(app)/emergencyPush", RouteLabel: "Open Emergency Push",
	}},
	{Topic: model.Topic{
		ID: "vip-lostfound", Title: "How do I use the VIP directory and Lost & Found?", Category: catAccess, Audience: forAccess,
		Keywords: []string{"vip", "directory", "lost", "found", "lost and found", "item", "pass", "badge"},
		Steps: []string{
			"“Manage VIPs” (Directory & Vehicles) opens the VIP directory.",
			"“Lost & Found” (Item Registry) opens the item registry.",
		},
		Route: "/(app)/badgePass", RouteLabel: "Open Manage VIPs",
	}},

	// -------------------------------------------------------------- surveillance
	{Topic: model.Topic{
		ID: "surv-report", Title: "How do I log a report, alert QRF and track my reports?", Category: catSurv, Audience: forSurv,
		Keywords: []string{"report", "log", "alert qrf", "my reports", "track", "broadcasts", "incident"},
		Steps: []string{
			"“Report” (Log Incident) opens the report form.",
			"“Alert QRF” (Escalate Now) sends an emergency alert.",
			"“My Reports” (Track Status) shows the reports you filed and where they stand.",
			"“Broadcasts” (Updates) shows messages sent to your unit.",
		},
		Route: "/(app)/reports", RouteLabel: "Open Report",
	}},

	// ------------------------------------------------------------- crowd control
	{Topic: model.Topic{
		ID: "cc-report", Title: "How do I file a report?", Category: catCrowd, Audience: forCrowd,
		Keywords: []string{"report", "file", "incident", "severity", "narrative", "photo", "video", "transmit", "sos"},
		Steps: []string{
			"On your home screen, open “Reports” (Incident filing).",
			"Choose the “Severity Level”.",
			"Fill in “Force Location / Sector”, “Region / Zone” and the “Incident Narrative”.",
			"Add a “Photo” or “Video” if you have one.",
			"Tap “TRANSMIT REPORT”.",
		},
		Tip:   "In a crowd emergency, tap “SOS: CROWD EMERGENCY”.",
		Route: "/(app)/reports", RouteLabel: "Open Reports",
	}},
	{Topic: model.Topic{
		ID: "cc-alerts", Title: "How do I use the Incident Log, send an alert, an emergency push or a broadcast?", Category: catCrowd, Audience: forCrowd,
		Keywords: []string{"incident log", "alerts", "alert", "emergency push", "broadcast", "force alert", "resolve"},
		Steps: []string{
			"“Incident Log” (Manage & resolve) shows your reports.",
			"“Alerts” (Unit wide) sends an alert to your unit.",
			"“Emergency Push” (Instant emergency alert): type a title, then tap “SEND EMERGENCY ALERT”.",
			"“Broadcast” (Force alert) sends a message to your unit.",
		},
		Tip:   "Use Emergency Push for real emergencies only.",
		Route: "/(app)/alerts", RouteLabel: "Open Alerts",
	}},

	// ----------------------------------------------------------------------- QRF
	{Topic: model.Topic{
		ID: "qrf-report", Title: "How do I file a report, read broadcasts and use the Central Map?", Category: catQRF, Audience: forQRF,
		Keywords: []string{"report", "field entry", "broadcasts", "central map", "map", "alerts feed", "incident"},
		Steps: []string{
			"“Report” (Field Entry) opens the report form: choose the Severity Level, fill in the location and the Incident Narrative, add a Photo or Video if you have one, then tap “TRANSMIT REPORT”.",
			"“Broadcasts” (Alerts Feed) opens your notifications.",
			"“Central Map” (Live operations map) shows the operation on a map.",
		},
		Route: "/(app)/reports", RouteLabel: "Open Report",
	}},
}
