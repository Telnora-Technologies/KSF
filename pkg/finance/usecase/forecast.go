package usecase

// The numbers behind the burn warning, and the one-line "can we afford this?" check. Both are advice for the
// Steward: nothing here blocks anything (the ledger itself refuses only what would take an account below zero).

import (
	"fmt"
	"time"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

type Forecast struct {
	Scope         string `json:"scope"` // category | none
	CategoryID    uint   `json:"category_id"`
	CategoryName  string `json:"category_name"`
	BudgetID      uint   `json:"budget_id,omitempty"`
	HasBudget     bool   `json:"has_budget"`
	Period        string `json:"period"`
	BudgetKobo    int64  `json:"budget_kobo"`
	Budget        string `json:"budget"`
	SpentKobo     int64  `json:"spent_kobo"`
	Spent         string `json:"spent"`
	LeftKobo      int64  `json:"left_kobo"`
	Left          string `json:"left"`
	DaysPassed    int    `json:"days_passed"`
	DaysTotal     int    `json:"days_total"`
	DailyKobo     int64  `json:"daily_pace_kobo"`
	ProjectedKobo int64  `json:"projected_kobo"`
	Projected     string `json:"projected"`
	RunsOutOn     string `json:"runs_out_on,omitempty"`
	DaysEarly     int    `json:"days_early"`
	OnTrack       bool   `json:"on_track"`
	Sentence      string `json:"sentence"`
}

// periodProgress says how far through the period we are: days passed (today included) and total days.
func periodProgress(period string, t time.Time) (time.Time, int, int, bool) {
	start, total, ok := periodDays(period, t)
	if !ok {
		return start, 0, 0, false
	}
	today := t.In(wat)
	todayT := time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, time.UTC)
	passed := spanDays(start, todayT) + 1
	if passed > total {
		passed = total
	}
	if passed < 0 {
		passed = 0
	}
	return start, passed, total, true
}

// GetForecast shows the spending pace of a category (this month) or of one budget, with the numbers that the
// burn warning is built from.
func GetForecast(actor userModel.Users, categoryID, budgetID uint) (Forecast, error) {
	if err := requireFinance(actor); err != nil {
		return Forecast{}, err
	}
	db := dbh()
	t := now()
	cats := categoryNames(db)
	var b model.Budget
	haveBudget := false
	var catID uint
	switch {
	case budgetID != 0:
		if db.First(&b, budgetID).Error != nil || b.Scope != model.ScopeCategory || b.CategoryID == nil {
			return Forecast{}, refuse("That budget was not found, or it is not a category budget.")
		}
		haveBudget, catID = true, *b.CategoryID
	case categoryID != 0:
		if _, err := checkCategory(db, categoryID, model.KindExpenseCat); err != nil {
			return Forecast{}, err
		}
		catID = categoryID
		cur := t.In(wat).Format("2006-01")
		if db.Where("scope = ? AND category_id = ? AND period = ?", model.ScopeCategory, catID, cur).First(&b).Error == nil {
			haveBudget = true
		} else if db.Where("scope = ? AND category_id = ? AND period = ?", model.ScopeCategory, catID, cur[:4]).First(&b).Error == nil {
			haveBudget = true
		}
	default:
		return Forecast{}, refuse("Pick a category or a budget.")
	}
	period := t.In(wat).Format("2006-01")
	if haveBudget {
		period = b.Period
	}
	start, passed, total, ok := periodProgress(period, t)
	if !ok {
		return Forecast{}, refuse("That budget has no period I can work with.")
	}
	var spent int64
	if haveBudget {
		spent = budgetSpent(db, b)
	} else {
		from, to, _ := periodMonths(period)
		for _, f := range flows(db, "l.category_id = ? AND l.month >= ? AND l.month <= ?", catID, from, to) {
			if f.K == model.LineExpense {
				spent += f.Total
			}
		}
	}
	f := Forecast{Scope: "category", CategoryID: catID, CategoryName: cats[catID], Period: period, SpentKobo: spent, Spent: Kobo(spent).Format(),
		DaysPassed: passed, DaysTotal: total}
	if haveBudget {
		f.BudgetID, f.HasBudget, f.BudgetKobo, f.Budget = b.ID, true, b.AmountKobo, Kobo(b.AmountKobo).Format()
		f.LeftKobo, f.Left = b.AmountKobo-spent, Kobo(b.AmountKobo-spent).Format()
	}
	if passed > 0 {
		f.DailyKobo = spent / int64(passed)
		f.ProjectedKobo = spent * int64(total) / int64(passed)
	}
	f.Projected = Kobo(f.ProjectedKobo).Format()
	f.OnTrack = true
	word := "month"
	if len(period) == 4 {
		word = "year"
	}
	switch {
	case !haveBudget:
		f.Sentence = fmt.Sprintf("There is no %s budget for %s. So far %s has been spent on it (about %s a day), which would come to %s by the end of the %s.",
			period, f.CategoryName, f.Spent, Kobo(f.DailyKobo).Format(), f.Projected, word)
	case spent >= b.AmountKobo:
		f.OnTrack = false
		f.Sentence = fmt.Sprintf("The %s budget for %s is already used up: %s spent of %s.", period, f.CategoryName, f.Spent, f.Budget)
	default:
		day, early, hot := burnForecast(b.AmountKobo, spent, passed, total)
		if hot {
			f.OnTrack = false
			f.RunsOutOn = start.AddDate(0, 0, day-1).Format("2006-01-02")
			f.DaysEarly = early
			f.Sentence = fmt.Sprintf("At this pace the %s budget runs out around %s, %d %s before the %s ends. %s spent of %s in %d %s.",
				f.CategoryName, fmtDay(f.RunsOutOn), early, plural(early, "day", "days"), word, f.Spent, f.Budget, passed, plural(passed, "day", "days"))
		} else {
			f.Sentence = fmt.Sprintf("At this pace %s will be spent by the end of the %s against a %s budget, leaving about %s.",
				f.Projected, word, f.Budget, Kobo(b.AmountKobo-f.ProjectedKobo).Format())
		}
	}
	return f, nil
}

type CanAffordIn struct {
	Amount     Amount `json:"amount"`
	CategoryID uint   `json:"category_id"`
	AccountID  uint   `json:"account_id"`
	ProjectID  uint   `json:"project_id"`
}

type CanAfford struct {
	OK                  bool     `json:"ok"`
	BalanceKobo         int64    `json:"balance_kobo"`
	BalanceAfterKobo    int64    `json:"balance_after_kobo"`
	BalanceAfter        string   `json:"balance_after"`
	BudgetPeriod        string   `json:"budget_period,omitempty"`
	BudgetLeftAfterKobo *int64   `json:"budget_left_after_kobo,omitempty"`
	BudgetLeftAfter     string   `json:"budget_left_after,omitempty"`
	Notes               []string `json:"notes"`
}

func budgetFor(db *gorm.DB, catID uint, month string) (model.Budget, bool) {
	var b model.Budget
	if db.Where("scope = ? AND category_id = ? AND period = ?", model.ScopeCategory, catID, month).First(&b).Error == nil {
		return b, true
	}
	if db.Where("scope = ? AND category_id = ? AND period = ?", model.ScopeCategory, catID, month[:4]).First(&b).Error == nil {
		return b, true
	}
	return b, false
}

// CheckCanAfford answers "can we afford this payment?" with plain reasons. ok is false when the payment would
// take the account below zero or push its category (or project) budget over; the Steward still decides.
func CheckCanAfford(actor userModel.Users, in CanAffordIn) (CanAfford, error) {
	if err := requireFinance(actor); err != nil {
		return CanAfford{}, err
	}
	amt, err := in.Amount.Check()
	if err != nil {
		return CanAfford{}, err
	}
	db := dbh()
	cat, err := checkCategory(db, in.CategoryID, model.KindExpenseCat)
	if err != nil {
		return CanAfford{}, err
	}
	proj, err := checkProject(db, in.ProjectID)
	if err != nil {
		return CanAfford{}, err
	}
	var acct model.Account
	if db.First(&acct, in.AccountID).Error != nil {
		return CanAfford{}, refuse("That account was not found.")
	}
	out := CanAfford{OK: true, Notes: []string{}}
	bal := balanceOf(db, acct.ID)
	out.BalanceKobo, out.BalanceAfterKobo = bal, bal-int64(amt)
	out.BalanceAfter = Kobo(out.BalanceAfterKobo).Format()
	if !acct.Active {
		out.OK = false
		out.Notes = append(out.Notes, acct.Name+" is switched off, so nothing can be paid from it.")
	}
	if out.BalanceAfterKobo < 0 {
		out.OK = false
		out.Notes = append(out.Notes, fmt.Sprintf("That would take %s below zero. It has %s now.", acct.Name, Kobo(bal).Format()))
		others, _ := accountBalanceSum(db, model.AccountCash, model.AccountBank, model.AccountPetty, model.AccountFund)
		if others-bal >= int64(amt)-bal {
			out.Notes = append(out.Notes, "Other accounts hold enough in total: move money into this account first.")
		}
	} else {
		out.Notes = append(out.Notes, fmt.Sprintf("After this, %s would have %s.", acct.Name, out.BalanceAfter))
	}
	month := now().In(wat).Format("2006-01")
	if b, ok := budgetFor(db, cat.ID, month); ok {
		spent := budgetSpent(db, b)
		left := b.AmountKobo - spent - int64(amt)
		out.BudgetPeriod, out.BudgetLeftAfterKobo, out.BudgetLeftAfter = b.Period, &left, Kobo(left).Format()
		if left < 0 {
			out.OK = false
			out.Notes = append(out.Notes, fmt.Sprintf("This would put %s %s over its %s budget (%s spent of %s).", cat.Name, Kobo(-left).Format(), b.Period, Kobo(spent).Format(), Kobo(b.AmountKobo).Format()))
		} else {
			out.Notes = append(out.Notes, fmt.Sprintf("After this, %s is left in the %s %s budget.", Kobo(left).Format(), b.Period, cat.Name))
		}
	} else {
		out.Notes = append(out.Notes, fmt.Sprintf("There is no budget for %s this month, so nothing limits this payment.", cat.Name))
	}
	if proj != nil {
		var pb model.Budget
		if db.Where("scope = ? AND project_id = ?", model.ScopeProject, proj.ID).First(&pb).Error == nil {
			spent := budgetSpent(db, pb)
			left := pb.AmountKobo - spent - int64(amt)
			if left < 0 {
				out.OK = false
				out.Notes = append(out.Notes, fmt.Sprintf("This would put the project %s %s over its budget (%s spent of %s).", proj.Name, Kobo(-left).Format(), Kobo(spent).Format(), Kobo(pb.AmountKobo).Format()))
			} else {
				out.Notes = append(out.Notes, fmt.Sprintf("After this, %s is left in the budget of the project %s.", Kobo(left).Format(), proj.Name))
			}
		}
	}
	var pid *uint
	if proj != nil {
		pid = uptr(proj.ID)
	}
	if reserved, names := reservedInAccount(db, acct.ID, uptr(cat.ID), pid); reserved > 0 && out.BalanceAfterKobo < reserved && out.BalanceAfterKobo >= 0 {
		out.Notes = append(out.Notes, fmt.Sprintf("This would use money that was given only for %s (%s is kept aside in this account).", joinNames(names), Kobo(reserved).Format()))
	}
	// the church allocation
	cur := month
	var allocs []model.Allocation
	db.Where("received = ?", true).Find(&allocs)
	for _, a := range allocs {
		bf, bt, ok := periodMonths(a.Period)
		if !ok || cur < bf || cur > bt || a.AmountKobo <= 0 {
			continue
		}
		span := daysBetween(bf+"-01", lastDayOfMonth(bt)) + 1
		passedPct := (daysBetween(bf+"-01", today()) + 1) * 100 / span
		usedAfter := int((spentInMonths(db, bf, bt) + int64(amt)) * 100 / a.AmountKobo)
		if usedAfter-passedPct > 15 {
			out.Notes = append(out.Notes, fmt.Sprintf("After this you will have used %d%% of the %s allocation with %d%% of the period gone.", usedAfter, a.Period, passedPct))
		}
	}
	return out, nil
}

func joinNames(names []string) string {
	s := ""
	for i, n := range names {
		if i > 0 {
			s += ", "
		}
		s += n
	}
	return s
}
