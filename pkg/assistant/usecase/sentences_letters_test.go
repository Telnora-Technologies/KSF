package usecase

// "Letters for me" (2026-10-15): every role asks what letters were sent to them. The Secretary's own letter work and the
// Admin's refusal for Secretariat work must stay exactly as they were.

import (
	"fmt"
	"strings"
	"testing"

	"github.com/ksf-service/pkg/assistant/model"
	secUsecase "github.com/ksf-service/pkg/secretariat/usecase"
	"github.com/stretchr/testify/require"
)

func TestSentencesMyLetters(t *testing.T) {
	var rows []sentenceCase
	asks := []string{
		"what letters did i get",
		"any letter for me",
		"my letters",
		"do i have any letter",
		"letters sent to me",
		"show me my letters",
		"did i get a letter",
		"abeg any letter for me",
		"wetin be my letters",
		"dem send me letter",
		"any new letters",
		"letters for me",
		"are there letters for me",
		"has the secretary sent me a letter",
		"any memo for me",
		"mi letters",
		"my leters",
		"any lettr for me",
	}
	for _, role := range []string{"admin", "member", "gideon", "lead", "guardian", "me", "traffic", "secretary"} {
		for _, s := range asks {
			rows = append(rows, sc(role, s, "sec-my-letters"))
		}
	}
	rows = append(rows,
		// guard rows: the Secretary's own letter work is untouched
		sc("secretary", "draft a letter to the police", "sec-draft-letter"),
		sc("secretary", "send the draft", "sec2-submit-document"),
		sc("secretary", "which letters are waiting for a reply", "sec-waiting"),
		// 2026-10-15: "letters" without "me/my" is NOT a look-up of my own letters
		sc("admin", "show me letters for approval", "sec-refused"),
		sc("admin", "list the letters", ""), // no longer taken for "my letters"
		// the Admin still gets the one refusal for Secretariat work
		sc("admin", "draft a letter to the police", "sec-refused"),
		sc("admin", "write a letter to Mia about the radios", "sec-refused"),
		sc("admin", "send a letter to the mayor", "sec-refused"),
		sc("admin", "register a letter", "sec-refused"),
		sc("admin", "approve the letter", "sec-refused"),
		sc("admin", "is there a letter waiting for my approval", "sec-refused"),
		sc("admin", "send a notice", "sec-refused"),
		// notices stay notices
		sc("admin", "do i have any notices", "sec-my-notices"),
		sc("member", "do i have any notices", "sec-my-notices"),
	)
	checkSentences(t, rows)
}

func TestMyLettersAnswerShowsCountAndSubjects(t *testing.T) {
	w := newSentenceWorld(t)
	member, admin, sec := w.actors["member"], w.actors["admin"], w.actors["secretary"]
	r, err := Message(member, model.Request{Answer: "my letters"})
	require.NoError(t, err)
	require.Contains(t, strings.Join(r.Messages, " "), "No letters have been sent to you.")

	for i, subj := range []string{"First posting", "Second posting"} {
		d, err := secUsecase.DraftDocument(sec, secUsecase.DocIn{Kind: "letter", Template: "blank", Subject: subj, To: "Kemi", Body: "Dear Kemi, see the posting.",
			Audience: fmt.Sprintf("user:%d,%d", member.ID, admin.ID)})
		require.NoError(t, err, i)
		_, _, err = secUsecase.SubmitDocument(sec, d.ID)
		require.NoError(t, err)
	}
	forget(member.ID)
	r, err = Message(member, model.Request{Answer: "any letter for me"})
	require.NoError(t, err)
	said := strings.Join(r.Messages, " ")
	require.Contains(t, said, "2 new letter")
	require.Contains(t, said, "First posting")
	require.Contains(t, said, "Second posting")
	require.Contains(t, said, "For you")
	require.NotContains(t, said, "see the posting", "the Assistant never reads out the letter itself")
	forget(admin.ID)
	r, err = Message(admin, model.Request{Answer: "what letters did i get"})
	require.NoError(t, err)
	require.Contains(t, strings.Join(r.Messages, " "), "2 new letter")
}
