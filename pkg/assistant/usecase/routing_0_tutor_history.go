package usecase

// Phrase rules for the lesson history ("my lesson history", "when did i do the check in lesson", "show my scores", "what have i
// learned"). "My progress / how am i doing / what have i finished" stay with tutor-progress (routing_0_tutor.go).
//
// Order: these rules must be tried BEFORE the tutor rules (routing_0_tutor.go has one tutor-progress rule that also says "what
// have i learned") and before the wider "do ... lesson" start rules that sliceG_aliases_admin.go / _office.go put at the front.
// Plain file order cannot do that ('.' sorts before '_', and the alias files sort later), so tutorHistoryRules() only BUILDS the
// rules and sliceI_tutor_history.go (which sorts after the alias files) puts them at the very front. They are narrow, and a
// running lesson's steering words ("next", "repeat") do not look like any of them. The patterns allow the usual typos (histry, lessn, scors, lern) because the
// shared spelling list does not know these words.

import "regexp"

const (
	histLesson  = `(?:lessons?|lessns?|lesons?|tutorials?|training)`
	histHistory = `(?:history|histry|histroy|historie)`
	histScore   = `(?:scores?|scors?|socres?|marks?|grades?|results?)`
	histLearn   = `(?:learn|learnt|learned|lern|lernt|lerned)`
	histDid     = `(?:do|did|done|finish|finished|complete|completed|take|taken|start|started|pass|passed|last)`
)

var tutorHistNoise = regexp.MustCompile(`\b(?:attendance|shifts?|work|tasks?|actions?|operations?|rosters?|incidents?|letters?|notices?|broadcasts?|meetings?|inventory|stock|requests?|chat|messages?|who|team|everyone|people)\b`)

var tutorScoreOwn = regexp.MustCompile(`\bmy\b.*\b` + histScore + `\b|^(?:quiz|lesson) ` + histScore + `$`)

func tutorHistoryRules() []phraseRule {
	noise := tutorHistNoise.String()
	rules := []phraseRule{
		// "my lesson history", "lesson history", "history of my lessons", "my learning history"
		rule(`\b(?:lesson|lessons|lessn|lesson|learning|training|tutorial|tutor) `+histHistory+`\b|\b`+histHistory+` of (?:my )?`+histLesson+`\b|\b`+histHistory+` (?:of|in|for) (?:the )?`+histLesson+`\b`, "tutor-history").
			veto(noise),
		// "when did i do the check in lesson", "when have i last done the password lesson"
		rule(`\bwhen (?:did|have) i\b.*\b`+histDid+`\b.*\b`+histLesson+`\b`, "tutor-history").veto(noise),
		// "when did i finish the first day" (a lesson is named)
		rule(`\bwhen (?:did|have) i\b.*\b(?:finish|finished|complete|completed|`+histLearn+`)\b`, "tutor-history").
			veto(noise).
			needs(func(c *phraseCtx) bool { return tutorLessonIn(c.norm) != "" }),
		// "what lessons did i finish" ("have i finished" stays with tutor-progress)
		rule(`\b(?:what|which) `+histLesson+` did i\b.*\b`+histDid+`\b`, "tutor-history").veto(noise),
		rule(`\b(?:what|which) `+histLesson+` did i `+histLearn+`\b`, "tutor-history").veto(noise),
		// "what have i learned", "what did i learn so far", "what i don learn" (Nigerian English), "wetin i learn"
		rule(`\bwhat (?:did |have |has )?i (?:has |have |did )?`+histLearn+`\b(?: so far| till now| until now| up to now| today| this week)?$`, "tutor-history").veto(noise),
		// "show my scores", "my quiz scores", "what are my marks in the lessons"
		rule(`\b(?:show|see|check|tell|give|read|what are|what is|what was|let me see)\b.*\bmy\b.*\b`+histScore+`\b`, "tutor-history").
			veto(noise).
			needs(func(c *phraseCtx) bool { return tutorScoreOwn.MatchString(c.norm) }),
		rule(`^(?:my )?(?:quiz|lesson|lessons) `+histScore+`$`, "tutor-history"),
		// "how did i do in the lessons", "what did i score in the quiz"
		rule(`\b(?:how did i do|how well did i do|what did i score|what did i get)\b.*\b(?:`+histLesson+`|quiz|quizzes|test)\b`, "tutor-history").veto(noise),
		// "have i done the check in lesson" (a lesson is named)
		rule(`\bhave i (?:done|finished|completed|taken|passed|started) (?:the |a |any )?.*\b`+histLesson+`\b`, "tutor-history").
			veto(noise).
			needs(func(c *phraseCtx) bool { return tutorLessonIn(c.norm) != "" }),
	}
	return rules
}
