package usecase

// Reconciliation: cash counts, bank checks and the month-close checklist.
//
// A cash count that finds a difference writes ONE adjustment line (kind "count_adjustment"); nothing is ever
// edited. A bank check compares a statement with the ledger and stores the comparison; it never changes the ledger.

import (
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// ---------------------------------------------------------------- cash counts

type CountIn struct {
	AccountID   uint   `json:"account_id"`
	CountedKobo *int64 `json:"counted_kobo"` // whole kobo; or send "counted" in naira
	Counted     Amount `json:"counted"`
	Reason      string `json:"reason"`
	Note        string `json:"note"`
	DryRun      bool   `json:"dry_run"` // only show the expected balance and the difference
}

type CountView struct {
	model.Count
	AccountName string     `json:"account_name"`
	Expected    string     `json:"expected"`
	Counted     string     `json:"counted"`
	Difference  string     `json:"difference"`
	NeedsReason bool       `json:"needs_reason"`
	DryRun      bool       `json:"dry_run,omitempty"`
	Adjustment  *EntryView `json:"adjustment,omitempty"`
}

func countedKobo(in CountIn) (int64, error) {
	if in.CountedKobo != nil {
		if *in.CountedKobo < 0 || *in.CountedKobo > int64(MaxKobo) {
			return 0, refuse("The counted amount is not valid.")
		}
		return *in.CountedKobo, nil
	}
	if !in.Counted.Set && in.Counted.Err == "" {
		return 0, refuse("Enter the amount you counted.")
	}
	k, err := optionalAmount(in.Counted)
	return int64(k), err
}

func countView(db *gorm.DB, c model.Count) CountView {
	v := CountView{Count: c, Expected: Kobo(c.ExpectedKobo).Format(), Counted: Kobo(c.CountedKobo).Format(), Difference: Kobo(c.DiffKobo).Format()}
	var a model.Account
	if db.First(&a, c.AccountID).Error == nil {
		v.AccountName = a.Name
	}
	return v
}

func diffSentence(diff, expected int64) string {
	if diff > 0 {
		return fmt.Sprintf("The count is %s more than the books expect (%s).", Kobo(diff).Format(), Kobo(expected).Format())
	}
	return fmt.Sprintf("The count is %s less than the books expect (%s).", Kobo(-diff).Format(), Kobo(expected).Format())
}

// RecordCount compares the money counted with what the books expect. A difference needs a reason and is booked
// as an adjustment line. With dry_run it only shows the expected balance and the difference.
func RecordCount(actor userModel.Users, in CountIn) (CountView, error) {
	if err := requireFinance(actor); err != nil {
		return CountView{}, err
	}
	counted, err := countedKobo(in)
	if err != nil {
		return CountView{}, err
	}
	reason := strings.TrimSpace(in.Reason)
	db := dbh()
	var acct model.Account
	if db.First(&acct, in.AccountID).Error != nil {
		return CountView{}, refuse("That account was not found.")
	}
	validReason := func() bool { n := len([]rune(reason)); return n >= 3 && n <= 200 }
	if in.DryRun {
		expected := balanceOf(db, acct.ID)
		c := model.Count{AccountID: acct.ID, CountedOn: today(), ExpectedKobo: expected, CountedKobo: counted, DiffKobo: counted - expected}
		v := countView(db, c)
		v.NeedsReason, v.DryRun = c.DiffKobo != 0, true
		return v, nil
	}
	var rec model.Count
	var adj *model.LedgerEntry
	err = finTx(db, func(tx *gorm.DB) error {
		var locked model.Account
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&locked, acct.ID).Error; err != nil {
			return refuse("That account was not found.")
		}
		expected := balanceOf(tx, acct.ID)
		diff := counted - expected
		if diff != 0 && !validReason() {
			return refuse(diffSentence(diff, expected) + " Give a reason (3 to 200 letters) to record the difference.")
		}
		rec = model.Count{AccountID: acct.ID, CountedOn: today(), ExpectedKobo: expected, CountedKobo: counted, DiffKobo: diff, Note: trim(in.Note, 255),
			CreatedByID: actor.ID, CreatedByName: personName(actor)}
		if diff != 0 {
			rec.Reason = reason
		}
		if err := tx.Create(&rec).Error; err != nil {
			return err
		}
		if diff != 0 {
			dir, amount := model.DirIn, diff
			if diff < 0 {
				dir, amount = model.DirOut, -diff
			}
			l, err := insertLine(tx, actor, lineIn{AccountID: acct.ID, Direction: dir, Amount: Kobo(amount), Kind: model.LineCountAdjustment,
				Counterparty: "Cash count", Method: model.MethodOther, Reference: fmt.Sprintf("count %d", rec.ID), Note: reason, OccurredOn: today()})
			if err != nil {
				return err
			}
			adj = &l
			rec.LedgerID = &l.ID
			if err := tx.Model(&model.Count{}).Where("id = ?", rec.ID).Update("ledger_id", l.ID).Error; err != nil {
				return err
			}
		}
		audit(tx, actor, "cash_count", fmt.Sprintf("counted %s in %s; books expected %s; difference %s%s", Kobo(counted).Format(), acct.Name,
			Kobo(expected).Format(), Kobo(diff).Format(), ifReasonCount(reason, diff)))
		return nil
	})
	if err != nil {
		return CountView{}, err
	}
	v := countView(db, rec)
	v.NeedsReason = rec.DiffKobo != 0
	if adj != nil {
		ev := viewOne(db, *adj)
		v.Adjustment = &ev
	}
	return v, nil
}

func ifReasonCount(reason string, diff int64) string {
	if diff == 0 {
		return ""
	}
	return ", because: " + reason
}

func ListCounts(actor userModel.Users, accountID uint) ([]CountView, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	db := dbh()
	q := db.Order("id DESC").Limit(200)
	if accountID != 0 {
		q = q.Where("account_id = ?", accountID)
	}
	var list []model.Count
	q.Find(&list)
	out := make([]CountView, 0, len(list))
	for _, c := range list {
		v := countView(db, c)
		v.NeedsReason = c.DiffKobo != 0
		out = append(out, v)
	}
	return out, nil
}

// ---------------------------------------------------------------- bank checks

type BankLineIn struct {
	Date        string `json:"date"`
	Description string `json:"description"`
	Amount      Amount `json:"amount"`
	Direction   string `json:"direction"` // in | out, as the bank shows it
}

type BankCheckIn struct {
	AccountID            uint         `json:"account_id"`
	StatementDate        string       `json:"statement_date"`
	StatementBalanceKobo *int64       `json:"statement_balance_kobo"`
	StatementBalance     Amount       `json:"statement_balance"`
	Lines                []BankLineIn `json:"lines"`
}

type BankLine struct {
	Date        string `json:"date"`
	Description string `json:"description"`
	Direction   string `json:"direction"`
	AmountKobo  int64  `json:"amount_kobo"`
	Amount      string `json:"amount"`
}

type LedgerLineLite struct {
	ID           uint   `json:"id"`
	Date         string `json:"date"`
	Direction    string `json:"direction"`
	AmountKobo   int64  `json:"amount_kobo"`
	Amount       string `json:"amount"`
	Kind         string `json:"kind"`
	Counterparty string `json:"counterparty,omitempty"`
}

type BankMatch struct {
	StatementIndex int  `json:"statement_index"`
	LedgerID       uint `json:"ledger_id"`
}

type BankCheckResult struct {
	Matched            []BankMatch      `json:"matched"`
	UnmatchedStatement []BankLine       `json:"unmatched_statement"`
	UnmatchedLedger    []LedgerLineLite `json:"unmatched_ledger"`
	StatementNetKobo   int64            `json:"unmatched_statement_net_kobo"`
	LedgerNetKobo      int64            `json:"unmatched_ledger_net_kobo"`
	UnexplainedKobo    int64            `json:"unexplained_kobo"`
}

type BankCheckView struct {
	model.BankCheck
	AccountName string `json:"account_name"`
	Statement   string `json:"statement"`
	Ledger      string `json:"ledger"`
	Difference  string `json:"difference"`
	Summary     string `json:"summary"`
	BankCheckResult
}

func ledgerBalanceAsOf(db *gorm.DB, accountID uint, date string) int64 {
	var r sumRow
	db.Model(&model.LedgerEntry{}).
		Select("COALESCE(SUM(CASE WHEN direction = 'in' THEN amount_kobo ELSE -amount_kobo END), 0) AS s").
		Where("account_id = ? AND occurred_on <= ?", accountID, date).Scan(&r)
	return r.S
}

func signedNet(dir string, k int64) int64 {
	if dir == model.DirIn {
		return k
	}
	return -k
}

func bankSummary(diff int64, ledger int64, lines int, res BankCheckResult) string {
	if diff == 0 {
		s := "The statement agrees with the books."
		if lines > 0 && (len(res.UnmatchedStatement) > 0 || len(res.UnmatchedLedger) > 0) {
			s += fmt.Sprintf(" (%d statement line(s) and %d book entry(ies) still have no match, but they cancel out.)", len(res.UnmatchedStatement), len(res.UnmatchedLedger))
		}
		return s
	}
	more := "more"
	d := diff
	if diff < 0 {
		more, d = "less", -diff
	}
	s := fmt.Sprintf("The statement balance is %s %s than the books (%s).", Kobo(d).Format(), more, Kobo(ledger).Format())
	if lines > 0 {
		s += fmt.Sprintf(" %d statement line(s) have no match in the books (net %s) and %d book entry(ies) have no match on the statement (net %s).",
			len(res.UnmatchedStatement), Kobo(res.StatementNetKobo).Format(), len(res.UnmatchedLedger), Kobo(res.LedgerNetKobo).Format())
		if res.UnexplainedKobo != 0 {
			s += fmt.Sprintf(" %s of the difference is still unexplained.", Kobo(absInt64(res.UnexplainedKobo)).Format())
		}
	}
	return s
}

func absInt64(v int64) int64 {
	if v < 0 {
		return -v
	}
	return v
}

// matchBank pairs statement lines with ledger lines greedily: same direction, same amount, dates within 3 days
// (closest first). A line reversed on or before the statement date is left out together with its reversal (they
// cancel out); a line reversed only after that date still counts, because the books as of the statement date had it.
func matchBank(db *gorm.DB, accountID uint, statementDate string, lines []BankLine) BankCheckResult {
	res := BankCheckResult{Matched: []BankMatch{}, UnmatchedStatement: []BankLine{}, UnmatchedLedger: []LedgerLineLite{}}
	if len(lines) == 0 {
		return res
	}
	minD, maxD := lines[0].Date, lines[0].Date
	for _, l := range lines {
		if l.Date < minD {
			minD = l.Date
		}
		if l.Date > maxD {
			maxD = l.Date
		}
	}
	from, to := shiftDay(minD, -3), shiftDay(maxD, 3)
	var cands []model.LedgerEntry
	db.Raw(`SELECT l.* FROM fin_ledger l WHERE l.account_id = ? AND l.occurred_on >= ? AND l.occurred_on <= ?
		AND l.kind <> 'reversal' AND NOT EXISTS (SELECT 1 FROM fin_ledger x WHERE x.reverses_id = l.id AND x.occurred_on <= ?) ORDER BY l.id`, accountID, from, to, statementDate).Scan(&cands)
	used := make([]bool, len(cands))
	order := make([]int, len(lines))
	for i := range order {
		order[i] = i
	}
	sort.SliceStable(order, func(a, b int) bool { return lines[order[a]].Date < lines[order[b]].Date })
	matchedStmt := make([]bool, len(lines))
	for _, si := range order {
		sl := lines[si]
		best, bestGap := -1, 4
		for ci, c := range cands {
			if used[ci] || c.Direction != sl.Direction || c.AmountKobo != sl.AmountKobo {
				continue
			}
			gap := absInt(daysBetween(c.OccurredOn, sl.Date))
			if gap <= 3 && gap < bestGap {
				best, bestGap = ci, gap
			}
		}
		if best >= 0 {
			used[best], matchedStmt[si] = true, true
			res.Matched = append(res.Matched, BankMatch{StatementIndex: si, LedgerID: cands[best].ID})
		}
	}
	for i, l := range lines {
		if !matchedStmt[i] {
			res.UnmatchedStatement = append(res.UnmatchedStatement, l)
			res.StatementNetKobo += signedNet(l.Direction, l.AmountKobo)
		}
	}
	for ci, c := range cands {
		if !used[ci] {
			res.UnmatchedLedger = append(res.UnmatchedLedger, LedgerLineLite{ID: c.ID, Date: c.OccurredOn, Direction: c.Direction, AmountKobo: c.AmountKobo,
				Amount: Kobo(c.AmountKobo).Format(), Kind: c.Kind, Counterparty: c.Counterparty})
			res.LedgerNetKobo += signedNet(c.Direction, c.AmountKobo)
		}
	}
	return res
}

func absInt(v int) int {
	if v < 0 {
		return -v
	}
	return v
}

func shiftDay(d string, days int) string {
	t, err := time.Parse("2006-01-02", d)
	if err != nil {
		return d
	}
	return t.AddDate(0, 0, days).Format("2006-01-02")
}

const maxBankLines = 500

// CheckBank compares a bank statement with the ledger as of the statement date and stores the check. It never
// changes the ledger.
func CheckBank(actor userModel.Users, in BankCheckIn) (BankCheckView, error) {
	if err := requireFinance(actor); err != nil {
		return BankCheckView{}, err
	}
	db := dbh()
	var acct model.Account
	if db.First(&acct, in.AccountID).Error != nil {
		return BankCheckView{}, refuse("That account was not found.")
	}
	date, err := parseDate(in.StatementDate)
	if err != nil {
		return BankCheckView{}, err
	}
	var stmt int64
	switch {
	case in.StatementBalanceKobo != nil:
		stmt = *in.StatementBalanceKobo
		if stmt > int64(MaxKobo) || stmt < -int64(MaxKobo) {
			return BankCheckView{}, refuse("The statement balance is not valid.")
		}
	case in.StatementBalance.Set || in.StatementBalance.Err != "":
		k, err := optionalAmount(in.StatementBalance)
		if err != nil {
			return BankCheckView{}, err
		}
		stmt = int64(k)
	default:
		return BankCheckView{}, refuse("Enter the balance shown on the statement.")
	}
	if len(in.Lines) > maxBankLines {
		return BankCheckView{}, refuse("A check can have at most 500 statement lines.")
	}
	lines := make([]BankLine, 0, len(in.Lines))
	for i, l := range in.Lines {
		d, err := parseDateAny(l.Date)
		if err != nil {
			return BankCheckView{}, refuse(fmt.Sprintf("Statement line %d: write the date like 2026-10-31.", i+1))
		}
		dir := strings.ToLower(strings.TrimSpace(l.Direction))
		if dir != model.DirIn && dir != model.DirOut {
			return BankCheckView{}, refuse(fmt.Sprintf("Statement line %d: the direction must be in or out.", i+1))
		}
		a, err := l.Amount.Check()
		if err != nil {
			return BankCheckView{}, refuse(fmt.Sprintf("Statement line %d: %s", i+1, err.Error()))
		}
		lines = append(lines, BankLine{Date: d, Description: trim(l.Description, 200), Direction: dir, AmountKobo: int64(a), Amount: a.Format()})
	}
	ledger := ledgerBalanceAsOf(db, acct.ID, date)
	res := matchBank(db, acct.ID, date, lines)
	diff := stmt - ledger
	if len(lines) > 0 {
		res.UnexplainedKobo = diff - (res.StatementNetKobo - res.LedgerNetKobo)
	}
	raw, _ := json.Marshal(res)
	rec := model.BankCheck{AccountID: acct.ID, StatementDate: date, StatementKobo: stmt, LedgerKobo: ledger, DiffKobo: diff, LinesGiven: len(lines),
		UnmatchedStmtCount: len(res.UnmatchedStatement), UnmatchedLedgerCount: len(res.UnmatchedLedger), Result: string(raw), CreatedByID: actor.ID}
	err = finTx(db, func(tx *gorm.DB) error {
		if err := tx.Create(&rec).Error; err != nil {
			return err
		}
		audit(tx, actor, "bank_check", fmt.Sprintf("checked %s against its statement of %s: statement %s, books %s, difference %s",
			acct.Name, date, Kobo(stmt).Format(), Kobo(ledger).Format(), Kobo(diff).Format()))
		return nil
	})
	if err != nil {
		return BankCheckView{}, err
	}
	return bankView(rec, acct.Name, res), nil
}

func bankView(rec model.BankCheck, acctName string, res BankCheckResult) BankCheckView {
	return BankCheckView{BankCheck: rec, AccountName: acctName, Statement: Kobo(rec.StatementKobo).Format(), Ledger: Kobo(rec.LedgerKobo).Format(),
		Difference: Kobo(rec.DiffKobo).Format(), Summary: bankSummary(rec.DiffKobo, rec.LedgerKobo, rec.LinesGiven, res), BankCheckResult: res}
}

// ListBankChecks returns the stored checks, newest first, with their full comparison.
func ListBankChecks(actor userModel.Users, accountID uint) ([]BankCheckView, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	db := dbh()
	q := db.Order("id DESC").Limit(100)
	if accountID != 0 {
		q = q.Where("account_id = ?", accountID)
	}
	var list []model.BankCheck
	q.Find(&list)
	names := map[uint]string{}
	var al []model.Account
	db.Find(&al)
	for _, a := range al {
		names[a.ID] = a.Name
	}
	out := make([]BankCheckView, 0, len(list))
	for _, c := range list {
		var res BankCheckResult
		_ = json.Unmarshal([]byte(c.Result), &res)
		if res.Matched == nil {
			res.Matched = []BankMatch{}
		}
		if res.UnmatchedStatement == nil {
			res.UnmatchedStatement = []BankLine{}
		}
		if res.UnmatchedLedger == nil {
			res.UnmatchedLedger = []LedgerLineLite{}
		}
		out = append(out, bankView(c, names[c.AccountID], res))
	}
	return out, nil
}

// ---------------------------------------------------------------- month checklist

type ChecklistItem struct {
	Key    string `json:"key"`
	Label  string `json:"label"`
	Count  int    `json:"count"`
	Open   bool   `json:"open"` // true: this still needs the Steward's attention
	Detail string `json:"detail"`
}

type Checklist struct {
	Month     string          `json:"month"`
	Status    string          `json:"status"`
	Ended     bool            `json:"ended"` // the month is over, so it can be closed
	Items     []ChecklistItem `json:"items"`
	OpenItems int             `json:"open_items"`
}

func lastDayOfMonth(m string) string {
	t, err := time.Parse("2006-01", m)
	if err != nil {
		return m + "-31"
	}
	return t.AddDate(0, 1, -1).Format("2006-01-02")
}

func monthLabel(m string) string {
	t, err := time.Parse("2006-01", m)
	if err != nil {
		return m
	}
	return t.Format("January 2006")
}

func plural(n int, one, many string) string {
	if n == 1 {
		return one
	}
	return many
}

// buildChecklist works out what still blocks a clean close of the month. It is read-only.
func buildChecklist(db *gorm.DB, month string) Checklist {
	cl := Checklist{Month: month, Status: model.MonthOpen, Items: []ChecklistItem{}, Ended: month < currentMonth()}
	if monthClosed(db, month) {
		cl.Status = model.MonthClosed
	}
	label := monthLabel(month)
	add := func(key, lbl string, n int, detail string) {
		it := ChecklistItem{Key: key, Label: lbl, Count: n, Open: n > 0, Detail: detail}
		if n == 0 {
			it.Detail = "Nothing to do."
		}
		if it.Open {
			cl.OpenItems++
		}
		cl.Items = append(cl.Items, it)
	}
	// receipts missing for payments dated in the month
	missing := 0
	for _, e := range missingReceiptRows(db) {
		if e.Month == month {
			missing++
		}
	}
	add("receipts_missing", "Receipts missing", missing,
		fmt.Sprintf("%d %s in %s still %s no receipt photo.", missing, plural(missing, "payment", "payments"), label, plural(missing, "has", "have")))
	// advances still with people at the end of the month
	end := lastDayOfMonth(month)
	var active []model.Advance
	db.Where("status IN ? AND given_on <= ?", []string{model.AdvWaitingConfirm, model.AdvOpen, model.AdvRetirementPending}, end).Find(&active)
	unretired, waiting := 0, 0
	for _, a := range active {
		if a.DueOn <= end {
			unretired++
		}
		if a.Status == model.AdvRetirementPending {
			waiting++
		}
	}
	add("open_advances", "Advances still with people", len(active),
		fmt.Sprintf("%d %s given by the end of %s %s not settled yet.", len(active), plural(len(active), "advance", "advances"), label, plural(len(active), "is", "are")))
	add("unretired_advances", "Advances due but not retired", unretired,
		fmt.Sprintf("%d %s due by the end of %s %s not been retired.", unretired, plural(unretired, "advance", "advances"), label, plural(unretired, "has", "have")))
	add("reports_waiting", "Advance reports waiting for you", waiting,
		fmt.Sprintf("%d advance %s waiting for you to accept or send back.", waiting, plural(waiting, "report is", "reports are")))
	// bank accounts: a check this month, and it agrees
	var banks []model.Account
	db.Where("type = ? AND active = ?", model.AccountBank, true).Find(&banks)
	unmatched := 0
	for _, b := range banks {
		var last model.BankCheck
		err := db.Where("account_id = ? AND statement_date >= ? AND statement_date <= ?", b.ID, month+"-01", end).Order("id DESC").First(&last).Error
		if err != nil || last.DiffKobo != 0 || last.UnmatchedStmtCount > 0 || last.UnmatchedLedgerCount > 0 {
			unmatched++
		}
	}
	add("unmatched", "Bank accounts not matched", unmatched,
		fmt.Sprintf("%d bank %s no bank check for %s, or the last check had differences or unmatched lines.", unmatched, plural(unmatched, "account has", "accounts have"), label))
	// category budgets of the month that were overspent
	var budgets []model.Budget
	db.Where("scope = ? AND period = ?", model.ScopeCategory, month).Find(&budgets)
	over := 0
	for _, b := range budgets {
		if budgetSpent(db, b) > b.AmountKobo {
			over++
		}
	}
	add("budgets_over", "Budgets over", over, fmt.Sprintf("%d category %s overspent in %s.", over, plural(over, "budget was", "budgets were"), label))
	// cash and petty cash counted in the month
	var cash []model.Account
	db.Where("type IN ? AND active = ?", []string{model.AccountCash, model.AccountPetty}, true).Find(&cash)
	notCounted := 0
	for _, a := range cash {
		var activity int64
		db.Model(&model.LedgerEntry{}).Where("account_id = ? AND month = ?", a.ID, month).Count(&activity)
		if activity == 0 && balanceBefore(db, a.ID, month, true) == 0 {
			continue
		}
		var n int64
		db.Model(&model.Count{}).Where("account_id = ? AND counted_on >= ? AND counted_on <= ?", a.ID, month+"-01", end).Count(&n)
		if n == 0 {
			notCounted++
		}
	}
	add("counts_done", "Cash counts", notCounted,
		fmt.Sprintf("%d cash or petty cash %s not been counted in %s.", notCounted, plural(notCounted, "account has", "accounts have"), label))
	return cl
}

// MonthChecklist is what still blocks a clean close of the month.
func MonthChecklist(actor userModel.Users, month string) (Checklist, error) {
	if err := requireFinance(actor); err != nil {
		return Checklist{}, err
	}
	if !validMonth(month) {
		return Checklist{}, refuse("Write the month like 2026-10.")
	}
	return buildChecklist(dbh(), month), nil
}

func checklistWarnings(cl Checklist) []string {
	out := []string{}
	for _, it := range cl.Items {
		if it.Open {
			out = append(out, it.Detail)
		}
	}
	return out
}
