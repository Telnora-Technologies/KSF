package model

// The tutor's lessons. To add a lesson, add one Go literal to Lessons below (or append from another
// file's init()). Step text uses the real words on the real screens and the single verb "tap".
// A step that presses something which sends or changes records must be Kind "understand".
// TestCatalogIsValid (and ValidateCatalog) check the rules.

import guideModel "github.com/ksf-service/pkg/guide/model"

const (
	catStart = "Getting started"
	catField = "Daily work"
	catAdmin = "Admin"
)

// FieldRoles are the audiences that check in on an operation.
var FieldRoles = []string{
	guideModel.AudienceTraffic, guideModel.AudienceAccess, guideModel.AudienceSurv, guideModel.AudienceCrowd,
	guideModel.AudienceQRF, guideModel.AudienceGideon, guideModel.AudienceLead,
}

// Lessons is the catalog, in the order a person is offered them.
var Lessons = []Lesson{
	{
		ID: "first-day", Title: "Your first day in KSF", Category: catStart,
		Summary: "Find your notifications, your roles, the Assistant and the Guide.",
		Minutes: 3, Audience: []string{guideModel.AudienceEveryone},
		Steps: []Step{
			{ID: "bell", Kind: KindTap, Target: "header.notifications",
				Text: "At the top of the screen is the bell. Tap “Notifications” to see what has been sent to you.",
				Hint: "The bell is in the bar at the top, on every screen."},
			{ID: "bell-list", Kind: KindScreen, Screen: "notifications",
				Text: "This is your list. Tap a notification to read it in full. When you are ready, carry on."},
			{ID: "roles", Kind: KindLook, Target: "header.role_switch",
				Text: "If you have more than one role, tap “Switch Role” to choose the one you want to work in. You only see the roles you have."},
			{ID: "assistant", Kind: KindTap, Target: "nav.assistant",
				Text: "Tap “Assistant”. You can ask it things in your own words, like “Am I checked in?”.",
				Hint: "Assistant is in the main menu."},
			{ID: "guide", Kind: KindTap, Target: "nav.guide",
				Text: "Now tap “Guide”. It has short how-to steps for the work you do, and it answers typed questions.",
				Hint: "Guide is in the main menu, next to Assistant."},
		},
		Quiz: []Question{
			{Text: "Where do you read what has been sent to you?", Choices: []string{"The bell at the top", "The Settings page", "The Check In button"}, Correct: 0,
				Explanation: "The bell opens Notifications. Tap a notification to read it in full."},
			{Text: "What can you do if you cannot remember how to do something?", Choices: []string{"Nothing, ask a friend", "Open the Guide or ask the Assistant", "Sign out and in"}, Correct: 1,
				Explanation: "The Guide has short steps for your work, and the Assistant understands plain questions."},
		},
	},
	{
		ID: "change-password", Title: "Change your password", Category: catStart,
		Summary: "Where to change your own password, and what to do if you forget it.",
		Minutes: 2, Audience: []string{guideModel.AudienceEveryone},
		Steps: []Step{
			{ID: "settings", Kind: KindTap, Target: "nav.settings",
				Text: "Tap “Settings”.", Hint: "Settings is in the main menu."},
			{ID: "find", Kind: KindLook, Target: "settings.change_password", Screen: "settings",
				Text: "Find “Change Account Password”. This is where you change your own password."},
			{ID: "open", Kind: KindTap, Target: "settings.change_password", Screen: "settings",
				Text: "Tap “Change Account Password” to open the form. Nothing changes until you save."},
			{ID: "type", Kind: KindUnderstand, Target: "password.save_button", Screen: "change_password",
				Text: "Type your current password, choose a new one, then tap “Save”. You do this yourself when you are ready; the tutor never asks you to."},
			{ID: "forgot", Kind: KindLook,
				Text: "Choose a password only you know. If you forget it, ask Admin to reset it for you."},
		},
		Quiz: []Question{
			{Text: "You forgot your password. What do you do?", Choices: []string{"Ask Admin to reset it", "Use someone else's account", "Wait a day"}, Correct: 0,
				Explanation: "Only Admin can reset a password. Never use another person's account."},
		},
	},
	{
		ID: "check-in", Title: "Check in and check out", Category: catField,
		Summary: "How to check in when your shift starts and check out when it ends.",
		Minutes: 4, Audience: FieldRoles,
		Steps: []Step{
			{ID: "home", Kind: KindScreen, Screen: "dashboard",
				Text: "Open your home screen. It is the first screen after you sign in."},
			{ID: "card", Kind: KindLook, Target: "dashboard.attendance_card", Screen: "dashboard",
				Text: "Find the Attendance card. It says NOT CHECKED IN until you check in."},
			{ID: "checkin", Kind: KindUnderstand, Target: "dashboard.checkin_button", Screen: "dashboard",
				Text: "Open your operation and be at the venue, then tap “Check In” when your shift starts. It records your time and where you are. You do not need to tap it now."},
			{ID: "location", Kind: KindLook,
				Text: "If the phone asks to use your location, tap Allow, then choose “Allow all the time”, so your team can still see you when the screen is locked."},
			{ID: "checkout", Kind: KindUnderstand, Target: "dashboard.checkout_button", Screen: "dashboard",
				Text: "When your shift ends, you tap “Check Out” on the same card. It shows the hours you worked. Do it from the venue."},
			{ID: "refused", Kind: KindLook,
				Text: "Away from the venue? KSF tells you how far you are: go there and tap again. Check the operation is running. You can check in from ONE phone only; for a new phone your Admin must reset it. Still stuck? Ask your team lead."},
		},
		Quiz: []Question{
			{Text: "Where do you check in?", Choices: []string{"On the Attendance card on your home screen", "In Notifications", "In the Guide"}, Correct: 0,
				Explanation: "The Check In button is on the Attendance card on your home screen."},
			{Text: "KSF will not let you check in. What is the most likely reason?", Choices: []string{"The operation is not running or you are outside the venue", "Your battery is full", "You are not signed out"}, Correct: 0,
				Explanation: "Check-in works only on a running operation, when you are at the venue, from your one registered phone. If you are away, KSF tells you how far you are. A new phone needs the Admin to reset it."},
		},
	},
	{
		ID: "admin-problems", Title: "Watch for problems", Category: catAdmin,
		Summary: "Read the Problems page, tell seen from closed, and change what the system watches.",
		Minutes: 5, Audience: []string{guideModel.AudienceAdmin},
		Steps: []Step{
			{ID: "card", Kind: KindTap, Target: "dashboard.problems_card", Screen: "dashboard",
				Text: "On your home screen, tap the Problems card. The system checks by itself and tells you once when something needs you."},
			{ID: "today", Kind: KindLook, Target: "problems.today_section", Screen: "problems",
				Text: "At the top, Today gives a short summary of how things stand."},
			{ID: "open", Kind: KindTap, Target: "problems.tab_open", Screen: "problems",
				Text: "Tap the “Open” tab. These are the problems that still need you. “Seen” and “Closed” are the tabs beside it."},
			{ID: "seen-close", Kind: KindLook, Target: "problems.finding_card", Screen: "problems",
				Text: "On a problem, “I have seen it” keeps it on the list but stops it counting as new. “Close it” is for when it is fixed."},
			{ID: "settings", Kind: KindTap, Target: "problems.tab_settings", Screen: "problems",
				Text: "Tap the “Settings” tab. Here you can turn a check on or off and change its limit."},
			{ID: "check-now", Kind: KindUnderstand, Target: "problems.check_now", Screen: "problems",
				Text: "“Check now” runs every check straight away. You do not need to tap it now; the system also checks every few minutes."},
		},
		Quiz: []Question{
			{Text: "You know about a problem but have not fixed it. What do you tap?", Choices: []string{"I have seen it", "Close it", "Check now"}, Correct: 0,
				Explanation: "“I have seen it” keeps the problem on the list. Use “Close it” only when it is fixed."},
			{Text: "You close a problem that is still really there. What happens?", Choices: []string{"The next check opens it again", "It is deleted forever", "Nothing, ever"}, Correct: 0,
				Explanation: "If the problem is still real, the next check opens it again and tells you again."},
		},
	},
	{
		ID: "admin-assistant", Title: "Do things with the Assistant", Category: catAdmin,
		Summary: "Say what you want in your own words and approve it with Yes.",
		Minutes: 4, Audience: []string{guideModel.AudienceAdmin},
		Steps: []Step{
			{ID: "open", Kind: KindTap, Target: "nav.assistant",
				Text: "Tap “Assistant” to open it.", Hint: "Assistant is in the main menu."},
			{ID: "say", Kind: KindLook, Target: "assistant.input", Screen: "assistant",
				Text: "Say what you want in your own words. For example, type “any problems?” and it lists what needs you."},
			{ID: "mic", Kind: KindLook, Target: "assistant.mic", Screen: "assistant",
				Text: "On the phone you can tap the microphone and speak instead. Read the words before you send them."},
			{ID: "summary", Kind: KindLook, Target: "assistant.reply", Screen: "assistant",
				Text: "When you ask it to change something, it first shows a summary of exactly what it will do."},
			{ID: "yes", Kind: KindUnderstand, Target: "assistant.yes_button", Screen: "assistant",
				Text: "Only when you tap “Yes” does it make the change. If the summary is wrong, do not tap Yes. Nothing happens until you say Yes."},
		},
		Quiz: []Question{
			{Text: "When does the Assistant change a record?", Choices: []string{"As soon as you type", "Only after you tap Yes", "Every morning"}, Correct: 1,
				Explanation: "It shows a summary first and acts only after you tap Yes."},
			{Text: "Which is a good thing to ask it?", Choices: []string{"any problems?", "hjkl", "Nothing works"}, Correct: 0,
				Explanation: "Short plain questions like “any problems?” work well."},
		},
	},
}
