package model

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestCatalogIsValid(t *testing.T) {
	require.Empty(t, ValidateCatalog())
}

func TestCatalogStepsUseTapNotClick(t *testing.T) {
	for _, l := range Lessons {
		for _, s := range l.Steps {
			for _, text := range []string{s.Text, s.Hint} {
				low := strings.ToLower(text)
				require.NotContains(t, low, "click", "%s/%s: phones tap, use the verb tap", l.ID, s.ID)
				require.NotContains(t, low, "press ", "%s/%s: use the verb tap", l.ID, s.ID)
			}
		}
	}
}

func TestStarterLessonsHaveFourToSevenSteps(t *testing.T) {
	for _, id := range []string{"first-day", "change-password", "check-in", "admin-problems", "admin-assistant"} {
		found := false
		for _, l := range Lessons {
			if l.ID == id {
				found = true
				require.GreaterOrEqual(t, len(l.Steps), 4, id)
				require.LessOrEqual(t, len(l.Steps), 7, id)
			}
		}
		require.True(t, found, id)
	}
}

func TestRegistryHasRequiredTargets(t *testing.T) {
	for _, id := range []string{"header.notifications", "header.role_switch", "header.change_password", "header.logout", "nav.assistant", "nav.guide",
		"settings.change_password", "settings.pin", "dashboard.attendance_card", "dashboard.checkin_button", "dashboard.checkout_button",
		"dashboard.problems_card", "dashboard.for_you_card", "dashboard.assistant_card", "routine.send_button", "routine.ask_button",
		"incident.report_button", "team.my_team", "chat.open", "admin.operations_tile", "admin.problems_tile", "admin.users_tile",
		"admin.broadcast_tile", "problems.tab_open", "problems.tab_settings", "problems.check_now", "problems.today_section",
		"assistant.input", "assistant.mic"} {
		_, ok := TargetByID(id)
		require.True(t, ok, id)
	}
	for _, id := range []string{"dashboard.checkin_button", "dashboard.checkout_button", "routine.send_button", "routine.ask_button", "incident.report_button", "problems.check_now"} {
		tg, _ := TargetByID(id)
		require.True(t, tg.Risky, id)
	}
	tg, _ := TargetByID("header.logout")
	require.False(t, tg.Risky)
}

func good() Lesson {
	return Lesson{ID: "x", Title: "T", Category: "C", Summary: "S", Minutes: 2, Audience: []string{"everyone"},
		Steps: []Step{{ID: "a", Text: "Tap it.", Kind: KindTap, Target: "header.notifications"}},
		Quiz:  []Question{{Text: "Q", Choices: []string{"a", "b"}, Correct: 1, Explanation: "E"}}}
}

func TestValidateLessonsCatchesMistakes(t *testing.T) {
	require.Empty(t, ValidateLessons([]Lesson{good()}))

	mut := func(f func(l *Lesson)) []string {
		l := good()
		f(&l)
		return ValidateLessons([]Lesson{l})
	}
	cases := map[string]func(l *Lesson){
		"no steps":           func(l *Lesson) { l.Steps = nil },
		"empty text":         func(l *Lesson) { l.Steps[0].Text = "" },
		"long text":          func(l *Lesson) { l.Steps[0].Text = strings.Repeat("a", 221) },
		"long hint":          func(l *Lesson) { l.Steps[0].Hint = strings.Repeat("a", 221) },
		"bad kind":           func(l *Lesson) { l.Steps[0].Kind = "poke" },
		"unknown target":     func(l *Lesson) { l.Steps[0].Target = "nope.nothing" },
		"tap without target": func(l *Lesson) { l.Steps[0].Target = "" },
		"tap on risky":       func(l *Lesson) { l.Steps[0].Target = "dashboard.checkin_button"; l.Steps[0].Screen = "dashboard" },
		"look on risky": func(l *Lesson) {
			l.Steps[0].Kind, l.Steps[0].Target, l.Steps[0].Screen = KindLook, "dashboard.checkin_button", "dashboard"
		},
		"screen without screen": func(l *Lesson) { l.Steps[0].Kind, l.Steps[0].Target = KindScreen, "" },
		"wrong screen": func(l *Lesson) {
			l.Steps[0].Kind, l.Steps[0].Target, l.Steps[0].Screen = KindLook, "dashboard.attendance_card", "settings"
		},
		"no quiz":          func(l *Lesson) { l.Quiz = nil },
		"four questions":   func(l *Lesson) { l.Quiz = append(append(append(l.Quiz, l.Quiz[0]), l.Quiz[0]), l.Quiz[0]) },
		"one choice":       func(l *Lesson) { l.Quiz[0].Choices = []string{"a"} },
		"five choices":     func(l *Lesson) { l.Quiz[0].Choices = []string{"a", "b", "c", "d", "e"} },
		"correct range":    func(l *Lesson) { l.Quiz[0].Correct = 2 },
		"no explanation":   func(l *Lesson) { l.Quiz[0].Explanation = "" },
		"no audience":      func(l *Lesson) { l.Audience = nil },
		"unknown audience": func(l *Lesson) { l.Audience = []string{"wizard"} },
		"minutes zero":     func(l *Lesson) { l.Minutes = 0 },
		"minutes 16":       func(l *Lesson) { l.Minutes = 16 },
	}
	for name, f := range cases {
		require.NotEmpty(t, mut(f), name)
	}
	require.NotEmpty(t, ValidateLessons([]Lesson{good(), good()}), "duplicate lesson ids")
}
