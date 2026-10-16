package usecase

// The sentence table for the protected Finance seat (see sentences_harness_test.go). Holders ask who holds the seat
// and whether a change is waiting; "hand over my seat" and "approve the change" only point to the Seat screen (the
// seat code is never taken in chat). Everybody else gets nothing of Finance. The Admin's "make X the finance
// steward" is the role task, which now sends a proposal.

import (
	"github.com/ksf-service/pkg/assistant/model"
	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestSentencesFinanceSeat(t *testing.T) {
	var f finRows
	f.both("fin-seat-who",
		"who holds the seat", "who holds the finance seat", "who has the finance seat", "who is on the finance seat", "who are the finance holders", "who is the finance steward",
		"who are the stewards", "who holds finance", "who else holds the seat", "who is holding the finance seat", "whoo holds the seat",
	)
	f.both("fin-seat-waiting",
		"any seat changes waiting", "any seat changes", "are there any seat changes", "is there a seat change waiting", "show seat changes", "seat changes pending",
		"any proposals waiting", "what seat requests are waiting", "check seat proposals", "waiting for my approval",
	)
	f.both("fin-seat-handover",
		"hand over my seat", "i want to hand over my seat", "step down from the seat", "i want to step down", "i would like to resign from the finance seat", "give up my seat",
		"handover my seat", "i want to leave the finance seat", "vacate my seat", "hand over my finance seat",
	)
	f.both("fin-seat-approve",
		"approve the change", "approve the seat change", "approve the proposal", "i want to approve the change", "approve the new holder", "refuse the seat change",
		"approve that change",
	)
	// how to: the Guide answers, no action starts
	f.both("", "how do i hand over my seat", "how do i approve a seat change", "how can i step down from the seat")
	// payments and advances are not swallowed by the seat words
	f.both("fin-held", "who holds advances")
	f.both("fin-pay", "paid musa 15k for fuel")
	// nobody outside Finance starts any seat flow
	f.others("", []string{"member", "traffic", "lead", "gideon", "guardian", "secretary", "me"},
		"who holds the seat", "any seat changes waiting", "hand over my seat")
	f.others("", []string{"member", "traffic", "lead", "gideon", "secretary", "me"}, "approve the change")

	w := financeSentenceWorld(t)
	misses, todo, _ := runSentences(t, w.sentenceWorld, f.rows)
	t.Logf("%d sentences, %d misses, %d todo", len(f.rows), len(misses), len(todo))
	if len(todo) > 0 {
		t.Logf("todo:\n  %s", strings.Join(todo, "\n  "))
	}
	if len(misses) > 0 {
		t.Errorf("%d sentence(s) reached the wrong task:\n  %s", len(misses), strings.Join(misses, "\n  "))
	}
	require.GreaterOrEqual(t, len(f.rows), 100)
}

// The Admin's Assistant cannot change the seat: it sends a proposal (or is refused), and says so.
func TestAdminAssistantFinanceRoleIsOnlyAProposal(t *testing.T) {
	w := financeSentenceWorld(t)
	prev := userModel.SeatHooks
	userModel.SeatHooks = userModel.FinanceSeatHooks{Propose: finUsecase.ProposeFromAdmin}
	defer func() { userModel.SeatHooks = prev }()
	admin := w.actors["admin"]
	kemi := w.actors["member"]
	fl := findFlow("adm-user-roles")
	require.NotNil(t, fl)
	f := fields{"role_action": "grant", "role": "finance", "person": strconv.Itoa(int(kemi.ID))}
	withActor(f, admin)
	sum := strings.Join(fl.Summary(w.db, f), " ")
	require.Contains(t, sum, "Ask the Finance holders")
	require.Contains(t, sum, "I cannot give the seat myself")

	// Two holders already: the seat is full, so the request is refused in plain words and nothing changes.
	_, err := fl.Execute(w.db, admin, f)
	require.Error(t, err)
	require.Contains(t, err.Error(), "Only two people can hold the Finance role")
	var n int64
	w.db.Table("user_roles").Joins("JOIN roles ON roles.id = user_roles.role_id").Where("roles.name = ? AND user_roles.user_id = ?", "finance", kemi.ID).Count(&n)
	require.EqualValues(t, 0, n)

	// Taking the role from a holder is a proposal too, never a direct removal.
	fin2 := w.actors["fin2"]
	f2 := fields{"role_action": "revoke", "role": "finance", "person": strconv.Itoa(int(fin2.ID))}
	withActor(f2, admin)
	require.Contains(t, strings.Join(fl.Summary(w.db, f2), " "), "Ask the Finance holders to take the Finance seat")
	res, err := fl.Execute(w.db, admin, f2)
	require.NoError(t, err)
	require.Contains(t, strings.Join(res.Messages, " "), "Nothing changes until they approve")
	require.Equal(t, "1", f2["seat_proposed"])
	require.Contains(t, strings.Join(fl.Verify(w.db, admin, f2), " "), "waiting for the Finance holders")
	n = 0
	w.db.Table("user_roles").Joins("JOIN roles ON roles.id = user_roles.role_id").Where("roles.name = ? AND user_roles.user_id = ?", "finance", fin2.ID).Count(&n)
	require.EqualValues(t, 1, n, "still a holder")
}

// A holder on a phone that is not their registered Finance phone is sent to the Seat screen, not answered.
func TestAssistantFinanceNeedsTheRegisteredPhone(t *testing.T) {
	w := financeSentenceWorld(t)
	fin1 := w.actors["fin1"]
	_, err := finUsecase.SetSeatCode(fin1, "my-seat-code", "phone-1")
	require.NoError(t, err)
	fin1.DeviceChecked, fin1.DeviceID = true, "phone-2"
	forget(fin1.ID)
	resetGuards()
	r, err := Message(fin1, model.Request{Answer: "how much money do we have"})
	require.NoError(t, err)
	require.Len(t, r.Messages, 1)
	require.Contains(t, r.Messages[0], "This is not your registered Finance phone")
	require.Contains(t, r.Messages[0], "I cannot take your seat code here")
	r, err = Message(fin1, model.Request{Flow: "fin-balance"})
	require.NoError(t, err)
	require.Contains(t, r.Messages[0], "not your registered Finance phone")
	// The right phone gets the normal answer.
	fin1.DeviceID = "phone-1"
	forget(fin1.ID)
	r, err = Message(fin1, model.Request{Answer: "who holds the seat"})
	require.NoError(t, err)
	require.Contains(t, strings.Join(r.Messages, " "), "held by")
	require.NotContains(t, strings.Join(r.Messages, " "), "my-seat-code")
	// An old app that sends no id at all is told to update.
	fin1.DeviceID = ""
	forget(fin1.ID)
	r, err = Message(fin1, model.Request{Answer: "how much money do we have"})
	require.NoError(t, err)
	require.Contains(t, r.Messages[0], "Update your app to use Finance.")
}
