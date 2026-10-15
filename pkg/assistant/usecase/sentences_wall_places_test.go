package usecase

// "Finance" as a PLACE or a group of people ("a letter to the finance office", "a meeting with the finance team") is
// Secretariat work, so the Admin gets the Secretariat line for it. Real money talk still gets the money refusal.

import (
	"strings"
	"testing"

	"github.com/ksf-service/pkg/assistant/model"
	"github.com/stretchr/testify/require"
)

func TestFinanceAsAPlaceReachesTheSecretariatLineNotTheMoneyOne(t *testing.T) {
	w := newFinanceWorld(t)
	admin := w.actors["admin"]
	place := []string{
		"send a letter to the finance office",
		"Send a letter to the Finance Office.",
		"letter to finance department",
		"write a letter to the finance team",
		"draft a letter to finance",
		"abeg write letter to finance department",
		"sned a letter to the finance office",
		"send a memo to the finance department",
		"send a notice to the finance team",
		"meeting with the finance team",
		"plan a meeting with the finance team",
		"schedule a meeting with the finance office",
		"meting with the finance team",
		"set up a meeting with the finance department tomorrow",
		"i want to have a meeting with the finance office",
	}
	for _, s := range place {
		forget(admin.ID)
		resetGuards()
		r, err := Message(admin, model.Request{Answer: s})
		require.NoError(t, err)
		require.Equal(t, "sec-refused", r.Flow, "%q -> %s", s, said(r))
		require.Contains(t, said(r), secretariatRefusal, s)
		require.NotContains(t, said(r), financeRefusal, s)
	}
	money := []string{
		"how much money do we have", "what is the balance", "did we pay musa", "finance report", "budget", "show me the finance report",
		"what is the bank balance", "the finance office budget", "how much money is in the finance office", "send a letter to the finance office asking how much money we have",
		"finance team expenses", "pay musa 15k", "letter about the budget",
	}
	for _, s := range money {
		forget(admin.ID)
		resetGuards()
		r, err := Message(admin, model.Request{Answer: s})
		require.NoError(t, err)
		require.Equal(t, []string{financeRefusal}, r.Messages, "%q must still get the money refusal, got %s", s, strings.Join(r.Messages, " | "))
	}
}
