package usecase

// Phrase-routing rules for "send me a test of the morning summary". This file sorts before routing_admin.go and after
// routing_0_checks.go. The rules are narrow: they need a word that asks for a SEND or a TEST together with the morning
// summary, so "how is today looking" (adm-morning) and "turn off the morning notification" (adm-digest-set) route as before.

func init() {
	addPhraseRules(
		rule(`\b(send|give|show|fire|ping|text|message)\b.*\b(me|my)\b.*\b(morning|daily|days)\b.*\b(summary|summaries|briefing|digest|notification|notifications|message)\b.*\b(now|right now|today|immediately|straight away)\b`, "adm-digest-test").
			veto(`\b(turn|switch|stop|disable|enable|cancel|mute|pause|silence|change|set)\b|\b(at|by|around)\s+\d|` + askLead),
		rule(`\b(send|give|fire|ping)\b.*\b(me|my)\b.*\b(test|trial|sample)\b.*\b(morning|daily|days)?\s*(summary|summaries|briefing|digest|notification|notifications|message)\b`, "adm-digest-test").
			veto(`\b(turn|switch|stop|disable|enable|cancel|mute|pause|silence|change|set)\b|` + askLead),
		rule(`\b(test|try|trial|preview)\b.*\b(the |my )?(morning|daily|days)\b.*\b(summary|summaries|briefing|digest|notification|notifications|message)\b`, "adm-digest-test").
			veto(`\b(turn|switch|stop|disable|enable|cancel|mute|pause|silence|change|set)\b|\b(at|by|around)\s+\d|` + askLead),
		rule(`\b(test|trial|sample)\b.*\b(summary|summaries)\b.*\b(now|please)?$`, "adm-digest-test").
			veto(`\b(turn|switch|stop|disable|enable|cancel|mute|pause|silence|change|set)\b|\b(incidents?|meetings?|attendance|letters?|rosters?|stock|inventory)\b|` + askLead),
	)
}
