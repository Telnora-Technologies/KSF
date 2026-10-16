package model

// Tutor targets for the lessons on recently built features: the Guardian's Hand-out desk and item rename, asking for
// equipment (field officers), Letters for me, chat ticks, the Secretary's change-a-meeting / announce / roll-call
// take-off / matters / letter addressing, and the Admin's Operation records, Analytics Studio and permanent roles.
// Each id is marked on the website with data-tour="<id>" and on the phone with <TourTarget id="<id>">, and listed in
// web/src/components/tutor/extra_recent.ts and frontend/src/features/tutor/extra_recent.ts.
// Risky means pressing it sends or changes something, so a lesson only uses it with kind "understand".

func init() {
	Targets = append(Targets,
		// ---- Guardian: the Hand-out desk (start from a person)
		Target{ID: "inv.people_search", Label: "Search a name", Screen: "inv-people", Platforms: bothPlatforms, Where: "Hand-out desk, the Search a name box"},
		Target{ID: "inv.person_row", Label: "A person on the list", Screen: "inv-people", Platforms: bothPlatforms, Where: "Hand-out desk, the first person on the list (opens that person's page)"},
		Target{ID: "inv.person_holding", Label: "What the person holds", Screen: "inv-people", Platforms: bothPlatforms, Where: "A person's page, the first thing they hold (the card with Mark returned and Lost)"},
		Target{ID: "inv.mark_returned", Label: "Mark returned", Screen: "inv-people", Platforms: bothPlatforms, Risky: true, Where: "A person's page, the Mark returned button of the first thing they hold (opens a box that records it back)"},
		Target{ID: "inv.mark_lost", Label: "Lost", Screen: "inv-people", Platforms: bothPlatforms, Risky: true, Where: "A person's page, the Lost button of the first thing they hold (opens a box that needs a reason)"},
		Target{ID: "inv.handout_form", Label: "Hand out", Screen: "inv-people", Platforms: bothPlatforms, Where: "A person's page, the Hand out form (pick things, how many, add another thing)"},
		Target{ID: "inv.handout_due", Label: "Back by", Screen: "inv-people", Platforms: bothPlatforms, Where: "Hand out form, the Back by (optional) date"},
		Target{ID: "inv.handout_in_person", Label: "They collected it in person", Screen: "inv-people", Platforms: bothPlatforms, Where: "Hand out form, the They collected it in person tick / switch"},
		Target{ID: "inv.handout_record", Label: "Record that they collected these", Screen: "inv-people", Platforms: bothPlatforms, Risky: true, Where: "Hand out form, the green Record that ... collected these button (asks once more, then records it)"},
		Target{ID: "inv.rename_button", Label: "Rename", Screen: "inv-items", Platforms: bothPlatforms, Where: "Items & stock, the Rename button of the first item (the pencil on the phone; opens a box)"},
		Target{ID: "inv.rename_save", Label: "Save (new name)", Screen: "inv-items", Platforms: bothPlatforms, Risky: true, Where: "Rename box, the green Save button (changes the item's name everywhere)"},
		Target{ID: "inv.count_button", Label: "Fix count", Screen: "inv-items", Platforms: bothPlatforms, Where: "Items & stock, inside the Edit box (the pencil) of a counted item, the Fix count button (opens a box to type the real number)"},
		Target{ID: "inv.count_save", Label: "Save count", Screen: "inv-items", Platforms: bothPlatforms, Risky: true, Where: "Fix count box, the green Save count button (changes the number in the store and adds a line to the history)"},
		Target{ID: "inv.add_purchase", Label: "Purchase details", Screen: "inv-items", Platforms: bothPlatforms, Where: "Add stock window, the Purchase details (optional) part: price, supplier, receipt number, date bought"},

		// ---- Field officers, team leads and Gideon: Request equipment
		Target{ID: "equip.ask_card", Label: "Request equipment card", Screen: "dashboard", Platforms: bothPlatforms, Where: "Home, the Request equipment card (only shown to someone on an operation)"},
		Target{ID: "equip.ask_open", Label: "Request equipment", Screen: "dashboard", Platforms: bothPlatforms, Where: "Request equipment card, the Request equipment button (opens the form, sends nothing)"},
		Target{ID: "equip.ask_lines", Label: "What do you need?", Screen: "dashboard", Platforms: bothPlatforms, Where: "Request equipment form, the list of things and how many"},
		Target{ID: "equip.ask_send", Label: "Send (the request)", Screen: "dashboard", Platforms: bothPlatforms, Risky: true, Where: "Request equipment form, the Send button (sends the request to the Guardian)"},
		Target{ID: "equip.ask_mine", Label: "My requests", Screen: "dashboard", Platforms: bothPlatforms, Where: "Request equipment card, the My requests list under the form"},

		// ---- Everyone: Letters for me, and the ticks in chat
		Target{ID: "letters.for_me_link", Label: "Letters for me", Screen: "dashboard", Platforms: bothPlatforms, Where: "Home, For you card, the Letters for me row (opens the list of letters sent to you)"},
		Target{ID: "letters.first_letter", Label: "A letter sent to you", Screen: "", Platforms: bothPlatforms, Where: "Letters for me list, the first letter (opening it marks it read)"},
		Target{ID: "chat.seen_ticks", Label: "The ticks on your message", Screen: "chat", Platforms: bothPlatforms, Where: "An open chat, the tick mark on the first message you wrote"},
		Target{ID: "chat.seen_by", Label: "Seen by (who has seen it)", Screen: "chat", Platforms: bothPlatforms, Where: "A group chat, the Seen by N of M line under your message (opens the Seen / Not yet list)"},

		// ---- Secretary
		Target{ID: "sec.meeting_change_button", Label: "Change this meeting", Screen: "sec-meetings", Platforms: bothPlatforms, Where: "An open planned meeting, the Change this meeting button (opens the form, changes nothing yet)"},
		Target{ID: "sec.meeting_edit_people", Label: "People invited", Screen: "sec-meetings", Platforms: bothPlatforms, Where: "Change this meeting form, the People invited list with Take off, and Invite more people"},
		Target{ID: "sec.meeting_edit_save", Label: "Save the changes", Screen: "sec-meetings", Platforms: bothPlatforms, Risky: true, Where: "Change this meeting form, the Save the changes button (changes the meeting and tells the people)"},
		Target{ID: "sec.announce_form", Label: "Title and message", Screen: "sec-announce", Platforms: bothPlatforms, Where: "Announce to everyone, the Title and The message boxes"},
		Target{ID: "sec.announce_send", Label: "Send to everyone", Screen: "sec-announce", Platforms: bothPlatforms, Risky: true, Where: "Announce to everyone, the Send to everyone button (sends to every person in KSF)"},
		Target{ID: "sec.announce_sent", Label: "Sent by you", Screen: "sec-announce", Platforms: bothPlatforms, Where: "Announce to everyone, the first announcement under Sent by you (opens who has read it)"},
		Target{ID: "sec.rollcall_take_off", Label: "Take off the list", Screen: "sec-attendance", Platforms: bothPlatforms, Where: "An open roll call, the Take off the list button of the first person added by hand (opens a box asking for a reason)"},
		Target{ID: "sec.rollcall_take_off_confirm", Label: "Take off the list (confirm)", Screen: "sec-attendance", Platforms: bothPlatforms, Risky: true, Where: "Take off the list box, the red Take off the list button (withdraws the name, with your reason)"},
		Target{ID: "sec.rollcall_withdrawn", Label: "Withdrawn from this list", Screen: "sec-attendance", Platforms: bothPlatforms, Where: "A roll call, the Withdrawn from this list section (names taken off, with the reason)"},
		Target{ID: "sec.matter_open_button", Label: "Open a new matter", Screen: "sec-matters", Platforms: bothPlatforms, Where: "Matters, the Open a new matter button (opens a form, saves nothing yet)"},
		Target{ID: "sec.matter_row", Label: "A matter on the list", Screen: "sec-matters", Platforms: bothPlatforms, Where: "Matters, the first matter on the list (opens its timeline)"},
		Target{ID: "sec.matter_waiting", Label: "Waiting for", Screen: "sec-matters", Platforms: bothPlatforms, Where: "A matter's timeline, the amber Waiting for note on an action that is blocked (only there when something is blocked)"},
		Target{ID: "sec.matter_close", Label: "Close this matter", Screen: "sec-matters", Platforms: bothPlatforms, Risky: true, Where: "A matter, the Close this matter button (closes it; the record stays)"},
		Target{ID: "sec.letter_written_to", Label: "Written to", Screen: "sec-letters", Platforms: bothPlatforms, Where: "An open draft letter, the Written to box (the name printed on the letter)"},
		Target{ID: "sec.letter_deliver_to", Label: "Deliver to people in KSF", Screen: "sec-letters", Platforms: bothPlatforms, Where: "An open draft letter, the Deliver to people in KSF picker"},

		// ---- Admin: Operation records
		Target{ID: "rec.filters", Label: "Search and filter operations", Screen: "operation-records", Platforms: bothPlatforms, Where: "Operation records, the search box and the All / Running / Scheduled / Finished buttons"},
		Target{ID: "rec.operation_row", Label: "An operation on the list", Screen: "operation-records", Platforms: bothPlatforms, Where: "Operation records, the first operation on the list (opens its record)"},
		Target{ID: "rec.tabs", Label: "Parts of the record", Screen: "operation-records", Platforms: bothPlatforms, Where: "An operation's record, the row of tabs (Overview, Timeline, Incidents, Routine checks, Attendance, Activity, GPS trails)"},
		Target{ID: "rec.export", Label: "Download the record", Screen: "operation-records", Platforms: bothPlatforms, Where: "An operation's record, the download buttons (PDF and spreadsheet) at the bottom of a tab"},

		// ---- Admin: Analytics Studio (called Insights on the phone)
		Target{ID: "ins.measure", Label: "What to measure", Screen: "insights", Platforms: bothPlatforms, Where: "Analytics Studio, the What to measure choice (and its one-line description)"},
		Target{ID: "ins.period", Label: "Period", Screen: "insights", Platforms: bothPlatforms, Where: "Analytics Studio, the Period choice (the row of periods on the phone)"},
		Target{ID: "ins.split", Label: "Split by", Screen: "insights", Platforms: bothPlatforms, Where: "Analytics Studio, the Split by choice"},
		Target{ID: "ins.forecast", Label: "Predict the next days", Screen: "insights", Platforms: bothPlatforms, Where: "Analytics Studio, the Predict the next days switch"},
		Target{ID: "ins.overview", Label: "Overview", Screen: "insights", Platforms: bothPlatforms, Where: "Analytics Studio, the Overview charts under the builder"},

		// ---- Admin: permanent roles
		Target{ID: "role.user_row", Label: "A person on the list", Screen: "admin-roles", Platforms: bothPlatforms, Where: "Role Assignment, the first person on the list (opens the box of roles)"},
		Target{ID: "role.list", Label: "Roles you can give", Screen: "admin-roles", Platforms: bothPlatforms, Where: "Manage Roles box, the list of roles with a tick for each"},
		Target{ID: "role.save", Label: "Save (roles)", Screen: "admin-roles", Platforms: bothPlatforms, Risky: true, Where: "Manage Roles box, the Save button (gives or takes the roles ticked)"},
	)
}
