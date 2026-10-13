package usecase

// Dashboard, monthly statement, spend by category and the audit pack. Counts and totals are computed from the
// ledger lines every time; nothing is stored.

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"strconv"
	"strings"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// flowRow is the net effect of ledger lines of one kind, category and project. A reversal counts against the
// kind of the line it undoes (reversing an expense lowers expenses).
type flowRow struct {
	K     string
	Cid   *uint
	Pid   *uint
	Total int64
}

func flows(db *gorm.DB, where string, args ...interface{}) []flowRow {
	var rows []flowRow
	db.Raw(`SELECT CASE WHEN l.kind = 'reversal' THEN o.kind ELSE l.kind END AS k, l.category_id AS cid, l.project_id AS pid,
		SUM(CASE WHEN l.kind = 'reversal' THEN -l.amount_kobo ELSE l.amount_kobo END) AS total
		FROM fin_ledger l LEFT JOIN fin_ledger o ON o.id = l.reverses_id
		WHERE `+where+` GROUP BY k, cid, pid`, args...).Scan(&rows)
	return rows
}

// ---------------------------------------------------------------- dashboard

type Dashboard struct {
	Accounts        []AccountView `json:"accounts"`
	TotalKobo       int64         `json:"total_kobo"`
	Total           string        `json:"total"`
	Month           string        `json:"month"`
	MonthIn         string        `json:"month_in"`
	MonthInKobo     int64         `json:"month_in_kobo"`
	MonthOut        string        `json:"month_out"`
	MonthOutKobo    int64         `json:"month_out_kobo"`
	ReceiptsMissing int           `json:"receipts_missing"`
	ReceiptsOverdue int           `json:"receipts_overdue"`
	MonthsOpenPast  []string      `json:"past_months_still_open"`
}

func GetDashboard(actor userModel.Users) (Dashboard, error) {
	if err := requireFinance(actor); err != nil {
		return Dashboard{}, err
	}
	db := dbh()
	d := Dashboard{Month: currentMonth()}
	accts, _ := ListAccounts(actor, false)
	d.Accounts = accts
	for _, a := range accts {
		d.TotalKobo += a.BalanceKobo
	}
	d.Total = Kobo(d.TotalKobo).Format()
	for _, f := range flows(db, "l.month = ?", d.Month) {
		switch f.K {
		case model.LineIncome:
			d.MonthInKobo += f.Total
		case model.LineExpense:
			d.MonthOutKobo += f.Total
		}
	}
	d.MonthIn, d.MonthOut = Kobo(d.MonthInKobo).Format(), Kobo(d.MonthOutKobo).Format()
	missing := missingReceiptRows(db)
	d.ReceiptsMissing = len(missing)
	for _, e := range missing {
		if due := receiptDueOn(db, e); due != "" && due < today() {
			d.ReceiptsOverdue++
		}
	}
	// Past months that have lines but are not closed yet (for the month-end reminder).
	var months []string
	db.Model(&model.LedgerEntry{}).Distinct().Where("month < ?", d.Month).Order("month").Pluck("month", &months)
	d.MonthsOpenPast = []string{}
	for _, m := range months {
		if !monthClosed(db, m) {
			d.MonthsOpenPast = append(d.MonthsOpenPast, m)
		}
	}
	return d, nil
}

// ---------------------------------------------------------------- monthly statement

type CategoryTotal struct {
	CategoryID uint   `json:"category_id"`
	Name       string `json:"name"`
	TotalKobo  int64  `json:"total_kobo"`
	Total      string `json:"total"`
}

type AccountStatement struct {
	AccountID   uint   `json:"account_id"`
	Name        string `json:"name"`
	OpeningKobo int64  `json:"opening_kobo"`
	Opening     string `json:"opening"`
	InKobo      int64  `json:"in_kobo"`
	In          string `json:"in"`
	OutKobo     int64  `json:"out_kobo"`
	Out         string `json:"out"`
	ClosingKobo int64  `json:"closing_kobo"`
	Closing     string `json:"closing"`
}

type Statement struct {
	Month        string             `json:"month"`
	Status       string             `json:"status"` // open | closed
	Accounts     []AccountStatement `json:"accounts"`
	Income       []CategoryTotal    `json:"income_by_category"`
	Expenses     []CategoryTotal    `json:"expenses_by_category"`
	IncomeKobo   int64              `json:"income_kobo"`
	ExpensesKobo int64              `json:"expenses_kobo"`
	OpeningKobo  int64              `json:"opening_kobo"`
	ClosingKobo  int64              `json:"closing_kobo"`
}

func categoryTotals(db *gorm.DB, rows []flowRow, kind string) ([]CategoryTotal, int64) {
	names := map[uint]string{}
	var cl []model.Category
	db.Find(&cl)
	for _, c := range cl {
		names[c.ID] = c.Name
	}
	sums := map[uint]int64{}
	var order []uint
	var all int64
	for _, r := range rows {
		if r.K != kind || r.Total == 0 {
			continue
		}
		var id uint
		if r.Cid != nil {
			id = *r.Cid
		}
		if _, seen := sums[id]; !seen {
			order = append(order, id)
		}
		sums[id] += r.Total
		all += r.Total
	}
	out := []CategoryTotal{}
	for _, id := range order {
		nm := names[id]
		if id == 0 {
			nm = "No category"
		}
		out = append(out, CategoryTotal{CategoryID: id, Name: nm, TotalKobo: sums[id], Total: Kobo(sums[id]).Format()})
	}
	return out, all
}

func MonthlyStatement(actor userModel.Users, month string) (Statement, error) {
	if err := requireFinance(actor); err != nil {
		return Statement{}, err
	}
	if !validMonth(month) {
		return Statement{}, refuse("Write the month like 2026-10.")
	}
	db := dbh()
	st := Statement{Month: month, Status: model.MonthOpen, Accounts: []AccountStatement{}}
	if monthClosed(db, month) {
		st.Status = model.MonthClosed
	}
	var accts []model.Account
	db.Order("id").Find(&accts)
	for _, a := range accts {
		open := balanceBefore(db, a.ID, month, false)
		close := balanceBefore(db, a.ID, month, true)
		var in, out sumRow
		db.Model(&model.LedgerEntry{}).Select("COALESCE(SUM(amount_kobo),0) AS s").Where("account_id = ? AND month = ? AND direction = 'in'", a.ID, month).Scan(&in)
		db.Model(&model.LedgerEntry{}).Select("COALESCE(SUM(amount_kobo),0) AS s").Where("account_id = ? AND month = ? AND direction = 'out'", a.ID, month).Scan(&out)
		if open == 0 && close == 0 && in.S == 0 && out.S == 0 {
			continue
		}
		st.Accounts = append(st.Accounts, AccountStatement{AccountID: a.ID, Name: a.Name,
			OpeningKobo: open, Opening: Kobo(open).Format(), InKobo: in.S, In: Kobo(in.S).Format(), OutKobo: out.S, Out: Kobo(out.S).Format(),
			ClosingKobo: close, Closing: Kobo(close).Format()})
		st.OpeningKobo += open
		st.ClosingKobo += close
	}
	rows := flows(db, "l.month = ?", month)
	st.Income, st.IncomeKobo = categoryTotals(db, rows, model.LineIncome)
	st.Expenses, st.ExpensesKobo = categoryTotals(db, rows, model.LineExpense)
	return st, nil
}

// ---------------------------------------------------------------- by category

type ByCategory struct {
	From         string          `json:"from"`
	To           string          `json:"to"`
	Income       []CategoryTotal `json:"income"`
	Expenses     []CategoryTotal `json:"expenses"`
	IncomeKobo   int64           `json:"income_kobo"`
	ExpensesKobo int64           `json:"expenses_kobo"`
}

func dateRange(from, to string) (string, string, error) {
	if strings.TrimSpace(from) == "" || strings.TrimSpace(to) == "" {
		return "", "", refuse("Give both dates, like from=2026-10-01 and to=2026-10-31.")
	}
	f, err := parseDateAny(from)
	if err != nil {
		return "", "", err
	}
	t, err := parseDateAny(to)
	if err != nil {
		return "", "", err
	}
	if t < f {
		return "", "", refuse("The end date cannot be before the start date.")
	}
	return f, t, nil
}

func SpendByCategory(actor userModel.Users, from, to string) (ByCategory, error) {
	if err := requireFinance(actor); err != nil {
		return ByCategory{}, err
	}
	f, t, err := dateRange(from, to)
	if err != nil {
		return ByCategory{}, err
	}
	db := dbh()
	rows := flows(db, "l.occurred_on >= ? AND l.occurred_on <= ?", f, t)
	r := ByCategory{From: f, To: t}
	r.Income, r.IncomeKobo = categoryTotals(db, rows, model.LineIncome)
	r.Expenses, r.ExpensesKobo = categoryTotals(db, rows, model.LineExpense)
	return r, nil
}

// ---------------------------------------------------------------- audit pack

type PackRow struct {
	ID            uint   `json:"id"`
	Date          string `json:"date"`
	Account       string `json:"account"`
	Kind          string `json:"kind"`
	Direction     string `json:"direction"`
	AmountKobo    int64  `json:"amount_kobo"`
	Amount        string `json:"amount"`
	Category      string `json:"category"`
	Project       string `json:"project"`
	Counterparty  string `json:"counterparty"`
	Method        string `json:"method"`
	Reference     string `json:"reference"`
	Note          string `json:"note"`
	ReceiptNumber string `json:"receipt_number"`
	HasReceipt    bool   `json:"has_receipt"`
	ReversesID    *uint  `json:"reverses_id,omitempty"`
	ReversedByID  *uint  `json:"reversed_by_id,omitempty"`
	CreatedBy     string `json:"created_by"`
	CreatedAt     string `json:"created_at"`
}

func AuditPack(actor userModel.Users, from, to string) ([]PackRow, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	f, t, err := dateRange(from, to)
	if err != nil {
		return nil, err
	}
	db := dbh()
	var rows []model.LedgerEntry
	db.Where("occurred_on >= ? AND occurred_on <= ?", f, t).Order("id").Find(&rows)
	views := viewsFor(db, rows)
	out := make([]PackRow, 0, len(views))
	for _, v := range views {
		out = append(out, PackRow{ID: v.ID, Date: v.OccurredOn, Account: v.AccountName, Kind: v.Kind, Direction: v.Direction,
			AmountKobo: v.AmountKobo, Amount: v.AmountPlain, Category: v.CategoryName, Project: v.ProjectName, Counterparty: v.Counterparty,
			Method: v.Method, Reference: v.Reference, Note: v.Note, ReceiptNumber: v.ReceiptNumber, HasReceipt: v.HasReceipt,
			ReversesID: v.ReversesID, ReversedByID: v.ReversedByID, CreatedBy: v.CreatedByName,
			CreatedAt: v.CreatedAt.In(wat).Format("2006-01-02 15:04")})
	}
	return out, nil
}

// csvSafe stops a spreadsheet from running text that starts with = + - or @ as a formula.
func csvSafe(s string) string {
	if s != "" && strings.ContainsRune("=+-@\t\r", rune(s[0])) {
		return "'" + s
	}
	return s
}

// AuditPackCSV is the audit pack as a spreadsheet file.
func AuditPackCSV(actor userModel.Users, from, to string) ([]byte, error) {
	rows, err := AuditPack(actor, from, to)
	if err != nil {
		return nil, err
	}
	var buf bytes.Buffer
	w := csv.NewWriter(&buf)
	_ = w.Write([]string{"id", "date", "account", "kind", "direction", "amount_naira", "category", "project", "counterparty", "method",
		"reference", "note", "receipt_number", "has_receipt", "reverses_id", "reversed_by_id", "created_by", "created_at"})
	for _, r := range rows {
		rev, revBy := "", ""
		if r.ReversesID != nil {
			rev = strconv.Itoa(int(*r.ReversesID))
		}
		if r.ReversedByID != nil {
			revBy = strconv.Itoa(int(*r.ReversedByID))
		}
		_ = w.Write([]string{strconv.Itoa(int(r.ID)), r.Date, csvSafe(r.Account), r.Kind, r.Direction, r.Amount, csvSafe(r.Category), csvSafe(r.Project),
			csvSafe(r.Counterparty), r.Method, csvSafe(r.Reference), csvSafe(r.Note), r.ReceiptNumber, fmt.Sprint(r.HasReceipt), rev, revBy,
			csvSafe(r.CreatedBy), r.CreatedAt})
	}
	w.Flush()
	return buf.Bytes(), w.Error()
}

// ---------------------------------------------------------------- months

type MonthView struct {
	Month           string `json:"month"`
	Status          string `json:"status"`
	ClosedAt        string `json:"closed_at,omitempty"`
	Note            string `json:"note,omitempty"`
	ReceiptsMissing int    `json:"receipts_missing,omitempty"`
	// Warnings lists what was still open when the month was closed (the closing checklist); closing is never refused for them.
	Warnings []string `json:"warnings,omitempty"`
}

func ListMonths(actor userModel.Users) ([]MonthView, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	var rows []model.MonthStatus
	dbh().Order("month DESC").Find(&rows)
	out := []MonthView{}
	for _, m := range rows {
		v := MonthView{Month: m.Month, Status: m.Status, Note: m.Note}
		if m.ClosedAt != nil {
			v.ClosedAt = m.ClosedAt.In(wat).Format("2006-01-02 15:04")
		}
		out = append(out, v)
	}
	return out, nil
}

// CloseMonth locks a finished month. There is no way to open it again: corrections are reversals dated into
// the open month. The reply says how many payments in that month still have no receipt.
func CloseMonth(actor userModel.Users, month, note string) (MonthView, error) {
	if err := requireFinance(actor); err != nil {
		return MonthView{}, err
	}
	if !validMonth(month) {
		return MonthView{}, refuse("Write the month like 2026-10.")
	}
	if month >= currentMonth() {
		return MonthView{}, refuse("A month can be closed only after it has ended.")
	}
	db := dbh()
	if monthClosed(db, month) {
		return MonthView{}, refuse("That month is already closed.")
	}
	t := now()
	ms := model.MonthStatus{Month: month, Status: model.MonthClosed, ClosedByID: actor.ID, ClosedAt: &t, Note: trim(note, 255)}
	err := finTx(db, func(tx *gorm.DB) error {
		if err := tx.Create(&ms).Error; err != nil {
			return refuse("That month is already closed.")
		}
		audit(tx, actor, "month_closed", "closed the month "+month)
		return nil
	})
	if err != nil {
		return MonthView{}, err
	}
	missing := 0
	for _, e := range missingReceiptRows(db) {
		if e.Month == month {
			missing++
		}
	}
	return MonthView{Month: month, Status: model.MonthClosed, ClosedAt: t.In(wat).Format("2006-01-02 15:04"), Note: ms.Note, ReceiptsMissing: missing,
		Warnings: checklistWarnings(buildChecklist(db, month))}, nil
}

// ---------------------------------------------------------------- audit trail and "me"

type AuditPage struct {
	Items []model.Audit `json:"items"`
	Total int64         `json:"total"`
	Page  int           `json:"page"`
	Limit int           `json:"limit"`
}

// ListAudit is Finance's own trail (who did what, when). Only Finance holders can read it.
func ListAudit(actor userModel.Users, page, limit int) (AuditPage, error) {
	if err := requireFinance(actor); err != nil {
		return AuditPage{}, err
	}
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 50
	}
	if limit > 200 {
		limit = 200
	}
	var total int64
	dbh().Model(&model.Audit{}).Count(&total)
	var rows []model.Audit
	dbh().Order("id DESC").Offset((page - 1) * limit).Limit(limit).Find(&rows)
	return AuditPage{Items: rows, Total: total, Page: page, Limit: limit}, nil
}

type Me struct {
	IsSteward  bool `json:"is_steward"`
	MaxHolders int  `json:"max_holders"`
}

// WhoAmI is what the Finance screens ask first. Anyone else is refused like on every other Finance route.
func WhoAmI(actor userModel.Users) (Me, error) {
	if err := requireFinance(actor); err != nil {
		return Me{}, err
	}
	return Me{IsSteward: true, MaxHolders: 2}, nil
}
