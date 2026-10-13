package usecase

// Everyday words for the Admin lessons (pkg/tutor/model/catalog_admin.go), plus the phrase rules that let an Admin ask for
// them. The general "teach me how ..." rule in routing_0_tutor.go steps aside whenever the sentence has a word like
// operation, roster, user or broadcast (those words usually mean a real task), so the Admin lessons, which are about exactly
// those things, need their own rules. They are put at the FRONT of the rule list and fire only when the sentence both starts
// like a request to be taught and names an Admin lesson. For anyone who is not an Admin the same sentence still starts the
// tutor, which kindly says the lesson is not theirs and lists theirs; it never starts the real task.

import (
	"strings"
)

func init() {
	tutorAliases["admin-operations"] = []string{
		"operations", "operation", "create an operation", "new operation", "make an operation", "manage ops", "manage operations", "run operations",
		"start an operation", "end an operation", "archive an operation", "scheduled operation", "scheduled operations", "operations control",
		"how operations work", "ops",
	}
	tutorAliases["admin-roster"] = []string{
		"roster", "rosters", "the roster", "rostar", "rooster", "team lead", "team leads", "add to roster", "add to the roster", "add people to an operation",
		"put people on an operation", "assign a gideon", "appoint a gideon", "assign gideon", "appoint gideon", "gideon", "who is on an operation",
	}
	tutorAliases["admin-users"] = []string{
		"users", "user", "usres", "usre", "add a user", "new user", "create a user", "reset a password", "reset password", "reset someones password",
		"reset a persons password", "suspend a user", "suspend someone", "user management", "accounts", "create an account", "find a person",
	}
	tutorAliases["admin-broadcast"] = []string{
		"broadcast", "broadcasts", "braodcast", "brodcast", "broadcast hub", "send a broadcast", "recall a broadcast", "announcement", "announcements",
		"message everyone", "send a message to everyone", "emergency push", "send an announcement",
	}
	tutorAliases["admin-checks"] = []string{
		"checks", "problem checks", "turn off a check", "switch off a check", "switch a check off", "turn a check off", "change a limit", "change the limits",
		"limits", "check limits", "what the system watches", "what the system watches for", "what the system looks for", "check settings",
	}
	tutorAliases["admin-morning"] = []string{
		"morning", "morning view", "morning summary", "daily morning summary", "daily summary", "the today section", "today section", "morning notification",
		"how is today looking", "how today is looking", "my morning", "morning briefing",
	}
	tutorAliases["admin-tutor"] = []string{
		"teach my people", "teach the app to my people", "teach the app to your people", "teach people", "teach the team", "teach my team", "train my people",
		"train my team", "train my staff", "teaching my people", "teaching the app", "teach others", "train others", "lessons for my people", "teach the app",
	}
	tutorAliases["admin-audit-and-people"] = []string{
		"audit", "audit trail", "audit logs", "audit log", "system logs", "live status", "who is online", "who is online now", "whos online", "online status",
		"who is online right now",
	}

	adminLessonNamed := func(c *phraseCtx) bool {
		return strings.HasPrefix(tutorLessonIn(c.norm), "admin-")
	}
	front := []phraseRule{
		rule(tutorTeachLead+`(?:teach me|teach us|show me how|show me around|walk me through|take me through|train me|help me learn|i want to learn|i need to learn|i wanna learn|lesson on|lesson about|lesson for|tutorial on|tutorial for|tutorial about)\b`, "tutor-start").
			needs(adminLessonNamed),
		rule(`\b(?:start|begin|open|do|take|launch|run|play)\b.*\b(?:lesson|tutorial|training)\b`, "tutor-start").
			veto(`\bwho\b|\bhow many\b`).
			needs(adminLessonNamed),
	}
	phraseRules = append(front, phraseRules...)
}
