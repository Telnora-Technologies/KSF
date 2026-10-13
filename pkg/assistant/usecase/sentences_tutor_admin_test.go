package usecase

// THE SENTENCE TEST for the Admin lessons: what an Admin says to be taught operations, the roster, users, broadcasts, the
// problem checks, the morning view, teaching the app to the team, and the audit trail. Plain, polite, Nigerian English and
// typos. Also: the same sentences from people who are not Admin never start (or hand out) an Admin lesson.
//
// Run:  go test ./pkg/assistant/usecase -run TestSentencesTutorAdmin -v

import (
	"strings"
	"testing"

	tutorModel "github.com/ksf-service/pkg/tutor/model"
	"github.com/stretchr/testify/require"
)

func TestSentencesTutorAdmin(t *testing.T) {
	var rows []tutorRow
	add := func(r ...tutorRow) { rows = append(rows, r...) }

	// ---- operations
	add(many2("admin", "tutor-start", "",
		"teach me how to create an operation", "show me how operations work", "please teach me about operations", "abeg teach me how to create an operation",
		"walk me through managing operations", "teach me how to archive an operation", "can you show me how to end an operation",
		"teach me how to creat an operaton", "show me how to start an operation", "start the operations lesson", "begin the run your operations lesson",
		"i want to learn how to create an operation", "teach me manage ops")...)

	// ---- the roster
	add(many2("admin", "tutor-start", "",
		"show me how the roster works", "teach me how to add people to the roster", "abeg show me how the roster works", "please walk me through the roster",
		"teach me how to make a team lead", "teach me how to appoint a gideon", "can you teach me the rostar", "teach me how to put people on an operation",
		"take me through the roster", "start the roster lesson", "i want to learn how to add to the roster")...)

	// ---- users
	add(many2("admin", "tutor-start", "",
		"teach me how to add a user", "show me how to reset a password", "please teach me about users", "abeg teach me how to suspend a user",
		"walk me through user management", "teach me how to reset someones password", "teach me how to add a usre", "show me how to create an account",
		"start the users lesson", "i want to learn how to find a person", "teach me how to add a new user")...)

	// ---- broadcasts
	add(many2("admin", "tutor-start", "",
		"walk me through broadcasts", "teach me how to send a broadcast", "abeg teach me how to send a broadcast", "please show me how the broadcast hub works",
		"teach me how to recall a broadcast", "teach me how to send a brodcast", "show me how to send an announcement", "teach me about emergency push",
		"begin the broadcast lesson", "i want to learn how to message everyone", "take me through broadcasts")...)

	// ---- the problem checks
	add(many2("admin", "tutor-start", "",
		"teach me how to turn off a check", "show me how to change a limit", "please teach me about problem checks", "abeg teach me what the system watches for",
		"walk me through the check limits", "teach me how to switch off a check", "teach me how to change the limits", "show me how to change what the system watches",
		"start the checks lesson", "i want to learn how to turn a check off", "take me through the check settings")...)

	// ---- the morning view
	add(many2("admin", "tutor-start", "",
		"teach me about the morning summary", "show me how the today section works", "please walk me through the morning view", "abeg teach me the morning notification",
		"teach me how to change the morning summary", "show me how is today looking", "start the morning lesson",
		"i want to learn the morning view", "teach me how to read the today section", "take me through the daily summary")...)

	// ---- teaching the app to the team
	add(many2("admin", "tutor-start", "",
		"teach me how to teach my people", "show me how to teach the app to my people", "please teach me how to train my team", "abeg teach me how to teach the team",
		"walk me through teaching my people", "teach me how to train my people", "teach me how to teach others", "start the teach the app lesson",
		"i want to learn how to train my staff", "teach me how to teach the app")...)

	// ---- the audit trail and who is online
	add(many2("admin", "tutor-start", "",
		"teach me about the audit trail", "show me how live status works", "please walk me through the audit logs", "abeg teach me how to see who is online",
		"teach me how to read the audit log", "teach me about system logs", "show me how to see whos online", "start the audit lesson",
		"i want to learn how to see who is online now", "take me through the live status")...)

	// ---- the same words as a plain lookup or a real task never become a lesson (no "teach me" lead-in)
	add(trNot("admin", "who is online"), trNot("admin", "show me the audit trail"), trNot("admin", "any problems?"), trNot("admin", "which checks are on?"),
		trNot("admin", "show me the roster"), trNot("admin", "send a broadcast"))
	add(tr("admin", "who has finished the check in lesson", "tutor-admin-progress"))

	require.GreaterOrEqual(t, len(rows), 90)
	checkSentencesWithLesson(t, rows)
}

// Every sentence above, said by someone who is not an Admin, never starts an Admin lesson: the tutor answers kindly that the
// lesson is not theirs, shows their own lessons, and no lesson is running afterwards.
func TestSentencesTutorAdminNotForOthers(t *testing.T) {
	w := tutorWorld(t)
	sentences := []string{
		"teach me how to create an operation", "show me how the roster works", "walk me through broadcasts", "teach me how to add a user",
		"teach me how to turn off a check", "teach me about the morning summary", "teach me how to teach my people", "teach me about the audit trail",
		"abeg teach me how to send a broadcast", "start the roster lesson",
	}
	for _, who := range []string{"member", "traffic", "lead", "secretary", "gideon", "guardian", "me"} {
		actor := w.actors[who]
		for _, s := range sentences {
			require.NoError(t, w.db.Exec("DELETE FROM tutor_progress").Error)
			require.NoError(t, w.db.Exec("DELETE FROM tutor_profile").Error)
			r := sayTo(t, actor, s)
			require.Equal(t, "tutor-start", r.Flow, "[%s] %q", who, s)
			require.Nil(t, activeOf(t, actor), "[%s] %q started a lesson", who, s)
			text := strings.ToLower(strings.Join(r.Messages, " "))
			require.Contains(t, text, "not one of yours", "[%s] %q", who, s)
			for _, l := range tutorModel.Lessons {
				if strings.HasPrefix(l.ID, "admin-") {
					for _, o := range r.Menu {
						require.NotEqual(t, "tutor-start-"+l.ID, o.Value, "[%s] %q offered the Admin lesson %s", who, s, l.ID)
					}
				}
			}
		}
	}
}

// The Admin's own lessons all exist, are offered to the Admin, and are offered to nobody else.
func TestAdminLessonsOfferedToAdminOnly(t *testing.T) {
	w := tutorWorld(t)
	ids := []string{"admin-operations", "admin-roster", "admin-users", "admin-broadcast", "admin-checks", "admin-morning", "admin-tutor", "admin-audit-and-people"}
	r := sayTo(t, w.actors["admin"], "teach me")
	require.Equal(t, "tutor-menu", r.Flow)
	for _, id := range ids {
		found := false
		for _, o := range r.Menu {
			if o.Value == "tutor-start-"+id {
				found = true
			}
		}
		require.True(t, found, "the Admin's lesson menu is missing %s", id)
	}
	for _, who := range []string{"member", "traffic", "secretary", "guardian"} {
		r := sayTo(t, w.actors[who], "teach me")
		for _, id := range ids {
			for _, o := range r.Menu {
				require.NotEqual(t, "tutor-start-"+id, o.Value, "[%s] was offered %s", who, id)
			}
		}
	}
}
