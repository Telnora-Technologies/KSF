package usecase

// THE SENTENCE TEST for the lessons on recently built features (Hand-out desk, Request equipment card, Letters for me, chat ticks,
// answering a routine check, the Secretary's meeting change / announce / roll-call take-off / matters / letter addressing, and the
// Admin's Operation records, Analytics Studio and permanent roles): what people say to start each lesson, which lesson they get,
// and proof that a role that is not meant to take a lesson is not given it. Same harness as sentences_tutor_test.go.
//
// Run:  go test ./pkg/assistant/usecase -run TestSentencesTutorRecent -v

import (
	"strings"
	"testing"

	tutorUC "github.com/ksf-service/pkg/tutor/usecase"
	"github.com/stretchr/testify/require"
)

func TestSentencesTutorRecent(t *testing.T) {
	var rows []tutorRow
	add := func(r ...tutorRow) { rows = append(rows, r...) }

	// ---- GUARDIAN
	add(many2("guardian", "tutor-start", "",
		"teach me how to hand out equipment", "please show me how to hand out several things at once", "abeg teach me the hand out desk",
		"walk me through the hand-out desk", "teach me how to hand out equipment to a person", "start the hand out desk lesson",
		"i want to learn how to hand out several things", "teach me what collected in person means", "teach me the hnad out desk")...)
	add(many2("guardian", "tutor-start", "",
		"teach me how to mark returned", "show me how to mark something returned", "abeg teach me how to mark an item lost",
		"walk me through lost equipment", "teach me how to mark it lost", "start the mark returned or lost lesson", "teach me how to mark retuned")...)
	add(many2("guardian", "tutor-start", "",
		"teach me how to rename an item", "please show me how to rename items", "abeg teach me to rename an item",
		"walk me through renaming an item", "teach me how to change the name of an item", "start the rename an item lesson", "teach me how to reneme an item")...)

	// ---- FIELD OFFICERS, TEAM LEADS, GIDEON
	for _, who := range []string{"member", "traffic", "lead", "gideon"} {
		add(many2(who, "tutor-start", "",
			"teach me how to request equipment", "please show me how to use the request equipment card", "abeg teach me how to ask for equipment",
			"walk me through requesting equipment", "teach me how to ask the guardian for equipment")...)
		add(many2(who, "tutor-start", "",
			"teach me how to answer a routine check", "show me how to answer a request for a routine check", "abeg teach me to answer a routine check",
			"walk me through how to reply to a routine check", "teach me how to anser a routine check")...)
	}

	// ---- EVERYONE
	for _, who := range []string{"member", "admin", "secretary", "guardian", "me", "traffic", "gideon"} {
		add(many2(who, "tutor-start", "",
			"teach me how to read the letters sent to me", "show me how to read letters for me", "abeg teach me how to read my letters",
			"walk me through letters sent to me", "start the letters for me lesson")...)
		add(many2(who, "tutor-start", "",
			"teach me who has seen my message", "show me how to read the blue ticks", "abeg teach me the chat ticks",
			"walk me through the ticks in chat", "teach me how to see who has seen my message")...)
	}

	// ---- SECRETARY
	add(many2("secretary", "tutor-start", "",
		"teach me how to change a meeting", "please show me how to change a planned meeting", "abeg teach me to reschedule a meeting",
		"walk me through changing the meeting time", "show me how to edit a meeting", "start the change a meeting lesson", "teach me how to chnage a meeting")...)
	add(many2("secretary", "tutor-start", "",
		"teach me how to announce to everyone", "please show me how to send an announcement", "abeg teach me how to make an announcement",
		"walk me through the notice or broadcast question", "start the announce to everyone lesson", "teach me how to anounce to everyone")...)
	add(many2("secretary", "tutor-start", "",
		"teach me how to take someone off a roll call", "please show me how to take a name off the list", "abeg teach me to remove someone from a roll call",
		"walk me through taking someone off the list", "start the take someone off a roll call lesson")...)
	add(many2("secretary", "tutor-start", "",
		"teach me how to use matters", "please show me how to see what blocks what", "abeg teach me how to open a new matter",
		"walk me through the matters screen", "start the matters lesson")...)
	add(many2("secretary", "tutor-start", "",
		"teach me how to address a letter", "please show me how to send a letter to people", "abeg teach me how to deliver a letter",
		"walk me through addressing a letter", "teach me how to send a letter to people in ksf", "start the send a letter to people lesson")...)

	// ---- ADMIN
	add(many2("admin", "tutor-start", "",
		"teach me how to browse an operation", "please show me how to browse the operation records", "abeg teach me how to browse everything on one operation",
		"walk me through the gps trails", "start the browse everything on one operation lesson", "teach me how to browse an operaton")...)
	add(many2("admin", "tutor-start", "",
		"teach me the analytics studio", "please show me how to build a chart", "abeg teach me how to make a chart",
		"walk me through the insights page", "start the build a chart lesson", "teach me how to build a chrt")...)
	add(many2("admin", "tutor-start", "",
		"teach me how to give someone a role", "please show me how to give a permanent role", "abeg teach me role assignment",
		"walk me through making someone an admin", "start the give someone a permanent role lesson", "teach me how to assign roles")...)

	require.GreaterOrEqual(t, len(rows), 150)
	checkSentencesWithLesson(t, rows)
}

// Which lesson a sentence starts, for whom. A field officer asking for equipment gets the Request equipment card lesson; a team lead
// and Gideon keep the Assistant lesson they already had.
func TestSentencesTutorRecentWhichLesson(t *testing.T) {
	w := tutorWorld(t)
	type probe struct{ role, text, want string }
	probes := []probe{
		{"guardian", "teach me how to hand out equipment", "inv-handout-desk"},
		{"guardian", "teach me the hand out desk", "inv-handout-desk"},
		{"guardian", "teach me how to mark returned", "inv-return-or-lost"},
		{"guardian", "teach me how to rename an item", "inv-rename"},
		{"guardian", "teach me how to issue equipment", "inv-issue-and-return"},
		{"member", "teach me how to ask for equipment", "ask-equipment-form"},
		{"traffic", "teach me how to request equipment", "ask-equipment-form"},
		{"lead", "teach me how to ask for equipment", "ask-equipment"},
		{"gideon", "teach me how to ask for equipment", "ask-equipment"},
		{"gideon", "teach me how to request equipment", "ask-equipment-form"},
		{"member", "teach me how to answer a routine check", "routine-answer"},
		{"member", "teach me how to send a routine check", "routine-check"},
		{"admin", "teach me how to read the letters sent to me", "letters-for-me"},
		{"traffic", "teach me who has seen my message", "chat-seen"},
		{"secretary", "teach me how to change a meeting", "sec-change-meeting"},
		{"secretary", "teach me how to plan a meeting", "sec-meetings"},
		{"secretary", "teach me how to announce to everyone", "sec-announce"},
		{"secretary", "teach me how to take someone off a roll call", "sec-rollcall-take-off"},
		{"secretary", "teach me how to take attendance", "sec-attendance"},
		{"secretary", "teach me how to use matters", "sec-matters"},
		{"secretary", "teach me how to address a letter", "sec-letters-to-people"},
		{"secretary", "teach me how to write a letter", "sec-letters"},
		{"admin", "teach me how to browse an operation", "admin-operation-records"},
		{"admin", "teach me the analytics studio", "admin-analytics-studio"},
		{"me", "teach me how to read the analytics page", "me-analytics"},
		{"admin", "teach me how to give someone a role", "admin-permanent-roles"},
	}
	for _, p := range probes {
		actor, ok := w.actors[p.role]
		require.True(t, ok, p.role)
		require.NoError(t, w.db.Exec("DELETE FROM tutor_progress").Error)
		require.NoError(t, w.db.Exec("DELETE FROM tutor_profile").Error)
		r := sayTo(t, actor, p.text)
		require.Equal(t, "tutor-start", r.Flow, "[%s] %q", p.role, p.text)
		av := activeOf(t, actor)
		require.NotNil(t, av, "[%s] %q started nothing", p.role, p.text)
		require.Equal(t, p.want, av.LessonID, "[%s] %q", p.role, p.text)
	}
}

// A person whose role is not in a lesson's audience is not given it: the Assistant stays in the tutor (it still answers) but says the
// lesson is not theirs, and never starts it. The Secretary lessons are for the Secretary only (never the Admin), the Guardian lessons
// for the Guardian only (never the Admin), the Admin lessons for the Admin only.
func TestSentencesTutorRecentNotForEveryone(t *testing.T) {
	w := tutorWorld(t)

	type probe struct {
		role  string
		texts []string
	}
	secretaryTexts := []string{
		"teach me how to change a meeting", "teach me how to announce to everyone", "teach me how to take someone off a roll call",
		"teach me how to use matters", "teach me how to address a letter",
	}
	guardianTexts := []string{
		"teach me how to hand out equipment", "teach me how to mark returned", "teach me how to rename an item",
	}
	adminTexts := []string{
		"teach me how to browse an operation", "teach me the analytics studio", "teach me how to give someone a role",
	}
	fieldTexts := []string{"teach me how to request equipment", "teach me how to answer a routine check"}
	probes := []probe{
		{"member", append(append(append([]string{}, secretaryTexts...), guardianTexts...), adminTexts...)},
		{"traffic", append(append(append([]string{}, secretaryTexts...), guardianTexts...), adminTexts...)},
		{"gideon", append(append(append([]string{}, secretaryTexts...), guardianTexts...), adminTexts...)},
		{"me", append(append(append(append([]string{}, secretaryTexts...), guardianTexts...), adminTexts...), fieldTexts...)},
		// the Admin gets no Secretary lessons and no Guardian lessons, and the field lessons are not hers either
		{"admin", append(append(append([]string{}, secretaryTexts...), guardianTexts...), fieldTexts...)},
		{"secretary", append(append(append([]string{}, guardianTexts...), adminTexts...), fieldTexts...)},
		{"guardian", append(append(append([]string{}, secretaryTexts...), adminTexts...), fieldTexts...)},
	}
	for _, p := range probes {
		actor, ok := w.actors[p.role]
		require.True(t, ok, p.role)
		for _, text := range p.texts {
			require.NoError(t, w.db.Exec("DELETE FROM tutor_progress").Error)
			require.NoError(t, w.db.Exec("DELETE FROM tutor_profile").Error)
			r := sayTo(t, actor, text)
			joined := strings.ToLower(strings.Join(r.Messages, " "))
			if strings.HasPrefix(r.Flow, "tutor-") {
				require.Equal(t, "tutor-start", r.Flow, "[%s] %q", p.role, text)
				require.Contains(t, joined, "not one of yours", "[%s] %q must not start a lesson that is not theirs", p.role, text)
			}
			require.NotContains(t, joined, "lesson: ", "[%s] %q started a lesson", p.role, text)
			var running int64
			require.NoError(t, w.db.Raw("SELECT COUNT(*) FROM tutor_progress").Scan(&running).Error)
			require.Zero(t, running, "[%s] %q left a lesson started", p.role, text)
		}
	}
}

// The lessons themselves reach only the roles written in their audience, whatever is typed: starting one from the lesson list of the
// wrong role is refused as "not found".
func TestRecentLessonsAreNotListedForTheWrongRole(t *testing.T) {
	w := tutorWorld(t)
	listed := func(role string) map[string]bool {
		ls, err := tutorUC.ListLessons(w.actors[role])
		require.NoError(t, err, role)
		out := map[string]bool{}
		for _, l := range ls {
			out[l.ID] = true
		}
		return out
	}
	secretary := []string{"sec-change-meeting", "sec-announce", "sec-rollcall-take-off", "sec-matters", "sec-letters-to-people"}
	guardian := []string{"inv-handout-desk", "inv-return-or-lost", "inv-rename"}
	admin := []string{"admin-operation-records", "admin-analytics-studio", "admin-permanent-roles"}
	for _, id := range secretary {
		require.True(t, listed("secretary")[id], "the Secretary should have %s", id)
		require.False(t, listed("admin")[id], "the Admin must not have %s", id)
		require.False(t, listed("member")[id], "a field officer must not have %s", id)
	}
	for _, id := range guardian {
		require.True(t, listed("guardian")[id], "the Guardian should have %s", id)
		require.False(t, listed("admin")[id], "the Admin must not have %s", id)
		require.False(t, listed("secretary")[id], "the Secretary must not have %s", id)
	}
	for _, id := range admin {
		require.True(t, listed("admin")[id], "the Admin should have %s", id)
		require.False(t, listed("secretary")[id], "the Secretary must not have %s", id)
		require.False(t, listed("guardian")[id], "the Guardian must not have %s", id)
	}
	for _, id := range []string{"letters-for-me", "chat-seen"} {
		for _, who := range []string{"admin", "secretary", "guardian", "member", "me"} {
			require.True(t, listed(who)[id], "%s should have %s", who, id)
		}
	}
	for _, id := range []string{"ask-equipment-form", "routine-answer"} {
		for _, who := range []string{"member", "traffic", "lead", "gideon"} {
			require.True(t, listed(who)[id], "%s should have %s", who, id)
		}
		for _, who := range []string{"admin", "secretary", "guardian", "me"} {
			require.False(t, listed(who)[id], "%s must not have %s", who, id)
		}
	}
}
