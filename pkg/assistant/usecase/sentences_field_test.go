package usecase

// Everyday sentences said by the FIELD roles: an ordinary team member, a team lead, a Gideon, a traffic officer and M&E.
// Plus roles asking for Admin-only or Secretariat/Store-only things (must get a refusal or the Guide, never a flow) and
// how-to questions that belong to the Guide. See sentences_harness_test.go for how the table works.

import "testing"

func TestSentencesField(t *testing.T) {
	rows := []sentenceCase{}
	add := func(r ...sentenceCase) { rows = append(rows, r...) }
	// known misroutes: "role|text" -> {what a person would expect, what is wrong}. Those rows are recorded as todo.
	const (
		wNat   = "Natural wording not recognised: falls to the menu/Guide although the Assistant has the task"
		wOwn   = "Asks for the TEAM's routine status but starts the person's own 'send a routine check' form"
		wAsk   = "Asks the team for a routine check but starts the person's own 'send a routine check' form (or my-team/my-routine)"
		wTeam  = "Contains 'my team' so the my-team look-up wins over the task the sentence asks for"
		wHow   = "A how-to question that starts a look-up instead of going to the Guide"
		wEquip = "'my operation' hits the my-day keywords instead of the operation's equipment"
	)
	miss := map[string][2]string{
		"gideon|ask the guardian for vests":               {"inv-ask-equipment", wNat},
		"gideon|how many have checked in":                 {"team-checkins", wNat},
		"gideon|how many incidents":                       {"my-incidents", wNat + " (incidents-summary is Admin-only, so this falls to the menu)"},
		"gideon|i want everybody to send a routine check": {"ask-team-routine", wAsk},
		"gideon|my people":                                {"my-team", wNat},
		"gideon|routine issues":                           {"my-routine", wNat},
		"gideon|send a message to everyone":               {"message-my-people", wNat},
		"gideon|team leads":                               {"my-team", wNat},
		"gideon|tell my people to gather":                 {"message-my-people", wNat},
		"gideon|what equipment does my operation hold":    {"inv-my-op-holds", wEquip},
		"gideon|what is with my operation":                {"inv-my-op-holds", wEquip},
		"gideon|which equipment is with us":               {"inv-my-op-holds", wNat},
		"gideon|who are the team leads":                   {"my-team", wNat},
		"gideon|who has arrived":                          {"team-checkins", wNat},
		"gideon|who has not sent a routine check":         {"my-routine", wOwn},
		"gideon|who is on ground":                         {"team-checkins", wNat},
		"gideon|who is yet to send a routine check":       {"my-routine", wOwn},
		"gideon|who leads each team":                      {"my-team", wNat},
		"gideon|how do i see my team":                     {"", wHow},
		"lead|abeg ask my people for routine check":       {"ask-team-routine", wAsk},
		"lead|ask them to send routine check":             {"ask-team-routine", wAsk},
		"lead|how do i chat with my team":                 {"", wHow},
		"lead|i want my team to send a routine check":     {"ask-team-routine", wAsk},
		"lead|make my team send routine check":            {"ask-team-routine", wAsk},
		"lead|my team needs radios":                       {"inv-ask-equipment", wTeam},
		"lead|request a routine check from my team":       {"ask-team-routine", wAsk},
		"lead|routine issues today":                       {"my-routine", wNat},
		"lead|send a request to the guardian for torches": {"inv-ask-equipment", wNat},
		"lead|send message to my people":                  {"message-my-people", wNat},
		"lead|what equipment is with my team":             {"inv-my-op-holds", wTeam},
		"lead|what equipment is with us":                  {"inv-my-op-holds", wNat},
		"lead|which equipment is with my team":            {"inv-my-op-holds", wTeam},
		"lead|who has arrived":                            {"team-checkins", wNat},
		"lead|who has not sent a routine check":           {"my-routine", wOwn},
		"lead|who is on ground":                           {"team-checkins", wNat},
		"lead|who is yet to send a routine check":         {"my-routine", wOwn},
		"me|how many incidents":                           {"my-incidents", wNat + " (incidents-summary is Admin-only, so this falls to the menu)"},
		"me|incident summary":                             {"my-incidents", wNat + " (incidents-summary is Admin-only, so this falls to the menu)"},
		"member|abeg mark my task as done":                {"sec-done", "Asks to mark a task done but only lists the tasks (sec-my-actions): 'task' folds to 'actions'"},
		"member|any task for me":                          {"sec-my-actions", wNat},
		"member|ask my team lead":                         {"ask-a-person-in-charge", wTeam},
		"member|message my team lead":                     {"ask-a-person-in-charge", wTeam},
		"member|tell my team lead i will be late":         {"ask-a-person-in-charge", wTeam},
		"member|checkin failed":                           {"why-refused", wNat},
		"member|do i have a meeting":                      {"sec-my-invites", wNat},
		"member|do i have notices":                        {"sec-my-notices", wNat},
		"member|how do i chat with my team":               {"", wHow},
		"member|how long have i worked":                   {"my-hours", wNat},
		"member|i cant come to the meeting":               {"sec-reply", wNat},
		"member|i have completed what they gave me":       {"sec-done", wNat},
		"member|is there a notice i have not read":        {"sec-my-notices", wNat},
		"member|it is not allowing me to check in":        {"why-refused", wNat},
		"member|mi hours":                                 {"my-hours", wNat + " (typo)"},
		"member|my checkins":                              {"my-hours", wNat + " ('checkins' one word is not 'check ins')"},
		"member|post my routine check":                    {"send-routine-check", "Wants to SEND a routine check but gets the read-only 'routine checks today' look-up"},
		"member|show me my check in history":              {"my-hours", wNat},
		"member|show me the incidents":                    {"my-incidents", wNat},
		"member|wetin dem give me to do":                  {"sec-my-actions", wNat + " (Nigerian English)"},
		"member|wetin dem issue me":                       {"inv-my-equipment", wNat + " (Nigerian English)"},
		"member|wetin i suppose do today":                 {"my-day", wNat + " (Nigerian English)"},
		"member|what do i still owe":                      {"sec-my-actions", wNat},
		"member|what has been assigned to me":             {"sec-my-actions", wNat},
		"member|what have i collected from the store":     {"inv-my-equipment", wNat},
		"member|what tasks have been given to me":         {"sec-my-actions", wNat},
		"member|what time did i check in today":           {"my-hours", wNat},
		"member|what time do we close":                    {"my-venue", wNat},
		"member|what was asked of me":                     {"sec-my-actions", wNat},
		"member|what work do i have":                      {"sec-my-actions", wNat},
		"member|where do i report":                        {"my-venue|my-day", wNat + " (the commonest way a new member asks where to go)"},
		"member|where is the operation holding":           {"my-venue", wNat},
		"member|where is the program holding":             {"my-venue", wNat},
		"member|which equipment did they give me":         {"inv-my-equipment", wNat},
		"member|who is my boss":                           {"my-team", wNat},
		"member|who is the commander of my operation":     {"my-team", "'my operation' hits the my-day keywords instead of 'who is my Gideon'"},
		"traffic|abeg which zone get space":               {"zone-status", wNat + " (Nigerian English)"},
		"traffic|is the parking full":                     {"zone-status", wNat},
		"traffic|where can cars park":                     {"zone-status", wNat},
	}
	many := func(role, want string, texts ...string) {
		for _, s := range texts {
			if m, ok := miss[role+"|"+s]; ok {
				add(td(role, s, m[0], m[1]))
				continue
			}
			add(sc(role, s, want))
		}
	}

	// ---------------------------------------------------------------- member: my day / where do I report
	many("member", "my-day", "what is my day", "my day", "what am i supposed to do today", "what do i do today", "wetin i suppose do today",
		"where am i posted", "abeg where am i posted today", "am i checked in", "my status", "what is my duty today",
		"what is my shift today", "whats my duty", "my duty", "what should i do now")
	many("member", "my-venue", "where do i report", "where do i go", "where is the venue", "my venue", "what time does it start", "what time does it end",
		"start time", "end time", "what time do we close", "venue address", "where is the program holding", "where is the operation holding",
		"abeg where is the venue", "what time will we finish", "what time do we start")
	// ---------------------------------------------------------------- member: hours and check-ins
	many("member", "my-hours", "my hours", "my check ins", "my checkins", "how many hours have i worked", "how many hours", "when did i check in",
		"my attendance", "show my attendance", "hours worked", "my record", "what time did i check in today", "how long have i worked",
		"make you show me my hours", "show me my check in history", "mi hours")
	many("member", "why-refused", "why was my check in refused", "why cant i check in", "i cannot check in", "check in not working", "my check in failed",
		"it is not allowing me to check in", "why did it refuse me", "abeg why cant i check in", "check in refused", "wetin make check in refuse me",
		"i am not allowed to check in why", "checkin failed", "why my check in refuse", "cant check in")
	// ---------------------------------------------------------------- member: team lead
	many("member", "my-team", "who is my team lead", "who is my lead", "who is my gideon", "who do i report to", "my team lead", "who is in charge",
		"who is my supervisor", "who is my team", "wetin be my team lead name", "who is the commander of my operation", "my gideon",
		"who is my boss", "who leads my team")
	// ---------------------------------------------------------------- member: incidents
	many("member", "my-incidents", "open incidents", "my incidents", "any incidents", "incidents today", "what incidents are open",
		"show me the incidents", "any incident on ground", "is there any incident", "incident list", "wetin dey happen any incident",
		"are there open incidents", "list incidents")
	// ---------------------------------------------------------------- member: routine check
	many("member", "send-routine-check", "send a routine check", "send routine check", "i want to send a routine check", "all is well", "send my report",
		"report a problem", "i want to report an issue", "abeg make i send routine check", "send a status", "report status",
		"send routine check all is well", "i need to send a routine check", "post my routine check")
	many("member", "my-routine", "routine checks today", "routine status", "who sent routine", "my routine", "routine check today",
		"did i send my routine check", "has anyone asked me for a routine check", "was i asked for a routine check", "what was asked of me routine check")
	// ---------------------------------------------------------------- member: asked of me / actions / notices / invitations
	many("member", "sec-my-actions", "my actions", "what must i do", "my tasks", "what have i been given", "actions for me", "my to do",
		"what tasks have been given to me", "what was asked of me", "what has been assigned to me", "any task for me",
		"what do i still owe", "what work do i have", "wetin dem give me to do", "show me my pending work")
	many("member", "sec-done", "i have finished my action", "i finished", "mark my action done", "i have done my task", "action done", "completed my action",
		"i am done with my action", "i have completed what they gave me", "abeg mark my task as done")
	many("member", "sec-my-notices", "my notices", "any new notice", "do i have notices", "notices for me", "unread notices", "any circular for me",
		"is there a notice i have not read", "have i got any notice", "show my notices")
	many("member", "sec-my-invites", "my meetings", "am i invited to any meeting", "which meetings am i invited to", "any invitation for me", "my invitations",
		"is there a meeting for me", "next meeting", "when is the next meeting", "do i have a meeting")
	many("member", "sec-reply", "i am coming to the meeting", "i cannot come to the meeting", "i wont be there for the meeting", "reply to the meeting",
		"answer the invitation", "i will attend the meeting", "i cant come to the meeting")
	// ---------------------------------------------------------------- member: equipment
	many("member", "inv-my-equipment", "my equipment", "what equipment do i have", "what was issued to me", "what do i hold", "equipment i have",
		"which equipment did they give me", "what did i receive from the store", "what have i collected from the store",
		"confirm my equipment", "wetin dem issue me")
	// ---------------------------------------------------------------- member: asking someone in charge
	many("member", "ask-a-person-in-charge", "ask my team lead", "i have a question", "ask the admin", "message my team lead", "tell my team lead i will be late",
		"i want to ask my lead something", "abeg make i ask the admin", "send a question to the admin")

	// ---------------------------------------------------------------- lead
	many("lead", "ask-team-routine", "ask my team for a routine check", "ask my team", "ask everyone for a routine check", "request routine check",
		"ask the team for an update", "i want my team to send a routine check", "make my team send routine check", "ask for a status update",
		"abeg ask my people for routine check", "ask them to send routine check", "request a routine check from my team")
	many("lead", "message-my-people", "message my team", "send a message to my team", "tell my team", "broadcast to my team", "announce to my team",
		"send a broadcast", "tell everyone", "announce", "i want to message my team", "send message to my people",
		"tell my team to come early", "message everyone on my operation")
	many("lead", "team-checkins", "who has checked in", "who checked in", "who is on duty", "who is here", "team check ins", "who came", "who is in",
		"who has come", "who has arrived", "who don come", "who has not checked in", "show me who checked in today", "who is on ground")
	many("lead", "my-routine", "any routine check issues", "who has not sent a routine check", "who has not sent routine check today",
		"routine issues today", "routine checks today", "who is yet to send a routine check")
	many("lead", "inv-ask-equipment", "ask the guardian for equipment", "we need vests", "i need radios", "request equipment", "ask for equipment",
		"i need vests for my team", "we need 10 vests", "abeg we need radios", "request vests", "need equipment for my team",
		"send a request to the guardian for torches", "my team needs radios")
	many("lead", "inv-my-op-holds", "what does my operation hold", "our equipment", "what equipment do we have", "equipment we hold", "equipment on my operation",
		"what equipment is with my team", "what equipment is with us", "which equipment is with my team")
	many("lead", "my-team", "my team", "who is on my team", "who are my team members")
	many("lead", "my-incidents", "my incidents", "open incidents", "any incident", "incident list")
	many("lead", "my-hours", "my hours")
	many("lead", "my-day", "my day")
	many("lead", "my-venue", "where is the venue")
	many("lead", "inv-my-equipment", "my equipment")
	many("lead", "sec-my-actions", "my actions")
	many("lead", "send-routine-check", "send a routine check")

	// ---------------------------------------------------------------- gideon
	many("gideon", "my-team", "my team", "who is on my team", "who are my team leads", "show me my team", "my people",
		"who are the team leads", "who leads each team", "team leads")
	many("gideon", "team-checkins", "who has checked in", "who checked in today", "who is on duty", "who is here", "check ins by team", "check-ins by team",
		"how many have checked in", "who has not checked in", "who don come", "who is on ground", "who has arrived")
	many("gideon", "ask-team-routine", "ask everyone for a routine check", "ask my team for a routine check", "ask everyone on the operation for a routine check",
		"i want everybody to send a routine check", "request routine check", "ask for a status update")
	many("gideon", "my-routine", "who has not sent a routine check", "who has not sent routine check today", "who is yet to send a routine check",
		"any routine check issues today", "routine issues")
	many("gideon", "inv-my-op-holds", "what equipment does my operation hold", "our equipment", "what equipment do we have", "equipment we hold",
		"what is with my operation", "which equipment is with us")
	many("gideon", "inv-ask-equipment", "ask the guardian for vests", "we need radios", "i need equipment", "request equipment", "we need 20 vests")
	many("gideon", "my-incidents", "any incidents", "open incidents", "incidents today", "how many incidents", "incident list", "is there any incident")
	many("gideon", "message-my-people", "message my team", "send a message to everyone", "tell my people to gather", "broadcast", "announce", "tell everyone",
		"send a broadcast to my operation", "message everyone on my operation")
	many("gideon", "my-venue", "where is the venue", "what time does it end")
	many("gideon", "my-hours", "my hours")
	many("gideon", "my-team", "who is my gideon")

	// ---------------------------------------------------------------- traffic
	many("traffic", "zone-status", "zone status", "parking zones", "parking status", "is the zone full", "how many cars", "parked cars", "which zones have room",
		"how full are the parking zones", "is the parking full", "where can cars park", "abeg which zone get space", "parking zone status",
		"how many cars are parked", "zones status")
	many("traffic", "my-day", "my day", "where am i posted")
	many("traffic", "my-venue", "where is the venue")
	many("traffic", "my-hours", "my hours")
	many("traffic", "my-team", "who is my team lead")
	many("traffic", "send-routine-check", "send a routine check")
	many("traffic", "my-incidents", "open incidents")

	// ---------------------------------------------------------------- M&E
	many("me", "team-checkins", "who has checked in", "who is on duty", "check ins by team", "who is here today", "show check-ins by team")
	many("me", "my-incidents", "open incidents", "any incidents", "incident summary", "how many incidents", "incidents today")
	many("me", "my-routine", "who has not sent routine check", "routine checks today", "routine check issues", "who is yet to send a routine check")
	many("me", "", "which operations are running", "which operations are coming up", "list operations", "what operations are on")
	many("me", "vip-on-site", "vips on site", "vip visits today", "how many vips")
	many("me", "zone-status", "zone status", "parking status")
	many("me", "sec-my-actions", "my actions")
	many("me", "sec-my-notices", "my notices")
	many("me", "sec-my-invites", "my meetings")

	// ---------------------------------------------------------------- refusals: Admin / Secretariat / Store only things
	for _, role := range []string{"member", "lead", "gideon", "traffic", "me"} {
		many(role, "", "reset someone's password", "reset the password of Mia", "create an operation", "create a new operation called Easter",
			"assign a gideon to Harvest Night", "any problems", "any problems?", "show a pie chart of incidents", "write the minutes",
			"write the minutes of the meeting", "issue 10 vests", "issue 10 vests to Mia", "add a user", "add stock of 50 torches",
			"blacklist someone", "add Tom to the blacklist", "end the operation", "plan a meeting", "send a notice to everyone", "take attendance")
	}

	// ---------------------------------------------------------------- how-to questions: the Guide
	for _, role := range []string{"member", "lead"} {
		many(role, "", "how do i check in", "how do i change my password",
			"how do i report an incident", "how can i change my phone number", "how do i update my profile picture",
			"where can i see my payslip", "how do i log out", "how do i use the app", "how do i chat with my team",
			"how do i see my location on the map", "how can i install the app", "how do i add a pin", "how do i set my fingerprint")
	}
	many("traffic", "", "how do i check in", "how do i change my password", "how do i report an incident",
		"how do i log out", "how do i use the app", "how can i update my profile", "how do i see the map", "how do i check in on the app", "how do i start")
	many("gideon", "", "how do i check in", "how do i change my password", "how do i see my team", "how do i create an incident", "how do i log out")
	many("me", "", "how do i check in", "how do i change my password")

	for _, role := range []string{"member", "lead", "traffic"} {
		many(role, "|my-day", "where do i see my shifts")
	}
	for _, role := range []string{"member", "lead"} {
		many(role, "|send-routine-check", "how do i send a routine check")
	}
	// ---------------------------------------------------------------- not understood / chit-chat
	for _, role := range []string{"member", "lead"} {
		many(role, "", "tell me a joke", "hello", "good morning", "thank you", "what is the capital of Nigeria", "weather today", "ok")
	}

	t.Logf("rows: %d", len(rows))
	checkSentences(t, rows)
}
