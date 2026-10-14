package usecase

// Everyday sentences for changing a planned meeting (move, reschedule, rename, add or remove a person), said by the
// Secretary (the Admin gets the one plain refusal), and by roles that must not reach it. See sentences_harness_test.go for how a row is read.

import "testing"

func TestSentencesMeetings(t *testing.T) {
	const edit = "sec2-edit-meeting"
	rows := []sentenceCase{
		// ---------------- Secretary: move / reschedule / postpone
		sc("secretary", "reschedule the meeting", edit),
		sc("secretary", "reschedule the meeting to Friday", edit),
		sc("secretary", "reschedule tomorrow's meeting", edit),
		sc("secretary", "postpone the meeting", edit),
		sc("secretary", "postpone the leaders meeting to next week", edit),
		sc("secretary", "i need to postpone a meeting", edit),
		sc("secretary", "put off the meeting till Monday", edit),
		sc("secretary", "push back the planning meeting", edit),
		sc("secretary", "move the meeting", edit),
		sc("secretary", "move the meeting to 3pm", edit),
		sc("secretary", "move tomorrow's meeting to Thursday", edit),
		sc("secretary", "abeg help me move the meeting to Saturday", edit),
		sc("secretary", "move the Harvest Night meeting", edit),
		sc("secretary", "reschedule meting", edit),
		sc("secretary", "the meeting should hold later, reschedule it", edit),
		sc("secretary", "we need to postpone the meeting we planned for Friday", edit),

		// ---------------- Secretary: change the time, place, title, agenda
		sc("secretary", "change the time of the meeting", edit),
		sc("secretary", "change the meeting time", edit),
		sc("secretary", "change the meeting venue", edit),
		sc("secretary", "change the day of the leaders meeting", edit),
		sc("secretary", "change the meeting", edit),
		sc("secretary", "edit the meeting", edit),
		sc("secretary", "i want to edit a meeting", edit),
		sc("secretary", "update the meeting", edit),
		sc("secretary", "rename the meeting", edit),
		sc("secretary", "rename the leaders meeting to Heads of Teams", edit),
		sc("secretary", "change the agenda of the meeting", edit),
		sc("secretary", "update the agenda for the meeting", edit),

		// ---------------- Secretary: add / remove people
		sc("secretary", "add Kemi to the meeting", edit),
		sc("secretary", "add Tobi and Mia to the leaders meeting", edit),
		sc("secretary", "invite Tom to the meeting", edit),
		sc("secretary", "invite Sarah to tomorrow's meeting", edit),
		sc("secretary", "put Mia on the meeting", edit),
		sc("secretary", "remove Kemi from the meeting", edit),
		sc("secretary", "take Tobi off the meeting", edit),
		sc("secretary", "remove Tom from tomorrow's meeting", edit),
		sc("secretary", "uninvite Mia", edit),
		sc("secretary", "i want to add someone to the meeting", edit),
		sc("secretary", "take Sarah out of the leaders meeting", edit),

		// ---------------- Admin
		sc("admin", "reschedule the meeting", "sec-refused"),
		sc("admin", "postpone the meeting to Monday", "sec-refused"),
		sc("admin", "move the meeting", "sec-refused"),
		sc("admin", "rename the meeting", "sec-refused"),
		sc("admin", "add Kemi to the meeting", "sec-refused"),
		sc("admin", "remove Tobi from the meeting", "sec-refused"),
		sc("admin", "change the meeting time", "sec-refused"),

		// ---------------- sentences that must keep going where they went before (secretary)
		sc("secretary", "plan a meeting", "sec-plan-meeting"),
		sc("secretary", "schedule a meeting for Friday at 10am", "sec-plan-meeting"),
		sc("secretary", "cancel the meeting", "sec2-cancel-meeting"),
		sc("secretary", "call off tomorrow's meeting", "sec2-cancel-meeting"),
		sc("secretary", "mark the meeting as held", "sec2-mark-held"),
		sc("secretary", "abeg send notice to everybody say meeting don move", "sec-send-notice"),
		sc("secretary", "write the minutes", "sec-minutes"),
		sc("secretary", "move Kemi's action to Tobi", "sec2-reassign-action"),
		sc("secretary", "prepare me for the meeting", "sec-meeting-brief"),
		sc("secretary", "i want to take attendance for the meeting", "sec-roll-start"),
		sc("secretary", "remove from the roll call", "sec2-roll-remove"),

		// ---------------- roles that must NOT reach it
		sc("member", "reschedule the meeting", ""),
		sc("member", "move the meeting to Friday", ""),
		sc("member", "add Kemi to the meeting", ""),
		sc("member", "rename the meeting", ""),
		sc("lead", "postpone the meeting", ""),
		sc("lead", "remove Tobi from the meeting", ""),
		sc("guardian", "change the meeting time", ""),
		sc("guardian", "reschedule the meeting", ""),
		sc("gideon", "reschedule the meeting", ""),
		sc("gideon", "add Mia to the meeting", ""),
		sc("me", "postpone the meeting", ""),
		sc("traffic", "move the meeting", ""),
	}
	checkSentences(t, rows)
}
