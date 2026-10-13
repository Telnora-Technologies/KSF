package usecase

// Phrase-routing rules for the interactive tutor. Two kinds, kept apart on purpose:
//
//  1. Steering words ("next", "repeat", "stop", "a", "the second one"). These fire ONLY while the person has a lesson running
//     (the rule asks the tutor, and if the tutor cannot be read the rule does not fire). With no lesson running the very same
//     words mean what they always meant, because no rule here answers them.
//  2. Always-on rules ("teach me", "lessons", "teach me how to check in", "how am i doing with the lessons", the Admin's
//     "who has finished the check-in lesson").
//
// A plain how-to question ("how do i check in") has none of the teach / show-me-how / walk-me-through words, so it still goes
// to the Guide exactly as before. This file sorts after routing_0_howto.go and before routing_admin.go.

import "regexp"

func tutorInLesson(c *phraseCtx) bool {
	av, ok := tutorActiveFor(c)
	return ok && av != nil && av.Phase != "finished"
}

func tutorInQuiz(c *phraseCtx) bool {
	av, ok := tutorActiveFor(c)
	return ok && av != nil && av.Phase == "quiz" && av.Question != nil
}

// tutorHowNouns: with one of these the sentence is about something else (a roster, a letter...), not a lesson.
var tutorHowNouns = regexp.MustCompile(`\b(operations?|shifts?|roll ?call|broadcasts?|meetings?|notices?|letters?|incidents?|requests?|rosters?|team|stock|store|user|users|report|messages?)\b`)

var tutorTeachLead = `^(?:(?:please|can you|could you|will you|would you|i want you to|i need you to|ok|okay|hey|assistant) )*`

func init() {
	var rules []phraseRule

	// ---- 1. steering words, only while a lesson is running
	for _, ctl := range tutorControls {
		rules = append(rules, phraseRule{re: ctl.re, flows: []string{"tutor-go"}, not: tutorOtherNouns, when: tutorInLesson})
	}
	// quiz answers: a letter, a number, "the second one", or the answer in words
	rules = append(rules,
		phraseRule{re: quizAnswerRe, flows: []string{"tutor-go"}, when: tutorInQuiz},
		phraseRule{re: regexp.MustCompile(`^.{2,120}$`), flows: []string{"tutor-go"}, when: func(c *phraseCtx) bool {
			av, ok := tutorActiveFor(c)
			return ok && av != nil && av.Phase == "quiz" && tutorControlOf(c.norm) == "" && tutorAnswerText(c.norm, av.Question) >= 0
		}},
	)

	// ---- "no thanks" to the first-day offer (only while that offer is fresh)
	rules = append(rules, rule(`^(?:(?:ok|okay|no|nope|oh) )*(?:no thanks|no thank you|not now|maybe later|dont show me again|do not show me again|skip the tour|skip tour|no tour|i dont want the tour|i do not want the tour|dont teach me|do not teach me|stop showing me|no i am fine|no im fine|i am fine)(?: please| thanks| thank you)?$`, "tutor-dismiss").
		needs(tutorOfferedRecently))

	// ---- 2. always on
	// "teach me how to check in", "show me how to change my password", "walk me through the problems list", "start the first day lesson"
	rules = append(rules,
		rule(tutorTeachLead+`(?:teach me|teach us|show me how|show me around|show me how to|walk me through|take me through|train me|help me learn|i want to learn|i need to learn|i wanna learn|lesson on|lesson about|tutorial on|tutorial for|tutorial about)\b`, "tutor-start").
			// "teach me / show me how to / walk me through" is clearly a request to learn, so a word like incident or team does not
			// make it something else; only counting questions ("show me how many ...") and "who" questions are left alone.
			veto(`\bhow (?:many|much|long|often|far)\b`).
			needs(func(c *phraseCtx) bool { return tutorLessonIn(c.norm) != "" }),
		rule(`\b(?:start|begin|open|do|take|launch|run|play)\b.*\b(?:lesson|tutorial|training)\b`, "tutor-start").
			veto(tutorHowNouns.String()+`|\bwho\b|\bhow many\b`).
			needs(func(c *phraseCtx) bool { return tutorLessonIn(c.norm) != "" }),
		rule(`^(?:(?:please|ok|okay|can you|could you) )*(?:start|begin|continue|resume|carry on with|go on with|go back to)(?: my| the| a| with)?(?: next)?(?: lesson| lessons| tutorial| learning| training)$`, "tutor-start"),
		rule(`^(?:(?:please|ok|okay|can you|could you) )*(?:start|begin)(?: the)? (?:lesson|tutorial)s? for me$`, "tutor-start"),

		// the Admin's report: who has done the lessons (an Admin only; for anyone else the rule is skipped)
		rule(`\bwho\b.*\b(?:finished|completed|done|passed|taken|took|started|not started|hasnt started|has not started|havent started|have not started|didnt start|did not start|not done|hasnt done|has not done|havent done|have not done|not finished|hasnt finished|has not finished|havent finished|have not finished|learned|learnt)\b.*\b(?:lessons?|tutorials?|training|tutor|tour)\b`, "tutor-admin-progress").
			veto(`\b(?:operations?|shifts?|roll ?call|broadcasts?|meetings?|incidents?|attendance|letters?|notices?)\b`),
		rule(`\bwho\b.*\b(?:lessons?|tutorials?|training|tutor)\b.*\b(?:finished|completed|done|passed|started|not started)\b`, "tutor-admin-progress").
			veto(`\b(?:operations?|shifts?|roll ?call|broadcasts?|meetings?|incidents?|attendance|letters?|notices?)\b`),
		rule(`\bhow many (?:people|members|users|officers|staff)\b.*\b(?:finished|completed|done|started|taken)\b.*\b(?:lessons?|tutorials?|training)\b`, "tutor-admin-progress"),
		rule(`\b(?:tutor|tutorial|training|lesson|lessons|learning) (?:progress|report|summary|status|stats|results|scores)\b`, "tutor-admin-progress", "tutor-progress").
			veto(`\bmy\b`),

		// your own progress
		rule(`\b(?:my (?:lesson |lessons |learning |training |tutor )?progress|how am i doing|how is my learning|what have i (?:finished|done|completed|learned|learnt)(?: so far)?|(?:which|what) lessons? (?:have i|did i|i have) (?:finished|done|completed|taken|learned)|what is left to learn|what lessons are left|what is next to learn|what should i learn next)\b`, "tutor-progress").
			veto(`\b(?:attendance|shifts?|work|tasks?|actions?|operations?|rosters?|incidents?|letters?|notices?|broadcasts?|meetings?|inventory|stock|requests?)\b`),

		// the list of lessons
		rule(tutorTeachLead+`(?:teach me|teach us|train me|tutorial|tutorials|lesson|lessons|my lessons|the lessons|all lessons|learn|learning|training|teach me something|teach me the app|help me learn)(?: please| now| the app)?$`, "tutor-menu"),
		rule(`\b(?:i want to learn|i wanna learn|i would like to learn|i need to learn|i need training|i want training|help me learn|how (?:do|can|will|should) i learn|what can i learn|what lessons|what tutorials|show me the (?:lessons|tutorials)|list (?:the |my |all )?(?:lessons|tutorials)|available lessons|learn the app|learn how to use the app|learn this app|tutorial for the app|app tutorial|app training|new here)\b`, "tutor-menu").
			veto(tutorHowNouns.String()+`|\bwho\b`),
	)

	addPhraseRules(rules...)
}
