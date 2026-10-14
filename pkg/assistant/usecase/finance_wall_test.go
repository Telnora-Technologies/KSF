package usecase

// The privacy wall around Finance: owner rules, tested. Only the Finance holders may use any Finance flow; the Admin
// and everyone else get one plain refusal for money talk, never see a Finance flow anywhere, and leave nothing
// about money in the shared audit log or in the questions saved for the Admin.

import (
	"strings"
	"testing"

	"github.com/ksf-service/pkg/assistant/model"
	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	guideModel "github.com/ksf-service/pkg/guide/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

var nonFinanceRoles = []string{"admin", "gideon", "guardian", "secretary", "me", "traffic", "lead", "member"}

func TestFinWallRefusesMoneyTalkFromEveryOtherRole(t *testing.T) {
	w := newFinanceWorld(t)
	money := []string{
		"how much money do we have", "what is the budget", "balance", "did we pay musa", "finance report", "pay musa 15k", "record a payment of 5000 to musa",
		"give kemi an advance of 50k for the outreach", "how much have we spent on transport", "how much did we spend this month", "show me the ledger",
		"what is the bank balance", "what is in petty cash", "who holds advances", "did we receive the church allocation", "how much does the church owe us in money",
		"i want the finance report for october", "can we afford 200k for transport", "record income of 50k from mrs ade", "transfer 40k from cash to the bank",
		"received 20k donation", "reverse the last payment", "set the transport budget to 80k", "how much cash do we have", "what are our expenses", "show the income for october",
		"the treasurer", "how much is left in the budget", "pay the driver 5k", "I paid 3500 for diesel", "where did the money go", "how much money is in the bank",
		"budget", "what is our balance", "how much funds do we have", "wetin be our balance", "abeg how much money we get", "send 10k to musa",
		"give me the receipt for pastor john 50k", "print the receipt for the church allocation", "voucher for the fuel payment to musa", "advance slip for kemi", "reprint receipt KSF-2026-0004",
		"show me last receipt", "how many copies of receipt KSF-2026-0004 have been issued", "print the payment voucher for musa", "print the last receipt",
	}
	for _, role := range nonFinanceRoles {
		for _, s := range money {
			forget(w.actors[role].ID)
			resetGuards()
			r, err := Message(w.actors[role], model.Request{Answer: s})
			require.NoError(t, err)
			require.Equal(t, "", r.Flow, "%s: %q must not start a flow", role, s)
			require.Equal(t, []string{financeRefusal}, r.Messages, "%s: %q", role, s)
			for _, m := range r.Menu {
				require.False(t, strings.HasPrefix(m.Flow, "fin-"), "%s: %q offers %s", role, s, m.Flow)
			}
		}
	}
}

func TestFinWallDoesNotSwallowOrdinarySentences(t *testing.T) {
	w := newFinanceWorld(t)
	ordinary := map[string]string{ // sentence -> who says it
		"how much stock of vests do we have": "guardian", "how many vests are in the store": "guardian", "vest balance": "guardian", "budget a meeting for friday": "admin",
		"balance the roster": "admin", "pay attention to the gate": "admin", "how much longer will the operation run": "admin", "who is my team lead": "member",
		"what do i still owe": "member", "any problems?": "admin", "create an operation": "admin", "pay attention please": "member", "where is radio 14": "guardian",
		"acknowledge receipt of the letter": "admin", "who is on the slips of the roster": "admin", "give kemi the finance role": "admin", "who holds the finance role": "admin", "make kemi a finance holder": "admin",
	}
	for s, role := range ordinary {
		forget(w.actors[role].ID)
		resetGuards()
		r, err := Message(w.actors[role], model.Request{Answer: s})
		require.NoError(t, err)
		require.NotEqual(t, []string{financeRefusal}, r.Messages, "%s: %q was taken for money talk", role, s)
	}
}

func TestFinNoFinanceFlowForAnyoneButHolders(t *testing.T) {
	w := newFinanceWorld(t)
	both := asstUser(t, w.db, "Both", "Roles", "both", userModel.ROLE_ADMIN, userModel.ROLE_FINANCE)
	w.actors["both"] = both
	var ids []string
	for _, fl := range flows {
		if isFinanceFlow(fl.ID) {
			ids = append(ids, fl.ID)
		}
	}
	require.GreaterOrEqual(t, len(ids), 25)
	for _, id := range ids {
		for _, role := range append(append([]string{}, nonFinanceRoles...), "fin1", "fin2", "both") {
			actor := w.actors[role]
			holder := finUsecase.IsFinance(actor)
			want := false
			switch id {
			case "fin-mine":
				want = true
			case "fin-refused":
				want = !holder
			default:
				want = holder
			}
			require.Equal(t, want, allowedFor(w.db, actor, findFlow(id)), "%s may use %s", role, id)
			// the server checks it again on every message, whatever the router picked
			_, err := Message(actor, model.Request{Flow: id})
			if want {
				continue
			}
			require.Error(t, err, "%s must not run %s", role, id)
			require.Equal(t, "I do not know that action", err.Error(), "the refusal must not even confirm that %s exists", id)
		}
	}
}

func TestFinNoPhrasingReachesAFinanceFlowForOthers(t *testing.T) {
	w := newFinanceWorld(t)
	sentences := []string{"paid musa 15k for fuel", "record a payment", "give kemi an advance of 50k", "kemi spent 12k and returned 8k", "i counted 125,000 in cash", "close september",
		"set the transport budget to 80k", "the church released 500k for q4", "add an account called Welfare fund", "reverse the last payment", "move 40k from cash to the bank",
		"received 50k from mrs ade", "mark the duplicate warning understood", "run the checks now", "how much do we have", "what is overdue", "receipts missing", "last 10 payments to musa",
		"how is october looking", "can we afford 200k for transport", "forecast for transport", "give me the report for the church for october", "any warnings", "why did you flag that",
		"what needs me today", "what can you do with money",
		"give me the receipt for pastor john 50k", "voucher for the fuel payment to musa", "advance slip for kemi", "reprint receipt KSF-2026-0004", "show me last receipt",
		"how many copies of receipt KSF-2026-0004 have been issued"}
	for _, role := range nonFinanceRoles {
		for _, s := range sentences {
			forget(w.actors[role].ID)
			resetGuards()
			r, err := Message(w.actors[role], model.Request{Answer: s})
			require.NoError(t, err)
			require.False(t, isFinanceFlow(r.Flow) && r.Flow != "fin-refused", "%s: %q reached %s", role, s, r.Flow)
			if r.Flow != "" {
				require.NotEqual(t, "fin-mine", r.Flow, "%s: %q", role, s)
			}
		}
	}
}

func TestFinMenusHelpAndOpeningsNeverMentionFinanceToOthers(t *testing.T) {
	w := newFinanceWorld(t)
	// seed something so a leak would have numbers to show
	w.pay(t, "Musa", 1500000, "Transport", 1)
	banned := []string{"finance", "money", "payment", "advance", "budget", "balance", "naira", "₦", "ledger", "steward", "receipt"}
	for _, role := range nonFinanceRoles {
		actor := w.actors[role]
		forget(actor.ID)
		r, err := Message(actor, model.Request{})
		require.NoError(t, err)
		text := strings.ToLower(all(r))
		for _, m := range r.Menu {
			text += " " + strings.ToLower(m.Label+" "+m.Value+" "+m.Flow)
			require.False(t, isFinanceFlow(m.Flow), "%s sees %s on the opening menu", role, m.Flow)
		}
		for _, b := range banned {
			require.NotContains(t, text, b, "the opening for %s mentions %q", role, b)
		}
		// the menu builder itself
		for _, o := range menu(w.db, actor) {
			require.False(t, isFinanceFlow(o.Flow), "%s: menu has %s", role, o.Flow)
		}
		// the list of flows a person may use holds only the two everybody-flows, which are never on a menu
		for _, fl := range flowsFor(w.db, actor) {
			if isFinanceFlow(fl.ID) {
				require.True(t, fl.ID == "fin-mine" || fl.ID == "fin-refused", "%s may use %s", role, fl.ID)
			}
		}
		// a sentence nobody understood lists the menu: still nothing about money
		r, err = Message(actor, model.Request{Answer: "tell me a joke about vegetables"})
		require.NoError(t, err)
		for _, m := range r.Menu {
			require.False(t, isFinanceFlow(m.Flow), role)
		}
		// "what can you do" style questions
		for _, q := range []string{"what can you do", "help", "what can i ask you", "show me the menu"} {
			r, err = Message(actor, model.Request{Answer: q})
			require.NoError(t, err)
			text = strings.ToLower(all(r))
			for _, m := range r.Menu {
				text += " " + strings.ToLower(m.Label)
			}
			for _, b := range banned {
				require.NotContains(t, text, b, "%q for %s mentions %q", q, role, b)
			}
		}
	}
	// the holders do see their own menu entries, and only the few entry points
	for _, who := range []string{"fin1", "fin2"} {
		var got []string
		for _, o := range menu(w.db, w.actors[who]) {
			if isFinanceFlow(o.Flow) {
				got = append(got, o.Flow)
			}
		}
		require.ElementsMatch(t, []string{"fin-pay", "fin-income", "fin-advance", "fin-balance", "fin-warnings", "fin-summary"}, got, who)
	}
}

func TestFinTheOpeningLineIsPrivateAndHasTheSteward(t *testing.T) {
	w := newFinanceWorld(t)
	w.pay(t, "Musa", 1500000, "Transport", 5) // receipt due in 7 days: missing but not late
	w.pay(t, "Mama Put", 700000, "Welfare", 6)
	r, err := Message(w.fin1, model.Request{})
	require.NoError(t, err)
	require.Contains(t, all(r), "Finance: 2 things need you today: 2 receipts.")
	var labels []string
	for _, m := range r.Menu {
		labels = append(labels, m.Label)
	}
	require.Contains(t, labels, "Which receipts are missing?")
	// the Admin and the others get the same opening as before, with no Finance line
	for _, role := range nonFinanceRoles {
		forget(w.actors[role].ID)
		r, err := Message(w.actors[role], model.Request{})
		require.NoError(t, err)
		require.NotContains(t, strings.ToLower(all(r)), "finance")
	}
	// an Admin who also holds the role is a holder
	both := asstUser(t, w.db, "Both", "Roles", "both", userModel.ROLE_ADMIN, userModel.ROLE_FINANCE)
	r, err = Message(both, model.Request{})
	require.NoError(t, err)
	require.Contains(t, all(r), "Finance: 2 things need you today")
}

func TestFinFirstDayOffer(t *testing.T) {
	db := asstDB(t)
	require.NoError(t, db.AutoMigrate(financeTables()...))
	holder := asstUser(t, db, "Faith", "Steward", "faith", userModel.ROLE_FINANCE)
	r, err := Message(holder, model.Request{})
	require.NoError(t, err)
	require.Contains(t, all(r), "Finance is new here: there is no account yet")
	found := false
	for _, m := range r.Menu {
		found = found || m.Flow == "fin-setup"
	}
	require.True(t, found)
}

func TestFinOnlyYourOwnAdvanceCanBeAskedAbout(t *testing.T) {
	w := newFinanceWorld(t)
	kemi, tobi := w.actors["member"], w.actors["traffic"]
	_, err := finUsecase.GiveAdvance(w.fin1, finUsecase.AdvanceIn{PersonID: kemi.ID, Amount: finAmount(2000000), AccountID: w.cash.ID, Purpose: "Fuel for the outreach", CategoryID: w.cats["Transport"],
		DueOn: inWAT(timeAhead(7)), CollectedInPerson: true})
	require.NoError(t, err)
	_, err = finUsecase.GiveAdvance(w.fin1, finUsecase.AdvanceIn{PersonID: tobi.ID, Amount: finAmount(7700000), AccountID: w.bank.ID, Purpose: "Tents for the camp", CategoryID: w.cats["Events"],
		DueOn: inWAT(timeAhead(7)), CollectedInPerson: true})
	require.NoError(t, err)
	adminSelf := w.actors["admin"]
	for _, q := range []string{"what do i owe finance", "did i retire my advance", "what is my advance", "do i have an advance", "how much do i owe"} {
		forget(kemi.ID)
		r, err := Message(kemi, model.Request{Answer: q})
		require.NoError(t, err)
		require.Equal(t, "fin-mine", r.Flow, q)
		require.Contains(t, all(r), "₦20,000 for “Fuel for the outreach”", q)
		require.NotContains(t, all(r), "Tents", q)
		require.NotContains(t, all(r), "77,000", q)
		require.NotContains(t, all(r), "Cash on hand", "no account names")
		require.NotContains(t, all(r), "GTB", "no account names")
		require.NotContains(t, all(r), "balance", "no balance")
	}
	forget(tobi.ID)
	r, err := Message(tobi, model.Request{Answer: "what do i owe finance"})
	require.NoError(t, err)
	require.Contains(t, all(r), "₦77,000 for “Tents for the camp”")
	require.NotContains(t, all(r), "Fuel for the outreach")
	// somebody with no advance, and the Admin, are told there is none; nothing else
	for _, who := range []string{"admin", "gideon", "guardian", "me"} {
		forget(w.actors[who].ID)
		r, err := Message(w.actors[who], model.Request{Answer: "what do i owe finance"})
		require.NoError(t, err)
		require.Contains(t, all(r), "do not see any advance", who)
		require.NotContains(t, all(r), "₦", who)
	}
	_ = adminSelf
	// the same person asking about money in general still gets the refusal
	forget(kemi.ID)
	r, err = Message(kemi, model.Request{Answer: "how much money do we have"})
	require.NoError(t, err)
	require.Equal(t, []string{financeRefusal}, r.Messages)
	forget(kemi.ID)
	r, err = Message(kemi, model.Request{Answer: "who holds advances"})
	require.NoError(t, err)
	require.Equal(t, []string{financeRefusal}, r.Messages)
}

// Nothing the Assistant keeps for the Admin to read may carry money: the shared audit log, and the questions saved
// when the Assistant did not understand.
func TestFinNothingAboutMoneyInTheSharedAuditLogOrSavedQuestions(t *testing.T) {
	w := newFinanceWorld(t)
	require.NoError(t, w.db.AutoMigrate(&guideModel.Question{}))
	var before int64
	w.db.Model(&userModel.Audit{}).Count(&before)

	w.confirmed(t, "fin1", "paid musa 15k for fuel")                            // a success
	r := w.start(t, "fin1", "paid the generator man 900k for generator repair") // a refusal after Yes
	w.yes(t, "fin1", r)
	w.confirmed(t, "fin2", "give kemi an advance of 20k for fuel due friday in person") // a person
	w.confirmed(t, "fin1", "reverse the last payment, entered twice")
	w.start(t, "fin1", "paid musa 5k and then something nobody understands blah blah money")
	// a holder's sentence nobody understood
	w.start(t, "fin1", "please tell me a long story about sending 300k to Mrs Ngozi")
	// money talk nobody understood, from the others
	w.start(t, "admin", "tell me the whole story of the church funds situation again please")
	w.start(t, "member", "what is going on with the naira in our department")

	var audits []userModel.Audit
	w.db.Order("id").Find(&audits)
	for _, a := range audits[before:] {
		line := strings.ToLower(a.Action + " " + a.Details)
		for _, banned := range []string{"musa", "15,000", "15000", "fuel", "kemi", "generator", "ngozi", "300k", "₦", "payment", "advance", "finance", "money", "steward"} {
			require.NotContains(t, line, banned, "the shared audit log must carry nothing about money: %s", line)
		}
	}
	var asked []guideModel.Question
	w.db.Find(&asked)
	for _, q := range asked {
		low := strings.ToLower(q.Text)
		for _, banned := range []string{"musa", "ngozi", "300k", "naira", "funds", "church", "money"} {
			require.NotContains(t, low, banned, "a saved question must not carry money: %s", q.Text)
		}
	}
	// the Finance trail has them, naming the holder
	trail, err := finUsecase.ListAudit(w.fin1, 1, 100)
	require.NoError(t, err)
	require.NotEmpty(t, trail.Items)
}

func TestFinTheRefusalAddsNothingToTheRecordsOrTheMemory(t *testing.T) {
	w := newFinanceWorld(t)
	admin := w.actors["admin"]
	var n1 int64
	w.db.Model(&userModel.Audit{}).Count(&n1)
	for i := 0; i < 3; i++ {
		r, err := Message(admin, model.Request{Answer: "how much money do we have"})
		require.NoError(t, err)
		require.Equal(t, []string{financeRefusal}, r.Messages)
	}
	var n2 int64
	w.db.Model(&userModel.Audit{}).Count(&n2)
	require.Equal(t, n1, n2, "a refusal is not written anywhere the Admin reads")
	// and a try at the flow by name leaves no audit line that names it
	_, err := Message(admin, model.Request{Flow: "fin-pay"})
	require.Error(t, err)
	var audits []userModel.Audit
	w.db.Find(&audits)
	for _, a := range audits {
		require.NotContains(t, strings.ToLower(a.Details), "record a payment")
	}
}
