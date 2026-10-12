package usecase

// Guides for the Secretary (Secretariat), for the Admin who approves the Secretary's letters, and for everyone
// who is given actions, invited to meetings or sent notices. Written in the real words of the real screens, and
// of the Assistant's sentences. The Secretary answers to the Admin, never to a Gideon.

import "github.com/ksf-service/pkg/guide/model"

const catSecretariat = "Secretariat"

var forSecretariat = []string{model.AudienceSecretariat, model.AudienceAdmin}

func init() {
	catalog = append(catalog, secretariatGuides...)
}

var secretariatGuides = []guideTopic{
	{Topic: model.Topic{
		ID: "sec-minutes", Title: "How do I write the minutes of a meeting?", Category: catSecretariat, Audience: forSecretariat,
		Keywords: []string{"minutes", "write minutes", "meeting minutes", "record the meeting", "decisions", "file the minutes", "notes of the meeting"},
		Intro:    "Type what happened in plain lines. The system makes the numbered minutes, files the decisions and gives out the actions.",
		Steps: []string{
			"Open “Minutes” (or tell the Assistant: “write the minutes”).",
			"Choose the meeting, or type a title.",
			"Type one line for each thing: “present: Mia, Tom”, “discussed: the venue”, “decided: use the Lekki gate”, “action: Mia - confirm radios - Friday”.",
			"Tap Preview to see the finished minutes and any name it could not match, then tap “File the minutes”.",
		},
		Tip:   "Everyone given an action is told at once. Names with a small typo are still matched. A name with no account is written in the minutes as a guest.",
		Route: "/(app)/secMinutes", RouteLabel: "Open Minutes",
	}},
	{Topic: model.Topic{
		ID: "sec-actions", Title: "How do actions chase themselves?", Category: catSecretariat, Audience: forSecretariat,
		Keywords: []string{"action", "actions", "overdue", "chase", "who is doing", "open actions", "deadline", "remind"},
		Steps: []string{
			"Every action has an owner and a date. Open “Actions” to see what is still open, in red when late.",
			"The owner is reminded the day before and on the day. If it is late they are chased every day.",
			"After two days overdue the Admin is told. Nobody else is told: the Secretary answers to the Admin.",
			"You can change the owner or the date, or withdraw an action with a reason. Nothing is ever erased.",
		},
		Tip:   "Ask the Assistant: “what is still open” or “what is overdue”.",
		Route: "/(app)/secActions", RouteLabel: "Open Actions",
	}},
	{Topic: model.Topic{
		ID: "sec-letter", Title: "How do I write and send a letter?", Category: catSecretariat, Audience: forSecretariat,
		Keywords: []string{"letter", "memo", "write a letter", "draft", "approval", "template", "reference number", "seal"},
		Steps: []string{
			"Open “Letters” and tap New. Pick a kind (invitation, reminder, venue change, commendation, operation order...).",
			"If it is about an operation, choose the operation: the name, venue, dates and Gideon are filled in for you.",
			"Fill any blank shown in square brackets, then tap “Send for approval”.",
			"The Admin approves it. Only then is it numbered (for example KSF/OUT/2026/0042), sealed and entered in the correspondence register.",
		},
		Tip:   "If the Admin sends it back, you see the note on the draft. A circular can go out straight away.",
		Route: "/(app)/secLetters", RouteLabel: "Open Letters",
	}},
	{Topic: model.Topic{
		ID: "sec-approve", Title: "How do I approve the Secretary's letters?", Category: catSecretariat, Audience: []string{model.AudienceAdmin},
		Keywords: []string{"approve letter", "letters waiting", "approve", "send back a letter", "sign the letter"},
		Steps: []string{
			"Your Assistant tells you when letters wait for you. You can also open “Letters” and look under “Waiting for your approval”.",
			"Read the letter, then tap Approve (it is numbered and sent) or “Send back” and write what should change.",
			"Or tell the Assistant: “approve the letter”.",
		},
		Tip:   "Only the Admin can approve. A Gideon has no part in the Secretary's paperwork.",
		Route: "/(app)/secLetters", RouteLabel: "Open Letters",
	}},
	{Topic: model.Topic{
		ID: "sec-notice", Title: "How do I send a notice and see who read it?", Category: catSecretariat, Audience: forSecretariat,
		Keywords: []string{"notice", "circular", "announce", "read receipts", "who read", "not read", "remind"},
		Steps: []string{
			"Open “Notices”, tap New, write the title and the notice, and choose who it is for: everyone, or the people on one operation.",
			"After it is sent, open it to see “read by X of Y” and the names of the ones who have not read it.",
			"Tap “Remind the ones who have not read” to remind only those people.",
		},
		Route: "/(app)/secNotices", RouteLabel: "Open Notices",
	}},
	{Topic: model.Topic{
		ID: "sec-meeting", Title: "How do I plan a meeting?", Category: catSecretariat, Audience: forSecretariat,
		Keywords: []string{"meeting", "plan a meeting", "schedule", "invite", "invitation", "clash", "agenda"},
		Steps: []string{
			"Open “Meetings” and tap Plan a meeting. Give the title, the day and time, the venue and who should come.",
			"Before it is saved the system checks everyone against running operations and other meetings. If someone clashes you are told who and why, and the nearest free time is suggested.",
			"Everyone invited taps Coming or Cannot come (with a reason). You see who is in.",
			"When it is over, tap “Mark as held”, tick who was there, then write the minutes. A weekly or monthly meeting plans the next one by itself, with the open items already on its agenda.",
		},
		Route: "/(app)/secMeetings", RouteLabel: "Open Meetings",
	}},
	{Topic: model.Topic{
		ID: "sec-brief", Title: "How do I get ready for a meeting?", Category: catSecretariat, Audience: forSecretariat,
		Keywords: []string{"prepare", "brief", "meeting brief", "get ready", "before the meeting", "last time", "who has not replied", "who is behind"},
		Intro:    "The system reads the records and tells you what to deal with before the meeting starts.",
		Steps: []string{
			"Open “Meetings”, tap the meeting, then tap “Prepare me for this meeting”. Or tell the Assistant: “prepare me for tomorrow’s meeting”.",
			"You see what was decided last time and what is still open from it, who is coming, who cannot, who has not answered, anyone who now clashes, the actions the invitees still owe, and related letters.",
			"The “To prepare” list at the end says what to deal with first. Tap “Remind the ones who have not answered” to remind only those people.",
			"You can also ask: “what did we decide last time”, “who hasn’t completed their work” or “remind those who haven’t replied”.",
		},
		Route: "/(app)/secMeetings", RouteLabel: "Open Meetings",
	}},
	{Topic: model.Topic{
		ID: "sec-priorities", Title: "How do I know what matters most today?", Category: catSecretariat, Audience: forSecretariat,
		Keywords: []string{"priorities", "what matters most", "urgent", "first", "where do i start", "ranked", "patterns", "keeps slipping", "repeated delays"},
		Steps: []string{
			"Open the Secretariat home screen: “What matters most” lists the things to deal with, most important first, and says why each one ranks where it does.",
			"Or tell the Assistant: “what matters most today” or “what should I do first”. Tap a button under the answer to deal with that item.",
			"“What keeps slipping” shows repeated delays: a person who keeps missing deadlines, a date that keeps moving, an item carried from agenda to agenda, someone who never answers invitations.",
			"Every Monday morning the Admin and the Secretary also get a short look-back as a notice.",
		},
		Tip: "The ranking uses fixed rules (how late, how many people it holds up, how soon a meeting starts), so it can always explain itself.",
	}},
	{Topic: model.Topic{
		ID: "sec-matter", Title: "How do I see everything about one subject?", Category: catSecretariat, Audience: forSecretariat,
		Keywords: []string{"matter", "history", "everything about", "trace", "thread", "timeline", "background", "full story"},
		Steps: []string{
			"A matter gathers every meeting, decision, action, letter and notice about one subject. Tell the Assistant: “open a matter called Lekki gate arrangements”.",
			"Records already in the system that match its name are gathered at once. New ones join it by themselves when their words match.",
			"Then ask: “what is the history of the Lekki gate” and you see it all in date order, with what is still open.",
			"When the subject is finished, close the matter. It stays in the record.",
		},
	}},
	{Topic: model.Topic{
		ID: "sec-blocked", Title: "What if one action cannot start until another is done?", Category: catSecretariat, Audience: forSecretariat,
		Keywords: []string{"blocked", "depends on", "waiting for", "cannot start until", "dependency", "prerequisite", "holding up"},
		Steps: []string{
			"Tell the Assistant: “the cable job is blocked by the radios”, then choose the two actions.",
			"While the first waits, its owner is not chased. The owner of the one holding it up is told that someone is waiting.",
			"When that one is finished, the waiting owner is told they can start.",
			"If it stays late for two days, the Admin is told which action is holding things up.",
			"When you ask “which tasks are open”, blocked ones say what they wait for and what to do next.",
		},
	}},
	{Topic: model.Topic{
		ID: "sec-attendance", Title: "How do I take attendance?", Category: catSecretariat, Audience: forSecretariat,
		Keywords: []string{"attendance", "roll call", "take attendance", "register", "who came", "who attended", "present", "absent", "late", "excused"},
		Intro:    "You can take attendance for an operation, for a meeting, or for any other gathering. A meeting is not an operation, so its attendance is kept apart.",
		Steps: []string{
			"Open “Attendance”. “People” is the list of everyone with an account. “Operations” shows, for every operation, who is on the roster and who has checked in on their phone.",
			"Tap “Roll calls”, then “Start a roll call”. Choose an operation, a meeting, or another gathering such as a service or training.",
			"An operation roll call starts from the roster, with everyone who checked in already marked present. A meeting roll call starts from the people invited. Tap Present, Late, Absent or Excused for each person. “Mark everyone present” saves time, then fix the exceptions.",
			"Add anyone who came without being listed, or a guest by name. When you are done, tap “Close the roll call”. Anyone not marked is recorded as absent.",
			"You can also tell the Assistant: “take attendance for Rising Sun”, “mark Mia and Tom present”, “close the roll call” or “who attended Rising Sun”.",
		},
		Tip:   "Your roll call never changes the operation's own check-in records. If a closed roll call needs a correction, reopen it with a reason: nothing is deleted.",
		Route: "/(app)/secAttendance", RouteLabel: "Open Attendance",
	}},
	{Topic: model.Topic{
		ID: "sec-register", Title: "How do I log a letter we received?", Category: catSecretariat, Audience: forSecretariat,
		Keywords: []string{"register", "incoming letter", "received a letter", "correspondence", "log letter", "reply", "waiting for a reply"},
		Steps: []string{
			"Open “Register” and tap “Log a letter”. Give who it is from, what it is about, the date on it, and who should deal with it.",
			"It gets the next incoming number (KSF/IN/...). Pass it to a person and they are told.",
			"Set a reply date. If it passes with no answer you are told, and so is the person it is with.",
			"Change its status to answered or closed when it is dealt with.",
		},
		Route: "/(app)/secRegister", RouteLabel: "Open Register",
	}},
	{Topic: model.Topic{
		ID: "sec-find", Title: "How do I find something in the records?", Category: catSecretariat, Audience: []string{model.AudienceEveryone},
		Keywords: []string{"find", "search", "what did we decide", "records", "look up", "decision", "minutes"},
		Steps: []string{
			"Use the search box on the Secretariat home screen, or tell the Assistant: “what did we decide about the Lekki gate”.",
			"Type a few everyday words. Small typing mistakes are forgiven.",
			"You only see what you are allowed to open: the Secretary sees all, everyone else sees their own actions, the notices sent to them, the minutes of meetings they were in, and the library.",
		},
	}},
	{Topic: model.Topic{
		ID: "sec-opfile", Title: "How do I get the file of an operation?", Category: catSecretariat, Audience: forSecretariat,
		Keywords: []string{"operation file", "operation report", "pack", "file of the operation", "print the operation"},
		Steps: []string{
			"Open “Operation File” and choose the operation (it can be running or finished).",
			"The system gathers what it already knows: dates and venue, the people, who checked in, incidents and how they closed, routine checks, equipment still out, and the letters tied to it.",
			"Print it on the website, or share it from the phone.",
		},
		Route: "/(app)/secOperationFile", RouteLabel: "Open Operation File",
	}},
	{Topic: model.Topic{
		ID: "sec-library", Title: "Where are the force's standing documents?", Category: catSecretariat, Audience: []string{model.AudienceEveryone},
		Keywords: []string{"library", "constitution", "policy", "standing orders", "rules", "document"},
		Steps: []string{
			"Open the Library from the “For you” card on your home screen.",
			"Anyone can read it. Only the Secretary and the Admin add or revise a document.",
			"When a document is revised the old version stays in the history.",
		},
		Route: "/(app)/secLibrary", RouteLabel: "Open the Library",
	}},
	{Topic: model.Topic{
		ID: "sec-my-actions", Title: "I was given an action. What do I do?", Category: catEveryone, Audience: []string{model.AudienceEveryone},
		Keywords: []string{"action", "my action", "task", "i was given", "overdue", "done", "finish an action"},
		Steps: []string{
			"Open the “For you” card on your home screen: your actions are listed, late ones first.",
			"When you have done it, tap Done (you can add a short note). The Secretary is told.",
			"Or tell the Assistant: “I have finished an action”.",
		},
		Tip:   "If something is stopping you, tell the Secretary before the date, because after two days late the Admin is told.",
		Route: "/(app)/secMyWork", RouteLabel: "Open For you",
	}},
	{Topic: model.Topic{
		ID: "sec-my-invitation", Title: "I was invited to a meeting. How do I answer?", Category: catEveryone, Audience: []string{model.AudienceEveryone},
		Keywords: []string{"meeting", "invitation", "invited", "coming", "cannot come", "reply", "apology"},
		Steps: []string{
			"Open the “For you” card on your home screen and look under Meetings.",
			"Tap “Coming”, or “Cannot come” and give a short reason.",
			"You are reminded about an hour before it starts.",
		},
		Route: "/(app)/secMyWork", RouteLabel: "Open For you",
	}},
	{Topic: model.Topic{
		ID: "sec-my-notices", Title: "Where do I read a notice sent to me?", Category: catEveryone, Audience: []string{model.AudienceEveryone},
		Keywords: []string{"notice", "circular", "announcement", "read a notice", "unread"},
		Steps: []string{
			"Open the “For you” card on your home screen: unread notices are shown first.",
			"Open one to read it. That tells the Secretary you have read it.",
		},
		Route: "/(app)/secMyWork", RouteLabel: "Open For you",
	}},
}
