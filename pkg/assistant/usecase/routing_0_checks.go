package usecase

// Phrase-routing rules for the problem checks, their limits, and the morning summary. This file's name sorts BEFORE
// routing_admin.go, so these rules win for sentences that are really about a check, a limit, or the daily summary.
// Each rule is narrow on purpose: a check is only meant when the sentence names one of the 13 real kinds (see
// matchCheckKind), so "check in Kemi", "check for problems now", "any problems", "close that problem" and the routine
// checks keep going where they went before.

func hasCheckKind(c *phraseCtx) bool { return matchCheckKind(c.norm) != "" }

const (
	// words that make a sentence a question about the checks, not a change
	askLead = `^(which|what|how|show|list|is|are|do|does|who|when|why)\b`
	// words that mean "this is about a check-in, a routine check or a problem to close", never about the settings
	notChecks = `\b(close|resolve|acknowledge|mark)\b`
)

func init() {
	addPhraseRules(
		// ---- the daily morning summary: change it
		rule(`\b(turn|switch|stop|disable|enable|cancel|mute|pause|silence|start)\b.*\b(morning|daily|days)\b.*\b(summary|summaries|notifications?|messages?|briefing|digest|report|alerts?)\b`, "adm-digest-set").
			veto(`\b(incidents?|meetings?|attendance|letters?|broadcasts?|rosters?|who)\b|`+askLead),
		rule(`\bno more\b.*\b(morning|daily)\b`, "adm-digest-set"),
		rule(`\b(dont|do not)\b.*\b(want|send|need|give|get)\b.*\b(morning|daily)\b.*\b(summary|notifications?|messages?|briefing)\b`, "adm-digest-set"),
		rule(`\b(wake me|send me|send my|send|notify me|message me|ping me|text me|remind me|tell me|give me|deliver)\b.*\b(summary|summaries|briefing|digest|notifications?|messages?)\b.*\b(at|by|around|before)\s+\d`, "adm-digest-set").
			veto(`\b(incidents?|meetings?|attendance|letters?|broadcasts?|rosters?)\b`),
		rule(`\b(change|set|move|make|adjust|put)\b.*\b(morning|daily)\b.*\b(summary|notifications?|briefing|digest|messages?)\b.*\b(hour|time|earlier|later|to|at|by)\b.*\d`, "adm-digest-set"),
		rule(`\b(morning|daily)\b.*\b(summary|notifications?|briefing|digest)\b.*\b(at|by|around)\s+\d`, "adm-digest-set").veto(askLead),
		// ---- the daily summary: is it on, what time (the list of checks says it)
		rule(`\b(is|are)\b.*\b(morning|daily)\b.*\b(summary|notifications?|messages?)\b.*\b(on|off|working|switched|enabled|set)\b`, "adm-checks-list"),
		rule(`\b(what time|when|which hour)\b.*\b(morning|daily)\b.*\b(summary|notifications?|messages?|briefing)\b`, "adm-checks-list"),

		// ---- one check: put back to standard, turn off / on, change a limit (the sentence must name one of the 11 checks)
		rule(`\b(reset|put back|set back|go back|revert|restore|back to (standard|normal|default|usual|original)|standard limits?|default limits?)\b`, "adm-check-set").
			needs(hasCheckKind).veto(`\b(password|pin|device|account|user|phone number)\b|` + askLead),
		rule(`\b((turn|switch) (it |them )?(off|of|on)|stop|disable|enable|mute|silence|ignore|pause|resume|activate|deactivate|dont|do not|no more|skip|start)\b.*\b(checks?|watching|watch|warning|warnings|warn|alerts?|monitoring|monitor|problems?|reminders?|looking|checking)\b`, "adm-check-set").
			needs(hasCheckKind).veto(notChecks + `|` + askLead + `|\bwhere\b`),
		rule(`\b(checks?|warnings?|alerts?)\b.*\b((turn|switch) (it |them )?(off|of|on)|back on|on again)\b`, "adm-check-set").
			needs(hasCheckKind).veto(askLead),
		rule(`\b(set|change|make|update|adjust|raise|lower|increase|decrease|reduce|extend|shorten|warn|alert|notify|tell|wait|let|give)\b.*\d.*\b(limit|limits|threshold|warning|warn|urgent|critical|after|before|checks?|alerts?|trigger|wait|minutes?|hours?|times?)\b`, "adm-check-set").
			needs(hasCheckKind).veto(askLead),
		rule(`\b(set|change|make|update|adjust|raise|lower|increase|decrease|reduce|extend|shorten|warn|alert|notify|tell|wait|let|give)\b.*\b(limit|limits|threshold|warning|warn|urgent|critical|after|before|checks?|alerts?|trigger|wait)\b.*\d`, "adm-check-set").
			needs(hasCheckKind).veto(askLead),
		rule(`\b(change|adjust|edit|update|tune|tweak|set|raise|lower)\b.*\b(limit|limits|threshold|thresholds|settings?)\b`, "adm-check-set").
			needs(hasCheckKind).veto(askLead),

		// ---- the moderate-incident limit ("watch moderate incidents after 4 times the limit"): asks which of the two incident checks
		rule(`\bmoderate\b.*\bincidents?\b.*\b(times|factor|limits?|longer)\b.*\d|\bmoderate\b.*\bincidents?\b.*\d.*\b(times|factor|limits?)\b`, "adm-check-set").
			veto(askLead + `|` + notChecks),

		// ---- a check named only as "a problem check": ask which
		rule(`\bproblem checks?\b.*\b(turn|switch|change|set|reset|disable|enable|stop|edit|adjust|tune)\b|\b(turn|switch|change|set|reset|disable|enable|stop|edit|adjust|tune)\b.*\bproblem checks?\b`, "adm-check-set").
			veto(askLead),
		rule(`\b(turn|switch) (off|on) (a|an|one|another|some|any|the) (problem )?checks?\b|\b(turn|switch) (a|one|another|the) (problem )?checks? (off|on)\b|\bchange (a|one|another|the) (problem )?checks? (limit|setting|threshold)s?\b`, "adm-check-set").
			veto(`\bcheck ?ins?\b|\bchecked in\b|routine|check for|check again|check now`),

		// ---- which checks exist, are on, and their limits
		rule(`\bwhich (problem )?checks\b|\bwhat (problem )?checks\b`, "adm-checks-list").veto(`\bcheck ?ins?\b|\bchecked in\b|routine`),
		rule(`\bwhat are you (watching|monitoring|looking) for\b`, "adm-checks-list"),
		rule(`\b(show|list|see|view|open)\b.*\b(the |all |all the |my )?(problem )?checks\b`, "adm-checks-list").veto(`\bcheck ?ins?\b|\bchecked in\b|routine|check for|check again|check now|run`),
		rule(`\b(what|show|list|see)\b.*\b(are )?(the )?(check )?(limits|thresholds)\b`, "adm-checks-list").veto(`\b(vest|radio|stock|store|inventory|spend|budget)\b`),
		rule(`\bhow (do|does) (the )?(problem )?checks work\b|\bwhat (do|does) (the )?(problem )?checks (watch|do|look)\b|\bexplain (the )?(problem )?checks\b`, "adm-checks-list"),

		// ---- the morning summary (a look-up). "good morning" is not here: it still opens the briefing.
		rule(`\b(morning|daily|days|day) (summary|briefing|brief|digest|rundown)\b`, "adm-morning").
			veto(`\b(turn|switch|stop|disable|enable|no more|send|wake|change|set|dont|do not|test|try|trial|sample|preview)\b|\bat \d`),
		rule(`^(please )?(brief me|give me a brief|give me my brief|give me the brief)\b`, "adm-morning"),
		rule(`\bhow is today (looking|going|shaping)\b|\bhow does today look\b|\bwhat does today look like\b|\bwhat is on today\b|\banything (starting|happening|on|going on) today\b|\bwhat happen(ed)? yesterday\b|\bhow was yesterday\b`, "adm-morning").
			veto(`\b(operations?|ops|shifts?|rosters?|meetings?|incidents?|inventory|stock|schedule|my|me)\b`),
	)
}
