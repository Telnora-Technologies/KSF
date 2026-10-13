package usecase

// The report for Koinonia Global: a clean, structured account of a month, a quarter or a year. Everything is
// computed from the ledger on the spot, so it can never disagree with the books.
//
// How to read the money blocks: "accounts" gives every account's opening balance, what came in and went out of it
// (every line, including transfers between accounts and advance settlements), and the closing balance, so
// opening + in - out = closing. "income_by_category" and "expenses_by_category" are the real income and spending
// (net of reversals); transfers, advances being given and settled, and cash-count adjustments are not income or
// spending. The adjustments from cash counts are shown on their own line.

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"html/template"
	"strings"
	"time"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

type ChurchAllocation struct {
	PromisedKobo     int64  `json:"promised_kobo"` // allocations whose period overlaps this report
	Promised         string `json:"promised"`
	ReceivedKobo     int64  `json:"received_kobo"` // allocation money that arrived during this report
	Received         string `json:"received"`
	UsedKobo         int64  `json:"used_kobo"` // everything spent in this report (net of reversals)
	Used             string `json:"used"`
	UsedPercent      int    `json:"used_percent_of_received"`
	ReceivedInPeriod bool   `json:"received_in_period"`
}

type BudgetActual struct {
	CategoryID uint   `json:"category_id"`
	Category   string `json:"category"`
	BudgetKobo int64  `json:"budget_kobo"`
	Budget     string `json:"budget"`
	SpentKobo  int64  `json:"spent_kobo"`
	Spent      string `json:"spent"`
	LeftKobo   int64  `json:"left_kobo"`
	Left       string `json:"left"`
	Percent    int    `json:"percent"`
}

type OutstandingAdvance struct {
	Person     string `json:"person"`
	AmountKobo int64  `json:"amount_kobo"`
	Amount     string `json:"amount"`
	GivenOn    string `json:"given_on"`
	DueOn      string `json:"due_on"`
	Status     string `json:"status"`
}

type ReceiptRange struct {
	Count int    `json:"count"`
	First string `json:"first,omitempty"`
	Last  string `json:"last,omitempty"`
}

type Signature struct {
	Name string `json:"name"`
	Role string `json:"role"`
}

type ChurchReport struct {
	Period                 string               `json:"period"`
	Title                  string               `json:"title"`
	FromMonth              string               `json:"from_month"`
	ToMonth                string               `json:"to_month"`
	GeneratedOn            string               `json:"generated_on"`
	Status                 string               `json:"status"` // open | partly_closed | closed
	Currency               string               `json:"currency"`
	OpeningKobo            int64                `json:"opening_kobo"`
	Opening                string               `json:"opening"`
	Accounts               []AccountStatement   `json:"accounts"`
	Allocation             ChurchAllocation     `json:"allocation"`
	IncomeByCategory       []CategoryTotal      `json:"income_by_category"`
	ExpensesByCategory     []CategoryTotal      `json:"expenses_by_category"`
	IncomeKobo             int64                `json:"income_kobo"`
	Income                 string               `json:"income"`
	ExpensesKobo           int64                `json:"expenses_kobo"`
	Expenses               string               `json:"expenses"`
	AdjustmentsKobo        int64                `json:"count_adjustments_kobo"`
	Adjustments            string               `json:"count_adjustments"`
	BudgetVsActual         []BudgetActual       `json:"budget_vs_actual"`
	AdvancesOutstanding    []OutstandingAdvance `json:"advances_outstanding"`
	AdvancesOutstandingKbo int64                `json:"advances_outstanding_kobo"`
	AdvancesOutstandingTxt string               `json:"advances_outstanding_total"`
	ClosingKobo            int64                `json:"closing_kobo"`
	Closing                string               `json:"closing"`
	Receipts               ReceiptRange         `json:"receipt_numbers"`
	Signatures             []Signature          `json:"signatures"`
}

func churchPeriod(period string) (string, string, string, error) {
	p := normalPeriod(period)
	from, to, ok := periodMonths(p)
	if !ok {
		return "", "", "", refuse("Write the period like month=2026-10, quarter=2026-Q4 or year=2026.")
	}
	var title string
	switch {
	case len(p) == 4:
		title = p
	case strings.Contains(p, "Q"):
		title = fmt.Sprintf("%s %s (%s to %s)", p[5:], p[:4], monthName(from), monthName(to))
	default:
		title = monthName(p)
	}
	return from, to, title, nil
}

func monthName(m string) string {
	t, err := time.Parse("2006-01", m)
	if err != nil {
		return m
	}
	return t.Format("January 2006")
}

// BuildChurchReport computes the report. period is 2026-10, 2026-Q4 or 2026.
func BuildChurchReport(actor userModel.Users, period string) (ChurchReport, error) {
	if err := requireFinance(actor); err != nil {
		return ChurchReport{}, err
	}
	from, to, title, err := churchPeriod(period)
	if err != nil {
		return ChurchReport{}, err
	}
	db := dbh()
	r := ChurchReport{Period: normalPeriod(period), Title: title, FromMonth: from, ToMonth: to, GeneratedOn: today(), Currency: "NGN",
		Accounts: []AccountStatement{}, BudgetVsActual: []BudgetActual{}, AdvancesOutstanding: []OutstandingAdvance{}, Signatures: []Signature{}}
	// status
	closed, total := 0, 0
	for m := from; m <= to; m = nextMonth(m) {
		total++
		if monthClosed(db, m) {
			closed++
		}
	}
	switch {
	case closed == total:
		r.Status = model.MonthClosed
	case closed == 0:
		r.Status = model.MonthOpen
	default:
		r.Status = "partly_closed"
	}
	// accounts
	var accts []model.Account
	db.Order("id").Find(&accts)
	for _, a := range accts {
		open := balanceBefore(db, a.ID, from, false)
		closeB := balanceBefore(db, a.ID, to, true)
		var in, out sumRow
		db.Model(&model.LedgerEntry{}).Select("COALESCE(SUM(amount_kobo),0) AS s").Where("account_id = ? AND month >= ? AND month <= ? AND direction = 'in'", a.ID, from, to).Scan(&in)
		db.Model(&model.LedgerEntry{}).Select("COALESCE(SUM(amount_kobo),0) AS s").Where("account_id = ? AND month >= ? AND month <= ? AND direction = 'out'", a.ID, from, to).Scan(&out)
		if open == 0 && closeB == 0 && in.S == 0 && out.S == 0 {
			continue
		}
		r.Accounts = append(r.Accounts, AccountStatement{AccountID: a.ID, Name: a.Name, OpeningKobo: open, Opening: Kobo(open).Format(),
			InKobo: in.S, In: Kobo(in.S).Format(), OutKobo: out.S, Out: Kobo(out.S).Format(), ClosingKobo: closeB, Closing: Kobo(closeB).Format()})
		r.OpeningKobo += open
		r.ClosingKobo += closeB
	}
	r.Opening, r.Closing = Kobo(r.OpeningKobo).Format(), Kobo(r.ClosingKobo).Format()
	// income and spending
	rows := flows(db, "l.month >= ? AND l.month <= ?", from, to)
	r.IncomeByCategory, r.IncomeKobo = categoryTotals(db, rows, model.LineIncome)
	r.ExpensesByCategory, r.ExpensesKobo = categoryTotals(db, rows, model.LineExpense)
	r.Income, r.Expenses = Kobo(r.IncomeKobo).Format(), Kobo(r.ExpensesKobo).Format()
	// cash count adjustments (net)
	var adj sumRow
	db.Model(&model.LedgerEntry{}).Select("COALESCE(SUM(CASE WHEN direction = 'in' THEN amount_kobo ELSE -amount_kobo END),0) AS s").
		Where("kind = ? AND month >= ? AND month <= ?", model.LineCountAdjustment, from, to).Scan(&adj)
	r.AdjustmentsKobo, r.Adjustments = adj.S, Kobo(adj.S).Format()
	// allocation
	var allocs []model.Allocation
	db.Order("id").Find(&allocs)
	for _, a := range allocs {
		af, at, ok := periodMonths(a.Period)
		if ok && af <= to && at >= from {
			r.Allocation.PromisedKobo += a.AmountKobo
		}
		if a.Received && len(a.ReceivedOn) >= 7 && a.ReceivedOn[:7] >= from && a.ReceivedOn[:7] <= to {
			r.Allocation.ReceivedKobo += a.AmountKobo
		}
	}
	r.Allocation.ReceivedInPeriod = r.Allocation.ReceivedKobo > 0
	r.Allocation.UsedKobo = r.ExpensesKobo
	if r.Allocation.ReceivedKobo > 0 {
		r.Allocation.UsedPercent = int(r.Allocation.UsedKobo * 100 / r.Allocation.ReceivedKobo)
	}
	r.Allocation.Promised, r.Allocation.Received, r.Allocation.Used = Kobo(r.Allocation.PromisedKobo).Format(), Kobo(r.Allocation.ReceivedKobo).Format(), Kobo(r.Allocation.UsedKobo).Format()
	// budget vs actual
	r.BudgetVsActual = budgetVsActual(db, from, to)
	// advances outstanding at the end of the period
	end := lastDayOfMonth(to)
	var advs []model.Advance
	db.Where("given_on <= ? AND (status IN ? OR (status = ? AND retired_at > ?))", end,
		[]string{model.AdvWaitingConfirm, model.AdvOpen, model.AdvRetirementPending}, model.AdvRetired, shiftDay(end, 1)).Order("due_on, id").Find(&advs)
	for _, a := range advs {
		r.AdvancesOutstanding = append(r.AdvancesOutstanding, OutstandingAdvance{Person: a.PersonName, AmountKobo: a.AmountKobo, Amount: Kobo(a.AmountKobo).Format(),
			GivenOn: a.GivenOn, DueOn: a.DueOn, Status: a.Status})
		r.AdvancesOutstandingKbo += a.AmountKobo
	}
	r.AdvancesOutstandingTxt = Kobo(r.AdvancesOutstandingKbo).Format()
	// receipt numbers
	var nums []string
	db.Model(&model.LedgerEntry{}).Where("kind = ? AND receipt_number <> '' AND month >= ? AND month <= ?", model.LineIncome, from, to).Order("id").Pluck("receipt_number", &nums)
	r.Receipts.Count = len(nums)
	if len(nums) > 0 {
		r.Receipts.First, r.Receipts.Last = nums[0], nums[len(nums)-1]
	}
	// signatures
	for _, h := range financeHolders(db) {
		nm := strings.TrimSpace(h.Firstname + " " + h.Lastname)
		if nm == "" {
			nm = h.UserName
		}
		r.Signatures = append(r.Signatures, Signature{Name: nm, Role: "Finance (the Faithful Steward)"})
	}
	return r, nil
}

func nextMonth(m string) string {
	t, err := time.Parse("2006-01", m)
	if err != nil {
		return "9999-99"
	}
	return t.AddDate(0, 1, 0).Format("2006-01")
}

func budgetVsActual(db *gorm.DB, from, to string) []BudgetActual {
	var budgets []model.Budget
	db.Where("scope = ?", model.ScopeCategory).Order("id").Find(&budgets)
	type agg struct {
		budget, spent  int64
		exactB, exactS int64
		hasExact       bool
	}
	byCat := map[uint]*agg{}
	var order []uint
	for _, b := range budgets {
		if b.CategoryID == nil {
			continue
		}
		bf, bt, ok := periodMonths(b.Period)
		if !ok || bf < from || bt > to {
			continue
		}
		a := byCat[*b.CategoryID]
		if a == nil {
			a = &agg{}
			byCat[*b.CategoryID] = a
			order = append(order, *b.CategoryID)
		}
		sp := budgetSpent(db, b)
		a.budget += b.AmountKobo
		a.spent += sp
		if bf == from && bt == to {
			a.exactB, a.exactS, a.hasExact = b.AmountKobo, sp, true
		}
	}
	names := map[uint]string{}
	var cl []model.Category
	db.Find(&cl)
	for _, c := range cl {
		names[c.ID] = c.Name
	}
	out := []BudgetActual{}
	for _, id := range order {
		a := byCat[id]
		bud, sp := a.budget, a.spent
		if a.hasExact {
			bud, sp = a.exactB, a.exactS
		}
		line := BudgetActual{CategoryID: id, Category: names[id], BudgetKobo: bud, Budget: Kobo(bud).Format(), SpentKobo: sp, Spent: Kobo(sp).Format(),
			LeftKobo: bud - sp, Left: Kobo(bud - sp).Format()}
		if bud > 0 {
			line.Percent = int(sp * 100 / bud)
		}
		out = append(out, line)
	}
	return out
}

// ---------------------------------------------------------------- spreadsheet

// ChurchReportCSV is the report as plain rows: section, label, amount in naira, detail.
func ChurchReportCSV(actor userModel.Users, period string) ([]byte, error) {
	r, err := BuildChurchReport(actor, period)
	if err != nil {
		return nil, err
	}
	var buf bytes.Buffer
	w := csv.NewWriter(&buf)
	row := func(section, label, amount, detail string) {
		_ = w.Write([]string{section, csvSafe(label), amount, csvSafe(detail)})
	}
	_ = w.Write([]string{"section", "label", "amount_naira", "detail"})
	row("report", "KSF account for Koinonia Global", "", r.Title)
	row("report", "Period", "", r.Period)
	row("report", "Months", "", r.FromMonth+" to "+r.ToMonth+" ("+r.Status+")")
	row("report", "Generated on", "", r.GeneratedOn)
	row("balances", "Opening balance", Kobo(r.OpeningKobo).Plain(), "")
	for _, a := range r.Accounts {
		row("account", a.Name, Kobo(a.ClosingKobo).Plain(), fmt.Sprintf("opening %s; in %s; out %s", Kobo(a.OpeningKobo).Plain(), Kobo(a.InKobo).Plain(), Kobo(a.OutKobo).Plain()))
	}
	row("allocation", "Promised by Koinonia Global", Kobo(r.Allocation.PromisedKobo).Plain(), "")
	row("allocation", "Received in this period", Kobo(r.Allocation.ReceivedKobo).Plain(), "")
	row("allocation", "Used (all spending)", Kobo(r.Allocation.UsedKobo).Plain(), fmt.Sprintf("%d%% of received", r.Allocation.UsedPercent))
	for _, c := range r.IncomeByCategory {
		row("income", c.Name, Kobo(c.TotalKobo).Plain(), "")
	}
	row("income", "Total income", Kobo(r.IncomeKobo).Plain(), "")
	for _, c := range r.ExpensesByCategory {
		row("expense", c.Name, Kobo(c.TotalKobo).Plain(), "")
	}
	row("expense", "Total spending", Kobo(r.ExpensesKobo).Plain(), "")
	row("adjustments", "Cash count adjustments (net)", Kobo(r.AdjustmentsKobo).Plain(), "")
	for _, b := range r.BudgetVsActual {
		row("budget", b.Category, Kobo(b.SpentKobo).Plain(), fmt.Sprintf("budget %s; left %s; %d%%", Kobo(b.BudgetKobo).Plain(), Kobo(b.LeftKobo).Plain(), b.Percent))
	}
	for _, a := range r.AdvancesOutstanding {
		row("advance", a.Person, Kobo(a.AmountKobo).Plain(), fmt.Sprintf("given %s; due %s; %s", a.GivenOn, a.DueOn, a.Status))
	}
	row("advance", "Total outstanding advances", Kobo(r.AdvancesOutstandingKbo).Plain(), "")
	row("balances", "Closing balance", Kobo(r.ClosingKobo).Plain(), "")
	row("receipts", "Receipt numbers issued", fmt.Sprint(r.Receipts.Count), strings.TrimSpace(r.Receipts.First+" to "+r.Receipts.Last))
	for _, s := range r.Signatures {
		row("signature", s.Name, "", s.Role)
	}
	w.Flush()
	return buf.Bytes(), w.Error()
}

// ---------------------------------------------------------------- printable page

const churchHTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>KSF account for Koinonia Global - {{.Title}}</title>
<style>
body{font-family:Georgia,'Times New Roman',serif;color:#111;max-width:820px;margin:24px auto;padding:0 16px;line-height:1.4}
h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:22px 0 6px;border-bottom:1px solid #999;padding-bottom:3px}
p.sub{margin:0 0 12px;color:#444}table{border-collapse:collapse;width:100%;font-size:14px}
th,td{padding:5px 6px;border-bottom:1px solid #ddd;text-align:left}th.n,td.n{text-align:right;white-space:nowrap}
tr.total td{font-weight:bold;border-top:1px solid #333}.sig{display:inline-block;width:46%;margin:28px 2% 0 0;vertical-align:top}
.sig .line{border-bottom:1px solid #111;height:34px}.small{font-size:12px;color:#444}
@media print{body{margin:0;max-width:none}}
</style></head><body>
<h1>KSF account for Koinonia Global</h1>
<p class="sub">{{.Title}} &middot; months {{.FromMonth}} to {{.ToMonth}} &middot; status: {{.Status}} &middot; prepared on {{.GeneratedOn}}</p>
<h2>Balances</h2>
<table><tr><th>Account</th><th class="n">Opening</th><th class="n">In</th><th class="n">Out</th><th class="n">Closing</th></tr>
{{range .Accounts}}<tr><td>{{.Name}}</td><td class="n">{{.Opening}}</td><td class="n">{{.In}}</td><td class="n">{{.Out}}</td><td class="n">{{.Closing}}</td></tr>
{{else}}<tr><td colspan="5">No account activity in this period.</td></tr>{{end}}
<tr class="total"><td>All accounts</td><td class="n">{{.Opening}}</td><td></td><td></td><td class="n">{{.Closing}}</td></tr></table>
<h2>Allocation from Koinonia Global</h2>
<table><tr><td>Promised for this period</td><td class="n">{{.Allocation.Promised}}</td></tr>
<tr><td>Received during this period</td><td class="n">{{.Allocation.Received}}</td></tr>
<tr><td>Used (all spending){{if .Allocation.ReceivedInPeriod}} - {{.Allocation.UsedPercent}}% of what was received{{end}}</td><td class="n">{{.Allocation.Used}}</td></tr></table>
<h2>Income</h2>
<table>{{range .IncomeByCategory}}<tr><td>{{.Name}}</td><td class="n">{{.Total}}</td></tr>{{else}}<tr><td>No income recorded.</td><td></td></tr>{{end}}
<tr class="total"><td>Total income</td><td class="n">{{.Income}}</td></tr></table>
<h2>Spending</h2>
<table>{{range .ExpensesByCategory}}<tr><td>{{.Name}}</td><td class="n">{{.Total}}</td></tr>{{else}}<tr><td>No spending recorded.</td><td></td></tr>{{end}}
<tr class="total"><td>Total spending</td><td class="n">{{.Expenses}}</td></tr></table>
<p class="small">Cash count adjustments (net, not income or spending): {{.Adjustments}}</p>
<h2>Budget against actual</h2>
<table><tr><th>Category</th><th class="n">Budget</th><th class="n">Spent</th><th class="n">Left</th><th class="n">Used</th></tr>
{{range .BudgetVsActual}}<tr><td>{{.Category}}</td><td class="n">{{.Budget}}</td><td class="n">{{.Spent}}</td><td class="n">{{.Left}}</td><td class="n">{{.Percent}}%</td></tr>
{{else}}<tr><td colspan="5">No budgets were set for this period.</td></tr>{{end}}</table>
<h2>Advances not yet accounted for</h2>
<table>{{range .AdvancesOutstanding}}<tr><td>{{.Person}}</td><td>given {{.GivenOn}}, due {{.DueOn}}</td><td class="n">{{.Amount}}</td></tr>
{{else}}<tr><td>None.</td><td></td><td></td></tr>{{end}}
<tr class="total"><td>Total</td><td></td><td class="n">{{.AdvancesOutstandingTxt}}</td></tr></table>
<h2>Receipts</h2>
<p>{{.Receipts.Count}} receipt number(s) issued{{if .Receipts.Count}}, from {{.Receipts.First}} to {{.Receipts.Last}}{{end}}.</p>
<h2>Signed</h2>
{{range .Signatures}}<div class="sig"><div class="line"></div>{{.Name}}<br><span class="small">{{.Role}}</span></div>{{end}}
<div class="sig"><div class="line"></div>Received for Koinonia Global<br><span class="small">Name, signature and date</span></div>
</body></html>`

var churchTemplate = template.Must(template.New("church").Parse(churchHTML))

// ChurchReportHTML is a self-contained printable page: no scripts, no outside files, every piece of text escaped.
func ChurchReportHTML(actor userModel.Users, period string) ([]byte, error) {
	r, err := BuildChurchReport(actor, period)
	if err != nil {
		return nil, err
	}
	var buf bytes.Buffer
	if err := churchTemplate.Execute(&buf, r); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
