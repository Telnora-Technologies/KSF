package usecase

// Sentences for the official documents (receipt, payment voucher, advance slip): the Finance holders get the
// document flows; every other role gets the one refusal and no flow. Plus the flows end to end.

import (
	"strings"
	"testing"

	"github.com/ksf-service/pkg/assistant/model"
	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	"github.com/stretchr/testify/require"
)

func TestSentencesFinanceDocuments(t *testing.T) {
	var f finRows

	// ---------------------------------------------------------------- give out (an original or a duplicate)
	f.both("fin-doc",
		"give me the receipt for pastor john 50k", "give me the receipt for pastor john", "print the receipt for the church allocation", "voucher for the fuel payment to musa",
		"advance slip for kemi", "reprint receipt KSF-2026-0004", "print receipt KSF-2026-0004", "i need the receipt for mrs ade", "i want a receipt for the 50k from pastor john",
		"issue a receipt for the donation from mrs ade", "print the payment voucher for musa", "payment voucher for the generator", "make a voucher for the 15k to musa",
		"get me the advance slip for kemi", "print kemis advance slip", "reprint the advance slip for kemi", "issue an advance slip for kemi", "download the receipt for pastor john",
		"another copy of receipt KSF-2026-0004", "duplicate of the receipt for mrs ade", "print voucher PV-2026-0001", "reprint PV-2026-0001", "reprint advance slip AS-2026-0001",
		"print the last receipt", "print the last voucher", "give me the latest receipt", "give me a receipt for the 20k from tunde", "receipt for the church allocation",
		"receipt for pastor john 50k", "generate a receipt for the offering", "prepare the voucher for the diesel payment", "give me the voucher for mama put",
		"i need a payment voucher for the printer", "print receipt number KSF-2026-0003", "re print the receipt for ade",
	)
	f.holder("fin-doc",
		// Nigerian English and speech
		"abeg give me the receipt for pastor john 50k", "pls print the receipt for mrs ade", "make i print the receipt for the church allocation", "kindly reprint receipt KSF-2026-0004",
		"oga give me the voucher for musa", "abeg advance slip for kemi", "i dey need receipt for the 50k from pastor john", "um so i want the receipt for pastor john okay fifty thousand",
		// typos
		"print the reciept for pastor john", "give me the recipt for mrs ade", "reprit receipt KSF-2026-0004", "voucha for the fuel payment to musa", "vaucher for musa",
		"reprint reciept KSF-2026-0004", "print the receit for the church allocation", "give me the advance slp for kemi", "duplcate of receipt KSF-2026-0004",
	)

	// ---------------------------------------------------------------- look at one (nothing is issued)
	f.both("fin-doc-show",
		"show me last receipt", "show me the last receipt", "show me the receipt for pastor john", "show me receipt KSF-2026-0004", "view the last voucher", "see the advance slip for kemi",
		"what is the last receipt", "which receipt was the last", "check receipt KSF-2026-0004", "show me voucher PV-2026-0001", "show the last advance slip", "open the last receipt",
	)
	f.holder("fin-doc-show", "abeg show me last receipt", "show me the last reciept", "pls show me the last voucher")

	// ---------------------------------------------------------------- how many copies
	f.both("fin-doc-copies",
		"how many copies of receipt KSF-2026-0004 have been issued", "how many copies of the receipt for pastor john", "how many times was receipt KSF-2026-0004 printed",
		"how many copies of voucher PV-2026-0001 are out", "how many duplicates of the last receipt", "how many times have we printed the advance slip for kemi",
		"copies of receipt KSF-2026-0004 issued", "how many copies of receipt KSF-2026-0001",
	)
	f.holder("fin-doc-copies", "abeg how many copies of receipt KSF-2026-0004 have we issued", "how many copies of the reciept KSF-2026-0004")

	// ---------------------------------------------------------------- still handled by their own flows
	f.both("fin-receipts", "which receipts are missing", "receipts missing", "who has not brought a receipt")
	f.both("fin-pay", "paid musa 15k for fuel", "pay musa 15k")
	f.both("fin-advance", "give kemi an advance of 50k for the outreach", "new advance")
	f.both("fin-reverse", "reverse the last payment", "cancel the last receipt because wrong amount")
	f.both("", "how do i print a receipt", "how do i get a payment voucher")

	// ---------------------------------------------------------------- everybody else: the refusal, no flow
	papers := []string{"give me the receipt for pastor john 50k", "print the receipt for the church allocation", "voucher for the fuel payment to musa", "advance slip for kemi",
		"reprint receipt KSF-2026-0004", "show me last receipt", "how many copies of receipt KSF-2026-0004 have been issued", "print the payment voucher for musa",
		"print the last receipt", "give me the receipt for pastor john"}
	f.others("", []string{"admin", "gideon", "guardian", "secretary", "me", "traffic", "lead", "member"}, papers...)

	t.Logf("rows: %d", len(f.rows))
	require.GreaterOrEqual(t, len(f.rows), 160)
	w := financeSentenceWorld(t)
	misses, todo, _ := runSentences(t, w.sentenceWorld, f.rows)
	t.Logf("%d sentences, %d misses, %d todo", len(f.rows), len(misses), len(todo))
	if len(misses) > 0 {
		t.Errorf("%d sentence(s) reached the wrong task:\n  %s", len(misses), strings.Join(misses, "\n  "))
	}
}

// docWorldFor has a receipt, a payment and an advance to make papers from.
func docWorldFor(t *testing.T) (financeWorld, finUsecase.EntryView, finUsecase.EntryView, finUsecase.AdvanceView) {
	t.Helper()
	w := newFinanceWorld(t)
	inc, err := finUsecase.RecordIncome(w.fin1, finUsecase.IncomeIn{Source: "Pastor John", Amount: finAmount(5000000), AccountID: w.cash.ID, CategoryID: w.cats["Donations"]})
	require.NoError(t, err)
	_, err = finUsecase.RecordIncome(w.fin1, finUsecase.IncomeIn{Source: "Mrs Ade", Amount: finAmount(100000), AccountID: w.cash.ID, CategoryID: w.cats["Donations"]})
	require.NoError(t, err)
	pay, err := finUsecase.RecordPayment(w.fin1, finUsecase.PaymentIn{Payee: "Musa", Amount: finAmount(1500000), AccountID: w.cash.ID, CategoryID: w.cats["Transport"], Note: "fuel for the van"})
	require.NoError(t, err)
	adv, err := finUsecase.GiveAdvance(w.fin1, finUsecase.AdvanceIn{PersonID: w.actors["member"].ID, Amount: finAmount(2000000), AccountID: w.cash.ID, Purpose: "Fuel for the outreach",
		CategoryID: w.cats["Transport"], DueOn: inWAT(timeAhead(7)), CollectedInPerson: true})
	require.NoError(t, err)
	return w, inc, pay, adv
}

func copiesOf(w financeWorld, number string) int {
	d, _, _ := finUsecase.FindDocumentByNumber(w.fin1, number)
	return d.Copies
}

func TestFinDocIssueOriginalThenDuplicate(t *testing.T) {
	w, inc, _, _ := docWorldFor(t)
	r := w.start(t, "fin1", "give me the receipt for pastor john 50k")
	require.Equal(t, "fin-doc", r.Flow)
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "Receipt "+inc.ReceiptNumber)
	require.Contains(t, all(r), "ORIGINAL")
	require.Equal(t, 0, copiesOf(w, inc.ReceiptNumber), "nothing is recorded before Yes")
	r = w.yes(t, "fin1", r)
	require.True(t, r.Done, all(r))
	require.Contains(t, all(r), "Issued receipt "+inc.ReceiptNumber)
	require.Contains(t, all(r), "ORIGINAL")
	require.Contains(t, all(r), "Open Finance > Documents to print it.")
	require.Equal(t, 1, copiesOf(w, inc.ReceiptNumber))

	// the second time is a duplicate and says so, before and after Yes
	r = w.start(t, "fin2", "reprint receipt "+inc.ReceiptNumber)
	require.Equal(t, "fin-doc", r.Flow)
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "DUPLICATE - copy 2")
	r = w.yes(t, "fin2", r)
	require.Contains(t, all(r), "DUPLICATE (copy 2)")
	require.Equal(t, 2, copiesOf(w, inc.ReceiptNumber))
	require.NotContains(t, all(r), "ORIGINAL")
}

func TestFinDocVoucherAndSlipGetTheirNumbersWhenIssued(t *testing.T) {
	w, _, _, _ := docWorldFor(t)
	r := w.start(t, "fin1", "voucher for the fuel payment to musa")
	require.Equal(t, "fin-doc", r.Flow)
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "next PV number")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "Issued payment voucher PV-")
	r = w.start(t, "fin1", "advance slip for "+strings.ToLower(w.actors["member"].Firstname))
	require.Equal(t, "fin-doc", r.Flow, all(r))
	require.True(t, r.NeedsConfirm, all(r))
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "Issued advance slip AS-")
}

func TestFinDocPreviewsChangeNothingAndCountCopies(t *testing.T) {
	w, inc, _, _ := docWorldFor(t)
	r := w.start(t, "fin1", "show me last receipt")
	require.Equal(t, "fin-doc-show", r.Flow)
	require.False(t, r.NeedsConfirm, "a look needs no Yes")
	require.Contains(t, all(r), "has not been issued yet")
	require.Contains(t, all(r), "nothing was issued")
	require.Equal(t, 0, copiesOf(w, inc.ReceiptNumber))

	w.confirmed(t, "fin1", "give me the receipt for pastor john 50k")
	w.confirmed(t, "fin1", "give me the receipt for pastor john 50k")
	r = w.start(t, "fin1", "how many copies of receipt "+inc.ReceiptNumber+" have been issued")
	require.Equal(t, "fin-doc-copies", r.Flow)
	require.Contains(t, all(r), "issued 2 times: the original and 1 duplicate")
	require.Contains(t, all(r), "Faith Steward")
}

func TestFinDocAsksWhenSeveralFitOrNoneDoes(t *testing.T) {
	w, _, _, _ := docWorldFor(t)
	_, err := finUsecase.RecordIncome(w.fin1, finUsecase.IncomeIn{Source: "Pastor John", Amount: finAmount(2000000), AccountID: w.cash.ID, CategoryID: w.cats["Donations"]})
	require.NoError(t, err)
	r := w.start(t, "fin1", "give me the receipt for pastor john")
	require.Equal(t, "doc_ref", r.Ask.Field, all(r))
	require.Contains(t, all(r), "More than one receipt fits")
	r = w.say(t, "fin1", r, "pastor john 50k")
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "₦50,000")

	r = w.start(t, "fin1", "give me the receipt for nobody 99k")
	require.Equal(t, "doc_ref", r.Ask.Field)
	require.Contains(t, all(r), "could not find a receipt like that")
	r = w.start(t, "fin1", "reprint receipt KSF-2026-0999")
	require.Contains(t, all(r), "cannot find a receipt numbered KSF-2026-0999")
	r = w.start(t, "fin1", "print a receipt")
	require.Equal(t, "doc_ref", r.Ask.Field, all(r))
}

func TestFinDocCancelledWhenTheEntryWasReversed(t *testing.T) {
	w, inc, _, _ := docWorldFor(t)
	_, err := finUsecase.Reverse(w.fin1, inc.ID, "recorded twice")
	require.NoError(t, err)
	r := w.start(t, "fin1", "reprint receipt "+inc.ReceiptNumber)
	require.True(t, r.NeedsConfirm, all(r))
	require.Contains(t, all(r), "CANCELLED")
	require.Contains(t, all(r), "recorded twice")
	r = w.yes(t, "fin1", r)
	require.Contains(t, all(r), "CANCELLED")
}

func TestFinDocNoOneButHoldersAndNothingInTheSharedLog(t *testing.T) {
	w, inc, _, _ := docWorldFor(t)
	for _, id := range []string{"fin-doc", "fin-doc-show", "fin-doc-copies"} {
		for _, role := range nonFinanceRoles {
			require.False(t, allowedFor(w.db, w.actors[role], findFlow(id)), "%s may use %s", role, id)
			_, err := Message(w.actors[role], model.Request{Flow: id})
			require.EqualError(t, err, "I do not know that action", "%s %s", role, id)
		}
		require.True(t, allowedFor(w.db, w.fin1, findFlow(id)))
		require.False(t, financeMenuFlow(id), "%s is reached by saying it, not from a menu", id)
	}
	var before int64
	w.db.Table("audit_logs").Count(&before)
	w.confirmed(t, "fin1", "give me the receipt for pastor john 50k")
	var after int64
	w.db.Table("audit_logs").Count(&after)
	require.Equal(t, before, after, "nothing about money in the shared audit log")
	for _, role := range nonFinanceRoles {
		r := w.start(t, role, "reprint receipt "+inc.ReceiptNumber)
		require.Equal(t, []string{financeRefusal}, r.Messages, role)
		require.Equal(t, "", r.Flow, role)
	}
}
