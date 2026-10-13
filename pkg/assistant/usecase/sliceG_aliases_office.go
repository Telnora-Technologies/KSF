package usecase

// Plain words people use for the Secretary and Guardian (inventory) lessons, so "teach me how to plan a meeting" finds
// the right lesson. A lesson is also found by the words of its title. The words below are kept longer than one word where
// another lesson already owns the single word (for example "attendance" belongs to the check-in lesson).

func init() {
	tutorAliases["sec-meetings"] = []string{"plan a meeting", "plan meeting", "planning a meeting", "plan the meeting", "plan meetings", "schedule a meeting",
		"set up a meeting", "organise a meeting", "organize a meeting", "invite people to a meeting", "meeting invitations", "meeting brief",
		"prepare for a meeting", "meeting", "meetings"}
	tutorAliases["sec-minutes"] = []string{"minutes", "the minutes", "write minutes", "writing the minutes", "meeting minutes", "take minutes",
		"file the minutes", "record the meeting", "minuts", "the minuts"}
	tutorAliases["sec-letters"] = []string{"letter", "letters", "write a letter", "send a letter", "draft a letter", "send a letter for approval",
		"letter approval", "memo", "send a memo", "circular", "leter", "leters", "a leter"}
	tutorAliases["sec-attendance"] = []string{"take attendance", "taking attendance", "mark attendance", "roll call", "roll calls", "rollcall",
		"call the roll", "mark people present", "who attended", "take atendance", "taking atendance", "mark atendance", "roll cal"}
	tutorAliases["sec-find-and-register"] = []string{"register", "the register", "letter book", "the letter book", "correspondence register",
		"log a letter", "log a letter we received", "find records", "search the records", "search the book", "records search",
		"find something in the records", "incoming letters", "serch the records", "search the recods", "serch the book"}
	tutorAliases["inv-issue-and-return"] = []string{"issue equipment", "issue items", "issuing equipment", "give out equipment", "give equipment out",
		"hand out equipment", "give equipment to someone", "take back equipment", "take equipment back", "return equipment", "take it back",
		"issue and return", "issue and take back", "isue equipment", "issue equipmnt", "isue items"}
	tutorAliases["inv-add-stock"] = []string{"add stock", "adding stock", "new stock", "add new stock", "add items", "add to the store",
		"receive stock", "counted or numbered", "stock the store", "ad stock", "add stok"}
	tutorAliases["inv-requests"] = []string{"equipment requests", "equipment request", "requests", "request", "answer requests", "approve a request",
		"approve requests", "approve request", "refuse a request", "aprove a request", "aprove request", "aprove requests"}
	tutorAliases["inv-collect-back"] = []string{"collect back", "collect equipment back", "chase returns", "chase the returns", "equipment back",
		"get equipment back", "after an operation", "what is still out", "still out", "returns", "chase the retuns", "chase retuns", "collect equipmnt back"}

	// "teach me how to plan a meeting" is a request for a lesson. The older lesson rules step aside whenever a sentence has a word
	// like meeting, letter, request or stock in it (so "show me the requests" is not taken for a lesson request); for the office
	// lessons the topic IS one of those words, so these rules say so, and sit in front of the older rules. They only fire when the
	// sentence asks to be taught or shown how (or to start a lesson) AND names one of the office lessons.
	office := map[string]bool{}
	for _, id := range officeLessonIDs {
		office[id] = true
	}
	named := func(c *phraseCtx) bool { return office[tutorLessonIn(c.norm)] }
	mine := []phraseRule{
		rule(tutorTeachLead+`(?:teach me|teach us|show me how to|walk me through|take me through|train me|help me learn|i want to learn|i need to learn|i wanna learn|lesson on|lesson about|tutorial on|tutorial for|tutorial about)\b`, "tutor-start").
			veto(`\b(?:who|how many|how much)\b`).needs(named),
		rule(`\b(?:start|begin|open|do|take|launch|run|play)\b.*\b(?:lesson|tutorial|training)\b`, "tutor-start").
			veto(`\b(?:who|how many|how much)\b`).needs(named),
	}
	phraseRules = append(mine, phraseRules...)
}

// officeLessonIDs are the lessons this file adds aliases for.
var officeLessonIDs = []string{"sec-meetings", "sec-minutes", "sec-letters", "sec-attendance", "sec-find-and-register",
	"inv-issue-and-return", "inv-add-stock", "inv-requests", "inv-collect-back"}
