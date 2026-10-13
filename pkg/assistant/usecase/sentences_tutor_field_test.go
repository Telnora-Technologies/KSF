package usecase

// THE SENTENCE TEST for the field lessons (notifications, chat, routine check, reporting, My Team, leading a team, Gideon's
// day, Traffic zones, M&E analytics). Same harness as sentences_tutor_test.go: the first reply only, so nothing is carried out.
// A person whose role does not have a lesson is still answered by the tutor (tutor-start), which kindly says it is not theirs,
// so those rows also expect tutor-start.
//
// Roles: member (Access Control, on the roster), lead (Access Control team lead), traffic, gideon, me (M&E), admin,
// secretary, guardian.
//
// Note: the words incident, report, team, message, request, operation and broadcast make the "teach me" rules step aside on
// purpose (tutorHowNouns in routing_0_tutor.go), so "teach me how to report an incident" does not start a lesson today. The
// rows below therefore use everyday words ("write up what happened", "tell my people", "who i work with").
//
// Run:  go test ./pkg/assistant/usecase -run TestSentencesTutorField -v

import "testing"

func TestSentencesTutorField(t *testing.T) {
	var rows []tutorRow
	add := func(r ...tutorRow) { rows = append(rows, r...) }
	start := func(role string, texts ...string) { add(many2(role, "tutor-start", "", texts...)...) }

	// ---- 1. notifications: everyone
	start("member", "teach me how to read my notifications", "show me how to use the bell", "walk me through notifications", "teach me about notifications")
	start("traffic", "teach me notifications", "show me how to read what was sent to me")
	start("lead", "walk me through the bell", "teach me how to read my notifications")
	start("gideon", "teach me notifications", "show me how to use the bell")
	start("me", "teach me how to read my notifications", "walk me through notifications")
	start("admin", "teach me about notifications", "show me how to use the bell")
	start("secretary", "teach me notifications")
	start("guardian", "walk me through notifications")

	// ---- 2. chat: everyone
	start("member", "teach me how to chat", "show me how to start a chat", "walk me through chat", "teach me how to talk to people")
	start("traffic", "teach me how to chat", "show me how to start a group chat")
	start("lead", "walk me through chat", "teach me how to start a chat")
	start("gideon", "teach me how to chat", "show me how to start a chat")
	start("me", "show me how to chat", "teach me about chat")
	start("admin", "teach me how to chat", "walk me through chat")
	start("secretary", "teach me how to start a chat")
	start("guardian", "show me how to chat")

	// ---- 3. routine check: field roles, Gideon, team leads (everyone else is told kindly it is not theirs)
	start("member", "teach me how to send a routine check", "show me how to send a routine check", "walk me through the routine check", "teach me about routine checks", "teach me how to send a status update")
	start("traffic", "teach me how to send a routine check", "show me how to send a status update")
	start("lead", "teach me how to send a routine check", "walk me through the routine check")
	start("gideon", "show me how to send a routine check", "teach me about routine checks")
	start("admin", "teach me how to send a routine check")
	start("me", "show me how to send a routine check")
	start("secretary", "walk me through the routine check")
	start("guardian", "teach me about routine checks")

	// ---- 4. report an incident: Access Control, Surveillance, Crowd Control, QRF, Traffic
	start("member", "teach me how to write up what happened", "show me how to write down what happened", "walk me through how to log what happened", "teach me how to log what happened")
	start("traffic", "teach me how to write up what happened", "show me how to write down what happened", "walk me through how to log what happened")
	start("lead", "teach me how to write up what happened", "show me how to log what happened")
	start("gideon", "show me how to write down what happened")
	start("admin", "teach me how to write up what happened")
	start("me", "walk me through how to log what happened")
	start("secretary", "teach me how to write down what happened")
	start("guardian", "show me how to log what happened")

	// ---- 5. My Team: field roles and team leads
	start("member", "teach me how to see who i work with", "show me how to see my teammates", "walk me through my colleagues", "teach me who leads me")
	start("traffic", "teach me how to see who i work with", "show me how to see my teammates")
	start("lead", "show me how to see my teammates", "walk me through who i work with", "teach me who leads me")
	start("gideon", "teach me how to see who i work with")
	start("admin", "show me how to see my teammates")
	start("me", "teach me how to see who i work with")

	// ---- 6. lead: ask for a routine check
	start("lead", "teach me how to ask for a routine check", "show me how to ask people for a routine check", "walk me through how to ask everyone for a routine check")
	start("gideon", "teach me how to ask for a routine check", "show me how to ask everyone for a routine check", "walk me through how to ask people for a routine check")
	start("member", "teach me how to ask for a routine check", "show me how to ask people for a routine check")
	start("traffic", "walk me through how to ask for a routine check")
	start("admin", "teach me how to ask everyone for a routine check")

	// ---- 7a. lead: tell the team by saying it to the Assistant
	start("lead", "teach me how to tell my people", "show me how to tell everyone", "teach me how to notify my people")
	start("gideon", "teach me how to tell my people", "show me how to tell everyone", "walk me through how to speak to my people", "teach me how to inform my people")
	start("member", "teach me how to tell my people", "show me how to tell everyone")
	start("traffic", "walk me through how to notify my people")
	start("admin", "teach me how to tell my people")

	// ---- 7b. lead: ask for equipment
	start("lead", "teach me how to ask for equipment", "show me how to ask for vests", "walk me through how to ask for radios", "teach me how to get equipment")
	start("gideon", "teach me how to ask for equipment", "show me how to ask for vests", "walk me through how to ask the guardian", "teach me how to get equipment")
	start("member", "teach me how to ask for equipment", "show me how to ask for vests")
	start("guardian", "teach me how to ask for equipment")
	start("traffic", "walk me through how to ask for radios")

	// ---- 8. who has checked in: team leads, Gideon, M&E
	start("lead", "teach me how to check who has arrived", "show me how to see who has checked in", "walk me through who has arrived", "teach me how to see who turned up", "show me how to use the attendance list")
	start("gideon", "teach me how to check who has arrived", "show me how to see who has checked in", "walk me through who is here")
	start("me", "teach me how to check who has arrived", "show me how to see who has checked in", "walk me through the attendance list")
	start("member", "teach me how to check who has arrived", "show me how to see who has checked in")
	start("traffic", "walk me through who has arrived")
	start("admin", "teach me how to see who has checked in")

	// ---- 9. Gideon's day
	start("gideon", "teach me gideon duties", "walk me through my day as gideon", "show me how to be gideon")
	start("lead", "teach me gideon duties", "show me how to be gideon")
	start("member", "walk me through my day as gideon")
	start("admin", "teach me gideon duties")
	start("me", "show me how to be gideon")

	// ---- 10. Traffic zones
	start("traffic", "teach me how to update my parking zone", "show me how to mark my zone full", "walk me through the parking zones", "teach me how to update the count", "show me how to use the car park")
	start("member", "teach me how to update my parking zone", "show me how to mark my zone full")
	start("lead", "walk me through the parking zones")
	start("gideon", "teach me how to update the count")
	start("admin", "show me how to mark a zone full")

	// ---- 11. M&E analytics
	start("me", "teach me analytics", "show me how to read the charts", "walk me through hotspots", "teach me how to read the figures", "show me how to use the analytics page")
	start("admin", "teach me analytics", "show me how to read the charts")
	start("member", "teach me analytics")
	start("traffic", "walk me through hotspots")
	start("gideon", "show me how to use the analytics page")

	// ---- the older lessons are still found by their own words
	start("member", "teach me how to check in", "show me how to change my password")
	start("admin", "teach me how to watch for problems", "show me how to use the assistant")

	// ---- plain how-to questions still go to the Guide, not to a lesson
	add(trNot("member", "how do i send a routine check"), trNot("lead", "how do i ask for a routine check"), trNot("traffic", "how do i update the count in my zone"),
		trNot("me", "how do i read analytics"))

	checkSentencesWithLesson(t, rows)
}
