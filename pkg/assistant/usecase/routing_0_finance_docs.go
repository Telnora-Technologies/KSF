package usecase

// Phrase-routing rules for the official documents (receipt, payment voucher, advance slip). Holders only: for
// anybody else nothing starts (the wall in finance_wall.go answers them).
//
// These rules must be tried BEFORE the general Finance rules, or "give me the receipt for pastor john 50k" would be
// taken for a payment and "advance slip for kemi" for a new advance. This file's init runs after routing_0_finance.go
// (file names sort that way), so the rules are placed in front of the first Finance rule instead of appended.

import "strings"

const (
	docNoun   = `(?:payment vouchers?|advance slips?|receipts?|vouchers?|slips?)`
	docNumber = `(?:(?:ksf|pv) 20\d\d \d{1,5}|as 20\d\d \d{1,5})`
	// words that mean this is about the photo of a receipt or about something late, not about the paper itself
	docNotPaper = `\b(missing|chase|chasing|outstanding|overdue|late|photo|photos|picture|pictures|upload|attach|attached|owe|owed|pending|brought|bring)\b`
	docMutating = `\b(reverse|reversal|void|undo|revert|cancel|delete|remove)\b`
)

func init() {
	docRules := []phraseRule{
		// how many copies of ... have been issued
		rule(`\bhow many (copies|times|prints|printings|duplicates|originals)\b.*(\b`+docNoun+`\b|\b`+docNumber+`\b)|\b(copies|duplicates|printings) of\b.*(\b`+docNoun+`\b|\b`+docNumber+`\b)|\b(copies|times)\b.*\b(issued|printed|given out)\b.*(\b`+docNoun+`\b|\b`+docNumber+`\b)|\b`+docNoun+`\b.*\b(how many (copies|times)|been (issued|printed) (how many|how often))\b`, "fin-doc-copies").
			veto(finHowTo + `|` + docNotPaper + `|` + docMutating).needs(phraseHolder),

		// look at one, without issuing it
		rule(`\b(show|see|view|display|read|find|look up|look at|pull up|check|open)\b( me)?\b.*(\b`+docNoun+`\b|\b`+docNumber+`\b)|\b(what|which)\b.*\b(last|latest|recent)\b.*\b`+docNoun+`\b|\b(what|which)\b.*\b`+docNoun+`\b.*\b(last|latest|recent)\b|\b`+docNoun+`\b.*\b(details|status)\b|\bwhat is\b.*\b`+docNumber+`\b`, "fin-doc-show").
			veto(`\b(print|reprint|re print|issue|reissue|give|download|duplicate|generate|copy|copies|prepare|produce|hand|get me|send me)\b|` + finHowTo + `|` + docNotPaper + `|` + docMutating + `|\b(church|koinonia)\b.*\b(report|statement)\b`).
			needs(phraseHolder),

		// give it out (an ORIGINAL or a DUPLICATE; the summary says which and waits for Yes)
		rule(`\b(print|reprint|re print|issue|reissue|download|generate|prepare|produce|duplicate|another copy of|copy of|second copy of|copies of)\b.*(\b`+docNoun+`\b|\b`+docNumber+`\b)|\b(give|get|send|bring|need|want|make|hand|prepare)( me| us)?( the| a| an| my| our)?( official| new| another| fresh)? `+docNoun+`\b|\b(payment vouchers?|advance slips?)\b|\b(receipts?|vouchers?|slips?) (for|of|to)\b|\b`+docNumber+`\b`, "fin-doc").
			veto(finQuestionStart + `|` + finHowTo + `|` + docNotPaper + `|` + docMutating + `|\b(church|koinonia)\b.*\b(report|statement)\b|\bmy advance\b`).
			needs(phraseHolder),
	}
	idx := len(phraseRules)
	for i, r := range phraseRules {
		if len(r.flows) > 0 && strings.HasPrefix(r.flows[0], "fin-") {
			idx = i
			break
		}
	}
	merged := make([]phraseRule, 0, len(phraseRules)+len(docRules))
	merged = append(merged, phraseRules[:idx]...)
	merged = append(merged, docRules...)
	merged = append(merged, phraseRules[idx:]...)
	phraseRules = merged
}
