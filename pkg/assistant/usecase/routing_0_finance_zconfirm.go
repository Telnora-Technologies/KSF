package usecase

// Phrase-routing rules for "payee confirms by link" (Finance holders only; for anybody else nothing starts and the
// wall answers money talk). The rules are placed in front of the document rules (this file is named so that its init
// runs after theirs), so
// "make a confirm link for the advance slip for kemi" is not taken for a new slip. This file only names flow ids.

import "strings"

const (
	confirmWords = `(?:confirm\w*|acknowledg\w*|respond\w*|repl(?:y|ied)|answer\w*)`
	confirmNoise = `\b(meeting|meetings|attend\w*|appointment\w*|invit\w+|letter|letters|shift|shifts|roster|operation|operations|duty|check in|checked in|routine|training|booking|reservation)\b`
)

func init() {
	confirmRules := []phraseRule{
		// a link: only a pointer to the Documents screen (the link is never shown in chat)
		rule(`\b(make|create|get|generate|give|send|need|want|prepare|produce|issue|share|resend)\b.*\bconfirm\w*\b.*\blinks?\b|\bconfirm\w* links?\b|\blinks? (for|to) (confirm\w*|confirmation)\b|\blinks? (so|for|to) \w+( \w+)? (can|to|could) confirm\b|\bsend \w+( \w+)? a link\b`, "fin-confirm-make").
			veto(finHowTo + `|^(did|has|have|had|does|do|is|was)\b|` + confirmNoise).needs(phraseHolder),

		// which ones are not confirmed
		rule(`\b(which|what|list|show|any|who|how many|are there)\b.*\b(vouchers?|slips?|payments?|payees?|advances?|people|payments)\b.*\b(not|never|yet|still|waiting|pending|without|outstanding|unconfirmed)\b.*\b`+confirmWords+`\b|\bunconfirmed\b|\b(who|which|any)\b.*\b(has not|have not|hasn t|haven t|not yet|yet to|still to|never)\b.*\b`+confirmWords+`\b|\bconfirmations? (pending|waiting|outstanding|missing)\b|\bwaiting (for|on) (a )?confirmation|\b(vouchers?|slips?|payments?) (not|yet to be|waiting to be|still to be) confirmed\b|\bnot confirmed\b`, "fin-confirm-list").
			veto(finHowTo + `|` + confirmNoise).needs(phraseHolder),

		// did somebody confirm
		rule(`^(did|has|have|had|does|do|is|was)\b.*\b`+confirmWords+`\b|\b(did|has|have)\b .{1,40}\b`+confirmWords+`\b|\bconfirmation (from|of|by) \w+`, "fin-confirm-who").
			veto(finHowTo + `|` + confirmNoise + `|\b(bank|balance|attendance|payment of|receipt of|have we)\b`).needs(phraseHolder),
	}
	idx := len(phraseRules)
	for i, r := range phraseRules {
		if len(r.flows) > 0 && strings.HasPrefix(r.flows[0], "fin-doc") {
			idx = i
			break
		}
	}
	merged := make([]phraseRule, 0, len(phraseRules)+len(confirmRules))
	merged = append(merged, phraseRules[:idx]...)
	merged = append(merged, confirmRules...)
	merged = append(merged, phraseRules[idx:]...)
	phraseRules = merged
}
