package model

// Targets for the Secretary and Guardian (inventory) lessons. Marked on the website with data-tour="<id>" and on the phone with
// <TourTarget id="<id>">. Screen is a logical key (see web/src/components/tutor/extra_office.ts and
// frontend/src/features/tutor/extra_office.ts).

func init() {
	Targets = append(Targets,
		// ---- Secretariat: Meetings
		Target{ID: "sec.plan_meeting_button", Label: "Plan a meeting", Screen: "sec-meetings", Platforms: bothPlatforms, Where: "Meetings screen, the Plan a meeting button (opens the form, nothing is saved)"},
		Target{ID: "sec.plan_meeting_confirm", Label: "Plan the meeting and invite", Screen: "sec-meetings", Platforms: bothPlatforms, Risky: true, Where: "Plan a meeting form, the green button that saves the meeting and sends the invitations"},
		Target{ID: "sec.meeting_row", Label: "A meeting on the list", Screen: "sec-meetings", Platforms: bothPlatforms, Where: "Meetings screen, the first meeting on the list (opens it)"},
		Target{ID: "sec.meeting_brief_button", Label: "Prepare me for this meeting", Screen: "sec-meetings", Platforms: bothPlatforms, Where: "Open meeting, the Prepare me for this meeting button (reads only)"},
		// ---- Secretariat: Minutes
		Target{ID: "sec.minutes_write_button", Label: "Write the minutes", Screen: "sec-minutes", Platforms: bothPlatforms, Where: "Minutes screen: the Write the minutes button on the website; the Write minutes tab on the phone"},
		Target{ID: "sec.minutes_lines", Label: "What happened (the lines)", Screen: "sec-minutes", Platforms: bothPlatforms, Where: "Write the minutes form, the big text box"},
		Target{ID: "sec.minutes_preview", Label: "Preview", Screen: "sec-minutes", Platforms: bothPlatforms, Where: "Write the minutes form, the Preview button (shows the result, files nothing)"},
		Target{ID: "sec.minutes_file", Label: "File the minutes", Screen: "sec-minutes", Platforms: bothPlatforms, Risky: true, Where: "Write the minutes form, the File the minutes button (numbers them and tells the people given actions)"},
		// ---- Secretariat: Letters
		Target{ID: "sec.letters_write_button", Label: "Write a letter", Screen: "sec-letters", Platforms: bothPlatforms, Where: "Letters screen, the Write a letter button (opens the kinds, nothing is saved)"},
		Target{ID: "sec.letters_send", Label: "Send the letter", Screen: "sec-letters", Platforms: bothPlatforms, Risky: true, Where: "An open draft, the green Send button (numbers the letter and sends it at once)"},
		Target{ID: "sec.letters_tabs", Label: "Where each letter is", Screen: "sec-letters", Platforms: bothPlatforms, Where: "Letters screen, the row of tabs / filters (Drafts, Sent)"},
		// ---- Secretariat: Attendance
		Target{ID: "sec.attendance_tabs", Label: "People, Operations, Roll calls", Screen: "sec-attendance", Platforms: bothPlatforms, Where: "Attendance screen, the three tabs"},
		Target{ID: "sec.rollcall_start", Label: "Start a roll call", Screen: "sec-attendance", Platforms: bothPlatforms, Where: "Attendance, Roll calls tab, the Start a roll call button (opens the form)"},
		Target{ID: "sec.rollcall_close", Label: "Close the roll call", Screen: "sec-attendance", Platforms: bothPlatforms, Risky: true, Where: "An open roll call, the Close the roll call button (anyone not marked becomes absent)"},
		// ---- Secretariat: Register
		Target{ID: "sec.register_search", Label: "Search the book", Screen: "sec-register", Platforms: bothPlatforms, Where: "Register screen, the search box"},
		Target{ID: "sec.register_log", Label: "Enter it in the book", Screen: "sec-register", Platforms: bothPlatforms, Risky: true, Where: "Log a letter form, the Enter it in the book button (saves a record and gives it a number)"},
		// ---- Inventory: Items and stock
		Target{ID: "inv.search", Label: "Search items", Screen: "inv-items", Platforms: bothPlatforms, Where: "Items & stock screen, the search box"},
		Target{ID: "inv.issue_button", Label: "Issue", Screen: "inv-items", Platforms: bothPlatforms, Where: "Items & stock, the Issue button of the first item (opens the window, nothing is saved)"},
		Target{ID: "inv.issue_confirm", Label: "Issue it", Screen: "inv-items", Platforms: bothPlatforms, Risky: true, Where: "Issue window, the green Issue it button (records who holds the equipment)"},
		Target{ID: "inv.return_button", Label: "Take back", Screen: "inv-items", Platforms: bothPlatforms, Where: "Items & stock, the Take back button of the first item (Back on the phone; opens the window)"},
		Target{ID: "inv.return_confirm", Label: "Take it back", Screen: "inv-items", Platforms: bothPlatforms, Risky: true, Where: "Take back window, the green Take it back button (puts it back in the store)"},
		Target{ID: "inv.add_stock_button", Label: "Add stock", Screen: "inv-items", Platforms: bothPlatforms, Where: "Items & stock, the Add stock button (the + on the phone; opens the window)"},
		Target{ID: "inv.add_kind", Label: "Counted or one by one", Screen: "inv-items", Platforms: bothPlatforms, Where: "Add stock window, the two choices: Counted in numbers / One by one"},
		Target{ID: "inv.add_confirm", Label: "Add", Screen: "inv-items", Platforms: bothPlatforms, Risky: true, Where: "Add stock window, the green Add button (adds to the store)"},
		// ---- Inventory: Requests
		Target{ID: "inv.request_card", Label: "A request", Screen: "inv-requests", Platforms: bothPlatforms, Where: "Requests screen, the first request waiting for you"},
		Target{ID: "inv.request_decide", Label: "Approve and issue / Refuse", Screen: "inv-requests", Platforms: bothPlatforms, Risky: true, Where: "Requests screen, the pair of buttons under the first waiting request"},
	)
}
