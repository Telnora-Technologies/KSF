package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	secUsecase "github.com/ksf-service/pkg/secretariat/usecase"
	"github.com/stretchr/testify/require"
)

func TestSpokenWordsAreTidied(t *testing.T) {
	db := asstDB(t)
	op := opModel.Operations{Name: "Operation Twenty One", Venue: "v", EventDate: time.Now().Format("2006-01-02"), CreatorId: 1, Status: "active"}
	require.NoError(t, db.Create(&op).Error)
	cases := map[string]string{
		"um issue twenty vests to Mia Obi":                 "issue 20 vests to Mia Obi",
		"uh, add two hundred and fifty torches":            "add 250 torches",
		"they went one by one":                             "they went one by one",
		"send ten radios comma five vests":                 "send 10 radios, 5 vests",
		"action colon Mia dash confirm radios dash friday": "action: Mia - confirm radios - friday",
		"show Operation Twenty One":                        "show Operation Twenty One",
		"three thousand":                                   "3000",
	}
	for in, want := range cases {
		require.Equal(t, want, cleanSpoken(db, "", in), in)
	}
	require.Contains(t, cleanSpoken(db, "sec-minutes", "decided use the gate new line action Mia"), "//", "new line means a new minutes line")
	require.NotContains(t, cleanSpoken(db, "inv-issue", "new line"), "//")
}

// planMeetingToSummary runs the Secretary through the meeting questions up to the summary.
func planMeetingToSummary(t *testing.T, w secW) model.Response {
	r := say(t, w.sec, "plan a meeting")
	require.Equal(t, "sec-plan-meeting", r.Flow, said(r))
	r = send(t, w.sec, r, "Weekly briefing", "", false)
	r = send(t, w.sec, r, time.Now().In(timeutilWAT()).AddDate(0, 0, 3).Format("2006-01-02"), "", false)
	r = send(t, w.sec, r, "10:00", "", false)
	r = send(t, w.sec, r, "Mia, Tom", "", false)
	r = send(t, w.sec, r, "", model.Skip, false)
	require.True(t, r.NeedsConfirm, said(r))
	return r
}

func TestACorrectionChangesOnlyThatAnswerAndShowsTheSummaryAgain(t *testing.T) {
	w := newSecAsstWorld(t)
	r := planMeetingToSummary(t, w)
	require.NotEmpty(t, r.Understood, "the answers so far are shown as chips")
	require.True(t, strings.HasPrefix(r.Understood[0].Value, "edit:"))
	require.NotEmpty(t, r.Extras)

	r = send(t, w.sec, r, "change the date to friday", "", false)
	want, _ := secUsecase.ParseDue("friday", time.Now())
	require.Equal(t, want, r.Fields["date"], said(r))
	require.Contains(t, said(r), "Changed: Date")
	require.True(t, r.NeedsConfirm, "the summary is shown again")
	require.Equal(t, "Weekly briefing", r.Fields["title"], "nothing else changed")

	r = send(t, w.sec, r, "add Sam too", "", false)
	require.Contains(t, r.Fields["people"], "Sam")
	require.Contains(t, r.Fields["people"], "Mia")
	r = send(t, w.sec, r, "remove Tom", "", false)
	require.NotContains(t, r.Fields["people"], "Tom")
	require.Contains(t, r.Fields["people"], "Mia")

	r = send(t, w.sec, r, "change the time to 2 pm", "", false)
	require.Equal(t, "14:00", r.Fields["time"], said(r))
}

func TestGoBackStartAgainAndCancel(t *testing.T) {
	w := newSecAsstWorld(t)
	r := planMeetingToSummary(t, w)
	r = send(t, w.sec, r, "go back", "", false)
	require.NotNil(t, r.Ask)
	require.Equal(t, "venue", r.Ask.Field, "back to the last question answered")
	r = send(t, w.sec, r, "start again", "", false)
	require.NotNil(t, r.Ask)
	require.Equal(t, "title", r.Ask.Field)
	require.NotContains(t, r.Fields, "date", "everything was cleared")
	r = send(t, w.sec, r, "never mind", "", false)
	require.True(t, r.Done)
	require.Contains(t, said(r), "I stopped")
}

func TestWhyExplainsTheQuestionAndTheSummary(t *testing.T) {
	w := newSecAsstWorld(t)
	r := say(t, w.sec, "plan a meeting")
	r = send(t, w.sec, r, "why", "", false)
	require.Contains(t, said(r), "Why I am asking")
	require.NotNil(t, r.Ask, "it goes back to the question")
	r = planMeetingToSummary(t, w)
	r = send(t, w.sec, r, "why?", "", false)
	require.Contains(t, said(r), "Why I show this first")
	require.Contains(t, said(r), "Who can do this")
}

func TestTappingAChipAsksThatQuestionAgain(t *testing.T) {
	w := newSecAsstWorld(t)
	r := planMeetingToSummary(t, w)
	r = send(t, w.sec, r, "", "edit:venue", false)
	require.NotNil(t, r.Ask)
	require.Equal(t, "venue", r.Ask.Field)
}

func TestAnythingTypedAtTheSummaryIsNeverIgnored(t *testing.T) {
	w := newSecAsstWorld(t)
	r := planMeetingToSummary(t, w)
	r = send(t, w.sec, r, "banana", "", false)
	require.True(t, r.NeedsConfirm)
	require.Contains(t, said(r), "did not understand that as a change")
}

func TestACorrectionNeverLetsAnOrdinaryAnswerBeMisread(t *testing.T) {
	w := newSecAsstWorld(t)
	r := say(t, w.sec, "plan a meeting")
	// a title that starts with a cue word is still just a title
	r = send(t, w.sec, r, "No more delays: planning", "", false)
	require.Equal(t, "No more delays: planning", r.Fields["title"])
}

func TestTheGuardianCorrectsAQuantityAndAPerson(t *testing.T) {
	w := newInvAsstWorld(t)
	tom := asstUser(t, w.db, "Tom", "Ade", "tom.ade")
	r := say(t, w.g, "add 50 vests")
	r = send(t, w.g, r, "", "counted", false)
	r = send(t, w.g, r, "", model.Skip, false)
	yes(t, w.g, r)
	r = say(t, w.g, "issue 10 vests to Mia Obi")
	r = send(t, w.g, r, "", model.Skip, false)
	require.Contains(t, strings.Join(r.Summary, " "), "Issue 10 Vest to Mia Obi")

	r = send(t, w.g, r, "make it 20", "", false)
	require.Equal(t, "20", r.Fields["quantity"], said(r))
	require.Contains(t, strings.Join(r.Summary, " "), "Issue 20 Vest")

	r = send(t, w.g, r, "no, Tom Ade", "", false)
	require.Equal(t, idText(tom.ID), r.Fields["person"], said(r))
	r = send(t, w.g, r, "not Tom, Mia Obi", "", false)
	require.Equal(t, idText(w.mia.ID), r.Fields["person"], said(r))
	r = yes(t, w.g, r)
	require.Contains(t, said(r), "Issued 20 Vest to Mia Obi")
}

func TestSeveralTasksFromOneSentenceRunOneAfterAnother(t *testing.T) {
	w := newSecAsstWorld(t)
	require.NoError(t, w.db.Create(&secModel.Action{Text: "book the hall", OwnerID: w.mia.ID, DueDate: "2099-01-01", Status: secModel.ActionOpen, CreatedBy: w.sec.ID}).Error)
	r := say(t, w.sec, "what actions are open and then show my desk")
	require.Contains(t, said(r), "I can do these 2 things", said(r))
	require.Contains(t, said(r), "book the hall", "the first task ran")
	require.Contains(t, said(r), "Next on your list", "then the second began")
}
