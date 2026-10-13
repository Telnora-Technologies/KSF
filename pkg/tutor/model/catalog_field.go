package model

// Field lessons: notifications, chat, routine check, reporting an incident, My Team, and what team leads, Gideon,
// Traffic officers and M&E do every day. Same rules as catalog.go: real words from the real screens, the single verb
// "tap", and a step that presses something which sends or changes records is kind "understand".

import guideModel "github.com/ksf-service/pkg/guide/model"

const (
	catFieldLead = "Leading a team"
	catFieldRole = "Your role"
)

// reporters are the roles that file incident reports.
var fieldReporters = []string{
	guideModel.AudienceAccess, guideModel.AudienceSurv, guideModel.AudienceCrowd, guideModel.AudienceQRF, guideModel.AudienceTraffic,
}

// teamMembers are the roles that sit on a team in the field (so they have My Team), plus the team lead.
var fieldTeamRoles = []string{
	guideModel.AudienceTraffic, guideModel.AudienceAccess, guideModel.AudienceSurv, guideModel.AudienceCrowd,
	guideModel.AudienceQRF, guideModel.AudienceLead,
}

var fieldLeaders = []string{guideModel.AudienceLead, guideModel.AudienceGideon}

func init() {
	Lessons = append(Lessons, fieldLessons...)
}

var fieldLessons = []Lesson{
	{
		ID: "notifications", Title: "Read your notifications", Category: catStart,
		Summary: "Open the bell, read a notification, and tidy your list.",
		Minutes: 3, Audience: []string{guideModel.AudienceEveryone},
		Steps: []Step{
			{ID: "bell", Kind: KindTap, Target: "header.notifications",
				Text: "Tap the bell at the top of the screen. It opens “Notifications”, where everything sent to you is kept.",
				Hint: "The bell is in the bar at the top, on every screen."},
			{ID: "list", Kind: KindScreen, Screen: "notifications",
				Text: "This is your list. New ones are at the top. Emergency alerts stay at the top until you have read them."},
			{ID: "tabs", Kind: KindLook,
				Text: "The tabs sort your list: “All”, “Unread”, “Alerts” and “Cleared”. Tap a notification to read it in full. One about a chat or a routine check takes you to the right place."},
			{ID: "mark", Kind: KindLook, Target: "notifications.mark_all_read", Screen: "notifications",
				Text: "“Mark all read” marks everything as read in one go. It deletes nothing. You do not need to tap it now."},
			{ID: "clear", Kind: KindLook, Target: "notifications.clear_read", Screen: "notifications",
				Text: "“Clear read” moves the notifications you have read to the “Cleared” tab. They are hidden, not deleted. Tap Restore there to bring one back."},
		},
		Quiz: []Question{
			{Text: "A new notification is waiting. Where do you read it?", Choices: []string{"Tap the bell at the top", "Open Settings", "Sign out and in again"}, Correct: 0,
				Explanation: "The bell opens Notifications. Tap a notification to read it in full."},
			{Text: "What does “Clear read” do?", Choices: []string{"Moves read notifications to Cleared, where you can restore them", "Deletes all your notifications for ever", "Marks every notification as unread"}, Correct: 0,
				Explanation: "Cleared notifications are hidden, not deleted. Tap Restore to bring one back."},
		},
	},
	{
		ID: "chat", Title: "Chat with your people", Category: catStart,
		Summary: "Open Chat, see your conversations, and start a new one.",
		Minutes: 4, Audience: []string{guideModel.AudienceEveryone},
		Steps: []Step{
			{ID: "open", Kind: KindTap, Target: "chat.open",
				Text: "Tap “Chat”. This is where you talk to people one to one or in a group.", Hint: "Chat is in the main menu."},
			{ID: "list", Kind: KindScreen, Screen: "chat",
				Text: "This is “Chats”. Every conversation you have is listed here. It also says how many messages you have not read."},
			{ID: "new", Kind: KindTap, Target: "chat.new_button", Screen: "chat",
				Text: "Tap “New chat” to start a conversation. Nothing is sent yet."},
			{ID: "choose", Kind: KindLook,
				Text: "Choose “Direct” for one person, or “Group” for several. Search for a name, then tap the person. Tap the close button if you change your mind."},
			{ID: "send", Kind: KindUnderstand,
				Text: "Type in the box that says “Type a message”, then send. The person sees it straight away and you cannot take it back, so read it first. Never send a password."},
		},
		Quiz: []Question{
			{Text: "How do you start a new conversation?", Choices: []string{"Tap New chat", "Tap the bell", "Tap Check In"}, Correct: 0,
				Explanation: "“New chat” opens the Start chat box. Pick one person, or make a group."},
			{Text: "You sent a message by mistake. Can you take it back?", Choices: []string{"No, so read it before you send", "Yes, always", "Yes, within a day"}, Correct: 0,
				Explanation: "A sent message stays with the other person. Deleting a chat only removes it from your own list."},
		},
	},
	{
		ID: "routine-check", Title: "Send a routine check", Category: catField,
		Summary: "Tell your team how things are going with All OK or Issue, and answer a request.",
		Minutes: 4, Audience: FieldRoles,
		Steps: []Step{
			{ID: "open", Kind: KindScreen, Screen: "routine",
				Text: "Open “Routine Check”. It is the card on your home screen. A routine check is a short note that tells your team how things are going."},
			{ID: "banner", Kind: KindLook, Target: "routine.request_banner", Screen: "routine",
				Text: "If someone asked you for a check, a banner at the top says who asked and when. Sending a check answers it. A request stays open for 48 hours."},
			{ID: "status", Kind: KindLook,
				Text: "Choose “All OK” if all is well, or “Issue” if something needs attention. Then write a short note. The note is required."},
			{ID: "send", Kind: KindUnderstand, Target: "routine.send_button", Screen: "routine",
				Text: "“Send Routine Check” sends it. You do not need to tap it now. Send one when you really have something to say."},
			{ID: "issue", Kind: KindLook,
				Text: "If you choose Issue, your team lead, your Gideon and Admin are alerted straight away. You can only send a check while you are on a running operation."},
		},
		Quiz: []Question{
			{Text: "When do you choose “Issue”?", Choices: []string{"When something needs attention", "When all is well", "Never"}, Correct: 0,
				Explanation: "Issue alerts your team lead, your Gideon and Admin straight away. Use All OK when all is well."},
			{Text: "A banner says someone asked for a routine check. What answers it?", Choices: []string{"Sending a routine check", "Closing the app", "Waiting 48 hours"}, Correct: 0,
				Explanation: "Sending a routine check on that operation answers the request for you."},
		},
	},
	{
		ID: "report-incident", Title: "Report an incident", Category: catField,
		Summary: "Find the report button, say what happened, and know that a sent report cannot be undone.",
		Minutes: 4, Audience: fieldReporters,
		Steps: []Step{
			{ID: "find", Kind: KindLook, Screen: "dashboard",
				Text: "On your home screen, find the button for reporting. It is called “Report Incident”, “Report”, “Reports” or “Incidents”, depending on your role."},
			{ID: "open", Kind: KindScreen, Screen: "incidents",
				Text: "Open it. This is the report form. Nothing is sent until you send it yourself."},
			{ID: "write", Kind: KindLook,
				Text: "Say what happened, where, and how serious it is, in plain words. Add a photo or video if you can. A short, true report helps more than a long one."},
			{ID: "place", Kind: KindLook,
				Text: "KSF records where you are. You can only file a report while you are on a running operation. Access Control can tap “Save as Draft” if not ready."},
			{ID: "send", Kind: KindUnderstand, Target: "incident.report_button", Screen: "incidents",
				Text: "The button at the end of the form sends the report. Once it is sent you cannot undo it, so read it first. You do not need to tap it now."},
			{ID: "emergency", Kind: KindLook,
				Text: "For a real emergency, use the emergency alert on your home screen instead of waiting. It alerts people straight away."},
		},
		Quiz: []Question{
			{Text: "Can you take a report back after you send it?", Choices: []string{"No, so read it before you send", "Yes, always", "Yes, within an hour"}, Correct: 0,
				Explanation: "A sent report cannot be undone. Read it before you send it."},
			{Text: "What should a report say?", Choices: []string{"What happened, where, and how serious it is", "Only your name", "Nothing, the photo is enough"}, Correct: 0,
				Explanation: "Plain words about what, where and how serious help the right people act fast."},
		},
	},
	{
		ID: "my-team", Title: "See your team", Category: catField,
		Summary: "Open My Team and see who you work with and who your team lead is.",
		Minutes: 3, Audience: fieldTeamRoles,
		Steps: []Step{
			{ID: "tile", Kind: KindTap, Target: "team.my_team", Screen: "dashboard",
				Text: "On your home screen, tap “My Team” (Lead duties).", Hint: "It is the tile with a star on it."},
			{ID: "screen", Kind: KindScreen, Screen: "my-team",
				Text: "This is My Team. It shows the teams you work in on a running operation. With no operation running, it says you are not on a team."},
			{ID: "names", Kind: KindLook, Target: "team.members", Screen: "my-team",
				Text: "The names under “Team” are the people you work with. The person with a star next to their name is the team lead."},
			{ID: "ask", Kind: KindLook,
				Text: "Not sure who leads you? You can also ask the Assistant: type “who is my team lead”."},
			{ID: "lead", Kind: KindLook,
				Text: "A team lead also sees the team’s incidents, and the buttons “Schedule a Shift”, “View Team Incidents” and “View Team Map”. A team member only sees the team."},
		},
		Quiz: []Question{
			{Text: "How can you tell who the team lead is?", Choices: []string{"There is a star next to their name", "Their name is first in the alphabet", "You cannot tell"}, Correct: 0,
				Explanation: "On My Team, a star next to a name marks the team lead."},
			{Text: "Where do you open My Team?", Choices: []string{"The My Team tile on your home screen", "The Check In button", "Settings"}, Correct: 0,
				Explanation: "My Team (Lead duties) is a tile on your home screen."},
		},
	},
	{
		ID: "lead-ask-routine", Title: "Ask your team for a routine check", Category: catFieldLead,
		Summary: "Ask one person or the whole team for a routine check and see who has answered.",
		Minutes: 4, Audience: fieldLeaders,
		Steps: []Step{
			{ID: "open", Kind: KindScreen, Screen: "routine",
				Text: "Open “Routine Check” from your home screen."},
			{ID: "find", Kind: KindLook,
				Text: "Find “Ask for a routine check”. If you are on more than one operation, tap the one you mean first."},
			{ID: "ask", Kind: KindUnderstand, Target: "routine.ask_button", Screen: "routine",
				Text: "Choose “One person” or “Whole team”, add a short note if you like, then send. Everyone you ask is notified straight away. You do not need to send one now."},
			{ID: "requests", Kind: KindLook, Target: "routine.requests_list", Screen: "routine",
				Text: "Under “Requests” you see each request you made, with how many have answered, like “2 of 5 answered”. Tap a request to open it."},
			{ID: "who", Kind: KindLook,
				Text: "Opened, each person shows “Sent at” and the time, or “Waiting”. A red mark means they sent an Issue. A request stays open for 48 hours."},
		},
		Quiz: []Question{
			{Text: "Who can you ask for a routine check?", Choices: []string{"One person or your whole team", "Only Admin", "Nobody"}, Correct: 0,
				Explanation: "Choose “One person” or “Whole team” before you send the request."},
			{Text: "Where do you see who has answered?", Choices: []string{"Under Requests on the Routine Check screen", "In Settings", "On the bell"}, Correct: 0,
				Explanation: "Each request shows how many have answered. Open it to see who, and who is still waiting."},
		},
	},
	{
		ID: "lead-message-team", Title: "Message your team", Category: catFieldLead,
		Summary: "Tell your team something by saying it to the Assistant.",
		Minutes: 3, Audience: fieldLeaders,
		Steps: []Step{
			{ID: "open", Kind: KindTap, Target: "nav.assistant",
				Text: "Tap “Assistant”.", Hint: "Assistant is in the main menu."},
			{ID: "here", Kind: KindScreen, Screen: "assistant",
				Text: "This is the Assistant. You can type or speak to it in your own words."},
			{ID: "say", Kind: KindLook, Target: "assistant.input", Screen: "assistant",
				Text: "Type “message my team”. It asks which operation and what the message should say."},
			{ID: "summary", Kind: KindLook, Target: "assistant.reply", Screen: "assistant",
				Text: "Before anything is sent, it shows a summary: who will be told, and your exact words. Read it."},
			{ID: "yes", Kind: KindUnderstand, Target: "assistant.yes_button", Screen: "assistant",
				Text: "Only when you tap “Yes” is the message sent. Your team gets it as a notification. If the summary is wrong, do not tap Yes."},
		},
		Quiz: []Question{
			{Text: "When is your message sent to the team?", Choices: []string{"Only after you tap Yes", "As soon as you type it", "At the end of the day"}, Correct: 0,
				Explanation: "The Assistant shows a summary first and acts only after you tap Yes."},
			{Text: "What do you type to start?", Choices: []string{"message my team", "hjkl", "stop"}, Correct: 0,
				Explanation: "Short plain words like “message my team” work well."},
		},
	},
	{
		ID: "ask-equipment", Title: "Ask for equipment for your team", Category: catFieldLead,
		Summary: "Ask the Guardian for vests, radios and more by saying it to the Assistant.",
		Minutes: 3, Audience: fieldLeaders,
		Steps: []Step{
			{ID: "open", Kind: KindTap, Target: "nav.assistant",
				Text: "Tap “Assistant”.", Hint: "Assistant is in the main menu."},
			{ID: "say", Kind: KindLook, Target: "assistant.input", Screen: "assistant",
				Text: "Type what your team needs, like “my team needs 5 vests”. If you leave something out, it asks you."},
			{ID: "summary", Kind: KindLook, Target: "assistant.reply", Screen: "assistant",
				Text: "It shows a summary of your request: the operation and each item with its number. Check the numbers."},
			{ID: "yes", Kind: KindUnderstand, Target: "assistant.yes_button", Screen: "assistant",
				Text: "Only when you tap “Yes” is the request sent to the Guardian, who looks after the store. If it is wrong, do not tap Yes."},
			{ID: "after", Kind: KindLook,
				Text: "The Guardian decides on your request, and you are told when it is decided. To see what your operation already holds, ask “what does my operation hold”."},
		},
		Quiz: []Question{
			{Text: "Who decides on your equipment request?", Choices: []string{"The Guardian", "The Assistant", "Nobody"}, Correct: 0,
				Explanation: "The Guardian looks after the store and decides. You are told when it is decided."},
			{Text: "What sends the request?", Choices: []string{"Tapping Yes under the summary", "Typing the words", "Opening the Assistant"}, Correct: 0,
				Explanation: "Nothing is sent until you tap Yes."},
		},
	},
	{
		ID: "who-checked-in", Title: "See who has checked in", Category: catFieldLead,
		Summary: "Open the Attendance list to see who has arrived and where.",
		Minutes: 3, Audience: []string{guideModel.AudienceLead, guideModel.AudienceGideon, guideModel.AudienceME},
		Steps: []Step{
			{ID: "open", Kind: KindTap, Target: "attendance.see_who_button", Screen: "dashboard",
				Text: "Tap “See who has checked in” on the Attendance card. On the M&E home, tap the “Check-ins” tile instead.",
				Hint: "The link is at the bottom of the Attendance card."},
			{ID: "here", Kind: KindScreen, Screen: "attendance",
				Text: "This is Attendance: “Who has checked in”. Each person who has arrived is listed under their operation."},
			{ID: "modes", Kind: KindLook,
				Text: "“By operation” shows people on the running operations. “By date” lets you look at an earlier day. The operation list narrows it down."},
			{ID: "row", Kind: KindLook,
				Text: "Each person shows “On site” or “Checked out”, the time they came in, and where. A warning shows if they checked in outside the venue."},
			{ID: "who", Kind: KindLook,
				Text: "You see your own people only: a team lead sees their team, a Gideon sees their operation, and M&E sees everyone."},
		},
		Quiz: []Question{
			{Text: "How do you look at an earlier day?", Choices: []string{"Tap By date", "Tap By operation", "You cannot"}, Correct: 0,
				Explanation: "“By date” lets you pick a day. “By operation” shows the running operations."},
			{Text: "What does the warning on a person mean?", Choices: []string{"They checked in outside the venue", "They are on holiday", "They sent an Issue"}, Correct: 0,
				Explanation: "KSF shows how far from the venue a person was when they checked in, and warns if it was outside."},
		},
	},
	{
		ID: "gideon-day", Title: "Run your operation as Gideon", Category: catFieldLead,
		Summary: "Check who has arrived, read routine checks, find a person on the map, and send a broadcast.",
		Minutes: 6, Audience: []string{guideModel.AudienceGideon},
		Steps: []Step{
			{ID: "home", Kind: KindScreen, Screen: "dashboard",
				Text: "Start on your Gideon home screen. It shows your operation, your people and the incidents happening now."},
			{ID: "see-who", Kind: KindTap, Target: "attendance.see_who_button", Screen: "dashboard",
				Text: "On the Attendance card, tap “See who has checked in”.", Hint: "The link is at the bottom of the Attendance card."},
			{ID: "attendance", Kind: KindLook, Screen: "attendance",
				Text: "Here you see who has arrived on your operation, and where. Come back to your home screen when you have looked."},
			{ID: "routine", Kind: KindScreen, Screen: "routine",
				Text: "Now open “Routine Check”. You see the checks your people sent today. An Issue is highlighted so you can act on it."},
			{ID: "map", Kind: KindScreen, Screen: "operation-map",
				Text: "Open the Operation Map. It shows the venue, your people and incidents. Type a name in “Where is...?” to find one person."},
			{ID: "broadcast", Kind: KindScreen, Screen: "broadcast",
				Text: "Open “Broadcast” (Unit Orders). It sends a message to your people.",
				Hint: "It is under “Field Controls” on the Central Map screen."},
			{ID: "send", Kind: KindUnderstand, Target: "broadcast.send_button", Screen: "broadcast",
				Text: "Choose “Text” or “Voice”, type your message, and “EXECUTE BROADCAST” sends it to your people as a notification. You do not need to send one now."},
		},
		Quiz: []Question{
			{Text: "How do you find one person on the Operation Map?", Choices: []string{"Type their name in “Where is...?”", "Call them", "You cannot"}, Correct: 0,
				Explanation: "Type a name in “Where is...?” and search. You see their last known position."},
			{Text: "What does EXECUTE BROADCAST do?", Choices: []string{"Sends your message to your people straight away", "Saves a draft", "Ends the operation"}, Correct: 0,
				Explanation: "Your people get it as a notification, so read it before you send."},
		},
	},
	{
		ID: "traffic-zone", Title: "Keep your parking zone up to date", Category: catFieldRole,
		Summary: "Read Zone Status, update the car count and mark your zone full.",
		Minutes: 5, Audience: []string{guideModel.AudienceTraffic},
		Steps: []Step{
			{ID: "open", Kind: KindScreen, Screen: "zones",
				Text: "Open “Live Map” (Parking Zones) from your Traffic home screen."},
			{ID: "status", Kind: KindLook, Target: "zone.status_section", Screen: "zones",
				Text: "Scroll to “Zone Status”. Each zone shows the cars parked, the spaces left, and whether it is OPEN, FULL or CLOSED."},
			{ID: "count", Kind: KindUnderstand, Target: "zone.update_count_button", Screen: "zones",
				Text: "On your zone, “Update count” saves how many cars are parked now. Type the real number, even if it is more than the zone holds. You do not need to tap it now."},
			{ID: "full", Kind: KindUnderstand, Target: "zone.mark_full_button", Screen: "zones",
				Text: "“Mark full” tells everyone your zone is full. You add a note and choose where cars can go. It alerts people, so do it only when it is true."},
			{ID: "reopen", Kind: KindLook,
				Text: "When there is space again, tap “Reopen” and type how many cars are parked. A zone also becomes FULL by itself when it reaches its capacity."},
			{ID: "yours", Kind: KindLook,
				Text: "You see only the zone you were assigned. If no zone shows, ask your team lead to assign you."},
		},
		Quiz: []Question{
			{Text: "There are more cars than the zone holds. What do you type?", Choices: []string{"The real number of cars", "The zone’s capacity", "Zero"}, Correct: 0,
				Explanation: "Enter the real number. The zone shows it is over, and your team lead is told."},
			{Text: "There is space again in a full zone. What do you tap?", Choices: []string{"Reopen", "Mark full", "History"}, Correct: 0,
				Explanation: "“Reopen” takes the FULL mark off after you type how many cars are parked."},
		},
	},
	{
		ID: "me-analytics", Title: "Read the Analytics page", Category: catFieldRole,
		Summary: "Read the figures, hotspots and rising zones, and know what the share buttons do.",
		Minutes: 5, Audience: []string{guideModel.AudienceME},
		Steps: []Step{
			{ID: "tile", Kind: KindTap, Target: "analytics.tile", Screen: "dashboard",
				Text: "On your home screen, tap “Analytics” (Efficiency).", Hint: "It is under the M&E controls."},
			{ID: "here", Kind: KindScreen, Screen: "analytics",
				Text: "This is Analytics. At the top are four figures: Resolved or closed, Avg time to accept, Total Incidents and Critical incidents."},
			{ID: "hotspots", Kind: KindLook, Target: "analytics.hotspots", Screen: "analytics",
				Text: "“INCIDENT HOTSPOTS” shows where incidents happen most. Below it, “RISING INCIDENT ZONES (LAST 14 DAYS)” shows zones that are getting worse."},
			{ID: "repeat", Kind: KindUnderstand,
				Text: "“REPEAT SUBJECTS (LAST 30 DAYS)” lists people who keep appearing. “Suggest Review” sends a request for a review, so tap it only when you mean it."},
			{ID: "share", Kind: KindUnderstand,
				Text: "“SEND TO ADMIN” sends your assessment to Admin. “SUMMARY” and “RAW CSV” save the figures. Use them when you are ready, not while learning."},
		},
		Quiz: []Question{
			{Text: "What do the INCIDENT HOTSPOTS show?", Choices: []string{"Where incidents happen most", "Who is online", "Which roles are free"}, Correct: 0,
				Explanation: "Hotspots show the places with the most incidents. Rising zones show places getting worse."},
			{Text: "What does Suggest Review do?", Choices: []string{"Sends a request for a review", "Only shows more detail", "Deletes the entry"}, Correct: 0,
				Explanation: "It really sends a request, so tap it only when you mean it."},
		},
	},
}
