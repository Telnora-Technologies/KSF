package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	secUsecase "github.com/ksf-service/pkg/secretariat/usecase"
	"github.com/stretchr/testify/require"
)

func addAct(t *testing.T, w secW, text string, owner uint, due string) secModel.Action {
	a := secModel.Action{Text: text, OwnerID: owner, DueDate: due, Status: secModel.ActionOpen, CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&a).Error)
	return a
}

func TestWhatMattersMostIsRankedWithReasonsAndTapToFix(t *testing.T) {
	w := newSecAsstWorld(t)
	late := addAct(t, w, "deliver the radios", w.tom.ID, "2020-01-01")
	x := addAct(t, w, "lay the cable", w.mia.ID, "2099-01-01")
	_, err := secUsecase.SetDependency(w.sec, x.ID, late.ID)
	require.NoError(t, err)
	require.NoError(t, w.db.Create(&secModel.Document{Kind: "letter", Subject: "Venue change", Body: "x", Status: secModel.DocAwaiting, CreatedBy: w.sec.ID}).Error)

	for _, s := range []string{"What matters most today?", "what should I do first", "where do I start", "what is most urgent", "top priorities"} {
		fl := pickFlow(w.db, w.sec, s)
		require.NotNil(t, fl, s)
		require.Equal(t, "sec-priorities", fl.ID, s)
	}
	r := say(t, w.sec, "What matters most today?")
	all := said(r)
	require.Contains(t, all, "Most important first")
	require.Contains(t, all, "1. Overdue: deliver the radios")
	require.Contains(t, all, "Why:")
	require.Contains(t, all, "1 other action(s) cannot start until it is done")
	require.NotEmpty(t, r.Menu)

	// the Admin can tap straight through to approving the letter
	ra := say(t, w.admin, "What matters most today?")
	found := false
	for _, o := range ra.Menu {
		if o.Flow == "sec-approve" {
			found = true
		}
	}
	require.True(t, found, said(ra))
	// a Gideon cannot ask
	_, err = Message(w.gideon, model.Request{Flow: "sec-priorities"})
	require.Error(t, err)
}

func TestPatternsFlowAnswersHonestlyEitherWay(t *testing.T) {
	w := newSecAsstWorld(t)
	r := say(t, w.sec, "what keeps slipping?")
	require.Equal(t, "sec-patterns", r.Flow, said(r))
	require.Contains(t, said(r), "No repeated delays found")
	moved := addAct(t, w, "confirm the permit", w.mia.ID, "2099-01-01")
	for _, d := range []string{"2099-02-01", "2099-03-01"} {
		_, err := secUsecase.Reassign(w.sec, moved.ID, 0, d)
		require.NoError(t, err)
	}
	r = say(t, w.sec, "any patterns of repeated delays")
	require.Equal(t, "sec-patterns", r.Flow, said(r))
	require.Contains(t, said(r), "has had its date moved 2 times")
}

func TestHistoryOfASubjectFromTheMatterThread(t *testing.T) {
	w := newSecAsstWorld(t)
	m := secModel.Meeting{Title: "Lekki gate briefing", StartsAt: time.Now().AddDate(0, 0, -5), Status: secModel.MeetHeld, CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&m).Error)
	addAct(t, w, "confirm Lekki gate keys", w.mia.ID, "2099-01-01")
	_, _, err := secUsecase.CreateMatter(w.sec, "Lekki gate arrangements", "", 0)
	require.NoError(t, err)

	for _, s := range []string{"what is the history of the Lekki gate", "trace the Lekki gate", "what has happened with the Lekki gate", "give me everything about the Lekki gate"} {
		fl := pickFlow(w.db, w.sec, s)
		require.NotNil(t, fl, s)
		require.Equal(t, "sec-matter-history", fl.ID, s)
	}
	r := say(t, w.sec, "what is the history of the Lekki gate")
	all := said(r)
	require.Contains(t, all, "Lekki gate arrangements (open)")
	require.Contains(t, all, "Meeting held: Lekki gate briefing")
	require.Contains(t, all, "Action: confirm Lekki gate keys")

	// no such matter: it says so and offers to open one
	r = say(t, w.sec, "what is the history of the parade route")
	require.Equal(t, "sec-matter-history", r.Flow, said(r))
	require.Contains(t, said(r), "no matter with that name")
	offered := false
	for _, o := range r.Menu {
		if o.Flow == "sec-matter-start" {
			offered = true
		}
	}
	require.True(t, offered)

	// opening a matter through the Assistant gathers what is already there
	r = say(t, w.sec, "open a matter called Parade route planning")
	require.Equal(t, "sec-matter-start", r.Flow, said(r))
}

func TestSayingOneActionWaitsForAnother(t *testing.T) {
	w := newSecAsstWorld(t)
	a := addAct(t, w, "deliver the radios", w.tom.ID, "2099-01-01")
	b := addAct(t, w, "lay the cable", w.mia.ID, "2099-01-01")
	r := say(t, w.sec, "the cable job is blocked by the radios")
	require.Equal(t, "sec-block", r.Flow, said(r))
	r = send(t, w.sec, r, "", idText(b.ID), false)
	require.Equal(t, "after", r.Ask.Field)
	for _, o := range r.Ask.Options {
		require.NotEqual(t, idText(b.ID), o.Value, "it cannot wait for itself")
	}
	r = send(t, w.sec, r, "", idText(a.ID), false)
	require.True(t, r.NeedsConfirm, said(r))
	r = yes(t, w.sec, r)
	require.Contains(t, said(r), "now waits for")
	var got secModel.Action
	w.db.First(&got, b.ID)
	require.Equal(t, a.ID, got.BlockedByID)
	// the open-actions answer now shows it and what to do next
	r = say(t, w.sec, "Which tasks are still open?")
	require.Contains(t, said(r), "waiting for deliver the radios")
}

func TestTheAdminSeesWhatToCheckBeforeApproving(t *testing.T) {
	w := newSecAsstWorld(t)
	d := secModel.Document{Kind: "letter", Subject: "Parade permit", To: "", Body: "Dear [name], please act.", Status: secModel.DocAwaiting, CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&d).Error)
	r := say(t, w.admin, "approve the letter")
	require.Equal(t, "sec-approve", r.Flow, said(r))
	r = send(t, w.admin, r, "", idText(d.ID), false)
	r = send(t, w.admin, r, "", "approve", false)
	require.True(t, r.NeedsConfirm, said(r))
	sum := strings.Join(r.Summary, "\n")
	require.Contains(t, sum, "Written by Sade Secretary")
	require.Contains(t, sum, "Check: Some blanks in square brackets")
	require.Contains(t, sum, "Check: Nobody is named as the addressee")
	require.Contains(t, sum, "Approve the letter")
}
