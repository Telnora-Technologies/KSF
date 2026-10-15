package usecase

// The sentence table for the Finance Assistant (see sentences_harness_test.go). The Finance holder says things in
// Nigerian English, with typos, in a hurry, as speech; every other role says money things and gets the one refusal
// (no flow starts). Only the FIRST reply is looked at: which flow starts. Nothing is ever carried out.

import (
	"strings"
	"testing"
	"time"

	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	"github.com/stretchr/testify/require"
)

// financeSentenceWorld is the finance world plus what some sentences need to find: an advance Kemi holds, payments
// to Musa, a warning-worthy pair of equal payments, a budget.
func financeSentenceWorld(t *testing.T) financeWorld {
	t.Helper()
	w := newFinanceWorld(t)
	_, err := finUsecase.GiveAdvance(w.fin1, finUsecase.AdvanceIn{PersonID: w.actors["member"].ID, Amount: finAmount(2000000), AccountID: w.cash.ID, Purpose: "Fuel for the outreach",
		CategoryID: w.cats["Transport"], DueOn: inWAT(time.Now().AddDate(0, 0, 7)), CollectedInPerson: true})
	require.NoError(t, err)
	w.pay(t, "Musa", 1500000, "Transport", 3)
	w.pay(t, "Musa", 1500000, "Transport", 1)
	_, err = finUsecase.CreateBudget(w.fin1, finUsecase.BudgetIn{Scope: "category", Period: finToday().Format("2006-01"), Amount: finAmount(8000000), CategoryID: w.cats["Transport"]})
	require.NoError(t, err)
	_, err = finUsecase.RunWarningsNow(w.fin1)
	require.NoError(t, err)
	return w
}

type finRows struct{ rows []sentenceCase }

func (f *finRows) holder(want string, texts ...string) {
	for _, s := range texts {
		f.rows = append(f.rows, sc("fin1", s, want))
	}
}

func (f *finRows) both(want string, texts ...string) {
	for _, s := range texts {
		f.rows = append(f.rows, sc("fin1", s, want), sc("fin2", s, want))
	}
}

func (f *finRows) others(want string, roles []string, texts ...string) {
	for _, r := range roles {
		for _, s := range texts {
			f.rows = append(f.rows, sc(r, s, want))
		}
	}
}

func TestSentencesFinance(t *testing.T) {
	var f finRows

	// ---------------------------------------------------------------- a payment
	f.both("fin-pay",
		"paid musa 15k for fuel", "i paid musa 15k for fuel", "pay musa 15k", "pay 15k to musa", "pay musa N15,000 for fuel", "paid musa ₦15,000", "i spent 15k on fuel",
		"spent 3500 on diesel", "spent N3,500 on diesel yesterday", "record a payment", "record a payment of 5k to musa", "record an expense of 20k for printing", "new payment",
		"log a payment to mama put", "we paid the generator man 40k", "gave the driver 5k for fuel", "give musa 15k for fuel", "send musa 15k", "sent musa 15k for transport",
		"bought diesel for 18k", "bought stationery 4,500 from shoprite", "settled the airtime bill 5k", "paid fifteen thousand to musa", "paid musa fifteen thousand naira for fuel",
		"pay musa two hundred thousand", "paid musa 1.5m for the van", "paid mama put 2,500.50 for lunch", "pay the printer 12k for the flyers", "paid musa 15k from the bank",
		"paid musa 15k out of petty cash", "pay mrs ade 20k for welfare", "record a payment to musa of 15k for fuel today",
	)
	f.holder("fin-pay",
		// Nigerian English and speech
		"abeg pay musa 15k for fuel", "pls pay musa 15k", "make i pay musa 15k for fuel", "i don pay musa 15k for fuel", "kindly record that i paid musa 15k for fuel",
		"okay so today i went to see musa and i paid him fifteen thousand naira for the fuel okay", "um i paid musa 15k for fuel comma yesterday",
		"i just paid the driver five thousand naira for fuel", "we paid twenty thousand to the electrician", "i spent two thousand five hundred on airtime",
		// typos
		"payed musa 15k for fuel", "paid musa 15k for fule", "pay musa 15k for fuell", "paymnt of 15k to musa", "record a paymnt to musa", "pay musa fiften thousnd",
		"paid musa N15k for fuel", "paid musa 15K", "paid musa 15 k", "pay musa 15,000 naira", "pay musa 15000 naira only",
	)

	// ---------------------------------------------------------------- money in
	f.both("fin-income",
		"received 50k from mrs ade", "got 20k from ade", "collected 30k offering", "donation of 20k from ade", "record money in", "record income of 50k", "money in 50k from the church",
		"tithe 10k from bola", "offering 15k", "we received two hundred thousand from a donor", "someone donated 50k", "mrs ade gave us 30k", "record a donation of 25k",
		"record an offering of 40k", "received 100k from the church", "we got 75k from members", "new income 60k", "contributions 45k from the youth", "recieved 50k from mrs ade",
	)
	f.holder("fin-income",
		"abeg record 50k money in from mrs ade", "somebody don donate 20k", "we collected sixty thousand naira as offering", "recived 10k from tunde", "record a donashun of 30k",
	)

	// ---------------------------------------------------------------- move money between accounts
	f.both("fin-transfer",
		"move 40k from cash to the bank", "transfer 40k from cash to bank", "deposit 20k in the bank", "withdraw 10k from the bank", "move 5k from the bank to petty cash",
		"transfer 100k to the bank", "pay in 50k to the bank", "bank in 30k", "withdrew 20k from the bank", "put 30k in the bank from cash", "transfer 15,000 from the bank to cash",
		"tranfer 40k from cash to the bank", "deposite 20k in the bank",
	)

	// ---------------------------------------------------------------- reverse
	f.both("fin-reverse",
		"reverse the last payment", "reverse #12", "undo the last payment", "reverse the 15k to musa", "reverse the payment to musa", "void the last entry",
		"cancel the last payment, it was entered twice", "reverse entry 5 because wrong amount", "take back the payment to musa", "reverse that payment", "reverse the last income",
		"reverce the last payment", "reverse the 15k payment because it was paid twice", "undo the payment of 15k to musa",
	)

	// ---------------------------------------------------------------- advances
	f.both("fin-advance",
		"give kemi an advance of 50k for the outreach", "advance kemi 20k", "give tobi an advance of 30k", "record an advance for mia", "new advance", "issue an advance of 30k to tom",
		"give tom 10k as an advance", "give kemi an advance of fifty thousand naira for fuel due friday", "kemi should get an advance of 20k", "advance of 25k to tobi for the camp",
		"give kemi an advnce of 20k", "i want to give mia an advance",
	)
	f.holder("fin-retire",
		"kemi spent 12k and returned 8k", "kemi retired her advance", "retire kemis advance", "kemi returned 5k of the advance", "kemi accounted for her advance",
		"kemi spent all of it", "kemi returned everything", "kemi spent 20k", "kemi has retired the advance", "kemi gave back 8k from the advance", "kemi handed back 5k",
		"record that kemi retired her advance", "kemi spent nothing", "kemi retier her advance",
	)

	// ---------------------------------------------------------------- the books
	f.both("fin-count",
		"i counted 125,000 in cash", "cash count", "count the petty cash", "we counted 99k", "counted the cash box", "record a count", "i counted 90000 in petty cash",
		"cash count 99,000 because a note was torn", "i just counted the cash it is 100000", "petty cash count",
	)
	f.both("fin-budget",
		"set the transport budget to 80k", "raise the welfare budget to 100k", "change the budget for events", "set a budget for equipment", "reduce the training budget to 20k",
		"new budget", "set the budget for transport at 90k for october", "make the transport budget 100k", "update the welfare budget", "budjet for transport 80k", "set a budget of 200k for the youth camp",
	)
	f.both("fin-allocation",
		"the church released 500k for q4", "church allocation of 2m for 2026", "record the church allocation", "koinonia sent 500k for q4", "the allocation has arrived",
		"church allocation arrived in the bank", "new allocation", "the church allocated 300k for october", "church sent 100k",
	)
	f.both("fin-setup",
		"add an account called Welfare fund", "add a category called Printing", "new project called Youth Camp", "create a bank account called Zenith", "add a fund called Outreach fund",
		"add an income category called Rent", "create a new category called Stationery", "add a project called Easter Camp", "new petty cash account called Office petty cash",
	)
	f.both("fin-close",
		"close september", "close the month", "close last month", "close the books for october", "lock the month", "close august 2026", "close the books",
	)
	f.both("fin-understood",
		"mark the duplicate warning understood", "that warning is fine", "mark the warning as understood because the church approved it", "dismiss the warning", "the warning about musa is fine, noted",
	)
	f.both("fin-run", "run the checks now", "run checks", "check the books", "refresh the warnings", "re-run the checks")

	// ---------------------------------------------------------------- look-ups
	f.both("fin-balance",
		"how much do we have", "how much money do we have", "what is the balance", "balance", "balance of the bank", "what is the bank balance", "how much cash do we have",
		"what do we have", "how much is in the bank", "show me the accounts", "what is our balance", "how much money is in the bank", "what are we holding", "cash balance",
		"balanse", "how much we get", "how much do we have in cash", "abeg how much money we get", "how much is in petty cash",
	)
	f.both("fin-spent",
		"how much have we spent on transport this month", "how much did we spend this month", "how much was spent in october", "what did we spend last month", "total spent this year",
		"how much have we spent", "spending this month", "how much came in this month", "how much have we received this year", "total income this month", "expenses for october",
		"how much did we spend on welfare", "how much money did we spend on fuel", "what has been spent on events this month", "how much have we spent so far this month",
	)
	f.both("fin-budget-left",
		"what is left in welfare", "what is left in the transport budget", "how much is left in the budget", "budget status", "how is the transport budget", "show me the budgets",
		"what is the budget", "what is left in the welfare budget this month", "how much of the transport budget is left",
	)
	f.both("fin-held",
		"who holds advances", "what do we owe", "open advances", "outstanding advances", "who has not retired", "who owes us advances", "what advance does kemi hold", "list the advances",
		"what is kemi holding", "who is holding advances",
	)
	f.both("fin-overdue", "what is overdue", "whats overdue", "anything overdue", "which advances are late", "what is late", "overdue things", "any overdue")
	f.both("fin-receipts", "receipts missing", "which receipts are missing", "missing receipts", "receipts to chase", "who has not brought a receipt", "which payments have no receipt", "recepits missing")
	f.both("fin-payments-to",
		"last 10 payments to musa", "did we pay musa", "have we paid mama put", "show me the payments", "last 5 payments", "when did we last pay musa", "what did we pay musa", "recent payments to musa",
		"payment history", "list the payments to musa", "did i pay mrs ade",
	)
	f.both("fin-month", "how is october looking", "how is the month going", "how was september", "month summary", "how are we doing this month", "how is this month looking")
	f.both("fin-allocation-used",
		"how much of the church allocation have we used", "church allocation used", "how much of the allocation is left", "allocation status", "how much of the church money have we used",
	)
	f.both("fin-warnings", "any warnings", "show my warnings", "what are the warnings", "list the warnings", "warnings", "open warnings", "what did you flag", "any flags")
	f.both("fin-why", "why did you flag that", "why the warning", "why did you warn me", "explain the warning", "what does that warning mean", "why was that flagged", "why flag musa")
	f.both("fin-afford", "can we afford 200k for transport", "could we afford 50k for welfare", "can we pay 100k for the van", "do we have enough for 300k of equipment", "can i afford 20k for fuel", "can we afford it")
	f.both("fin-forecast", "forecast for transport", "will the transport budget last", "when will the transport budget run out", "forecast", "at this pace what happens to welfare")
	f.both("fin-before-close",
		"what do i need to do before closing october", "before closing the month what is left", "can i close september", "ready to close", "what is stopping me closing", "close checklist",
	)
	f.both("fin-church-report",
		"give me the report for the church for october", "the report for koinonia global", "church report for q4", "finance report for september", "print the report for the church", "church report",
	)
	f.both("fin-summary", "what needs me today", "what do i need to do today", "anything for me today", "steward summary", "how are the books", "what is waiting for me")
	f.both("fin-help", "what can you do with money", "what can i ask about money", "finance help", "help with the books")

	// ---------------------------------------------------------------- how-to: the Guide, not an action
	f.both("", "how do i record a payment", "how do i give an advance", "how can i close a month", "how do i reverse a payment", "how to count the cash", "how do i set a budget", "how do i get the church report")

	// ---------------------------------------------------------------- not money: nothing of Finance starts
	f.both("", "tell me a joke", "good morning", "hello there", "thanks", "what is the weather")

	// ---------------------------------------------------------------- nobody asks about "my advance" any more (owner decision 2026-10-15):
	// a person who is not in Finance gets the normal money refusal, whatever role they have
	f.others("", []string{"member", "traffic", "lead", "gideon", "guardian", "secretary", "me", "admin"},
		"what do i owe finance", "did i retire my advance", "what is my advance", "where is my advance", "have i retired my advance", "do i have an advance", "how much do i owe")

	// ---------------------------------------------------------------- everybody else: the refusal, no flow
	money := []string{"how much money do we have", "what is the budget", "balance", "did we pay musa", "finance report", "pay musa 15k", "record a payment", "give kemi an advance of 50k",
		"who holds advances", "can we afford 200k for transport", "how much have we spent", "received 50k from mrs ade", "reverse the last payment", "set the transport budget to 80k",
		"i counted 125,000 in cash", "close september", "move 40k from cash to the bank", "the church released 500k for q4"}
	f.others("", []string{"admin", "gideon", "guardian", "secretary", "me", "traffic", "lead", "member"}, money...)

	// ordinary sentences that share a word with money are not swallowed
	f.rows = append(f.rows,
		sc("guardian", "how much stock of vests do we have", "inv-stock"),
		sc("guardian", "vest balance", "inv-stock"),
		sc("admin", "balance the roster", "add-roster"),
		sc("admin", "create an operation", "create-operation"),
		sc("admin", "any problems?", "adm-attention"),
		sc("guardian", "where is radio 14", "inv-where"),
		sc("member", "who is my team lead", "my-team"),
		sc("member", "tell me a joke", ""),
		sc("admin", "budget a meeting", ""),
		sc("admin", "pay attention please", ""),
	)

	t.Logf("rows: %d", len(f.rows))
	require.GreaterOrEqual(t, len(f.rows), 300)
	w := financeSentenceWorld(t)
	misses, todo, _ := runSentences(t, w.sentenceWorld, f.rows)
	t.Logf("%d sentences, %d misses, %d todo", len(f.rows), len(misses), len(todo))
	if len(todo) > 0 {
		t.Logf("todo:\n  %s", strings.Join(todo, "\n  "))
	}
	if len(misses) > 0 {
		t.Errorf("%d sentence(s) reached the wrong task:\n  %s", len(misses), strings.Join(misses, "\n  "))
	}
}
