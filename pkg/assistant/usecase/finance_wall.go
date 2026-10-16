package usecase

// The Finance Assistant, part 9: the privacy wall and the opening line.
//
// THE WALL. Anybody who does not hold the Finance role (the Admin included) who talks about money gets one plain
// refusal, "Money matters are only for the Finance role.", and nothing else: the Assistant never says that a number
// exists, never starts a Finance flow, and never saves the question where the Admin could read it.
//   - the phrase rule (routing_0_finance_wall.go) catches the clear money questions, with vetoes so ordinary
//     sentences are not swallowed ("how much stock", "budget a meeting", "balance the roster", "pay attention");
//   - the catch-all in start() (financeBlocked) catches money talk nothing else understood, before it can be saved
//     as an unanswered question;
//   - the Finance flows themselves check the role on every message (flowDef.Who), whatever the router picked.
//
// There is no exception: a person who holds an advance asking about it ("my advance", "what do I owe") gets the same
// refusal (owner decision 2026-10-15; the old fin-mine flow was removed).

import (
	"fmt"
	"regexp"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func financeWallFlows() []flowDef {
	return []flowDef{{
		ID: "fin-refused", Title: "Money matters", Who: notFinanceWho,
		Lookup: func(db *gorm.DB, a userModel.Users, f fields) (result, error) {
			return result{Messages: []string{financeRefusal}}, nil
		},
	}}
}

// phraseHolder / phraseNotHolder are conditions for the routing rules.
func phraseHolder(c *phraseCtx) bool    { return finUsecase.IsFinance(c.actor) }
func phraseNotHolder(c *phraseCtx) bool { return !finUsecase.IsFinance(c.actor) }

var (
	// words that are only ever about money
	wallStrong  = regexp.MustCompile(`\b(naira|nairas|kobo|ledger|treasurer|treasury|finances|financial|petty cash|cash on hand|bank balance|bank account|expenses?|expenditures?|revenue|payroll|salary|salaries|tithes?|afford|reconcile|reconciliation|church allocation|finance report|finance office|finance team|finance department|faithful steward|the steward)\b`)
	wallFinance = regexp.MustCompile(`\bfinance\b`)
	// sentences about people and roles, or ordinary English that merely uses a money word
	wallVeto = regexp.MustCompile(`\b(role|roles|permission|permissions|holder|holders)\b|\b(make|give|grant|assign|appoint|remove|revoke|take|add) \w+ (the |a )?finance\b|pay attention|paid attention|pay respect|pay tribute|pay a visit|paid a visit|pay heed|balance the |balancing|budget a |budget an |budget for a (meeting|event|trip|day)|how much longer|how much time|how much space|how much battery|how much water|how much food|how much stock`)
	wallSoft = []*regexp.Regexp{
		regexp.MustCompile(`\b(balance|balances|budget|budgets)\b`),
		regexp.MustCompile(`\bhow much (money|cash|funds?)\b|\b(the|our|my|any|some|more|extra) (money|cash|funds)\b|\b(money|cash) (go|went|gone|left|spent|situation|matters|issue|problem)\b`),
		regexp.MustCompile(`\bhow much (do|did|have|has|are|is|will|would|can|could) (we|i|you|they|the)\b.*\b(have|got|spent|spend|paid|pay|left|raised|owe|owed|cost|made|earned|collected|received|give|gave|in the (bank|account|kitty|purse))\b`),
	}
	wallLoose = []*regexp.Regexp{
		regexp.MustCompile(`\b(do|did|have|has) (we|i|they) (pay|paid|spend|spent|owe|owed)\b`),
		regexp.MustCompile(`\b(income|donations?|offerings?)\b`),
		regexp.MustCompile(`\b(owe|owes|owed|owing|debts?)\b.*\b(money|cash|naira|funds?|finance|church|treasurer)\b|\b(money|cash|funds?)\b.*\b(owe|owes|owed|owing)\b|\bwho owes (us|the department|the church)\b`),
		regexp.MustCompile(`\badvances?\b.*\b(holds?|holding|owe|owes|owed|outstanding|open|overdue|retire|retired|retirement|record|give|gave)\b|\b(holds?|holding|owe|owes|outstanding|overdue|retire|retired|give|gave|record|new|my)\b.*\badvances?\b`),
		regexp.MustCompile(`\b(have|has|got|hold|holding) (an|any|my|the) advances?\b|\bmy advances?\b`),
		regexp.MustCompile(`\breceipts?\b.*\b(missing|chase|photo|photos|overdue|late)\b|\b(missing|chase|overdue|late) receipts?\b`),
		regexp.MustCompile(`\bcash\b.*\b(count|counted|balance|in hand|box)\b|\b(count|counted)\b.*\bcash\b`),
		regexp.MustCompile(`\bwho (paid|was paid|got paid)\b`),
		regexp.MustCompile(`\b(reverse|reversal|void|cancel|undo|revert)\b.*\b(payment|payments|expense|expenses)\b|\b(last|latest|recent|previous)( \d+)? payments?\b`),
		regexp.MustCompile(`\bspending\b|\bspent\b.*\b(on|for)\b`),
		// the confirm links for vouchers and advance slips are money matters too
		regexp.MustCompile(`\bconfirm\w* links?\b|\blinks? (to|for) confirm\b|\b(unconfirmed|not confirmed) (vouchers?|payments?|slips?|advances?)\b|\b(vouchers?|payments?|slips?) (not|yet to be) confirmed\b`),
		// the official papers (receipt, payment voucher, advance slip) are money matters too
		regexp.MustCompile(`\b(payment vouchers?|vouchers?|advance slips?)\b|\b(ksf|pv) 20\d\d \d{1,5}\b|\bas 20\d\d 0\d{3}\b`),
		regexp.MustCompile(`\b(print|reprint|re print|issue|reissue|download|duplicate|copy of|copies of|another copy of)\b.*\b(receipts?|slips?)\b|\b(give|get|send|need|want)( me| us)?( the| a| an| my| our)?( official| new| another)? receipts?\b|\b(last|latest|recent)\b.*\breceipts?\b|\breceipts? (for|from|of) \w+.*\d{3,}`),
	}
	// paper and gatherings of the Secretariat, and "finance" as the place or the people they are for
	wallPaperWord     = regexp.MustCompile(`\b(letters?|memos?|circulars?|notices?|meetings?|invit\w+|appointments?|minutes|agenda|visit|visiting|brief|briefing)\b`)
	wallPlaceFinance  = regexp.MustCompile(`\bfinance (office|offices|department|departments|dept|team|teams|unit|desk|section|staff|people|folks|committee|head|heads|officers?)\b|\b(to|for|from|with|at|in|of|between) (the |our |a |your )?finance\b`)
	strongMoneyVerbRe = regexp.MustCompile(`\b(pay|paid|pays|paying|payment|payments|spent|expense|advance|owe|owed|transfer|deposit|withdraw|donation|donated|tithe|budget|allocate|allocated|reverse|reversed)\b`)
	payRecordRe       = regexp.MustCompile(`\b(record|log|enter|add|post|make|new)\b.*\b(payment|payments|expense|expenses|income)\b`)
	moneyVerbRe       = regexp.MustCompile(`\b(pay|paid|pays|paying|payment|give|gave|send|sent|spent|spend|record|received|collected|transfer|move|reverse|budget|allocate|allocated|release|released|owe|afford|cost|count|counted|deposit|withdraw|advance|expense|buy|bought|settle)\b`)
)

// looksFinancial says whether a sentence is money talk. hasItem is true when the sentence names a store item
// ("how much stock of vests"), which is the Guardian's business, not money.
func looksFinancial(raw string, hasItem bool) bool {
	n := spoken(normalise(raw))
	if n == "" || wallVeto.MatchString(n) {
		return false
	}
	// "a letter to the finance office", "a meeting with the finance team": Finance is only the place or the people
	// the Secretariat's paper goes to. Take that phrase out and judge what is left (a real money question that is
	// also in the sentence still counts).
	if wallPaperWord.MatchString(n) && wallPlaceFinance.MatchString(n) {
		rest := strings.TrimSpace(wallPlaceFinance.ReplaceAllString(n, " "))
		if wallStrong.MatchString(rest) || wallFinance.MatchString(rest) {
			return true
		}
		if !hasItem {
			for _, re := range wallSoft {
				if re.MatchString(rest) {
					return true
				}
			}
		}
		for _, re := range wallLoose {
			if re.MatchString(rest) {
				return true
			}
		}
		if m, ok := findMoney(raw, false); ok && m.Problem == "" && (m.Marked || m.Kobo >= 10000) {
			return true
		}
		return payRecordRe.MatchString(rest)
	}
	if wallStrong.MatchString(n) || wallFinance.MatchString(n) {
		return true
	}
	if !hasItem {
		for _, re := range wallSoft {
			if re.MatchString(n) {
				return true
			}
		}
	}
	for _, re := range wallLoose {
		if re.MatchString(n) {
			return true
		}
	}
	if m, ok := findMoney(raw, false); ok && m.Problem == "" {
		if m.Marked && moneyVerbRe.MatchString(n) {
			return true
		}
		// a plain number is money only next to a word that is only ever about money
		if m.Kobo >= 10000 && strongMoneyVerbRe.MatchString(n) {
			return true
		}
	}
	if payRecordRe.MatchString(n) {
		return true
	}
	return false
}

// financeBlocked: the catch-all in start(). A person outside Finance who talks about money gets the refusal.
func financeBlocked(actor userModel.Users, text string) bool {
	return !finUsecase.IsFinance(actor) && looksFinancial(text, false)
}

// financeKeepsPrivate: a question nobody understood is saved for the Admin to read, except money talk, which is
// never saved (a Finance holder's own sentences may carry amounts and names).
func financeKeepsPrivate(actor userModel.Users, text string) bool {
	return finUsecase.IsFinance(actor) || looksFinancial(text, false)
}

// ---------------------------------------------------------------- the opening line

// stewardLine says what needs the Steward today, in words: "3 things need you today: 2 receipts, 1 overdue advance."
func stewardLine(s finUsecase.Summary) (string, int) {
	var parts []string
	n := 0
	add := func(count int, one, many string) {
		switch {
		case count == 1:
			parts = append(parts, "1 "+one)
		case count > 1:
			parts = append(parts, fmt.Sprintf("%d %s", count, many))
		}
		if count > 0 {
			n += count
		}
	}
	add(s.ReceiptsMissing, "receipt", "receipts")
	add(s.AdvancesOverdue, "overdue advance", "overdue advances")
	add(s.ReportsWaiting, "advance report to look at", "advance reports to look at")
	other := s.Warnings.Total - s.ReceiptsOverdue - s.AdvancesOverdue
	if other < 0 {
		other = 0
	}
	add(other, "other warning", "other warnings")
	if n == 0 {
		return "", 0
	}
	noun := "things need"
	if n == 1 {
		noun = "thing needs"
	}
	return fmt.Sprintf("%d %s you today: %s.", n, noun, joinWords(parts)), n
}

// financeOpening is the private line a Finance holder sees when the Assistant opens. Anybody else gets nothing.
func financeOpening(db *gorm.DB, actor userModel.Users) ([]string, []model.Option) {
	if !finUsecase.IsFinance(actor) {
		return nil, nil
	}
	if !finUsecase.DeviceAllowed(actor) {
		return []string{"• Finance: " + finUsecase.DeviceMessage(actor)}, nil
	}
	if len(finAccounts(actor)) == 0 {
		return []string{"• Finance is new here: there is no account yet. Tell me what the department holds, for example “add an account called Cash on hand with 100k”, and then record money in or out."},
			[]model.Option{{Value: "fin-first", Label: "Add the first account", Flow: "fin-setup", Fields: map[string]string{"what": "account"}}}
	}
	s, err := finUsecase.GetSummary(actor)
	if err != nil {
		return nil, nil
	}
	line, n := stewardLine(s)
	if n == 0 {
		return []string{"• Finance: nothing needs you today."}, []model.Option{{Value: "fin-bal", Label: "How much do we have?", Flow: "fin-balance"}}
	}
	var fixes []model.Option
	if s.ReceiptsMissing > 0 {
		fixes = append(fixes, model.Option{Value: "fin-rec", Label: "Which receipts are missing?", Flow: "fin-receipts"})
	}
	if s.AdvancesOverdue > 0 {
		fixes = append(fixes, model.Option{Value: "fin-over", Label: "What is overdue?", Flow: "fin-overdue"})
	}
	if s.Warnings.Total > 0 {
		fixes = append(fixes, model.Option{Value: "fin-warn", Label: "Show my warnings", Flow: "fin-warnings"})
	}
	return []string{"• Finance: " + line}, fixes
}

var deleteMoneyRe = regexp.MustCompile(`\b(payment|payments|expense|expenses|income|entry|entries|advance|advances|transfer|transfers|budget|budgets|ledger|receipt|receipts|donation|offering)\b`)

// financeDeleteAnswer answers "delete the last payment". Nothing in the books is ever deleted: a holder is told how
// a mistake is put right (a reversal with a reason); anybody else who talks about deleting money gets the one refusal.
func financeDeleteAnswer(actor userModel.Users, n string) (string, bool) {
	if finUsecase.IsFinance(actor) {
		if deleteMoneyRe.MatchString(n) {
			return "I never delete anything in the books, because the record must stay complete. A mistake is put right with a reversal and a reason, and both stay on record. Say, for example: reverse the last payment, it was entered twice.", true
		}
		return "", false
	}
	if looksFinancial(n, false) {
		return financeRefusal, true
	}
	return "", false
}

// financeOnly says whether the Finance role is all this person has: no other role, and no place on a running
// operation. Their Assistant shows Finance buttons only (no equipment, check-ins or Secretariat buttons that mean
// nothing to them). A Finance holder who also holds another role keeps that role's buttons.
func financeOnly(db *gorm.DB, actor userModel.Users) bool {
	if !finUsecase.IsFinance(actor) {
		return false
	}
	for _, ur := range actor.Roles {
		if ur.Role != nil && ur.Role.Name != userModel.ROLE_FINANCE {
			return false
		}
	}
	return !hasPlace(db, actor, func(myPlace) bool { return true })
}

// dedupeOptions drops a button that appears twice (same task, same label, same preset answers).
func dedupeOptions(in []model.Option) []model.Option {
	seen := map[string]bool{}
	out := make([]model.Option, 0, len(in))
	for _, o := range in {
		key := o.Flow + "|" + o.Label + "|" + o.Value
		if o.Flow != "" && len(o.Fields) == 0 {
			key = o.Flow + "|" + o.Label
		}
		if seen[key] {
			continue
		}
		seen[key] = true
		out = append(out, o)
	}
	return out
}
