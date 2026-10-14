package usecase

// 2026-10-14: the Secretariat is the Secretary's alone. The Secretary can speak to everyone in two ways: "announce"
// sends a NOTICE (read tracking), "broadcast" sends an ordinary Broadcast Hub message. The Admin only receives: asking
// for Secretariat work gets one plain refusal, while the receiving look-ups still work for the Admin like for anyone.
// See sentences_harness_test.go for how a row is read.

import "testing"

func TestSentencesAnnounce(t *testing.T) {
	rows := []sentenceCase{
		// ---------------- Secretary: announce = a Notice
		sc("secretary", "announce to everyone that the parade is on Friday", "sec-send-notice"),
		sc("secretary", "make an announcement to everybody", "sec-send-notice"),
		sc("secretary", "i want to announce something", "sec-send-notice"),
		sc("secretary", "announce", "sec-send-notice"),
		sc("secretary", "anounce to everyone", "sec-send-notice"),
		sc("secretary", "abeg announce say tomorrow no service", "sec-send-notice"),
		sc("secretary", "please announce the new venue to all", "sec-send-notice"),
		sc("secretary", "notify everyone about the change", "sec-send-notice"),
		sc("secretary", "send a notice to everyone", "sec-send-notice"),

		// ---------------- Secretary: broadcast = an ordinary Broadcast Hub message
		sc("secretary", "broadcast to everyone", "sec-broadcast-all"),
		sc("secretary", "send a broadcast to everyone", "sec-broadcast-all"),
		sc("secretary", "broadcast a message to all staff", "sec-broadcast-all"),
		sc("secretary", "message everyone", "sec-broadcast-all"),
		sc("secretary", "send everyone a message", "sec-broadcast-all"),
		sc("secretary", "use the broadcast hub", "sec-broadcast-all"),
		sc("secretary", "abeg broadcast to everybody say service don move", "sec-broadcast-all"),

		// ---------------- Secretary: the rest of her desk is untouched
		sc("secretary", "plan a meeting for Friday", "sec-plan-meeting"),
		sc("secretary", "write the minutes", "sec-minutes"),
		sc("secretary", "draft a letter to the police", "sec-draft-letter"),
		sc("secretary", "send the draft", "sec2-submit-document"),
		sc("secretary", "take attendance", "sec-roll-start"),

		// ---------------- Admin: not a Secretariat user, one plain refusal
		sc("admin", "plan a meeting", "sec-refused"),
		sc("admin", "schedule a meeting for Monday", "sec-refused"),
		sc("admin", "approve the letter", "sec-refused"),
		sc("admin", "is there a letter waiting for my approval", "sec-refused"),
		sc("admin", "send a notice", "sec-refused"),
		sc("admin", "send a circular to everyone", "sec-refused"),
		sc("admin", "take attendance", "sec-refused"),
		sc("admin", "start a roll call", "sec-refused"),
		sc("admin", "register a letter", "sec-refused"),
		sc("admin", "log a letter we received from the Mayor", "sec-refused"),
		sc("admin", "draft a letter to the police", "sec-refused"),
		sc("admin", "write the minutes of the meeting", "sec-refused"),
		sc("admin", "secretariat desk", "sec-refused"),
		sc("admin", "who is behind with actions", "sec-refused"),
		sc("admin", "plan a meting", "sec-refused"),
		sc("admin", "aprove the letter", "sec-refused"),

		// ---------------- Admin: what was sent to me is still answered, like for anyone
		sc("admin", "do i have any notices", "sec-my-notices"),
		sc("admin", "what notices did i get", "sec-my-notices"),
		sc("admin", "my actions", "sec-my-actions"),
		sc("admin", "what actions have i been given", "sec-my-actions"),
		sc("admin", "which meetings am i invited to", "sec-my-invites"),
		sc("admin", "what was decided at the last meeting", "sec-last-meeting"),

		// ---------------- Admin keeps his own broadcast
		sc("admin", "broadcast to everyone", "send-broadcast"),
		sc("admin", "announce to everyone", "send-broadcast"),

		// ---------------- Other roles are refused the Secretary's two ways to speak to everyone
		sc("member", "announce to everyone", ""),
		sc("member", "broadcast to everyone", ""),
		sc("guardian", "announce to everyone", ""),
		sc("me", "broadcast to everyone", ""),
	}
	checkSentences(t, rows)
}
