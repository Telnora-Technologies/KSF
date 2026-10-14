package usecase

// The privacy wall as a phrase rule: money questions from anybody outside the Finance role get the one plain
// refusal (see finance_wall.go). It sits right after the Finance rules and before every other area's rules, so a
// sentence such as "how much money do we have" is never taken for something else, and "how much stock of vests"
// (the Guardian's business) is never taken for money.

func init() {
	addPhraseRules(
		rule(`.`, "fin-refused").needs(func(c *phraseCtx) bool {
			if !phraseNotHolder(c) || !looksFinancial(c.raw, false) {
				return false
			}
			if looksFinancial(c.raw, true) {
				return true // money whether or not a store item is named
			}
			return !c.HasItem() // only the "how much ..." kind needs the store-item check
		}),
	)
}
