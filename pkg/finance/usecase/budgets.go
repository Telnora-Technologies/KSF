package usecase

// Budgets (per category or per project) and the church allocations. Spent is computed from the ledger.
// Committed is always 0 for now (no requests exist; a later stage may add planned commitments).

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// periodMonths turns "2026-10", "2026" or "2026-Q4" into the first and last month it covers.
func periodMonths(period string) (string, string, bool) {
	p := strings.ToUpper(strings.TrimSpace(period))
	switch {
	case len(p) == 7 && p[4] == '-' && p[5] != 'Q':
		if !validMonth(p) {
			return "", "", false
		}
		return p, p, true
	case len(p) == 4:
		if _, err := strconv.Atoi(p); err != nil {
			return "", "", false
		}
		return p + "-01", p + "-12", true
	case len(p) == 7 && p[4] == '-' && p[5] == 'Q':
		if _, err := strconv.Atoi(p[:4]); err != nil {
			return "", "", false
		}
		q := p[6]
		if q < '1' || q > '4' {
			return "", "", false
		}
		start := (int(q-'0')-1)*3 + 1
		return fmt.Sprintf("%s-%02d", p[:4], start), fmt.Sprintf("%s-%02d", p[:4], start+2), true
	}
	return "", "", false
}

func normalPeriod(period string) string { return strings.ToUpper(strings.TrimSpace(period)) }

// ---------------------------------------------------------------- budgets

type BudgetView struct {
	model.Budget
	CategoryName  string `json:"category_name,omitempty"`
	ProjectName   string `json:"project_name,omitempty"`
	Amount        string `json:"amount"`
	CommittedKobo int64  `json:"committed_kobo"`
	SpentKobo     int64  `json:"spent_kobo"`
	Spent         string `json:"spent"`
	LeftKobo      int64  `json:"left_kobo"`
	Left          string `json:"left"`
	Percent       int    `json:"percent"` // spent as a share of the budget, rounded down; can be over 100
}

func budgetSpent(db *gorm.DB, b model.Budget) int64 {
	where := "l.category_id = ?"
	var arg interface{}
	if b.Scope == model.ScopeCategory && b.CategoryID != nil {
		arg = *b.CategoryID
	} else if b.ProjectID != nil {
		where, arg = "l.project_id = ?", *b.ProjectID
	}
	if b.Scope == model.ScopeCategory {
		from, to, _ := periodMonths(b.Period)
		where += " AND l.month >= ? AND l.month <= ?"
		var total int64
		for _, f := range flows(db, where, arg, from, to) {
			if f.K == model.LineExpense {
				total += f.Total
			}
		}
		return total
	}
	var total int64
	for _, f := range flows(db, where, arg) {
		if f.K == model.LineExpense {
			total += f.Total
		}
	}
	return total
}

func budgetViews(db *gorm.DB, list []model.Budget) []BudgetView {
	cats := map[uint]string{}
	var cl []model.Category
	db.Find(&cl)
	for _, c := range cl {
		cats[c.ID] = c.Name
	}
	projs := map[uint]string{}
	var pl []model.Project
	db.Find(&pl)
	for _, p := range pl {
		projs[p.ID] = p.Name
	}
	out := make([]BudgetView, 0, len(list))
	for _, b := range list {
		spent := budgetSpent(db, b)
		v := BudgetView{Budget: b, Amount: Kobo(b.AmountKobo).Format(), SpentKobo: spent, Spent: Kobo(spent).Format(),
			LeftKobo: b.AmountKobo - spent - 0, Left: Kobo(b.AmountKobo - spent).Format()}
		if b.AmountKobo > 0 {
			v.Percent = int(spent * 100 / b.AmountKobo)
		}
		if b.CategoryID != nil {
			v.CategoryName = cats[*b.CategoryID]
		}
		if b.ProjectID != nil {
			v.ProjectName = projs[*b.ProjectID]
		}
		out = append(out, v)
	}
	return out
}

type BudgetIn struct {
	Scope      string `json:"scope"`  // category | project
	Period     string `json:"period"` // YYYY-MM or YYYY (category budgets); ignored for project budgets
	Amount     Amount `json:"amount"`
	CategoryID uint   `json:"category_id"`
	ProjectID  uint   `json:"project_id"`
}

// ListBudgets returns budgets with committed, spent, left and percent. period (optional) filters category
// budgets that cover that period; project budgets always show.
func ListBudgets(actor userModel.Users, period string) ([]BudgetView, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	db := dbh()
	q := db.Order("id")
	if strings.TrimSpace(period) != "" {
		p := normalPeriod(period)
		if _, _, ok := periodMonths(p); !ok {
			return nil, refuse("Write the period like 2026-10 or 2026.")
		}
		q = q.Where("scope = ? OR period = ?", model.ScopeProject, p)
	}
	var list []model.Budget
	q.Find(&list)
	return budgetViews(db, list), nil
}

func CreateBudget(actor userModel.Users, in BudgetIn) (BudgetView, error) {
	if err := requireFinance(actor); err != nil {
		return BudgetView{}, err
	}
	amt, err := in.Amount.Check()
	if err != nil {
		return BudgetView{}, err
	}
	db := dbh()
	b := model.Budget{AmountKobo: int64(amt), CreatedByID: actor.ID}
	switch in.Scope {
	case model.ScopeCategory:
		p := normalPeriod(in.Period)
		if _, _, ok := periodMonths(p); !ok || strings.Contains(p, "Q") {
			return BudgetView{}, refuse("Write the period like 2026-10 (a month) or 2026 (a year).")
		}
		c, err := checkCategory(db, in.CategoryID, model.KindExpenseCat)
		if err != nil {
			return BudgetView{}, err
		}
		b.Scope, b.Period, b.CategoryID = model.ScopeCategory, p, uptr(c.ID)
	case model.ScopeProject:
		pr, err := checkProject(db, in.ProjectID)
		if err != nil {
			return BudgetView{}, err
		}
		if pr == nil {
			return BudgetView{}, refuse("Pick a project.")
		}
		b.Scope, b.Period, b.ProjectID = model.ScopeProject, "project", uptr(pr.ID)
	default:
		return BudgetView{}, refuse("The budget scope must be category or project.")
	}
	var n int64
	q := db.Model(&model.Budget{}).Where("scope = ? AND period = ?", b.Scope, b.Period)
	if b.CategoryID != nil {
		q = q.Where("category_id = ?", *b.CategoryID)
	} else {
		q = q.Where("project_id = ?", *b.ProjectID)
	}
	q.Count(&n)
	if n > 0 {
		return BudgetView{}, refuse("There is already a budget for that. Change its amount instead.")
	}
	err = db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&b).Error; err != nil {
			return err
		}
		if err := tx.Create(&model.BudgetChange{BudgetID: b.ID, OldKobo: 0, NewKobo: b.AmountKobo, Reason: "Budget created", ByID: actor.ID, ByName: personName(actor)}).Error; err != nil {
			return err
		}
		audit(tx, actor, "budget_created", fmt.Sprintf("set a %s budget %d (%s) of %s", b.Scope, b.ID, b.Period, amt.Format()))
		return nil
	})
	if err != nil {
		return BudgetView{}, err
	}
	return budgetViews(db, []model.Budget{b})[0], nil
}

// ChangeBudget changes a budget's amount. A reason (3 to 200 letters) is required and kept.
func ChangeBudget(actor userModel.Users, id uint, amount Amount, reason string) (BudgetView, error) {
	if err := requireFinance(actor); err != nil {
		return BudgetView{}, err
	}
	amt, err := amount.Check()
	if err != nil {
		return BudgetView{}, err
	}
	reason = strings.TrimSpace(reason)
	if n := len([]rune(reason)); n < 3 || n > 200 {
		return BudgetView{}, refuse("Give a reason for the change (3 to 200 letters).")
	}
	db := dbh()
	var b model.Budget
	if err := db.First(&b, id).Error; err != nil {
		return BudgetView{}, refuse("That budget was not found.")
	}
	old := b.AmountKobo
	err = db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(&model.Budget{}).Where("id = ?", id).Update("amount_kobo", int64(amt)).Error; err != nil {
			return err
		}
		if err := tx.Create(&model.BudgetChange{BudgetID: id, OldKobo: old, NewKobo: int64(amt), Reason: reason, ByID: actor.ID, ByName: personName(actor)}).Error; err != nil {
			return err
		}
		audit(tx, actor, "budget_changed", fmt.Sprintf("changed budget %d from %s to %s because: %s", id, Kobo(old).Format(), amt.Format(), reason))
		return nil
	})
	if err != nil {
		return BudgetView{}, err
	}
	db.First(&b, id)
	return budgetViews(db, []model.Budget{b})[0], nil
}

func BudgetChanges(actor userModel.Users, id uint) ([]model.BudgetChange, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	var list []model.BudgetChange
	dbh().Where("budget_id = ?", id).Order("id").Find(&list)
	return list, nil
}

// ---------------------------------------------------------------- allocations (church releases)

type AllocationIn struct {
	Period    string `json:"period"` // YYYY, YYYY-Qn or YYYY-MM
	Amount    Amount `json:"amount"`
	Note      string `json:"note"`
	Received  bool   `json:"received"`   // true: the money has arrived, record it as income now
	AccountID uint   `json:"account_id"` // needed when received
	Date      string `json:"date"`
}

type AllocationView struct {
	model.Allocation
	Amount string `json:"amount"`
}

func churchIncomeCategory(tx *gorm.DB) (model.Category, error) {
	var c model.Category
	if err := tx.Where("name = ? AND kind = ?", "Church allocation", model.KindIncomeCat).First(&c).Error; err != nil {
		c = model.Category{Name: "Church allocation", Kind: model.KindIncomeCat, Active: true}
		if err := tx.Create(&c).Error; err != nil {
			return c, err
		}
	}
	if !c.Active {
		return c, refuse("The category Church allocation is switched off. Switch it on first.")
	}
	return c, nil
}

func receiveAllocation(tx *gorm.DB, actor userModel.Users, a *model.Allocation, accountID uint, date string) error {
	cat, err := churchIncomeCategory(tx)
	if err != nil {
		return err
	}
	number, err := nextReceiptNumber(tx)
	if err != nil {
		return err
	}
	e, err := insertLine(tx, actor, lineIn{AccountID: accountID, Direction: model.DirIn, Amount: Kobo(a.AmountKobo), Kind: model.LineIncome,
		CategoryID: uptr(cat.ID), Counterparty: "Koinonia Global", Method: model.MethodTransfer, Note: "Church allocation " + a.Period,
		ReceiptNumber: number, OccurredOn: date})
	if err != nil {
		return err
	}
	a.Received, a.ReceivedOn, a.LedgerID = true, date, &e.ID
	return tx.Model(&model.Allocation{}).Where("id = ?", a.ID).Updates(map[string]interface{}{"received": true, "received_on": date, "ledger_id": e.ID}).Error
}

func CreateAllocation(actor userModel.Users, in AllocationIn) (AllocationView, error) {
	if err := requireFinance(actor); err != nil {
		return AllocationView{}, err
	}
	amt, err := in.Amount.Check()
	if err != nil {
		return AllocationView{}, err
	}
	p := normalPeriod(in.Period)
	if _, _, ok := periodMonths(p); !ok {
		return AllocationView{}, refuse("Write the period like 2026, 2026-Q4 or 2026-10.")
	}
	date := ""
	if in.Received {
		if date, err = parseDate(in.Date); err != nil {
			return AllocationView{}, err
		}
	}
	db := dbh()
	a := model.Allocation{Period: p, AmountKobo: int64(amt), Note: trim(in.Note, 255), CreatedByID: actor.ID}
	err = db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&a).Error; err != nil {
			return err
		}
		if in.Received {
			if err := receiveAllocation(tx, actor, &a, in.AccountID, date); err != nil {
				return err
			}
		}
		audit(tx, actor, "allocation", fmt.Sprintf("recorded the church allocation %d for %s of %s, received: %v", a.ID, p, amt.Format(), in.Received))
		return nil
	})
	if err != nil {
		return AllocationView{}, err
	}
	return AllocationView{Allocation: a, Amount: amt.Format()}, nil
}

// MarkAllocationReceived records that a promised allocation has arrived: it becomes income in the account.
func MarkAllocationReceived(actor userModel.Users, id, accountID uint, date string) (AllocationView, error) {
	if err := requireFinance(actor); err != nil {
		return AllocationView{}, err
	}
	d, err := parseDate(date)
	if err != nil {
		return AllocationView{}, err
	}
	db := dbh()
	var a model.Allocation
	if err := db.First(&a, id).Error; err != nil {
		return AllocationView{}, refuse("That allocation was not found.")
	}
	if a.Received {
		return AllocationView{}, refuse("That allocation was already recorded as received.")
	}
	err = db.Transaction(func(tx *gorm.DB) error {
		if err := receiveAllocation(tx, actor, &a, accountID, d); err != nil {
			return err
		}
		audit(tx, actor, "allocation_received", fmt.Sprintf("recorded the church allocation %d (%s) as received", a.ID, Kobo(a.AmountKobo).Format()))
		return nil
	})
	if err != nil {
		return AllocationView{}, err
	}
	return AllocationView{Allocation: a, Amount: Kobo(a.AmountKobo).Format()}, nil
}

func ListAllocations(actor userModel.Users) ([]AllocationView, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	var list []model.Allocation
	dbh().Order("id DESC").Find(&list)
	out := []AllocationView{}
	for _, a := range list {
		out = append(out, AllocationView{Allocation: a, Amount: Kobo(a.AmountKobo).Format()})
	}
	return out, nil
}

type AllocationLine struct {
	AllocationView
	UsedKobo int64  `json:"used_kobo"` // money spent in that period (all categories, net of reversals)
	Used     string `json:"used"`
}

type AllocationSummary struct {
	Year         string           `json:"year"`
	PromisedKobo int64            `json:"promised_kobo"`
	ReceivedKobo int64            `json:"received_kobo"`
	UsedKobo     int64            `json:"used_kobo"`
	UsedPercent  int              `json:"used_percent_of_received"`
	Allocations  []AllocationLine `json:"allocations"`
}

func spentInMonths(db *gorm.DB, from, to string) int64 {
	var total int64
	for _, f := range flows(db, "l.month >= ? AND l.month <= ?", from, to) {
		if f.K == model.LineExpense {
			total += f.Total
		}
	}
	return total
}

// AllocationsSummary is what the church released against what the department used, for one year.
func AllocationsSummary(actor userModel.Users, year string) (AllocationSummary, error) {
	if err := requireFinance(actor); err != nil {
		return AllocationSummary{}, err
	}
	if year == "" {
		year = currentMonth()[:4]
	}
	if len(year) != 4 {
		return AllocationSummary{}, refuse("Write the year like 2026.")
	}
	if _, _, ok := periodMonths(year); !ok {
		return AllocationSummary{}, refuse("Write the year like 2026.")
	}
	db := dbh()
	var list []model.Allocation
	db.Where("period LIKE ?", year+"%").Order("period, id").Find(&list)
	s := AllocationSummary{Year: year, Allocations: []AllocationLine{}}
	for _, a := range list {
		s.PromisedKobo += a.AmountKobo
		if a.Received {
			s.ReceivedKobo += a.AmountKobo
		}
		from, to, _ := periodMonths(a.Period)
		used := spentInMonths(db, from, to)
		s.Allocations = append(s.Allocations, AllocationLine{AllocationView: AllocationView{Allocation: a, Amount: Kobo(a.AmountKobo).Format()}, UsedKobo: used, Used: Kobo(used).Format()})
	}
	s.UsedKobo = spentInMonths(db, year+"-01", year+"-12")
	if s.ReceivedKobo > 0 {
		s.UsedPercent = int(s.UsedKobo * 100 / s.ReceivedKobo)
	}
	return s, nil
}
