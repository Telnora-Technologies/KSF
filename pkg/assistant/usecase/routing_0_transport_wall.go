package usecase

// The transport wall as a phrase rule (see transport_wall.go): transport talk from M&E gets the one plain refusal.
// It sits ahead of the tutor and look-up rules so the sentence is never taken for something else.

func init() {
	addPhraseRules(
		rule(`.`, "me-transport-refused").needs(func(c *phraseCtx) bool {
			return monitoringOnly(c.actor) && transportWallWords.MatchString(c.norm) && !transportWallNot.MatchString(c.norm)
		}),
	)
}
