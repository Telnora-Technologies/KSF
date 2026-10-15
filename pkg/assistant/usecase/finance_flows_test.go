package usecase

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	finModel "github.com/ksf-service/pkg/finance/model"
	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	notifModel "github.com/ksf-service/pkg/notifications/model"
	"github.com/stretchr/testify/require"
)

func inWAT(d time.Time) string { return d.In(time.FixedZone("WAT", 3600)).Format("2006-01-02") }

// pay records a payment straight through the Finance module (set-up for a test).
func (w financeWorld) pay(t *testing.T, payee string, kobo int64, cat string, daysAgo int) finUsecase.EntryView {
	t.Helper()
	date := inWAT(time.Now().AddDate(0, 0, -daysAgo))
	ev, err := finUsecase.RecordPayment(w.fin1, finUsecase.PaymentIn{Payee: payee, Amount: finAmount(kobo), Date: date, AccountID: w.cash.ID, CategoryID: w.cats[cat]})
	require.NoError(t, err)
	return ev
}

// confirmed walks one request all the way: the first sentence, then answers to whatever is asked, then Yes.
func (w financeWorld) confirmed(t *testing.T, who, text string, answers ...string) model.Response {
	t.Helper()
	r := w.start(t, who, text)
	for _, a := range answers {
		require.NotNil(t, r.Ask, "no question left for the answer %q: %s", a, all(r))
		if len(r.Ask.Options) > 0 {
			picked := false
			for _, o := range r.Ask.Options {
				if strings.EqualFold(o.Label, a) || o.Value == a {
					r = w.tap(t, who, r, o.Value)
					picked = true
					break
				}
			}
			if picked {
				continue
			}
		}
		r = w.say(t, who, r, a)
	}
	require.True(t, r.NeedsConfirm, "expected a summary to confirm: %s", all(r))
	return w.yes(t, who, r)
}

func TestFinPayEndToEnd(t *testing.T) {
	w := newFinanceWorld(t)
	r := w.start(t, "fin1", "paid musa 15k for fuel")
	require.Equal(t, "fin-pay", r.Flow)
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "₦15,000 to Musa")
	require.Contains(t, all(r), "Transport")
	require.Equal(t, int64(10000000), w.balance(t, w.cash.ID), "nothing is written before Yes")

	summary := r
	r = w.yes(t, "fin1", r)
	require.True(t, r.Done)
	require.Contains(t, all(r), "Recorded: ₦15,000 paid to Musa from Cash on hand (Transport)")
	require.Contains(t, all(r), "Checked: entry #")
	require.Contains(t, all(r), "receipt photo is due by")
	require.Equal(t, int64(10000000-1500000), w.balance(t, w.cash.ID))

	// the same Yes again does not pay twice
	again := w.yes(t, "fin1", summary)
	require.Contains(t, all(again), "already done")
	require.Equal(t, int64(10000000-1500000), w.balance(t, w.cash.ID))

	// the ledger line is what was asked, and it names the holder
	page, err := finUsecase.ListLedger(w.fin1, finUsecase.LedgerFilter{Kind: "expense"})
	require.NoError(t, err)
	require.Len(t, page.Items, 1)
	e := page.Items[0]
	require.Equal(t, "Musa", e.Counterparty)
	require.Equal(t, w.cats["Transport"], *e.CategoryID)
	require.Equal(t, "fuel", e.Note)
	require.Equal(t, "Faith Steward", e.CreatedByName)
}

func TestFinTwoHoldersBothCanActAndAreNamed(t *testing.T) {
	w := newFinanceWorld(t)
	w.confirmed(t, "fin1", "paid musa 5k for fuel")
	w.confirmed(t, "fin2", "paid kemi 7k for airtime")
	require.Equal(t, int64(10000000-500000-700000), w.balance(t, w.cash.ID))
	page, err := finUsecase.ListLedger(w.fin1, finUsecase.LedgerFilter{Kind: "expense"})
	require.NoError(t, err)
	names := map[string]string{}
	for _, e := range page.Items {
		names[e.Counterparty] = e.CreatedByName
	}
	require.Equal(t, "Faith Steward", names["Musa"])
	require.Equal(t, "Felix Steward", names["Kemi"])
	// each action is named in Finance's own audit trail
	audit, err := finUsecase.ListAudit(w.fin2, 1, 100)
	require.NoError(t, err)
	byUser := map[string]bool{}
	for _, a := range audit.Items {
		byUser[a.UserName] = true
	}
	require.True(t, byUser["Faith Steward"] && byUser["Felix Steward"], "%v", byUser)
}

func TestFinPayAskedStepByStep(t *testing.T) {
	w := newFinanceWorld(t)
	r, err := Message(w.actors["fin1"], model.Request{Flow: "fin-pay"})
	require.NoError(t, err)
	require.Equal(t, "fin-pay", r.Flow)
	require.Equal(t, "payee", r.Ask.Field)
	r = w.say(t, "fin1", r, "Mama Put Foods")
	require.Equal(t, "amount", r.Ask.Field)
	r = w.say(t, "fin1", r, "fiften thousnd")
	require.Equal(t, "category", r.Ask.Field)
	require.NotEmpty(t, r.Ask.Options)
	r = w.say(t, "fin1", r, "welfare")
	require.Equal(t, "account", r.Ask.Field)
	r = w.say(t, "fin1", r, "the bank")
	require.Equal(t, "date", r.Ask.Field)
	r = w.tap(t, "fin1", r, "yesterday")
	require.Equal(t, "note", r.Ask.Field)
	r = w.tap(t, "fin1", r, model.Skip)
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "₦15,000 to Mama Put Foods, from GTB Bank")
	require.Contains(t, all(r), "Category: Welfare. Day: yesterday")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "Recorded")
	require.Equal(t, int64(50000000-1500000), w.balance(t, w.bank.ID))
}

func TestFinAmountThatIsOnlyAGuessIsQueried(t *testing.T) {
	w := newFinanceWorld(t)
	r := w.start(t, "fin1", "paid musa 15 000 for fuel")
	require.True(t, r.NeedsConfirm)
	require.Contains(t, all(r), "Did you mean ₦15,000?")
	r = w.start(t, "fin1", "paid musa 15 for fuel")
	require.Contains(t, all(r), "Did you mean ₦15?")
	r = w.start(t, "fin1", "paid musa 10 grand for fuel")
	require.Equal(t, "amount", r.Ask.Field)
	require.Contains(t, all(r), "only work in naira")
	r = w.say(t, "fin1", r, "ten grand")
	require.Equal(t, "amount", r.Ask.Field)
	r = w.say(t, "fin1", r, "ten thousand")
	require.True(t, r.NeedsConfirm, all(r))
	require.Equal(t, "₦10,000", r.Fields["amount"])
}

func TestFinDuplicateGuardAndUnusualAmount(t *testing.T) {
	w := newFinanceWorld(t)
	w.confirmed(t, "fin1", "paid musa 15k for fuel")
	r := w.start(t, "fin1", "paid musa 15k for fuel")
	require.True(t, r.NeedsConfirm)
	require.Contains(t, all(r), "You paid Musa ₦15,000 today")
	require.Contains(t, all(r), "Same again?")
	// a different amount is not a duplicate
	r = w.start(t, "fin1", "paid musa 40k for fuel")
	require.NotContains(t, all(r), "Same again?")

	// the usual for Mama Put is about 3,000: 6 earlier payments, then 90,000
	for i := 0; i < 6; i++ {
		w.pay(t, "Mama Put", int64(300000+i*10000), "Welfare", 20+i)
	}
	r = w.start(t, "fin1", "paid mama put 90k for welfare")
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "far above the usual for payments to Mama Put")
	require.Contains(t, all(r), "from 6 earlier ones")
	r = w.start(t, "fin1", "paid mama put 3k for welfare")
	require.NotContains(t, all(r), "far above the usual")
}

func TestFinAccountThatWouldGoNegativeIsExplainedAndRefused(t *testing.T) {
	w := newFinanceWorld(t)
	r := w.start(t, "fin1", "paid the generator man 200k for generator repair from cash")
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "That would take Cash on hand below zero. It has ₦100,000 now.")
	require.Contains(t, all(r), "Other accounts hold enough in total")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "I could not do that")
	require.Contains(t, all(r), "below zero")
	require.Equal(t, int64(10000000), w.balance(t, w.cash.ID))
}

func TestFinBudgetPassedIsExplainedWithTheNumbers(t *testing.T) {
	w := newFinanceWorld(t)
	_, err := finUsecase.CreateBudget(w.fin1, finUsecase.BudgetIn{Scope: "category", Period: finToday().Format("2006-01"), Amount: finAmount(3000000), CategoryID: w.cats["Transport"]})
	require.NoError(t, err)
	w.pay(t, "Musa", 2000000, "Transport", 1)
	r := w.start(t, "fin1", "paid driver 15k for fuel")
	require.Contains(t, all(r), "over its")
	require.Contains(t, all(r), "₦20,000 spent of ₦30,000")
}

func TestFinClosedMonthIsRefusedAndExplained(t *testing.T) {
	w := newFinanceWorld(t)
	last := time.Now().AddDate(0, -1, 0)
	day := inWAT(time.Date(last.Year(), last.Month(), 5, 12, 0, 0, 0, time.UTC))
	_, err := finUsecase.RecordPayment(w.fin1, finUsecase.PaymentIn{Payee: "Old", Amount: finAmount(100000), Date: day, AccountID: w.cash.ID, CategoryID: w.cats["Other"]})
	require.NoError(t, err)
	_, err = finUsecase.CloseMonth(w.fin1, day[:7], "")
	require.NoError(t, err)
	r := w.start(t, "fin1", "paid musa 5k for fuel on "+day)
	require.Contains(t, all(r), "is closed, so nothing can be added to it")
	require.Equal(t, "date", r.Ask.Field, "the date is asked again")
}

func TestFinIncome(t *testing.T) {
	w := newFinanceWorld(t)
	r := w.start(t, "fin1", "received 50k from mrs ade into the bank")
	require.Equal(t, "fin-income", r.Flow)
	require.Equal(t, "category", r.Ask.Field, all(r))
	r = w.say(t, "fin1", r, "contributions")
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "Record ₦50,000 received from Mrs Ade, into GTB Bank")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "Recorded: ₦50,000 received from Mrs Ade into GTB Bank (Contributions)")
	require.Contains(t, all(r), "receipt number KSF-")
	require.Equal(t, int64(50000000+5000000), w.balance(t, w.bank.ID))

	// the kind of money is worked out from the words
	r = w.start(t, "fin1", "donation of 20k from ade")
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "Donations")
	// the church
	r = w.start(t, "fin1", "received 100k from the church")
	require.Equal(t, "fin-income", r.Flow)
	require.Contains(t, all(r), "Koinonia Global")
	require.Contains(t, all(r), "Church allocation")
	r = w.start(t, "fin1", "church sent 100k")
	require.Equal(t, "fin-allocation", r.Flow)
}

func TestFinTransfer(t *testing.T) {
	w := newFinanceWorld(t)
	w.confirmed(t, "fin1", "move 40k from cash to the bank")
	require.Equal(t, int64(10000000-4000000), w.balance(t, w.cash.ID))
	require.Equal(t, int64(50000000+4000000), w.balance(t, w.bank.ID))
	r := w.start(t, "fin1", "transfer 900k from cash to the bank")
	require.Contains(t, all(r), "below zero")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "I could not do that")
	r = w.start(t, "fin1", "move 10k from cash to cash")
	require.Contains(t, all(r), "the same one")
	// "withdraw" and "deposit" know the cash account
	r = w.start(t, "fin1", "withdraw 20k from the bank")
	require.Contains(t, all(r), "from GTB Bank to Cash on hand")
}

func TestFinReverse(t *testing.T) {
	w := newFinanceWorld(t)
	w.confirmed(t, "fin1", "paid musa 15k for fuel")
	w.confirmed(t, "fin1", "paid kemi 8k for airtime")
	require.Equal(t, int64(10000000-2300000), w.balance(t, w.cash.ID))

	r := w.start(t, "fin1", "reverse the last payment, it was entered twice")
	require.Equal(t, "fin-reverse", r.Flow)
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "₦8,000")
	require.Contains(t, all(r), "Reason: it was entered twice")
	require.Contains(t, all(r), "Nothing is deleted")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "Reversed entry")
	require.Contains(t, all(r), "now shows as reversed")
	require.Equal(t, int64(10000000-1500000), w.balance(t, w.cash.ID))

	// by what it was
	r = w.start(t, "fin1", "reverse the 15k to musa because wrong person")
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "Musa")
	// the reason is asked when it was not given
	r = w.start(t, "fin1", "reverse the 15k to musa")
	require.Equal(t, "reason", r.Ask.Field)
	r = w.say(t, "fin1", r, "ok")
	require.Equal(t, "reason", r.Ask.Field, "a reason is at least 3 letters")
	r = w.say(t, "fin1", r, "paid the wrong person")
	require.True(t, r.NeedsConfirm)

	// something already reversed, or not there at all
	r = w.start(t, "fin1", "reverse the 8k to kemi because mistake")
	require.Equal(t, "entry", r.Ask.Field, all(r))
	r = w.start(t, "fin1", "reverse #9999 because mistake")
	require.Contains(t, all(r), "cannot find entry #9999")

	// more than one fits: ask which, with the numbers
	w.confirmed(t, "fin1", "paid tobi 6k for fuel")
	w.confirmed(t, "fin1", "paid tom 6k for fuel on yesterday")
	r = w.start(t, "fin1", "reverse the 6k payment because mistake")
	require.Equal(t, "entry", r.Ask.Field)
	require.Contains(t, all(r), "More than one entry fits")
}

func TestFinAdvanceAndRetire(t *testing.T) {
	w := newFinanceWorld(t)
	kemi := w.actors["member"]

	// handed over in person: open at once
	r := w.start(t, "fin1", "give kemi an advance of 50k for the outreach, due in 2 weeks, collected in person")
	require.Equal(t, "fin-advance", r.Flow)
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "Give Kemi One (kemi) an advance of ₦50,000 from Cash on hand")
	require.Contains(t, all(r), "Record it when you hand the cash over")
	require.NotContains(t, all(r), "confirm receiving it on their phone")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "Advance #1 recorded")
	require.Contains(t, all(r), "status “open”")
	require.Equal(t, int64(10000000-5000000), w.balance(t, w.cash.ID))

	// who holds it
	r = w.start(t, "fin1", "who holds advances")
	require.Contains(t, all(r), "Kemi One holds ₦50,000")
	r = w.start(t, "fin1", "what is kemi holding")
	require.Equal(t, "fin-held", r.Flow)
	require.Contains(t, all(r), "₦50,000 for “the outreach”")

	// the report adds up: spent 30k, returned 20k
	r = w.start(t, "fin1", "kemi spent 30k and returned 20k")
	require.Equal(t, "fin-retire", r.Flow)
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "It adds up exactly")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "Advance #1 is settled: ₦30,000 spent, ₦20,000 handed back")
	require.Contains(t, all(r), "now shows as settled")
	require.Equal(t, int64(10000000-3000000), w.balance(t, w.cash.ID))

	// the person gets no answer about it: it is money talk, so the normal refusal (owner decision 2026-10-15)
	r = w.start(t, "member", "what do i owe finance")
	require.Equal(t, []string{financeRefusal}, r.Messages)
	_ = kemi

	// a short report: 12k spent + 5k back of 20k leaves 3k, which needs a reason
	w.confirmed(t, "fin1", "give kemi an advance of 20k for fuel due friday in person")
	r = w.start(t, "fin1", "kemi spent 12k and returned 5k")
	require.Equal(t, "reason", r.Ask.Field, all(r))
	require.Contains(t, all(r), "does not add up")
	r = w.say(t, "fin1", r, "ok")
	require.Equal(t, "reason", r.Ask.Field)
	r = w.say(t, "fin1", r, "she lost the change")
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "It does not add up: spent ₦12,000 plus handed back ₦5,000 is ₦3,000 less than the ₦20,000 advance")
	require.Contains(t, all(r), "booked as “Unaccounted”")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "₦3,000 that was not accounted for is booked as “Unaccounted”")

	// more than was given is refused up front
	w.confirmed(t, "fin1", "give kemi an advance of 20k for fuel due friday in person")
	r = w.start(t, "fin1", "kemi spent 15k and returned 10k")
	require.Contains(t, all(r), "MORE than")
	require.NotNil(t, r.Ask)
	require.Equal(t, "returned", r.Ask.Field)

	// spent all / returned everything
	r = w.start(t, "fin1", "kemi spent all of it")
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "Spent ₦20,000, handed back ₦0")
	r = w.start(t, "fin1", "kemi returned everything")
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "Spent ₦0, handed back ₦20,000")
}

func TestFinAdvanceIsAlwaysHandedOverInPerson(t *testing.T) {
	w := newFinanceWorld(t)
	// the Steward never says "in person": it is recorded as handed over, open at once, and the person is told nothing
	r := w.start(t, "fin1", "give kemi an advance of 20k for fuel due friday")
	require.Equal(t, "fin-advance", r.Flow)
	require.NotContains(t, all(r), "phone")
	require.NotContains(t, all(r), "confirm receiving")
	require.Contains(t, all(r), "Record it when you hand the cash over")
	require.Nil(t, r.Ask, "the Assistant no longer asks whether it was in person")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "status “open”")
	require.NotContains(t, all(r), "waiting")
	var notes []notifModel.Notification
	w.db.Where("user_id = ?", w.actors["member"].ID).Find(&notes)
	require.Empty(t, notes, "the person gets no notice about an advance")
	// it can be accounted for at once, by the Steward
	r = w.start(t, "fin1", "kemi spent 15k and returned 5k")
	require.Equal(t, "fin-retire", r.Flow)
	require.True(t, r.NeedsConfirm, all(r))
	// and asking about it as the person is money talk: the normal refusal
	r = w.start(t, "member", "what do i owe finance")
	require.Equal(t, []string{financeRefusal}, r.Messages)
}

func TestFinCount(t *testing.T) {
	w := newFinanceWorld(t)
	// a count that matches
	r := w.start(t, "fin1", "i counted 100,000 in cash")
	require.Equal(t, "fin-count", r.Flow)
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "matches exactly")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "Count recorded")
	// a count that is short needs a reason
	r = w.start(t, "fin1", "i counted 99,500 in cash")
	require.Equal(t, "reason", r.Ask.Field, all(r))
	r = w.say(t, "fin1", r, "small change lost")
	require.True(t, r.NeedsConfirm)
	require.Contains(t, all(r), "You counted ₦500 less")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "adjustment line")
	require.Contains(t, all(r), "same as your count")
	require.Equal(t, int64(9950000), w.balance(t, w.cash.ID))
	// the reason may come in the same sentence
	r = w.start(t, "fin1", "cash count 99,000 because a note was torn")
	require.True(t, r.NeedsConfirm, all(r))
	// an empty box
	r = w.start(t, "fin1", "the cash box is empty, count is zero")
	require.Equal(t, "fin-count", r.Flow)
}

func TestFinBudget(t *testing.T) {
	w := newFinanceWorld(t)
	r := w.start(t, "fin1", "set the transport budget to 80k")
	require.Equal(t, "fin-budget", r.Flow)
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "Set a budget of ₦80,000 for Transport for "+monthWords2(finToday().Format("2006-01")))
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "Budget set: ₦80,000")
	w.pay(t, "Musa", 2000000, "Transport", 0)
	r = w.start(t, "fin1", "what is left in the transport budget")
	require.Contains(t, all(r), "budget ₦80,000, spent ₦20,000, ₦60,000 left")
	// changing it needs a reason, which is kept
	r = w.start(t, "fin1", "raise the transport budget to 100k")
	require.Equal(t, "reason", r.Ask.Field, all(r))
	r = w.say(t, "fin1", r, "the church released more")
	require.True(t, r.NeedsConfirm)
	require.Contains(t, all(r), "from ₦80,000 to ₦100,000")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "Budget changed from ₦80,000 to ₦100,000")
	bl, err := finUsecase.ListBudgets(w.fin1, finToday().Format("2006-01"))
	require.NoError(t, err)
	ch, err := finUsecase.BudgetChanges(w.fin1, bl[0].ID)
	require.NoError(t, err)
	require.Equal(t, "the church released more", ch[len(ch)-1].Reason)
	// a project budget
	_, err = finUsecase.CreateProject(w.fin1, finUsecase.ProjectIn{Name: "Youth Camp"})
	require.NoError(t, err)
	r = w.start(t, "fin1", "set a budget of 200k for the youth camp")
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "the project Youth Camp")
}

func TestFinAllocation(t *testing.T) {
	w := newFinanceWorld(t)
	r := w.start(t, "fin1", "the church released 500k for q4")
	require.Equal(t, "fin-allocation", r.Flow)
	require.Contains(t, all(r), "has not arrived yet")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "Allocation recorded: ₦500,000")
	require.Contains(t, all(r), "not received yet")
	require.Equal(t, int64(50000000), w.balance(t, w.bank.ID))
	// when it arrives, the same promise is marked, not duplicated
	r = w.start(t, "fin1", "the church allocation of 500k for q4 has arrived in the bank")
	require.Equal(t, "fin-allocation", r.Flow)
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "marked as received")
	require.Equal(t, int64(50000000+50000000), w.balance(t, w.bank.ID))
	list, err := finUsecase.ListAllocations(w.fin1)
	require.NoError(t, err)
	require.Len(t, list, 1)
	require.True(t, list[0].Received)
	r = w.start(t, "fin1", "how much of the church allocation have we used")
	require.Contains(t, all(r), "promised ₦500,000")
}

func TestFinSetup(t *testing.T) {
	w := newFinanceWorld(t)
	w.confirmed(t, "fin1", "add an account called Welfare fund with 30k")
	found := false
	for _, a := range finAccounts(w.fin1) {
		if a.Name == "Welfare fund" {
			found = true
			require.Equal(t, "fund", a.Type)
			require.Equal(t, int64(3000000), a.Balance)
		}
	}
	require.True(t, found)
	w.confirmed(t, "fin1", "add a category called Printing")
	require.NotEmpty(t, resolveCategories(finCategories(w.fin1, "expense"), "printing"))
	w.confirmed(t, "fin1", "add an income category called Rent")
	require.NotEmpty(t, resolveCategories(finCategories(w.fin1, "income"), "rent"))
	w.confirmed(t, "fin1", "new project called Youth Camp")
	require.Len(t, finProjects(w.fin1), 1)
	// a name that exists is refused by the books, plainly
	r := w.start(t, "fin1", "add an account called Welfare fund")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "I could not do that")
	require.Contains(t, all(r), "already an account")
}

func TestFinCloseAMonth(t *testing.T) {
	w := newFinanceWorld(t)
	last := time.Now().AddDate(0, -1, 0)
	day := inWAT(time.Date(last.Year(), last.Month(), 5, 12, 0, 0, 0, time.UTC))
	_, err := finUsecase.RecordPayment(w.fin1, finUsecase.PaymentIn{Payee: "Old", Amount: finAmount(100000), Date: day, AccountID: w.cash.ID, CategoryID: w.cats["Other"]})
	require.NoError(t, err)
	name := strings.ToLower(last.Month().String())
	r := w.start(t, "fin1", "close "+name)
	require.Equal(t, "fin-close", r.Flow)
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "Close "+monthWords2(day[:7])+" for good")
	require.Contains(t, all(r), "1 payment in "+monthWords2(day[:7])+" still has no receipt photo")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "is closed")
	require.Contains(t, all(r), "shows as closed")
	// the current month cannot be closed
	r = w.start(t, "fin1", "close this month")
	require.Contains(t, all(r), "has not ended yet")
	// and a closed one cannot be closed again
	r = w.start(t, "fin1", "close "+name)
	require.Contains(t, all(r), "already closed")
}

func TestFinWarningsWhyUnderstoodAndRun(t *testing.T) {
	w := newFinanceWorld(t)
	w.pay(t, "Musa", 1500000, "Transport", 1)
	w.pay(t, "Musa", 1500000, "Transport", 0)
	r := w.confirmedOnly(t, "fin1", "run the checks now")
	require.Contains(t, all(r), "Checks done")
	r = w.start(t, "fin1", "any warnings")
	require.Equal(t, "fin-warnings", r.Flow)
	require.Contains(t, all(r), "Possible duplicate payment to Musa")
	require.NotEmpty(t, r.Menu)
	r = w.start(t, "fin1", "why did you flag that")
	require.Equal(t, "fin-why", r.Flow)
	require.Contains(t, all(r), "You paid Musa ₦15,000")
	require.Contains(t, all(r), "The numbers:")
	r = w.start(t, "fin1", "mark the duplicate warning understood, the church approved both")
	require.Equal(t, "fin-understood", r.Flow)
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "Your note: the church approved both")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "Marked as understood")
	require.Contains(t, all(r), "shows as understood")
	r = w.start(t, "fin1", "any warnings")
	require.NotContains(t, all(r), "Possible duplicate payment")
}

// confirmedOnly: a sentence whose summary has nothing to ask.
func (w financeWorld) confirmedOnly(t *testing.T, who, text string) model.Response {
	t.Helper()
	r := w.start(t, who, text)
	require.True(t, r.NeedsConfirm, all(r))
	return w.yes(t, who, r)
}

func TestFinLookups(t *testing.T) {
	w := newFinanceWorld(t)
	w.pay(t, "Musa", 1500000, "Transport", 2)
	w.pay(t, "Musa", 900000, "Transport", 0)
	w.pay(t, "Mama Put", 400000, "Welfare", 0)
	_, err := finUsecase.CreateBudget(w.fin1, finUsecase.BudgetIn{Scope: "category", Period: finToday().Format("2006-01"), Amount: finAmount(5000000), CategoryID: w.cats["Welfare"]})
	require.NoError(t, err)
	// an overdue advance (given 10 days ago, due 3 days ago)
	_, err = finUsecase.GiveAdvance(w.fin1, finUsecase.AdvanceIn{PersonID: w.actors["member"].ID, Amount: finAmount(2000000), AccountID: w.cash.ID, Purpose: "Fuel", CategoryID: w.cats["Transport"],
		DueOn: inWAT(time.Now().AddDate(0, 0, -3)), Date: inWAT(time.Now().AddDate(0, 0, -10)), CollectedInPerson: true})
	require.NoError(t, err)

	say := func(s string) string {
		r := w.start(t, "fin1", s)
		require.True(t, r.Done, "%q: %s", s, all(r))
		return all(r)
	}
	require.Contains(t, say("how much do we have"), "In total we have")
	require.Contains(t, say("how much do we have"), "• GTB Bank: ₦500,000")
	require.Contains(t, say("what is the balance of the bank"), "GTB Bank has ₦500,000")
	require.Contains(t, say("how much cash do we have"), "Cash on hand has")
	require.Contains(t, say("how much have we spent on transport this month"), "We spent ₦24,000 on Transport")
	require.Contains(t, say("how much have we spent this month"), "We spent ₦28,000")
	require.Contains(t, say("how much have we spent on transport last month"), "We spent nothing on Transport")
	require.Contains(t, say("what is left in welfare"), "budget ₦50,000, spent ₦4,000, ₦46,000 left")
	require.Contains(t, say("who holds advances"), "Kemi One holds ₦20,000")
	require.Contains(t, say("what is kemi holding"), "₦20,000 for “Fuel”")
	require.Contains(t, say("what do we owe"), "Kemi One holds ₦20,000")
	require.Contains(t, say("what is overdue"), "Kemi One's advance of ₦20,000")
	require.Contains(t, say("receipts missing"), "3 payment(s) still have no receipt photo")
	require.Contains(t, say("last 10 payments to musa"), "Yes. The last 2 payment(s) to Musa")
	require.Contains(t, say("did we pay musa"), "₦9,000 to Musa")
	require.Contains(t, say("did we pay bola"), "find no payment to Bola")
	require.Contains(t, say("how is this month looking"), "went out")
	require.Contains(t, say("can we afford 200k for transport"), "Not comfortably")
	require.Contains(t, say("can we afford 5k for welfare"), "Yes, we can afford ₦5,000")
	require.Contains(t, say("forecast for transport"), "Transport")
	require.Contains(t, say("what do i need to do before closing last month"), "")
	require.Contains(t, say("give me the report for the church for this month"), "Reports")
	require.Contains(t, say("what needs me today"), "need")
	require.Contains(t, say("what can you do with money"), "paid Musa 15k for fuel")
}

func TestFinPlanOfSeveralSteps(t *testing.T) {
	w := newFinanceWorld(t)
	r := w.start(t, "fin1", "pay musa 20k for fuel and give kemi an advance of 50k for the outreach")
	require.Equal(t, "fin-advance", r.Flow)
	require.Equal(t, "batch", r.Fields["plan_mode"])
	require.Equal(t, "due", r.Ask.Field)
	r = w.say(t, "fin1", r, "friday")
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "Please check all 2 steps")
	require.Equal(t, int64(10000000), w.balance(t, w.cash.ID), "nothing happens before the one Yes")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "All 2 steps were carried out")
	require.Equal(t, int64(10000000-2000000-5000000), w.balance(t, w.cash.ID))
}

func TestFinCorrectionsInTheMiddle(t *testing.T) {
	w := newFinanceWorld(t)
	r := w.start(t, "fin1", "paid musa 15k for fuel")
	r = w.say(t, "fin1", r, "no, 25k")
	require.Contains(t, all(r), "Amount is now ₦25,000")
	r = w.say(t, "fin1", r, "change it to the bank")
	require.Contains(t, all(r), "Account is now GTB Bank")
	r = w.say(t, "fin1", r, "make it welfare not transport")
	require.Contains(t, all(r), "Category is now Welfare")
	require.NotContains(t, all(r), "I chose Transport")
	r = w.say(t, "fin1", r, "change the payee to mama put")
	require.Contains(t, all(r), "Mama Put")
	r = w.say(t, "fin1", r, "change the date to yesterday")
	require.Contains(t, all(r), "Day: yesterday")
	r = w.say(t, "fin1", r, "why")
	require.Contains(t, all(r), "never be edited or deleted")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "Recorded: ₦25,000 paid to Mama Put from GTB Bank (Welfare), yesterday")
	// a tapped chip asks that question again and the quiet default does not take it back
	r = w.start(t, "fin1", "paid musa 15k for fuel")
	r = w.tap(t, "fin1", r, "edit:account")
	require.Equal(t, "account", r.Ask.Field)
	r = w.tap(t, "fin1", r, "a"+fmt.Sprint(w.bank.ID))
	require.True(t, r.NeedsConfirm)
	require.Contains(t, all(r), "from GTB Bank")
}

func TestFinTwoPayeesFitClarifies(t *testing.T) {
	w := newFinanceWorld(t)
	w.pay(t, "Musa Fuel", 100000, "Transport", 3)
	w.pay(t, "Musa Ade", 100000, "Transport", 2)
	r := w.start(t, "fin1", "paid musa 5k for fuel")
	require.Equal(t, "payee", r.Ask.Field, all(r))
	require.Contains(t, all(r), "more than one payee like that: ")
	require.Contains(t, all(r), "Musa Fuel")
	require.Contains(t, all(r), "Musa Ade")
	r = w.say(t, "fin1", r, "Musa Ade")
	require.Contains(t, all(r), "to Musa Ade")
	// one payee that fits: its full name and its usual category are used
	r = w.start(t, "fin1", "paid fuel 5k")
	r = w.start(t, "fin1", "paid ade 5k")
	require.Contains(t, all(r), "Musa Ade")
	require.Contains(t, all(r), "Your last payment to Musa Ade was Transport")
	// two accounts fit: ask which
	_, err := finUsecase.CreateAccount(w.fin1, finUsecase.CreateAccountIn{Name: "Zenith Bank", Type: "bank"})
	require.NoError(t, err)
	r = w.start(t, "fin1", "paid musa ade 5k from the bank")
	require.Equal(t, "account", r.Ask.Field, all(r))
	require.Contains(t, all(r), "More than one account fits")
}

func TestFinSuggestsFromTheLastPayments(t *testing.T) {
	w := newFinanceWorld(t)
	for i := 0; i < 3; i++ {
		w.pay(t, "Musa", 100000, "Transport", 4-i)
	}
	r := w.start(t, "fin1", "pay musa 5k")
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "The last 3 payments to Musa were Transport")
	require.Contains(t, all(r), "the account of your last payment to Musa")
}

func TestFinWhoCanSeeThePaymentOnlyHolders(t *testing.T) {
	w := newFinanceWorld(t)
	w.confirmed(t, "fin1", "paid musa 15k for fuel")
	_, err := finUsecase.ListLedger(w.actors["admin"], finUsecase.LedgerFilter{})
	require.Error(t, err)
	_ = finModel.LineExpense
}

func TestFinNothingIsDeleted(t *testing.T) {
	w := newFinanceWorld(t)
	w.confirmed(t, "fin1", "paid musa 15k for fuel")
	r := w.start(t, "fin1", "delete the last payment")
	require.Contains(t, all(r), "never delete anything in the books")
	require.Contains(t, all(r), "reverse the last payment")
	// the others are not told anything about the books
	r = w.start(t, "admin", "delete the last payment")
	require.Equal(t, []string{financeRefusal}, r.Messages)
	r = w.start(t, "admin", "delete the operation Old Mission")
	require.NotEqual(t, []string{financeRefusal}, r.Messages)
}

// A Yes only counts for the summary this server showed: change an answer and the Yes shows the new summary instead.
func TestFinAYesOnlyCountsForTheSummaryThatWasShown(t *testing.T) {
	w := newFinanceWorld(t)
	r := w.start(t, "fin1", "paid musa 15k for fuel")
	require.True(t, r.NeedsConfirm)
	tampered := r
	tampered.Fields = map[string]string{}
	for k, v := range r.Fields {
		tampered.Fields[k] = v
	}
	tampered.Fields["amount"] = "₦99,000"
	out := w.yes(t, "fin1", tampered)
	require.True(t, out.NeedsConfirm, "the new amount is shown for a Yes of its own: %s", all(out))
	require.Contains(t, all(out), "₦99,000")
	require.Equal(t, int64(10000000), w.balance(t, w.cash.ID), "nothing was paid")
	// and a Yes sent with no summary at all shows the summary instead of acting
	fresh := w.start(t, "fin2", "paid kemi 7k for airtime")
	resetGuards()
	out = w.yes(t, "fin2", fresh)
	require.True(t, out.NeedsConfirm)
	require.Equal(t, int64(10000000), w.balance(t, w.cash.ID))
}

func TestFinTooManyMessagesAreSlowedDown(t *testing.T) {
	w := newFinanceWorld(t)
	resetGuards()
	var err error
	for i := 0; i < messagesPerMin+2 && err == nil; i++ {
		_, err = Message(w.fin1, model.Request{Answer: "how much do we have"})
	}
	require.Error(t, err)
	require.Contains(t, err.Error(), "very fast")
	resetGuards()
}

func TestFinWhyIsAnsweredForTheMoneyActions(t *testing.T) {
	w := newFinanceWorld(t)
	for _, s := range []string{"paid musa 15k for fuel", "received 50k from mrs ade into the bank", "move 40k from cash to the bank", "set the transport budget to 80k", "i counted 100,000 in cash"} {
		r := w.start(t, "fin1", s)
		if r.Ask != nil {
			r = w.say(t, "fin1", r, "donations")
		}
		require.True(t, r.NeedsConfirm, "%q: %s", s, all(r))
		r = w.say(t, "fin1", r, "why")
		require.Contains(t, all(r), "Why I show this first", s)
		require.Contains(t, all(r), "•", s)
	}
}
