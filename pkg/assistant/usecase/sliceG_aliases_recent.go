package usecase

// Plain words people use for the lessons on recently built features (see tutorAliases in sliceG_tutor.go): the Guardian's
// Hand-out desk and item rename, the Request equipment card, Letters for me, the chat ticks, answering a routine check,
// the Secretary's meeting change / announce / roll-call take-off / matters / letter addressing, and the Admin's Operation
// records, Analytics Studio and permanent roles. Every phrase is longer than one word unless no other lesson owns that word.
// Who may take which lesson is decided by the lesson's audience (pkg/tutor/model/catalog_recent.go), not here: a sentence from
// the wrong role is answered with "that lesson is not one of yours" and nothing is started.

import (
	tutorUC "github.com/ksf-service/pkg/tutor/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
)

// tutorLessonVariants: when the lesson a sentence names is not one of the person's, the same topic may have a sibling lesson
// written for them. "ask for equipment" is the Assistant lesson for team leads and Gideon (ask-equipment); a field officer
// asks with the Request equipment card on Home instead (ask-equipment-form).
var tutorLessonVariants = map[string][]string{
	"ask-equipment": {"ask-equipment-form"},
}

// tutorVariantFor returns the lesson to start for this person: the one named when it is theirs, otherwise its sibling that is.
func tutorVariantFor(actor userModel.Users, id string) string {
	alts := tutorLessonVariants[id]
	if len(alts) == 0 {
		return id
	}
	ls, err := tutorUC.ListLessons(actor)
	if err != nil {
		return id
	}
	for _, l := range ls {
		if l.ID == id {
			return id
		}
	}
	for _, a := range alts {
		for _, l := range ls {
			if l.ID == a {
				return a
			}
		}
	}
	return id
}

// recentLessonIDs are the lessons this file adds aliases for.
var recentLessonIDs = []string{"inv-handout-desk", "inv-return-or-lost", "inv-rename", "ask-equipment-form", "letters-for-me", "chat-seen",
	"routine-answer", "sec-change-meeting", "sec-announce", "sec-rollcall-take-off", "sec-matters", "sec-letters-to-people",
	"admin-operation-records", "admin-analytics-studio", "admin-permanent-roles"}

func init() {
	tutorAliases["inv-handout-desk"] = []string{"hand out desk", "the hand out desk", "handout desk", "hand out several things", "hand out many things",
		"hand out several items", "hand out a few things", "hand things out to a person", "hand out equipment to a person", "how to hand out equipment",
		"hand out from a person", "collected in person", "collect in person", "they collected it in person", "hand out to a person",
		"hand out desk lesson", "hnad out desk", "hand out dsk"}
	tutorAliases["inv-return-or-lost"] = []string{"mark returned", "mark a thing returned", "mark something returned", "mark as returned", "mark things returned",
		"mark it lost", "mark lost", "lost equipment", "record lost equipment", "equipment is lost", "lost item", "mark an item lost", "mark returned or lost",
		"something is lost", "item is lost", "mark retuned", "mark a thing retuned", "mark it lots"}
	tutorAliases["inv-rename"] = []string{"rename an item", "rename item", "rename items", "rename a thing", "change an item name", "change the name of an item",
		"fix an item name", "renaming an item", "rename stock", "renam an item", "rename an itme", "reneme an item"}
	tutorAliases["ask-equipment-form"] = []string{"request equipment card", "request equipment", "the request equipment card", "ask for equipment on the home card",
		"my requests card", "ask the guardian for equipment", "ask guardian for equipment", "how to request equipment", "request for equipment",
		"requesting equipment", "ask for equipment with the card", "request equipmnt", "requst equipment", "ask for equipment on home"}
	tutorAliases["letters-for-me"] = []string{"letters for me", "letter for me", "the letters sent to me", "letters sent to me", "read my letters", "my letters",
		"letters i received", "letters sent to you", "read the letters sent to you", "letters from the secretary", "letter from the secretary",
		"read a letter", "leters for me", "letter fro me", "read my leters"}
	tutorAliases["chat-seen"] = []string{"who has seen my message", "who has seen it", "who saw my message", "seen ticks", "the ticks", "ticks in chat", "chat ticks",
		"blue ticks", "two ticks", "grey ticks", "gray ticks", "seen by", "see who has seen", "message ticks", "read receipts", "has my message been seen",
		"see who has seen my message", "who has seen my mesage", "bleu ticks", "chat tiks"}
	tutorAliases["routine-answer"] = []string{"answer a routine check", "answer routine check", "answer a request for a routine check", "answer a routine check request",
		"answer the request", "reply to a routine check", "respond to a routine check", "someone asked me for a routine check", "routine check that was asked of me",
		"answer a routine chek", "anser a routine check", "answer a routin check"}
	tutorAliases["sec-change-meeting"] = []string{"change a meeting", "change the meeting", "change a planned meeting", "change my meeting", "edit a meeting",
		"edit the meeting", "move a meeting", "move the meeting", "reschedule a meeting", "reschedule the meeting", "postpone a meeting", "change meeting time",
		"change a meeting time", "change the time of a meeting", "take someone off a meeting", "chnage a meeting", "change a meting", "edit meeting", "resheduling a meeting"}
	tutorAliases["sec-announce"] = []string{"announce to everyone", "announce to all", "announcement", "announcements", "send an announcement", "make an announcement",
		"message everyone", "message to everyone", "notice or announcement", "notice vs broadcast", "notice or broadcast", "broadcast to everyone",
		"announce to evryone", "anounce to everyone", "send an anouncement", "make an anouncement"}
	tutorAliases["sec-rollcall-take-off"] = []string{"take someone off a roll call", "take off a roll call", "take someone off the list", "take a name off the list",
		"take off the list", "taking someone off the list", "taking someone off a roll call", "remove from a roll call", "remove someone from a roll call", "remove a name from the roll call", "remove someone from the list",
		"withdraw from a roll call", "taken off the list", "tak someone off a roll call", "take someone of a roll call", "take sombody off a roll call"}
	tutorAliases["sec-matters"] = []string{"matters", "open a matter", "open a new matter", "the matters screen", "matters and what blocks what", "what blocks what",
		"what is waiting for what", "follow a subject", "follow one subject", "dependencies", "what blocks", "matters screen", "mattres", "open a mater"}
	tutorAliases["sec-letters-to-people"] = []string{"address a letter", "addressing a letter", "address letters", "send a letter to people", "send letters to people",
		"deliver a letter", "deliver letters", "deliver to people in ksf", "letters you send to people", "send a letter to someone", "send a letter to a person",
		"who a letter goes to", "who receives a letter", "send a letter to people in ksf", "adress a letter", "deliver a leter"}
	tutorAliases["admin-operation-records"] = []string{"operation records", "operation record", "browse an operation", "browse operation", "browse everything on an operation",
		"browse one operation", "browse everything on one operation", "see everything on an operation", "everything that happened on an operation",
		"gps trails", "gps trail", "export an operation", "download an operation record", "full record of an operation", "operation reocrds", "browse an operaton"}
	tutorAliases["admin-analytics-studio"] = []string{"analytics studio", "the analytics studio", "build a chart", "build a graph", "make a chart", "chart builder",
		"insights", "the insights page", "insights screen", "predict the next days", "charts and forecasts", "draw a chart", "analytic studio", "analytics studo",
		"build a chrt"}
	tutorAliases["admin-permanent-roles"] = []string{"give someone a role", "give a role", "give a permanent role", "permanent role", "permanent roles", "role assignment",
		"assign a role", "assign roles", "make someone an admin", "make someone admin", "making someone an admin", "making someone admin", "give someone admin", "give someone the finance role",
		"give someone the secretary role", "give someone the inventory role", "grant a role", "grant roles", "two holders", "who can hold finance",
		"give someone a pemanent role", "role asignment"}

	// "teach me how to change a meeting" is a request for a lesson. The older lesson rules step aside whenever a sentence has a word
	// like meeting, letter, request or roll call in it; for these lessons the topic IS one of those words, so these rules say so, and
	// sit in front of the older rules (the same way sliceG_aliases_office.go does it for the first office lessons). They only fire when
	// the sentence asks to be taught or shown how (or to start a lesson) AND names one of these lessons.
	recent := map[string]bool{}
	for _, id := range recentLessonIDs {
		recent[id] = true
	}
	named := func(c *phraseCtx) bool { return recent[tutorLessonIn(c.norm)] }
	mine := []phraseRule{
		rule(tutorTeachLead+`(?:teach me|teach us|show me how to|walk me through|take me through|train me|help me learn|i want to learn|i need to learn|i wanna learn|lesson on|lesson about|tutorial on|tutorial for|tutorial about)\b`, "tutor-start").
			veto(`\b(?:who|how many|how much)\b`).needs(named),
		rule(`\b(?:start|begin|open|do|take|launch|run|play)\b.*\b(?:lesson|tutorial|training)\b`, "tutor-start").
			veto(`\b(?:who|how many|how much)\b`).needs(named),
	}
	phraseRules = append(mine, phraseRules...)
}
