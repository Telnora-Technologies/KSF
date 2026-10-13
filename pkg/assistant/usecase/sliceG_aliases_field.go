package usecase

// Plain words people use for the field lessons (see tutorAliases in sliceG_tutor.go). A lesson is found by these words or
// by the words of its title. Longer phrases win, so "ask for a routine check" reaches lead-ask-routine while
// "routine check" alone reaches routine-check.
func init() {
	tutorAliases["notifications"] = []string{"notifications", "notification", "the bell", "bell", "my alerts", "inbox", "read my notifications", "what was sent to me"}
	tutorAliases["chat"] = []string{"chat", "chats", "chatting", "talk to someone", "talk to people", "start a chat", "group chat", "direct chat", "send a chat"}
	tutorAliases["routine-check"] = []string{"routine check", "routine checks", "send a routine check", "send routine check", "all ok", "status update", "send an update", "send update", "periodic update"}
	tutorAliases["report-incident"] = []string{"report an incident", "report incident", "reporting an incident", "file a report", "file an incident", "log an incident", "incident form", "incident report", "report what happened", "write up what happened", "write down what happened", "log what happened", "tag an incident", "raise an incident"}
	tutorAliases["my-team"] = []string{"my team", "see my team", "my teammates", "teammates", "my colleagues", "who i work with", "who is my team lead", "who leads me", "my crew"}
	tutorAliases["lead-ask-routine"] = []string{"ask for a routine check", "ask for routine check", "ask people for a routine check", "ask everyone for a routine check", "ask them for a routine check", "ask my team for a routine check", "request a routine check", "ask for a status update", "who answered the routine check"}
	tutorAliases["lead-message-team"] = []string{"message my team", "message the team", "tell my team", "tell my people", "tell everyone", "speak to my people", "notify my people", "inform my people", "announce to my people", "announce to my team"}
	tutorAliases["ask-equipment"] = []string{"ask for equipment", "ask for vests", "ask for radios", "get equipment", "need equipment", "need vests", "need radios", "ask the guardian", "equipment for my team", "equipment for my people", "equipment", "vests", "radios"}
	tutorAliases["who-checked-in"] = []string{"who checked in", "who has checked in", "who has arrived", "who arrived", "who has come", "who turned up", "who is here", "who is on duty", "attendance list", "check who has arrived", "check who has checked in"}
	tutorAliases["gideon-day"] = []string{"gideon", "as gideon", "gideon day", "gideon duties", "being gideon", "my command", "commanding", "run my operation", "run the operation", "my day as gideon"}
	tutorAliases["traffic-zone"] = []string{"parking zone", "parking zones", "parking", "my zone", "zone", "zones", "update the count", "update my count", "car count", "zone full", "mark a zone full", "mark my zone full", "car park"}
	tutorAliases["me-analytics"] = []string{"analytics", "the analytics page", "analytics page", "hotspots", "read the charts", "read the figures", "rising zones", "repeat subjects", "efficiency"}
}
