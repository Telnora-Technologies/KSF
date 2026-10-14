package model

import (
	"fmt"
	"unicode/utf8"

	guideModel "github.com/ksf-service/pkg/guide/model"
)

// KnownAudiences are the audience constants a lesson may use.
var KnownAudiences = map[string]bool{
	guideModel.AudienceEveryone: true, guideModel.AudienceLead: true, guideModel.AudienceTraffic: true,
	guideModel.AudienceAccess: true, guideModel.AudienceSurv: true, guideModel.AudienceCrowd: true,
	guideModel.AudienceQRF: true, guideModel.AudienceGideon: true, guideModel.AudienceAdmin: true,
	guideModel.AudienceME: true, guideModel.AudienceInventory: true, guideModel.AudienceSecretariat: true, guideModel.AudienceFinance: true,
}

func validKind(k string) bool {
	return k == KindTap || k == KindScreen || k == KindLook || k == KindUnderstand
}

// ValidateCatalog checks every lesson and target against the rules and returns the problems found
// (empty when all is well).
func ValidateCatalog() []string {
	return ValidateLessons(Lessons)
}

// ValidateLessons is ValidateCatalog for any list of lessons.
func ValidateLessons(lessons []Lesson) []string {
	var p []string
	add := func(format string, a ...interface{}) { p = append(p, fmt.Sprintf(format, a...)) }

	tseen := map[string]bool{}
	for _, t := range Targets {
		if t.ID == "" || tseen[t.ID] {
			add("target id %q is empty or repeated", t.ID)
		}
		tseen[t.ID] = true
		if len(t.Platforms) == 0 {
			add("target %s has no platforms", t.ID)
		}
	}

	seen := map[string]bool{}
	for _, l := range lessons {
		if l.ID == "" || seen[l.ID] {
			add("lesson id %q is empty or repeated", l.ID)
		}
		seen[l.ID] = true
		if l.Title == "" || l.Summary == "" || l.Category == "" {
			add("lesson %s needs a title, category and summary", l.ID)
		}
		if l.Minutes < 1 || l.Minutes > 15 {
			add("lesson %s: minutes must be 1 to 15", l.ID)
		}
		if len(l.Audience) == 0 {
			add("lesson %s has no audience", l.ID)
		}
		for _, a := range l.Audience {
			if !KnownAudiences[a] {
				add("lesson %s: unknown audience %q", l.ID, a)
			}
		}
		if len(l.Steps) < 1 {
			add("lesson %s has no steps", l.ID)
		}
		stepIDs := map[string]bool{}
		for i, s := range l.Steps {
			where := fmt.Sprintf("lesson %s step %d", l.ID, i+1)
			if s.ID == "" || stepIDs[s.ID] {
				add("%s: id %q is empty or repeated", where, s.ID)
			}
			stepIDs[s.ID] = true
			if s.Text == "" {
				add("%s: text is empty", where)
			}
			if utf8.RuneCountInString(s.Text) > MaxStepText {
				add("%s: text is longer than %d characters", where, MaxStepText)
			}
			if utf8.RuneCountInString(s.Hint) > MaxHint {
				add("%s: hint is longer than %d characters", where, MaxHint)
			}
			if !validKind(s.Kind) {
				add("%s: unknown kind %q", where, s.Kind)
			}
			var tg Target
			if s.Target != "" {
				var ok bool
				if tg, ok = TargetByID(s.Target); !ok {
					add("%s: target %q is not registered", where, s.Target)
				} else if tg.Screen != "" && s.Screen != "" && tg.Screen != s.Screen {
					add("%s: target %s lives on screen %q, not %q", where, s.Target, tg.Screen, s.Screen)
				}
			}
			if s.Kind == KindTap {
				if s.Target == "" {
					add("%s: a tap step needs a target", where)
				} else if tg.Risky {
					add("%s: a tap step must not point at a risky target (%s)", where, s.Target)
				}
			}
			if s.Target != "" && tg.Risky && s.Kind != KindUnderstand {
				add("%s: risky target %s must use kind understand", where, s.Target)
			}
			if s.Kind == KindScreen && s.Screen == "" {
				add("%s: a screen step needs a screen", where)
			}
		}
		if len(l.Quiz) < 1 || len(l.Quiz) > 3 {
			add("lesson %s: quiz must have 1 to 3 questions", l.ID)
		}
		for i, q := range l.Quiz {
			where := fmt.Sprintf("lesson %s question %d", l.ID, i+1)
			if q.Text == "" {
				add("%s: text is empty", where)
			}
			if len(q.Choices) < 2 || len(q.Choices) > 4 {
				add("%s: needs 2 to 4 choices", where)
			}
			if q.Correct < 0 || q.Correct >= len(q.Choices) {
				add("%s: correct answer is out of range", where)
			}
			if q.Explanation == "" {
				add("%s: explanation is empty", where)
			}
		}
	}
	return p
}
