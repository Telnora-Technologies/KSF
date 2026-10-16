package model

// Transport lessons: the four transport roles (Transport Lead, Dispatcher, Coordinator and Conductor). Same rules as catalog.go: real
// words from the real screens, the single verb "tap", and a step that presses something which sends or changes records is kind
// "understand" (explain only). The transport roles are permanent roles given by the Admin, so the audience is the role name itself;
// the Admin does not hold them and so does not get these lessons.

const (
	audTransportLead        = "transport_lead"
	audTransportDispatcher  = "transport_dispatcher"
	audTransportCoordinator = "transport_coordinator"
	audTransportConductor   = "transport_conductor"

	catTransport = "Transport"
)

// transportAll is every transport role; transportOffice is the two roles that plan and dispatch.
var (
	transportAll    = []string{audTransportLead, audTransportDispatcher, audTransportCoordinator, audTransportConductor}
	transportOffice = []string{audTransportLead, audTransportDispatcher}
)

func init() {
	for _, a := range transportAll {
		KnownAudiences[a] = true
	}
	Lessons = append(Lessons, transportLessons...)
}

var transportLessons = []Lesson{
	{
		ID: "trn-home", Title: "Your transport home screen", Category: catTransport,
		Summary: "See what your home screen shows for your transport role, and where emergencies, messages and alerts live.",
		Minutes: 3, Audience: transportAll,
		Steps: []Step{
			{ID: "role", Kind: KindLook, Screen: "dashboard",
				Text: "This is your home screen. It changes with your role. Lead: Quick Actions and Command Resolutions. Dispatcher: Action Queue. Coordinator: Current Task. Conductor: My Route."},
			{ID: "emergency", Kind: KindUnderstand, Target: "trn.emergency_button", Screen: "dashboard",
				Text: "The red EMERGENCY ALERT button is for real emergencies only. It opens the alert form and nothing is sent until you confirm there. Leave it alone while learning."},
			{ID: "foryou", Kind: KindLook, Target: "dashboard.for_you_card", Screen: "dashboard",
				Text: "The “For you” card shows letters, notices and tasks sent to you. Read it each time you open the app. It only appears when something is waiting."},
			{ID: "bell", Kind: KindLook, Target: "header.notifications",
				Text: "The bell at the top brings alerts and messages for your work. A red number on it means something new is waiting."},
			{ID: "chat", Kind: KindLook, Target: "chat.open",
				Text: "“Chats” is where you talk to your transport team. Use it for ordinary messages. Keep the red alert for real emergencies."},
		},
		Quiz: []Question{
			{Text: "When do you use the red EMERGENCY ALERT button?", Choices: []string{"Only for a real emergency", "To say you have arrived", "To ask a question"}, Correct: 0,
				Explanation: "It alerts your team and command, so it is for real emergencies. Ordinary messages go in Chats."},
			{Text: "Where do you find alerts and messages sent to you?", Choices: []string{"Under the bell at the top", "Only by phoning the Admin", "They are never kept"}, Correct: 0,
				Explanation: "The bell opens your notifications, where everything sent to you is kept."},
		},
	},
	{
		ID: "trn-lead-program", Title: "Plan a program and a route", Category: catTransport,
		Summary: "Start a transport program for an event, then add a route to it.",
		Minutes: 4, Audience: []string{audTransportLead},
		Steps: []Step{
			{ID: "tile", Kind: KindTap, Target: "trn.add_program_tile", Screen: "dashboard",
				Text: "Tap “Add Program”. A program is one event you carry people to.", Hint: "It is the first tile under Quick Actions."},
			{ID: "here", Kind: KindScreen, Screen: "trn-program",
				Text: "This is where a program is made. On the website, tap “Create Program” first to open the form; on the phone it is already open."},
			{ID: "details", Kind: KindLook, Target: "trn.program_page", Screen: "trn-program",
				Text: "Fill in the program name, venue, venue address, pickup window, return window and date. Linking an operation is optional: leave it empty for a stand-alone event."},
			{ID: "save", Kind: KindUnderstand, Target: "trn.program_save", Screen: "trn-program",
				Text: "“Create Program” saves the program. Do it only when the details are right. You add the program’s team afterwards in My Team."},
			{ID: "routetile", Kind: KindTap, Target: "trn.add_route_tile", Screen: "dashboard",
				Text: "Back on Home, tap “Add Route”. A route is one pickup point with its own vehicles, and it belongs to a program."},
			{ID: "routehere", Kind: KindScreen, Screen: "trn-route-new",
				Text: "Here you set up a route: its program, a name, the meeting point, the pickup window and how many people you expect. This lesson does not save anything."},
		},
		Quiz: []Question{
			{Text: "Must every program be linked to an operation?", Choices: []string{"No, it can be a stand-alone event", "Yes, always", "Only on Sundays"}, Correct: 0,
				Explanation: "Linking an operation is optional. A stand-alone event is fine; you add its team after you create it."},
			{Text: "What does a route belong to?", Choices: []string{"A program", "A single vehicle", "The Admin"}, Correct: 0,
				Explanation: "Each route belongs to a program, and then gets its own vehicles and people."},
		},
	},
	{
		ID: "trn-lead-vehicles", Title: "Vehicles, seats and shortages", Category: catTransport,
		Summary: "Read your fleet, see which routes are short of seats, and know what the resolution buttons do.",
		Minutes: 4, Audience: []string{audTransportLead},
		Steps: []Step{
			{ID: "fleet", Kind: KindScreen, Screen: "trn-fleet",
				Text: "Open “Fleet”: the Fleet tab at the bottom of the phone, or Fleet in the menu on the website."},
			{ID: "util", Kind: KindLook, Target: "trn.fleet_utilization", Screen: "trn-fleet",
				Text: "“Fleet Utilization” lists each vehicle, the route it is on and its seats. A vehicle marked Idle is not on any route yet."},
			{ID: "add", Kind: KindLook, Target: "trn.add_vehicle_button", Screen: "trn-fleet",
				Text: "“Add Vehicle” registers a new vehicle with its plate, seats and driver. It only opens a form; nothing is saved until you save there."},
			{ID: "home", Kind: KindScreen, Screen: "dashboard",
				Text: "Now go back to Home."},
			{ID: "short", Kind: KindLook, Target: "trn.resolutions", Screen: "dashboard",
				Text: "“Command Resolutions Required” lists routes that have too few seats. SHORTAGE shows how many people cannot be carried. “All routes within capacity” means every route has enough."},
			{ID: "buttons", Kind: KindUnderstand, Target: "trn.resolutions", Screen: "dashboard",
				Text: "Under a shortage: “Split Route” divides the route, “Add Vehicle” opens Assign Vehicle for it, and the chat icon messages your Dispatcher. These change the plan, so use them when you mean it."},
		},
		Quiz: []Question{
			{Text: "What does SHORTAGE: 5 on a route mean?", Choices: []string{"Five expected people cannot get a seat", "Five vehicles are broken", "Five people are late"}, Correct: 0,
				Explanation: "SHORTAGE counts the people who are expected but have no seat, so you need more vehicles or a split."},
			{Text: "Where do you add a new vehicle to the fleet?", Choices: []string{"On the Fleet screen, with “Add Vehicle”", "In Settings", "In the Notifications list"}, Correct: 0,
				Explanation: "Fleet has the Add Vehicle button. It opens a form, and nothing is saved until you save it."},
		},
	},
	{
		ID: "trn-lead-team", Title: "Build your transport team", Category: catTransport,
		Summary: "Put Dispatchers, Coordinators and Conductors on a program from My Team.",
		Minutes: 3, Audience: []string{audTransportLead},
		Steps: []Step{
			{ID: "tile", Kind: KindTap, Target: "team.my_team", Screen: "dashboard",
				Text: "Tap “My Team”.", Hint: "It is a tile under Quick Actions."},
			{ID: "here", Kind: KindScreen, Screen: "trn-team",
				Text: "This is My Team. Each program has its own team, in three groups: Dispatchers, Coordinators and Conductors."},
			{ID: "groups", Kind: KindLook, Target: "trn.team_groups", Screen: "trn-team",
				Text: "You see one block per program. Only the people placed in a block can open that program (you, as the Lead who made it, always can)."},
			{ID: "add", Kind: KindUnderstand, Target: "trn.team_add", Screen: "trn-team",
				Text: "The + beside a group lists people who hold that role; picking one puts them on the program. Assigning someone from a route’s Assign button adds them for you. Changing a team changes who can open it."},
			{ID: "talk", Kind: KindLook, Screen: "trn-team",
				Text: "To talk to your team use Chats. “Message Dispatcher” on the home screen opens a chat with your Dispatcher. The Admin gives the roles themselves."},
		},
		Quiz: []Question{
			{Text: "Who can open a program?", Choices: []string{"The people placed on its team, and you as its Lead", "Every person in the app", "Only the Admin"}, Correct: 0,
				Explanation: "A program is only open to its own team (plus its Lead, the Admin and M&E)."},
			{Text: "Who gives a person the Dispatcher role itself?", Choices: []string{"The Admin, on the person’s account", "You, with the + button", "The person, from Settings"}, Correct: 0,
				Explanation: "The Admin gives the transport roles. The + button only places a person who already has the role."},
		},
	},
	{
		ID: "trn-alerts-log", Title: "Alerts and the operations log", Category: catTransport,
		Summary: "Read the Operations Log, then open Alerts and know what Resolve does.",
		Minutes: 4, Audience: transportOffice,
		Steps: []Step{
			{ID: "intro", Kind: KindLook, Screen: "dashboard",
				Text: "Alerts come from your coordinators and routes. Home counts how many are Critical and how many Pending, so look there first (Dispatchers see them in the Action Queue)."},
			{ID: "logtile", Kind: KindTap, Target: "trn.ops_log_tile", Screen: "dashboard",
				Text: "Tap “Operations Log”.", Hint: "It is under Quick Actions or Quick Links."},
			{ID: "loghere", Kind: KindScreen, Screen: "trn-oplog",
				Text: "This is the Operations Log, the feed of what has happened in transport."},
			{ID: "tabs", Kind: KindLook, Target: "trn.oplog_tabs", Screen: "trn-oplog",
				Text: "The tabs sort the feed: ALL, PROGRAMS, ROUTES, VEHICLES, ALERTS and RETURNS. Tap a tab to see one kind. Reading the log changes nothing."},
			{ID: "alerts", Kind: KindScreen, Screen: "trn-alerts",
				Text: "Now open “Alerts”: the Alerts tab at the bottom of the phone, or Alerts in the menu on the website."},
			{ID: "list", Kind: KindLook, Target: "trn.alerts_list", Screen: "trn-alerts",
				Text: "Pending alerts need action; Resolved ones are finished. Critical alerts come first, so deal with them before the standard ones."},
			{ID: "resolve", Kind: KindUnderstand, Target: "trn.alert_resolve", Screen: "trn-alerts",
				Text: "“Resolve” closes an alert and asks for a note on what was done. “In Progress” tells others you are on it, and “Escalate” passes it up. Use them only when it is true."},
		},
		Quiz: []Question{
			{Text: "What can you do in the Operations Log?", Choices: []string{"Read what has happened; it changes nothing", "Send orders to drivers", "Delete old alerts"}, Correct: 0,
				Explanation: "The log is a feed for reading. Its tabs only filter what you see."},
			{Text: "What does Resolve ask you for?", Choices: []string{"A note saying what was done", "A photo of the vehicle", "Nothing, it just closes"}, Correct: 0,
				Explanation: "A note is required, so the next person can see how the alert was handled."},
		},
	},
	{
		ID: "trn-broadcast", Title: "Broadcast an alert to your transport team", Category: catTransport,
		Summary: "Find the Broadcast form and know what its send button does.",
		Minutes: 3, Audience: transportOffice,
		Steps: []Step{
			{ID: "routes", Kind: KindScreen, Screen: "trn-routes",
				Text: "Open “Routes”: the Routes tab at the bottom of the phone, or Routes in the menu on the website."},
			{ID: "list", Kind: KindLook, Target: "trn.routes_list", Screen: "trn-routes",
				Text: "“Routes Overview” lists the routes of the active pickup program, with their seats and how many people are expected."},
			{ID: "btn", Kind: KindTap, Target: "trn.routes_broadcast", Screen: "trn-routes",
				Text: "Tap “Broadcast to Routes”. It only opens the alert form.", Hint: "It is at the bottom of the Routes screen."},
			{ID: "send", Kind: KindUnderstand, Target: "trn.broadcast_send", Screen: "",
				Text: "The red send button sends an emergency alert at once to your transport team and the command roles. Use it only for something urgent. Leave it alone while learning."},
			{ID: "write", Kind: KindLook, Screen: "",
				Text: "Write a clear title and a short message first. People are notified straight away. Everyday news belongs in Chats, not in an alert."},
		},
		Quiz: []Question{
			{Text: "Does tapping “Broadcast to Routes” send anything?", Choices: []string{"No, it only opens the alert form", "Yes, at once", "Only when it is raining"}, Correct: 0,
				Explanation: "The alert is sent only from the red send button on the form, so you can look first."},
			{Text: "What is the Broadcast alert for?", Choices: []string{"Urgent news to your transport team and command", "Chatting about the weather", "Adding a vehicle"}, Correct: 0,
				Explanation: "It reaches people at once, so keep it for urgent news. Use Chats for the rest."},
		},
	},
	{
		ID: "trn-disp-queue", Title: "Fulfil vehicle requests and watch your routes", Category: catTransport,
		Summary: "Work the Action Queue, answer vehicle requests and read the seat counts on each route.",
		Minutes: 4, Audience: []string{audTransportDispatcher},
		Steps: []Step{
			{ID: "queue", Kind: KindLook, Target: "trn.action_queue", Screen: "dashboard",
				Text: "“Action Queue” puts what needs you first. The three boxes count Critical, Pending and Messages. “View All” opens every alert."},
			{ID: "requests", Kind: KindLook, Target: "trn.vehicle_requests", Screen: "dashboard",
				Text: "“Vehicle Requests” are asks from Coordinators for more vehicles on a route, with how many are needed and who asked."},
			{ID: "fulfill", Kind: KindUnderstand, Target: "trn.fulfill_button", Screen: "dashboard",
				Text: "“Fulfill” sends free vehicles from the fleet to that route at once. If none are free you are told. Do it only when the request is right."},
			{ID: "routes", Kind: KindLook, Target: "trn.active_routes", Screen: "dashboard",
				Text: "“Active Routes Monitor” shows each route’s Seats, how many people are Expected and how many Alerts it has. Fewer seats than expected is a gap to act on."},
			{ID: "log", Kind: KindLook, Target: "trn.ops_log_tile", Screen: "dashboard",
				Text: "The Operations Log tile opens the activity feed. It is for reading what has happened."},
			{ID: "lead", Kind: KindLook, Screen: "dashboard",
				Text: "Choosing a particular vehicle for a route is the Lead’s job. You fulfil requests and raise gaps with your Lead in Chats."},
		},
		Quiz: []Question{
			{Text: "What does Fulfill do?", Choices: []string{"Sends free vehicles to that route at once", "Deletes the request without sending anything", "Asks the Lead to decide"}, Correct: 0,
				Explanation: "Fulfill dispatches free vehicles from the fleet to the route. If none are free, it tells you."},
			{Text: "A route shows Seats 30 and Expected 45. What does that mean?", Choices: []string{"More people than seats, so raise it", "There are spare seats", "Nothing to do"}, Correct: 0,
				Explanation: "Expected is higher than seats, so some people would have no seat. Tell your Lead or fulfil a request."},
		},
	},
	{
		ID: "trn-coord-mission", Title: "Run your mission and send your report", Category: catTransport,
		Summary: "Read your route, open the report form, and know what Send Report tells your team.",
		Minutes: 4, Audience: []string{audTransportCoordinator},
		Steps: []Step{
			{ID: "route", Kind: KindLook, Target: "trn.route_overview", Screen: "dashboard",
				Text: "“Route Overview” is your route: its name, a status badge, the pickup point, how many passengers are confirmed and whether you are within capacity."},
			{ID: "task", Kind: KindTap, Target: "trn.current_task", Screen: "dashboard",
				Text: "Tap the big “Current Task” button. It names your next stage, such as Start Mission or Arrive at Venue, and opens the report form. Nothing is sent yet."},
			{ID: "count", Kind: KindLook, Target: "trn.confirmed_count",
				Text: "In the form, “Confirmed Count” is how many passengers you counted. Choose the stage, type the real number, and add notes if something needs saying."},
			{ID: "send", Kind: KindUnderstand, Target: "trn.send_report",
				Text: "“Send Report” sends your stage, count and notes to your Dispatcher and Lead. Mark the note URGENT if it is a problem. Send only when the details are right."},
			{ID: "alerts", Kind: KindLook, Target: "trn.alerts_section", Screen: "dashboard",
				Text: "Back on Home, “Alerts” shows warnings on your route. “Check Issue” and “View All” open them for reading; your Dispatcher and Lead act on them."},
			{ID: "more", Kind: KindLook, Screen: "dashboard",
				Text: "Short of seats? Open your route with “Details” on Route Overview. “Request additional vehicle” there asks your Dispatcher for more vehicles."},
		},
		Quiz: []Question{
			{Text: "Where do you type how many passengers you counted?", Choices: []string{"In “Confirmed Count” in the report form", "In Settings", "In the chat with the Admin"}, Correct: 0,
				Explanation: "Confirmed Count is in the report form. Send Report then shares it with your team."},
			{Text: "What does Send Report do?", Choices: []string{"Sends your stage and count to your Dispatcher and Lead", "Deletes your route", "Nothing until tomorrow"}, Correct: 0,
				Explanation: "It reports where you are and how many you carry, so the Dispatcher and Lead can plan."},
		},
	},
	{
		ID: "trn-cond-trip", Title: "Board your vehicle and report each stage", Category: catTransport,
		Summary: "Check in to your vehicle, count your passengers and move the trip from stage to stage.",
		Minutes: 4, Audience: []string{audTransportConductor},
		Steps: []Step{
			{ID: "route", Kind: KindLook, Target: "trn.my_route", Screen: "dashboard",
				Text: "“My Route” shows the route you are on and the vehicles on it, with each driver’s name and phone number."},
			{ID: "board", Kind: KindUnderstand, Target: "trn.board_vehicle", Screen: "dashboard",
				Text: "“I’m on this vehicle” records that you are on that vehicle, and then shows YOU’RE HERE. Tap it only on the vehicle you really boarded."},
			{ID: "assigned", Kind: KindLook, Target: "trn.assigned_vehicles", Screen: "dashboard",
				Text: "“Assigned Vehicles” has a card for each vehicle: its plate, the route and the current stage, such as Assigned or Loading Passengers."},
			{ID: "count", Kind: KindLook, Target: "trn.headcount", Screen: "dashboard",
				Text: "“Current Headcount” is how many people are on board now. Type the number you counted; it goes with your next stage update."},
			{ID: "stage", Kind: KindUnderstand, Target: "trn.advance_status", Screen: "dashboard",
				Text: "The green button names the next stage, for example “Mark as Dispatched” or “Mark as Arrived at Venue”. It tells your team at once, so tap it only when that stage has really happened."},
			{ID: "emergency", Kind: KindUnderstand, Target: "trn.emergency_button", Screen: "dashboard",
				Text: "A problem on the road? Use the red EMERGENCY ALERT button at the top of your phone home screen. It opens the alert form, and nothing is sent until you confirm there."},
		},
		Quiz: []Question{
			{Text: "When do you tap “I’m on this vehicle”?", Choices: []string{"When you have really boarded that vehicle", "Before you leave home", "For every vehicle on the list"}, Correct: 0,
				Explanation: "It records you on that one vehicle, so tap it only for the vehicle you are really on."},
			{Text: "What does the green “Mark as ...” button do?", Choices: []string{"Moves the trip to its next stage and tells your team", "Cancels the trip", "Only changes the colour"}, Correct: 0,
				Explanation: "Each tap reports the next stage to your team, so tap it only when that stage has really happened."},
		},
	},
}
