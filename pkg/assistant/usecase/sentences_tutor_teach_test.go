package usecase

import "testing"

// Plain "teach me ..." sentences that contain words like incident, team, request or message used to be sent to something
// else (the Guide or the real action). A clear request to be taught now reaches the lesson.
func TestSentencesTutorTeachWithBusyWords(t *testing.T) {
	checkSentences(t, []sentenceCase{
		sc("member", "teach me how to report an incident", "tutor-start"),
		sc("member", "show me how to report an incident", "tutor-start"),
		sc("member", "walk me through reporting an incident", "tutor-start"),
		sc("member", "abeg teach me how to report incident", "tutor-start"),
		sc("lead", "teach me how to ask my team for a routine check", "tutor-start"),
		sc("lead", "show me how to ask my team for a routine check", "tutor-start"),
		sc("lead", "walk me through messaging my team", "tutor-start"),
		sc("gideon", "teach me how to message my team", "tutor-start"),
		sc("gideon", "show me how to ask for equipment", "tutor-start"),
		sc("secretary", "teach me how to plan a meeting", "tutor-start"),
		sc("secretary", "teach me how to write the minutes", "tutor-start"),
		sc("guardian", "teach me how to issue equipment", "tutor-start"),
		sc("guardian", "show me how to answer an equipment request", "tutor-start"),
		sc("admin", "teach me how to create an operation", "tutor-start"),
		sc("admin", "show me how to send a broadcast", "tutor-start"),
		// the same words WITHOUT asking to be taught keep their normal meaning
		sc("admin", "send a broadcast", "send-broadcast"),
		sc("guardian", "issue 10 vests to Mia", "inv-issue"),
		sc("member", "how many incidents are open", "my-incidents"),
	})
}
