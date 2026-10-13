package usecase

// How-to questions about the app are for the Guide, not for a look-up: "how do I see my team" must not show the team.
// These rules come before every other routing rule (file names sort in order).

func init() {
	addPhraseRules(
		stopRule(`^how (do|can|could|should|would) i .*\b(see|chat|talk|message|find|contact|reach|view|open)\b.*\bmy team\b`),
	)
}
