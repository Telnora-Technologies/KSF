package usecase

// THE SENTENCE TEST for the Secretary and Guardian (inventory) lessons: what people say to start each lesson, and proof that
// a role that is not meant to take a lesson is not given it. Same harness as sentences_tutor_test.go.
//
// Run:  go test ./pkg/assistant/usecase -run TestSentencesTutorOffice -v

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestSentencesTutorOffice(t *testing.T) {
	var rows []tutorRow
	add := func(r ...tutorRow) { rows = append(rows, r...) }

	// ---- SECRETARY lessons: the Secretary and the Admin can take them
	// plan a meeting
	add(many2("secretary", "tutor-start", "",
		"teach me how to plan a meeting", "please show me how to plan a meeting", "can you walk me through planning a meeting",
		"abeg teach me how to plan meeting", "teach me how to plan a meting", "i want to learn how to plan a meeting",
		"start the plan a meeting lesson")...)
	add(many2("admin", "tutor-start", "", "teach me how to plan a meeting", "please show me how to plan a meeting", "abeg teach me how to plan meeting", "teach me how to plan a meting")...)

	// write the minutes
	add(many2("secretary", "tutor-start", "",
		"teach me how to write the minutes", "can you please show me how to write the minutes", "abeg teach me how to write minutes",
		"teach me how to wrte the minuts", "walk me through the minutes", "start the minutes lesson", "i want to learn how to write minutes")...)
	add(many2("admin", "tutor-start", "", "teach me how to write the minutes", "show me how to write minutes", "abeg teach me the minutes")...)

	// write and send a letter
	add(many2("secretary", "tutor-start", "",
		"teach me how to write a letter", "please show me how to send a letter for approval", "abeg teach me how to draft letter",
		"teach me how to wrte a leter", "walk me through writing a letter", "start the letter lesson")...)
	add(many2("admin", "tutor-start", "", "teach me how to write a letter", "show me how to send a letter", "abeg teach me letter approval")...)

	// attendance and roll calls
	add(many2("secretary", "tutor-start", "",
		"teach me how to take attendance", "please show me how to do a roll call", "abeg teach me how to take attendance",
		"teach me how to take atendance", "walk me through the roll call", "can you teach me how to mark attendance",
		"start the roll call lesson")...)
	add(many2("admin", "tutor-start", "", "teach me how to take attendance", "show me how to do a roll call", "abeg teach me roll call")...)

	// the letter book and finding records
	add(many2("secretary", "tutor-start", "",
		"teach me how to use the register", "please show me how to log a letter we received", "abeg teach me the letter book",
		"teach me how to serch the records", "walk me through the register", "teach me how to find records")...)
	add(many2("admin", "tutor-start", "", "teach me how to use the register", "show me how to use the letter book", "abeg teach me how to search the records")...)

	// ---- GUARDIAN lessons
	// give equipment out and take it back
	add(many2("guardian", "tutor-start", "",
		"teach me how to issue equipment", "please show me how to give out equipment", "abeg teach me how to issue equipment",
		"teach me how to isue equipment", "walk me through taking equipment back", "show me how to take back equipment",
		"start the issue equipment lesson")...)

	// add stock
	add(many2("guardian", "tutor-start", "",
		"teach me how to add stock", "please show me how to add new stock", "abeg teach me how to add stock",
		"teach me how to ad stock", "walk me through adding stock", "start the add stock lesson")...)

	// answer equipment requests
	add(many2("guardian", "tutor-start", "",
		"teach me how to answer equipment requests", "please show me how to approve a request", "abeg teach me equipment requests",
		"teach me how to aprove a request", "walk me through equipment requests", "start the equipment requests lesson")...)

	// get equipment back after an operation
	add(many2("guardian", "tutor-start", "",
		"teach me how to get equipment back after an operation", "please show me how to chase the returns", "abeg teach me how to collect equipment back",
		"teach me how to chase the retuns", "walk me through getting equipment back", "start the collect back lesson")...)

	require.GreaterOrEqual(t, len(rows), 60)
	checkSentencesWithLesson(t, rows)
}

// A person whose role is not in a lesson's audience is not given it: the Assistant stays in the tutor (it still answers) but says the
// lesson is not theirs, offers theirs instead, and never starts it.
func TestSentencesTutorOfficeNotForEveryone(t *testing.T) {
	w := tutorWorld(t)

	type probe struct {
		role  string
		texts []string
	}
	secretaryTexts := []string{
		"teach me how to plan a meeting", "teach me how to write the minutes", "teach me how to write a letter",
		"teach me how to take attendance", "teach me how to use the register",
	}
	guardianTexts := []string{
		"teach me how to issue equipment", "teach me how to add stock", "teach me how to answer equipment requests",
		"teach me how to get equipment back after an operation",
	}
	probes := []probe{
		{"member", append(append([]string{}, secretaryTexts...), guardianTexts...)},
		{"gideon", append(append([]string{}, secretaryTexts...), guardianTexts...)},
		{"traffic", append(append([]string{}, secretaryTexts...), guardianTexts...)},
		// the Secretary does not keep the store, the Guardian does not keep the Secretariat, and the Admin does not keep the store
		{"secretary", guardianTexts},
		{"guardian", secretaryTexts},
		{"admin", guardianTexts},
	}
	for _, p := range probes {
		actor, ok := w.actors[p.role]
		require.True(t, ok, p.role)
		for _, text := range p.texts {
			require.NoError(t, w.db.Exec("DELETE FROM tutor_progress").Error)
			require.NoError(t, w.db.Exec("DELETE FROM tutor_profile").Error)
			r := sayTo(t, actor, text)
			joined := strings.ToLower(strings.Join(r.Messages, " "))
			// either the Assistant says the lesson is not theirs (flow tutor-start), or it did not reach the tutor at all; it never begins the lesson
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
