package model

// Lessons for features built recently: the Guardian's Hand-out desk and item rename, asking for equipment with the Home
// card (field officers), Letters for me, the chat ticks, the routine-check answer (member side), the Secretary's
// change-a-meeting, announce, roll-call take-off, matters and letter addressing, and the Admin's Operation records,
// Analytics Studio and permanent roles. Same rules as catalog.go: the real words on the real screens, the one verb "tap",
// and a step that sends, submits, issues, removes or ends something is kind "understand".
//
// Who sees what: the Secretary lessons are for the "secretariat" audience ONLY (the Admin gets none of them, and no
// Secretariat numbers); the Guardian lessons are for "inventory" ONLY (the Admin does not manage stock); the Finance
// lessons are untouched. Targets are in targets_recent.go.

import guideModel "github.com/ksf-service/pkg/guide/model"

const (
	catRecentInv   = "Inventory"
	catRecentSec   = "Secretariat"
	catRecentAdmin = "Admin"
	catRecentAll   = "Getting started"
	catRecentField = "Daily work"
)

func init() {
	inv := []string{guideModel.AudienceInventory}
	sec := []string{guideModel.AudienceSecretariat}
	admin := []string{guideModel.AudienceAdmin}
	everyone := []string{guideModel.AudienceEveryone}
	// the roles that may use the Request equipment card on Home (a field officer, a team lead or Gideon)
	askers := []string{
		guideModel.AudienceAccess, guideModel.AudienceSurv, guideModel.AudienceCrowd, guideModel.AudienceQRF,
		guideModel.AudienceTraffic, guideModel.AudienceLead, guideModel.AudienceGideon,
	}

	Lessons = append(Lessons,
		// ================================================================ GUARDIAN (inventory only)
		Lesson{
			ID: "inv-handout-desk", Title: "Hand things out from the Hand-out desk", Category: catRecentInv,
			Summary: "Start from a person: find them, hand out several things at once, set a back-by day, and know when to tick collected in person.",
			Minutes: 5, Audience: inv,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "inv-people",
					Text: "Open “Hand-out desk” from the menu. Here you start from a person, not from an item."},
				{ID: "search", Kind: KindLook, Target: "inv.people_search", Screen: "inv-people",
					Text: "Type a name in “Search a name” to find the person. “Only people holding equipment” shows who still has something out."},
				{ID: "person", Kind: KindTap, Target: "inv.person_row", Screen: "inv-people",
					Text: "Tap a person to open their page. You see what they hold now, then a “Hand out” form, then what they gave back before.", Hint: "Tap the first name on the list."},
				{ID: "form", Kind: KindLook, Target: "inv.handout_form", Screen: "inv-people",
					Text: "In “Hand out”, pick a thing from the store and how many. Tap “Add another thing” to hand out several things in one go. It is recorded all together, or not at all."},
				{ID: "due", Kind: KindLook, Target: "inv.handout_due", Screen: "inv-people",
					Text: "“Back by” is optional. Choose the day the things should come back from the calendar. After that day the line shows Overdue."},
				{ID: "inperson", Kind: KindLook, Target: "inv.handout_in_person", Screen: "inv-people",
					Text: "Leave “They collected it in person” off and the person is asked to confirm in their own app. Turn it on only for someone who does not use the app: it is recorded at once, on your word."},
				{ID: "record", Kind: KindUnderstand, Target: "inv.handout_record", Screen: "inv-people",
					Text: "“Record that … collected these” asks once more, then records it. Do not tap it now. Within 10 minutes you can still tap Undo."},
			},
			Quiz: []Question{
				{Text: "Who is asked to confirm a hand-out?", Choices: []string{"The person, in their own app, unless you tick collected in person", "Nobody: it is always recorded at once", "The Admin"}, Correct: 0,
					Explanation: "The person confirms in their own app. Tick “They collected it in person” only for someone who does not use the app."},
				{Text: "You want to give one person a vest and a radio. What do you do?", Choices: []string{"Tap “Add another thing” and record both together", "Hand out twice, one after the other", "Ask the Admin to do it"}, Correct: 0,
					Explanation: "Several things go out in one hand-out. It is all recorded together, or not at all."},
			},
		},
		Lesson{
			ID: "inv-return-or-lost", Title: "Mark things returned or lost", Category: catRecentInv,
			Summary: "On a person's page, mark a thing returned, mark it lost with a reason, and undo a slip.",
			Minutes: 4, Audience: inv,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "inv-people",
					Text: "Open “Hand-out desk” from the menu."},
				{ID: "person", Kind: KindTap, Target: "inv.person_row", Screen: "inv-people",
					Text: "Tap a person who is holding something. “Only people holding equipment” helps you find them.", Hint: "A blue “Holding” tag is on the right of their name."},
				{ID: "holding", Kind: KindLook, Target: "inv.person_holding", Screen: "inv-people",
					Text: "Each thing they hold shows since when, the back-by day, and whether the person has confirmed receiving it or you are still waiting."},
				{ID: "returned", Kind: KindUnderstand, Target: "inv.mark_returned", Screen: "inv-people",
					Text: "“Mark returned” records that it came back. You choose its condition: good, damaged or needs service. Do not tap it now."},
				{ID: "lost", Kind: KindUnderstand, Target: "inv.mark_lost", Screen: "inv-people",
					Text: "“Lost” needs a short reason, like “left on a bus”. The thing leaves their list and the record stays. Do not tap it now."},
				{ID: "undo", Kind: KindLook, Screen: "inv-people",
					Text: "After you record something, a green box appears with “Undo”. Tap it within 10 minutes to put things back. “Mark everything returned” takes back all they hold at once."},
			},
			Quiz: []Question{
				{Text: "What does “Lost” ask you for?", Choices: []string{"A short reason", "The Admin's approval", "Nothing"}, Correct: 0,
					Explanation: "A short reason is needed, for example “left on a bus”. The record stays."},
				{Text: "You marked a thing returned by mistake. What now?", Choices: []string{"Tap Undo in the green box within 10 minutes", "Nothing can be done", "Delete the person"}, Correct: 0,
					Explanation: "Every action can be undone for 10 minutes with the Undo in the green box."},
			},
		},
		Lesson{
			ID: "inv-rename", Title: "Rename an item", Category: catRecentInv,
			Summary: "Fix the name of an item in the store, or its count, without losing its code or its history.",
			Minutes: 3, Audience: inv,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "inv-items",
					Text: "Open “Items & stock” from the menu. The store's list is here."},
				{ID: "search", Kind: KindLook, Target: "inv.search", Screen: "inv-items",
					Text: "Type the item's name in the search box to find it, for example “vest” or “radio 14”."},
				{ID: "rename", Kind: KindLook, Target: "inv.rename_button", Screen: "inv-items",
					Text: "Next to Issue and Take back is “Rename” (a pencil on the phone). Tap it to open a box with the current name."},
				{ID: "save", Kind: KindUnderstand, Target: "inv.rename_save", Screen: "inv-items",
					Text: "Type the new name and tap the green “Save”. The name changes everywhere it is shown. Do not tap it now."},
				{ID: "same", Kind: KindLook, Screen: "inv-items",
					Text: "Renaming changes only the words. The item's code, its count in the store and its history stay exactly as they were."},
				{ID: "count", Kind: KindLook, Target: "inv.count_button", Screen: "inv-items",
					Text: "The same box has “Fix count” for a counted item like vests, when the real number on the shelf is different. A single numbered piece, like Radio 3, has none: use Take back, Lost or Write off."},
				{ID: "count-save", Kind: KindUnderstand, Target: "inv.count_save", Screen: "inv-items",
					Text: "Type the real number and why, for example “Counted again”, then tap the green “Save count”. Nothing is erased, and Undo works for 10 minutes. Do not tap it now."},
				{ID: "sentence", Kind: KindLook, Target: "nav.assistant",
					Text: "The Assistant can do it too: “update vests to 20”. To delete an item you no longer use, say “delete radio 001” or use Delete this item in the website Edit sheet. Nothing is erased; “bring back radio 001” undoes it."},
			},
			Quiz: []Question{
				{Text: "You rename an item. What stays the same?", Choices: []string{"Its code, count and history", "Nothing", "Only its count"}, Correct: 0,
					Explanation: "Renaming changes only the name. The code, the count and the history are unchanged."},
				{Text: "Where do you rename an item?", Choices: []string{"Items & stock, with the Rename button beside the item", "Requests", "Settings"}, Correct: 0,
					Explanation: "Each item on Items & stock has a Rename button next to Issue and Take back."},
				{Text: "The store shows 3 vests but the shelf really has 50. What do you do?", Choices: []string{"Fix count, and say why", "Rename the vests", "Issue 47 vests to yourself"}, Correct: 0,
					Explanation: "Fix count changes the number in the store and writes your reason in the history. Undo works for 10 minutes."},
			},
		},

		// ================================================================ FIELD OFFICERS, TEAM LEADS, GIDEON
		Lesson{
			ID: "ask-equipment-form", Title: "Ask for equipment with the Request equipment card", Category: catRecentField,
			Summary: "Use the card on Home to ask the Guardian for vests, radios and more, and follow your requests.",
			Minutes: 3, Audience: askers,
			Steps: []Step{
				{ID: "card", Kind: KindLook, Target: "equip.ask_card", Screen: "dashboard",
					Text: "On Home, the “Request equipment” card is where you ask the Guardian for vests, radios and more. It shows only while you are on an operation."},
				{ID: "open", Kind: KindTap, Target: "equip.ask_open", Screen: "dashboard",
					Text: "Tap “Request equipment”. The form opens. Nothing is sent yet.", Hint: "It is the big button on the card."},
				{ID: "lines", Kind: KindLook, Target: "equip.ask_lines", Screen: "dashboard",
					Text: "Pick the operation if you are on more than one. Under “What do you need?” choose a thing and how many. Tap “Add another thing” to ask for more."},
				{ID: "note", Kind: KindLook, Screen: "dashboard",
					Text: "A note for the Guardian is optional. It helps, for example: “needed at the main gate by 6pm”."},
				{ID: "send", Kind: KindUnderstand, Target: "equip.ask_send", Screen: "dashboard",
					Text: "“Send” sends the request to the Guardian. Check the numbers first. Do not tap it now."},
				{ID: "mine", Kind: KindLook, Target: "equip.ask_mine", Screen: "dashboard",
					Text: "Under “My requests” you see each one: Waiting for the Guardian, Approved, or Declined. If it is declined, the Guardian says why."},
				{ID: "received", Kind: KindLook, Screen: "dashboard",
					Text: "When approved items are with the operation, tap “I received it” once they reach you. The Guardian is told. If they were handed to you, confirm on your home screen instead."},
			},
			Quiz: []Question{
				{Text: "Who decides on your equipment request?", Choices: []string{"The Guardian", "Your team lead", "Nobody"}, Correct: 0,
					Explanation: "The Guardian looks after the store and decides. You are told when it is decided."},
				{Text: "Where do you see whether a request was approved?", Choices: []string{"Under “My requests” on the same card", "Only in Settings", "You cannot see it"}, Correct: 0,
					Explanation: "My requests lists each request with its answer, and the Guardian's reason if it was declined."},
			},
		},

		// ================================================================ EVERYONE
		Lesson{
			ID: "letters-for-me", Title: "Read the letters sent to you", Category: catRecentAll,
			Summary: "Find Letters for me on the For you card, open a letter, and know a notification opens it too.",
			Minutes: 3, Audience: everyone,
			Steps: []Step{
				{ID: "card", Kind: KindLook, Target: "dashboard.for_you_card", Screen: "dashboard",
					Text: "On Home, the “For you” card shows what the Secretariat has for you: things to do, meetings you are invited to, notices and letters. It shows only when something is waiting for you."},
				{ID: "link", Kind: KindTap, Target: "letters.for_me_link", Screen: "dashboard",
					Text: "Tap “Letters for me”. It lists the letters, memos and circulars the Secretary sent to you.", Hint: "If you cannot see the For you card, no letter is waiting for you."},
				{ID: "first", Kind: KindLook, Target: "letters.first_letter", Screen: "",
					Text: "New letters come first and stand out (a “New” tag or a dot). Tap one to read it in full. Opening it marks it read."},
				{ID: "details", Kind: KindLook, Screen: "",
					Text: "A letter shows who it is from, the day it was sent and its number, which starts with KSF. Close it with “Close” to go back."},
				{ID: "bell", Kind: KindLook, Target: "header.notifications", Screen: "",
					Text: "When a new letter reaches you, the bell also tells you. Tap that notification and the letter opens straight away."},
			},
			Quiz: []Question{
				{Text: "Where do you find the letters the Secretary sent you?", Choices: []string{"“Letters for me”, on the For you card", "In Settings", "Only on paper"}, Correct: 0,
					Explanation: "Letters for me lists every letter, memo and circular sent to you. A notification opens a letter too."},
				{Text: "What does opening a new letter do?", Choices: []string{"Marks it as read", "Deletes it", "Sends it back"}, Correct: 0,
					Explanation: "Opening a letter marks it read. Nothing is deleted."},
			},
		},
		Lesson{
			ID: "chat-seen", Title: "See who has seen your message", Category: catRecentAll,
			Summary: "Read the ticks on your chat messages and open the list of who has seen a group message.",
			Minutes: 3, Audience: everyone,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "chat",
					Text: "Open “Chat”, then open a chat where you have written a message."},
				{ID: "ticks", Kind: KindLook, Target: "chat.seen_ticks", Screen: "chat",
					Text: "Your own messages carry a mark. One tick means sent. Two grey ticks mean seen by some people in a group. Two blue ticks mean seen by everyone."},
				{ID: "by", Kind: KindLook, Target: "chat.seen_by", Screen: "chat",
					Text: "In a group chat, “Seen by 3 of 5” sits under your message once someone has seen it. Tap it to see who has seen it, and who has not yet."},
				{ID: "direct", Kind: KindLook, Screen: "chat",
					Text: "In a chat with one person, two blue ticks mean they have seen it. The words under your latest message say when, like “14:05 today”."},
				{ID: "when", Kind: KindLook, Screen: "chat",
					Text: "A message counts as seen only after the other person has opened the chat. Until then you see one tick, even if they have been online."},
			},
			Quiz: []Question{
				{Text: "In a group, your message shows two blue ticks. What does that mean?", Choices: []string{"Everyone in the group has seen it", "It failed to send", "Only you have seen it"}, Correct: 0,
					Explanation: "Two blue ticks mean seen by everyone. Two grey ticks mean seen by some."},
				{Text: "How do you find out who has not yet seen your group message?", Choices: []string{"Tap “Seen by” under the message", "Ask the Admin", "You cannot"}, Correct: 0,
					Explanation: "Tapping “Seen by 3 of 5” opens a list of who has seen it and who has not yet."},
			},
		},
		Lesson{
			ID: "routine-answer", Title: "Answer a routine check someone asked you for", Category: catRecentField,
			Summary: "Open the request waiting for you on Routine Check, answer All OK or Issue, and know that one check can answer several requests.",
			Minutes: 4, Audience: askers,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "routine",
					Text: "Open “Routine Check”. If someone asked you for a check, the request is waiting at the top."},
				{ID: "request", Kind: KindTap, Target: "routine.request_banner", Screen: "routine",
					Text: "Under “Requests waiting for you”, tap the request. It says who asked, when, and for which operation.", Hint: "It is the yellow row at the top of the page."},
				{ID: "answering", Kind: KindLook, Screen: "routine",
					Text: "Now the page says “You are answering … request”. If you have several requests on the same operation, one check answers all of them."},
				{ID: "status", Kind: KindLook, Screen: "routine",
					Text: "Choose OK if all is well, or “I have an issue” if something needs attention. Then write a short note. The note is required."},
				{ID: "send", Kind: KindUnderstand, Target: "routine.send_button", Screen: "routine",
					Text: "“Send Routine Check” sends your answer to the person who asked. Send it when you really have something to say. Do not tap it now."},
				{ID: "gone", Kind: KindLook, Screen: "routine",
					Text: "If the request was already answered or has expired, a note says so. You can still send a routine check of your own."},
			},
			Quiz: []Question{
				{Text: "You have 3 requests on the same operation. How many checks do you send?", Choices: []string{"One, it answers all three", "Three, one each", "None"}, Correct: 0,
					Explanation: "One check answers all the requests on the same operation."},
				{Text: "How do you answer a request that is waiting for you?", Choices: []string{"Tap it on Routine Check and send a check", "Wait 48 hours", "Message your team lead"}, Correct: 0,
					Explanation: "Tap the request under “Requests waiting for you”, choose OK or I have an issue, add a note and send."},
			},
		},

		// ================================================================ SECRETARY (secretariat only)
		Lesson{
			ID: "sec-change-meeting", Title: "Change a planned meeting", Category: catRecentSec,
			Summary: "Move a meeting, take people off or invite more, and what happens when people are busy.",
			Minutes: 4, Audience: sec,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "sec-meetings",
					Text: "Open “Meetings” from the menu."},
				{ID: "row", Kind: KindLook, Target: "sec.meeting_row", Screen: "sec-meetings",
					Text: "Tap a planned meeting to open it. Only a meeting that is still Planned can be changed."},
				{ID: "change", Kind: KindTap, Target: "sec.meeting_change_button", Screen: "sec-meetings",
					Text: "Tap “Change this meeting”. The boxes start with what the meeting says now. Only what you change is sent.", Hint: "It is in the list of buttons under Who is coming."},
				{ID: "people", Kind: KindLook, Target: "sec.meeting_edit_people", Screen: "sec-meetings",
					Text: "Under “People invited”, “Take off” removes someone's invitation, and they are told. “Invite more people” adds others, who are told straight away."},
				{ID: "clash", Kind: KindLook, Screen: "sec-meetings",
					Text: "If you move the time, KSF checks everyone. If some are busy it lists who and why, and suggests a time when all are free. You can use it, keep your time anyway, or cancel."},
				{ID: "save", Kind: KindUnderstand, Target: "sec.meeting_edit_save", Screen: "sec-meetings",
					Text: "“Save the changes” saves it and tells the people. If the time moved, everyone invited must answer again. Do not tap it now."},
			},
			Quiz: []Question{
				{Text: "You moved a meeting to a new time. What happens to the people invited?", Choices: []string{"They are told and must answer again", "Nothing", "They are removed"}, Correct: 0,
					Explanation: "A new time tells everyone invited, and each person must say again whether they are coming."},
				{Text: "Some invited people are busy at the new time. What does KSF offer?", Choices: []string{"Who is busy, and a time when everyone is free", "Nothing, it just saves", "It cancels the meeting"}, Correct: 0,
					Explanation: "It lists who clashes and why, and suggests the nearest time when everybody is free."},
			},
		},
		Lesson{
			ID: "sec-announce", Title: "Announce to everyone", Category: catRecentSec,
			Summary: "Send a message to every person in KSF, see who has read it, and know when to use a Notice instead.",
			Minutes: 4, Audience: sec,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "sec-announce",
					Text: "Open “Announce to everyone” from the menu."},
				{ID: "form", Kind: KindLook, Target: "sec.announce_form", Screen: "sec-announce",
					Text: "Write a title and the message. An announcement appears in everyone's messages in KSF. It is never an emergency alert."},
				{ID: "send", Kind: KindUnderstand, Target: "sec.announce_send", Screen: "sec-announce",
					Text: "“Send to everyone” sends it to every person in KSF after one more question. Read it twice first. Do not tap it now."},
				{ID: "sent", Kind: KindLook, Target: "sec.announce_sent", Screen: "sec-announce",
					Text: "Under “Sent by you”, tap an announcement to see who has read it. While nobody has read it, you can take it back."},
				{ID: "notice", Kind: KindLook, Screen: "sec-announce",
					Text: "A Notice is different. It goes to everyone, one role or one operation, and it keeps a read list you can chase. Use Notices when you need to know who read it."},
			},
			Quiz: []Question{
				{Text: "You want a read list you can chase. What do you send?", Choices: []string{"A Notice", "An announcement", "A letter on paper"}, Correct: 0,
					Explanation: "A Notice keeps a read list. An announcement just appears in everyone's messages."},
				{Text: "Someone has already read your announcement. Can you take it back?", Choices: []string{"No, only while nobody has read it", "Yes, always", "Only the Admin can"}, Correct: 0,
					Explanation: "“Take it back” works only while nobody has read it."},
			},
		},
		Lesson{
			ID: "sec-rollcall-take-off", Title: "Take someone off a roll call", Category: catRecentSec,
			Summary: "Take a name off a roll call with a reason, and see where the withdrawn names are kept.",
			Minutes: 4, Audience: sec,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "sec-attendance",
					Text: "Open “Attendance” from the menu."},
				{ID: "tabs", Kind: KindLook, Target: "sec.attendance_tabs", Screen: "sec-attendance",
					Text: "Tap “Roll calls”, then open a roll call that is still open. Names added by hand can be taken off while it is open."},
				{ID: "button", Kind: KindLook, Target: "sec.rollcall_take_off", Screen: "sec-attendance",
					Text: "“Take off the list” sits by each person you added by hand. Someone who checked in on their phone cannot be taken off. It opens a box. Nothing changes yet."},
				{ID: "confirm", Kind: KindUnderstand, Target: "sec.rollcall_take_off_confirm", Screen: "sec-attendance",
					Text: "In the box you must give a reason, or tap a ready one such as “Added by mistake”. The red “Take off the list” button then withdraws the name. Do not tap it now."},
				{ID: "withdrawn", Kind: KindLook, Target: "sec.rollcall_withdrawn", Screen: "sec-attendance",
					Text: "A name taken off is not deleted. It stays under “Withdrawn from this list” with your reason and the day, and it is not counted."},
			},
			Quiz: []Question{
				{Text: "Why does taking someone off need a reason?", Choices: []string{"The name stays in the record as withdrawn, with your reason", "The reason is shown to everyone", "It does not need one"}, Correct: 0,
					Explanation: "Nothing is deleted. The name stays in the record as withdrawn, with the reason and the day."},
				{Text: "Can you take off a person who checked in with their phone?", Choices: []string{"No", "Yes, always", "Only on the last day"}, Correct: 0,
					Explanation: "Phone check-ins are the person's own record. Only names added by hand can be taken off."},
			},
		},
		Lesson{
			ID: "sec-matters", Title: "Matters and what blocks what", Category: catRecentSec,
			Summary: "Follow one subject in one place, read its timeline, and see which action is waiting for another.",
			Minutes: 5, Audience: sec,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "sec-matters",
					Text: "Open “Matters” from the menu. A matter gathers everything about one subject in one place."},
				{ID: "new", Kind: KindLook, Target: "sec.matter_open_button", Screen: "sec-matters",
					Text: "“Open a new matter” asks what it is about, in a few words, like “Lekki gate arrangements”. Records with those words join it by themselves. It opens a form and saves nothing yet."},
				{ID: "row", Kind: KindLook, Target: "sec.matter_row", Screen: "sec-matters",
					Text: "Each matter shows how many meetings, actions and letters it holds, and when it last changed. Open ones come first. Tap one to open it."},
				{ID: "timeline", Kind: KindLook, Screen: "sec-matters",
					Text: "Inside, “What happened, in order” lists meetings, decisions, actions, letters and register entries by date. “Add to this matter” brings in a record by hand."},
				{ID: "waiting", Kind: KindLook, Target: "sec.matter_waiting", Screen: "sec-matters",
					Text: "An action that waits for another shows an amber “Waiting for” note that says what it waits for. That is how you see what blocks what."},
				{ID: "close", Kind: KindUnderstand, Target: "sec.matter_close", Screen: "sec-matters",
					Text: "“Close this matter” closes it, with an optional note. Everything stays in the record. Do not tap it now."},
			},
			Quiz: []Question{
				{Text: "An action shows “Waiting for: …”. What does it mean?", Choices: []string{"It cannot start until that other thing is done", "It is finished", "It was deleted"}, Correct: 0,
					Explanation: "The note names what the action waits for, so you can see what blocks what."},
				{Text: "You close a matter. What happens to its records?", Choices: []string{"They all stay; nothing is deleted", "They are deleted", "They move to the Admin"}, Correct: 0,
					Explanation: "A closed matter stays in the record and can still be read."},
			},
		},
		Lesson{
			ID: "sec-letters-to-people", Title: "Send a letter to people in KSF", Category: catRecentSec,
			Summary: "Address a letter in two ways: the name printed on it, and the people in KSF who receive it in the app.",
			Minutes: 4, Audience: sec,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "sec-letters",
					Text: "Open “Letters” from the menu."},
				{ID: "tabs", Kind: KindLook, Target: "sec.letters_tabs", Screen: "sec-letters",
					Text: "Your letters are sorted under Drafts, Ready to send, Sent and Withdrawn. Open a draft to address it."},
				{ID: "written", Kind: KindLook, Target: "sec.letter_written_to", Screen: "sec-letters",
					Text: "“Written to” (“To” on the phone) is the name and title printed at the top of the letter. It is only words on the paper."},
				{ID: "deliver", Kind: KindLook, Target: "sec.letter_deliver_to", Screen: "sec-letters",
					Text: "“Deliver to people in KSF” picks who receives the letter in the app. They get a short notification and find it under Letters for me. Leave it as Nobody to only print it."},
				{ID: "send", Kind: KindUnderstand, Target: "sec.letters_send", Screen: "sec-letters",
					Text: "“Send” numbers the letter and delivers it at once. It cannot be changed after sending; you can only withdraw it, with a reason. Do not tap it now."},
			},
			Quiz: []Question{
				{Text: "How does a person in KSF receive your letter?", Choices: []string{"You pick them under “Deliver to people in KSF”; it appears under Letters for me", "They must come and collect it", "The Admin forwards it"}, Correct: 0,
					Explanation: "Pick the people to deliver to. They get a notification and find the letter under Letters for me."},
				{Text: "You leave “Deliver to” as Nobody. What happens?", Choices: []string{"The letter is only printed and entered in the Register", "Everyone receives it", "It cannot be sent"}, Correct: 0,
					Explanation: "With Nobody picked, nobody is told in the app. You print it and it is entered in the Register."},
			},
		},

		// ================================================================ ADMIN
		Lesson{
			ID: "admin-operation-records", Title: "Browse everything on one operation", Category: catRecentAdmin,
			Summary: "Open an operation's record and read its timeline, incidents, checks, attendance, activity and GPS trails.",
			Minutes: 5, Audience: admin,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "operation-records",
					Text: "Open “Operation records”. Here you read everything that happened on one operation."},
				{ID: "filters", Kind: KindLook, Target: "rec.filters", Screen: "operation-records",
					Text: "Type a name, a place or a Gideon in the search box, or tap All, Running, Scheduled or Finished to narrow the list. The newest operations are first."},
				{ID: "op", Kind: KindTap, Target: "rec.operation_row", Screen: "operation-records",
					Text: "Tap an operation to open its record.", Hint: "Tap the first one on the list."},
				{ID: "tabs", Kind: KindLook, Target: "rec.tabs", Screen: "operation-records",
					Text: "The tabs split the record: Overview, Timeline (everything in order), Incidents, Routine checks, Attendance, Activity and GPS trails. Each list tab has filters: a person, dates, words."},
				{ID: "gps", Kind: KindLook, Screen: "operation-records",
					Text: "GPS trails shows where people moved during the operation. Trails are kept for a limited number of days, and the tab says how many."},
				{ID: "export", Kind: KindUnderstand, Target: "rec.export", Screen: "operation-records",
					Text: "The download buttons save a tab, or the whole operation, as a PDF or a spreadsheet (CSV). They change nothing in the record. Use them when you need a copy."},
			},
			Quiz: []Question{
				{Text: "Where do you see everything that happened on one operation, in time order?", Choices: []string{"Operation records, the Timeline tab", "Settings", "The Check In card"}, Correct: 0,
					Explanation: "The Timeline tab lists incidents, checks, attendance and activity together, in order."},
				{Text: "What do the download buttons on a record do?", Choices: []string{"Save a PDF or spreadsheet copy; the record is unchanged", "Delete the record", "Send it to everyone"}, Correct: 0,
					Explanation: "They only save a copy to your device. Nothing in the record changes."},
			},
		},
		Lesson{
			ID: "admin-analytics-studio", Title: "Build a chart in the Analytics Studio", Category: catRecentAdmin,
			Summary: "Choose what to measure, the period and how to split it, add an estimate, and read the overview.",
			Minutes: 5, Audience: admin,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "insights",
					Text: "Open “Analytics Studio” (it is called Insights on the phone). It draws charts from your real records, with plain sums, averages and trends. No AI."},
				{ID: "measure", Kind: KindLook, Target: "ins.measure", Screen: "insights",
					Text: "“What to measure” lists what you can chart: check-ins, hours worked, incidents, routine checks, equipment movements and more. A line under it says what it counts."},
				{ID: "period", Kind: KindLook, Target: "ins.period", Screen: "insights",
					Text: "“Period” chooses how far back to look: the last 7, 30 or 90 days, this month, last month, or custom dates."},
				{ID: "split", Kind: KindLook, Target: "ins.split", Screen: "insights",
					Text: "“Split by” breaks one total into parts, such as by operation, severity or team, depending on the measure. “Nothing” gives one total."},
				{ID: "forecast", Kind: KindLook, Target: "ins.forecast", Screen: "insights",
					Text: "“Predict the next days” adds an estimate with a likely range. It is not a promise, and some measures cannot be predicted. “Compare with the previous period” puts two periods side by side."},
				{ID: "overview", Kind: KindLook, Target: "ins.overview", Screen: "insights",
					Text: "Under the builder, “Overview” always shows the main charts for the period. On the website tap “Show chart” to draw yours. On the phone it draws as you choose."},
			},
			Quiz: []Question{
				{Text: "What does “Predict the next days” give you?", Choices: []string{"An estimate with a likely range", "A promise of what will happen", "A list of people"}, Correct: 0,
					Explanation: "It is an estimate with a range, built from past records. It is not a promise."},
				{Text: "What does “Split by” do?", Choices: []string{"Breaks one total into parts, like by operation", "Deletes old records", "Sends the chart to someone"}, Correct: 0,
					Explanation: "It shows the same measure divided into parts, for example by operation or severity."},
			},
		},
		Lesson{
			ID: "admin-permanent-roles", Title: "Give someone a permanent role", Category: catRecentAdmin,
			Summary: "Give Admin, M&E, Inventory, Secretariat, Finance or a Transport role, and know the two-holder limit on Finance.",
			Minutes: 5, Audience: admin,
			Steps: []Step{
				{ID: "open", Kind: KindScreen, Screen: "admin-roles",
					Text: "Open “Role Assignment”. It lists every user with the roles they have."},
				{ID: "user", Kind: KindTap, Target: "role.user_row", Screen: "admin-roles",
					Text: "Tap a person. A box “Manage Roles for …” opens with a tick for each role.", Hint: "Tap the first name on the list."},
				{ID: "list", Kind: KindLook, Target: "role.list", Screen: "admin-roles",
					Text: "You can give Admin, Monitoring and Evaluation, Finance (the Steward), Secretariat (the Secretary), Inventory (the Guardian) and the four Transport roles. Every other role comes from an operation's roster."},
				{ID: "limit", Kind: KindLook, Screen: "admin-roles",
					Text: "Finance can be held by at most two people, so a third is refused. Giving the Admin role gives full system access, so you are asked to confirm it."},
				{ID: "save", Kind: KindUnderstand, Target: "role.save", Screen: "admin-roles",
					Text: "“Save” gives or takes away the roles ticked. The person finds the new role in their Switch Role list. Do not tap it now."},
				{ID: "private", Kind: KindLook, Screen: "admin-roles",
					Text: "You see only that the role was given. The Steward's money records stay with the Steward: the Admin never sees them."},
			},
			Quiz: []Question{
				{Text: "How many people can hold the Finance role?", Choices: []string{"At most two", "As many as you like", "Only the Admin"}, Correct: 0,
					Explanation: "Finance has at most two holders. A third is refused."},
				{Text: "After you give someone Finance, what do you see of the money?", Choices: []string{"Nothing. You only see that the role was given", "All their payments", "Their balances"}, Correct: 0,
					Explanation: "The Admin never sees the Steward's money records. You only see that the role was given."},
			},
		},
	)
}
