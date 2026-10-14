package usecase

// What the Finance Assistant TAKES from a sentence (not just which flow it starts): the amount, the person, the
// category, the account, the day. Each row says what the first reply, or the answers it holds so far, must contain.

import (
	"fmt"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	"github.com/stretchr/testify/require"
)

type replyRow struct {
	text  string
	wants []string
	not   []string
}

// fieldsText writes the answers held so far with the choices spelled out: "category=Transport; amount=₦15,000".
func (w financeWorld) fieldsText(r model.Response) string {
	catByID := map[string]string{}
	for name, id := range w.cats {
		catByID[choiceVal("c", id)] = name
	}
	acctByID := map[string]string{choiceVal("a", w.cash.ID): w.cash.Name, choiceVal("a", w.bank.ID): w.bank.Name}
	var parts []string
	for k, v := range r.Fields {
		if strings.HasPrefix(k, "note_") || strings.HasPrefix(k, "chk_") || k == "actor_id" {
			continue
		}
		if n, ok := catByID[v]; ok {
			v = n
		}
		if n, ok := acctByID[v]; ok {
			v = n
		}
		parts = append(parts, k+"="+v)
	}
	sort.Strings(parts)
	return strings.Join(parts, "; ")
}

func TestFinanceRepliesTakeTheRightThingsFromASentence(t *testing.T) {
	w := financeSentenceWorld(t)
	ahead := func(d int) string { return finToday().AddDate(0, 0, d).Format("2006-01-02") }
	weekday := func(d int) string { return time.Now().AddDate(0, 0, -d).Weekday().String() }
	rows := []replyRow{
		// ---- payments
		{"paid musa 15k for fuel", []string{"₦15,000 to Musa", "Category: Transport", "Note: fuel", "from Cash on hand"}, nil},
		{"pay 15k to musa for fuel", []string{"₦15,000 to Musa", "Category: Transport"}, nil},
		{"pay musa N20,000 for fuel from the bank", []string{"₦20,000 to Musa", "from GTB Bank"}, nil},
		{"pay mrs ade N20,000 for printing from the bank", []string{"₦20,000 to Mrs Ade", "from GTB Bank", "Category: Administration"}, nil},
		{"paid fifteen thousand naira to Mama Put for lunch", []string{"amount=₦15,000", "payee=Mama Put", "note=lunch"}, nil},
		{"paid musa fiften thousnd for fuell", []string{"₦15,000 to Musa", "Transport"}, nil},
		{"um i paid musa fifteen thousand naira for fuel comma okay", []string{"₦15,000 to Musa"}, nil},
		{"gave the driver 5k for fuel", []string{"₦5,000 to Driver", "Transport"}, nil},
		{"pay musa 15k yesterday", []string{"Day: yesterday"}, nil},
		{"pay musa 25k on 2026-10-01", []string{"Day: 1 Oct"}, nil},
		{"pay musa 5k 3 days ago", []string{"Day: " + weekday(3)}, nil},
		{"pay mama put 7,500.50 for lunch", []string{"amount=₦7,500.50", "payee=Mama Put"}, nil},
		{"spent 1.5m on the new generator", []string{"amount=₦1,500,000", "category=Equipment running costs"}, nil},
		{"pay the electrician two hundred k for the wiring", []string{"amount=₦200,000", "payee=Electrician"}, nil},
		{"pay musa 2 and half million", []string{"₦2,500,000 to Musa"}, nil},
		{"paid musa 15 for fuel", []string{"Did you mean ₦15?"}, nil},
		{"paid musa 15 000 for fuel", []string{"Did you mean ₦15,000?"}, nil},
		{"pay musa 15k for airtime", []string{"Communication"}, nil},
		{"pay the trainer 30k for the workshop", []string{"Training"}, nil},
		{"paid 40k for the camp meals", []string{"amount=₦40,000", "category=Events"}, nil},
		{"paid musa 5k for a hospital bill for kemi", []string{"Welfare"}, nil},
		{"pay musa 5k not transport but welfare", []string{"Welfare"}, []string{"Category: Transport"}},
		// ---- money in
		{"received 50k from mrs ade into the bank", []string{"source=Mrs Ade", "account=GTB Bank", "amount=₦50,000"}, nil},
		{"donation of 20k from ade", []string{"₦20,000 received from Ade", "Donations"}, nil},
		{"received 100k from the church", []string{"Koinonia Global", "Church allocation"}, nil},
		{"tithe 10k from bola", []string{"₦10,000 received from Bola", "Contributions"}, nil},
		{"collected two hundred thousand naira offering", []string{"amount=₦200,000"}, nil},
		// ---- moving money
		{"move 40k from cash to the bank", []string{"Move ₦40,000 from Cash on hand to GTB Bank"}, nil},
		{"deposit 20k in the bank", []string{"from Cash on hand to GTB Bank"}, nil},
		{"withdraw 10k from the bank", []string{"from GTB Bank to Cash on hand"}, nil},
		// ---- advances
		{"give tobi an advance of 50k for the camp, due friday", []string{"Tobi Two (tobi) an advance of ₦50,000", "For: the camp"}, nil},
		{"advance mia 20k for fuel due in 10 days", []string{"Mia Obi", "₦20,000", "due=" + ahead(10)}, nil},
		{"give tom an advance of fifty thousand naira for tents, collected in person", []string{"amount=₦50,000", "inperson=yes", "purpose=tents"}, nil},
		{"give tobi an advance of 20k for tents within 2 weeks", []string{"due=" + ahead(14)}, nil},
		// ---- advances being accounted for
		{"kemi spent 12k and returned 8k", []string{"Spent ₦12,000, handed back ₦8,000", "It adds up exactly"}, nil},
		{"kemi spent 15k and returned 2k", []string{"₦3,000 less than the ₦20,000 advance", "ASK(reason)"}, nil},
		{"kemi retired the advance, spent all of it", []string{"Spent ₦20,000, handed back ₦0"}, nil},
		// ---- counts (the cash account holds ₦50,000 in this world), budgets, allocations
		{"i counted 125,000 in cash", []string{"The books expect ₦50,000 in Cash on hand. You counted ₦75,000 more.", "ASK(reason)"}, nil},
		{"i counted 50000 in cash", []string{"matches exactly"}, nil},
		{"set the welfare budget for november to 40k", []string{"₦40,000 for Welfare for November"}, nil},
		{"set the welfare budget for 2026 to 600k", []string{"₦600,000 for Welfare for 2026"}, nil},
		{"the church released 500k for q4", []string{"₦500,000 for 2026-Q4"}, nil},
		{"church allocation of 2m for 2026 arrived in the bank", []string{"₦2,000,000 for 2026", "into GTB Bank"}, nil},
		// ---- setting things up
		{"add an account called Welfare fund with 30k", []string{"fund account “Welfare fund”", "₦30,000"}, nil},
		{"create a bank account called Zenith Bank", []string{"bank account “Zenith Bank”"}, nil},
		{"add a category called Printing", []string{"spending category “Printing”"}, nil},
		{"add an income category called Rent", []string{"income category “Rent”"}, nil},
		// ---- reversing
		{"reverse the last 15k payment to musa because wrong person", []string{"Reason: wrong person", "payment of ₦15,000 to Musa"}, nil},
		{"reverse the last payment, it was entered twice", []string{"Reason: it was entered twice", "payment of ₦15,000 to Musa"}, nil},
	}
	var bad []string
	for _, r := range rows {
		resp := w.start(t, "fin1", r.text)
		got := all(resp) + " || " + w.fieldsText(resp)
		for _, want := range r.wants {
			if !strings.Contains(got, want) {
				bad = append(bad, fmt.Sprintf("%q: missing %q in: %s", r.text, want, got))
			}
		}
		for _, no := range r.not {
			if strings.Contains(got, no) {
				bad = append(bad, fmt.Sprintf("%q: should not have %q in: %s", r.text, no, got))
			}
		}
	}
	require.Empty(t, bad, "%s", strings.Join(bad, "\n"))
	t.Log(len(rows), "reply rows")
}
