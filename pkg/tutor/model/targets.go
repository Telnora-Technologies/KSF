package model

// Target is a real thing on a real screen that a step can highlight. The apps look the id up and mark
// that element; Where tells the UI developer which screen and file to mark.
type Target struct {
	ID        string   `json:"id"`
	Label     string   `json:"label"`
	Screen    string   `json:"screen"`
	Platforms []string `json:"platforms"`
	Risky     bool     `json:"risky"`
	Where     string   `json:"where"`
}

var bothPlatforms = []string{"web", "phone"}
var phoneOnly = []string{"phone"}

// Targets is the registry, in the order it is documented. Screen "" means the target is on every screen.
var Targets = []Target{
	{ID: "header.notifications", Label: "Notifications (the bell)", Screen: "", Platforms: bothPlatforms, Where: "App header, bell icon, on every signed-in screen"},
	{ID: "header.role_switch", Label: "Switch Role", Screen: "", Platforms: bothPlatforms, Where: "App header / account menu: the role selector"},
	{ID: "header.change_password", Label: "Change Account Password", Screen: "", Platforms: bothPlatforms, Where: "Account menu entry in the header"},
	{ID: "header.logout", Label: "Sign out", Screen: "", Platforms: bothPlatforms, Where: "Account menu entry in the header (only signs the person out of this device)"},
	{ID: "nav.assistant", Label: "Assistant", Screen: "", Platforms: bothPlatforms, Where: "Main navigation entry for the Assistant"},
	{ID: "nav.guide", Label: "Guide", Screen: "", Platforms: bothPlatforms, Where: "Main navigation entry for the Guide"},
	{ID: "nav.settings", Label: "Settings", Screen: "", Platforms: bothPlatforms, Where: "Main navigation entry for Settings"},
	{ID: "settings.change_password", Label: "Change Account Password", Screen: "settings", Platforms: bothPlatforms, Where: "Settings screen, Change Account Password row"},
	{ID: "settings.pin", Label: "PIN Lock", Screen: "settings", Platforms: phoneOnly, Where: "Phone Settings screen, PIN Lock section"},
	{ID: "settings.switch_role", Label: "Switch Role", Screen: "settings", Platforms: bothPlatforms, Where: "Settings screen, Switch Role row"},
	{ID: "password.save_button", Label: "Save (new password)", Screen: "change_password", Platforms: bothPlatforms, Risky: true, Where: "Change password form, the Save button (changes the account password)"},
	{ID: "dashboard.attendance_card", Label: "Attendance card", Screen: "dashboard", Platforms: bothPlatforms, Where: "Home screen, the Attendance card"},
	{ID: "dashboard.checkin_button", Label: "Check In", Screen: "dashboard", Platforms: bothPlatforms, Risky: true, Where: "Home screen, Attendance card, Check In button (records time and location)"},
	{ID: "dashboard.checkout_button", Label: "Check Out", Screen: "dashboard", Platforms: bothPlatforms, Risky: true, Where: "Home screen, Attendance card, Check Out button"},
	{ID: "dashboard.problems_card", Label: "Problems card", Screen: "dashboard", Platforms: bothPlatforms, Where: "Home screen (Admin), the Problems card that opens the Problems page"},
	{ID: "dashboard.for_you_card", Label: "For you card", Screen: "dashboard", Platforms: bothPlatforms, Where: "Home screen, the For you card"},
	{ID: "dashboard.assistant_card", Label: "Assistant card", Screen: "dashboard", Platforms: bothPlatforms, Where: "Home screen, the Assistant card"},
	{ID: "routine.send_button", Label: "Send Routine Check", Screen: "routine", Platforms: bothPlatforms, Risky: true, Where: "Routine Check screen/card, Send Routine Check button"},
	{ID: "routine.ask_button", Label: "Ask for a routine check", Screen: "routine", Platforms: bothPlatforms, Risky: true, Where: "Routine Check overview, the button that asks people for a check"},
	{ID: "incident.report_button", Label: "Report an incident", Screen: "incidents", Platforms: bothPlatforms, Risky: true, Where: "Incident reporting screen, the submit button"},
	{ID: "team.my_team", Label: "My Team", Screen: "", Platforms: bothPlatforms, Where: "Main navigation entry / home card for My Team"},
	{ID: "chat.open", Label: "Chat", Screen: "", Platforms: bothPlatforms, Where: "Main navigation entry for Chat"},
	{ID: "admin.operations_tile", Label: "Operations", Screen: "dashboard", Platforms: bothPlatforms, Where: "Admin home, Operations tile"},
	{ID: "admin.problems_tile", Label: "Problems", Screen: "dashboard", Platforms: bothPlatforms, Where: "Admin home, Problems tile"},
	{ID: "admin.users_tile", Label: "Users", Screen: "dashboard", Platforms: bothPlatforms, Where: "Admin home, Users tile"},
	{ID: "admin.broadcast_tile", Label: "Broadcast", Screen: "dashboard", Platforms: bothPlatforms, Where: "Admin home, Broadcast tile"},
	{ID: "problems.tab_open", Label: "Open tab", Screen: "problems", Platforms: bothPlatforms, Where: "Problems page, the Open tab"},
	{ID: "problems.tab_seen", Label: "Seen tab", Screen: "problems", Platforms: bothPlatforms, Where: "Problems page, the Seen tab"},
	{ID: "problems.tab_closed", Label: "Closed tab", Screen: "problems", Platforms: bothPlatforms, Where: "Problems page, the Closed tab"},
	{ID: "problems.tab_settings", Label: "Settings tab", Screen: "problems", Platforms: bothPlatforms, Where: "Problems page, the Settings tab"},
	{ID: "problems.check_now", Label: "Check now", Screen: "problems", Platforms: bothPlatforms, Risky: true, Where: "Problems page, Check now button (runs every check straight away)"},
	{ID: "problems.today_section", Label: "Today summary", Screen: "problems", Platforms: bothPlatforms, Where: "Problems page, the Today section at the top"},
	{ID: "problems.finding_card", Label: "A problem on the list", Screen: "problems", Platforms: bothPlatforms, Where: "Problems page, the first problem card (it holds I have seen it and Close it)"},
	{ID: "assistant.input", Label: "Assistant message box", Screen: "assistant", Platforms: bothPlatforms, Where: "Assistant screen, the text box"},
	{ID: "assistant.mic", Label: "Microphone", Screen: "assistant", Platforms: phoneOnly, Where: "Assistant screen, the microphone button"},
	{ID: "assistant.reply", Label: "Assistant summary", Screen: "assistant", Platforms: bothPlatforms, Where: "Assistant screen, the latest reply / plan summary bubble"},
	{ID: "assistant.yes_button", Label: "Yes", Screen: "assistant", Platforms: bothPlatforms, Risky: true, Where: "Assistant screen, the Yes button under a plan summary (makes the change)"},
}

// TargetByID looks a target up.
func TargetByID(id string) (Target, bool) {
	for _, t := range Targets {
		if t.ID == id {
			return t, true
		}
	}
	return Target{}, false
}
