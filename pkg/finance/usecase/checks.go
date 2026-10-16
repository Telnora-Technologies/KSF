package usecase

// The checks of the Steward's private warning engine. Each one is a plain function over the books that returns
// hits; every hit says WHY with the exact numbers. No AI, no guessing: sums, medians and dates.

import (
	"sort"
	"time"

	"github.com/ksf-service/pkg/finance/model"
	"gorm.io/gorm"
)

var checkDefs = []checkDef{
	{Key: "budget_burn", Label: "Budget running out early", DefaultEnabled: true,
		Description: "Compares how fast a category budget is being spent with how many days of the period are left.",
		Params:      []paramDef{{"min_days", "Days into the month before this check starts", 1, 28, 5}},
		Run:         checkBudgetBurn},
	{Key: "cash_runway", Label: "Cash runway", DefaultEnabled: true,
		Description: "Divides the money in cash, bank and petty cash by the average daily spending of the last 30 days.",
		Params:      []paramDef{{"warn_days", "Warn when it lasts fewer than this many days", 1, 365, 21}, {"serious_days", "Call it serious below this many days", 1, 365, 7}},
		Run:         checkCashRunway},
	{Key: "duplicate_payment", Label: "Possible duplicate payment", DefaultEnabled: true,
		Description: "The same payee paid the same amount (or within a small percentage) a few days apart.",
		Params:      []paramDef{{"days", "Days apart", 1, 30, 5}, {"percent", "Amounts within this percent count as the same", 0, 10, 2}},
		Run:         checkDuplicatePayment},
	{Key: "unusual_amount", Label: "Unusual amount", DefaultEnabled: true,
		Description: "A payment far above the usual for its payee or category (median plus a multiple of the median absolute deviation).",
		Params: []paramDef{{"multiple", "How many deviations above the median", 2, 10, 4}, {"min_samples", "Earlier payments needed before judging", 3, 50, 5},
			{"lookback_days", "Look at payments from the last days", 1, 90, 30}},
		Run: checkUnusualAmount},
	{Key: "receipt_missing", Label: "Receipt missing", DefaultEnabled: true,
		Description: "A payment is past the day its receipt photo was due (the days are in the Finance settings).",
		Params:      []paramDef{{"serious_after_days", "Call it serious after this many days late", 1, 365, 14}},
		Run:         checkReceiptMissing},
	{Key: "advance_overdue", Label: "Advance overdue", DefaultEnabled: true,
		Description: "An advance is past its due date and has not been retired.",
		Params:      []paramDef{{"serious_after_days", "Call it serious after this many days late", 1, 365, 14}},
		Run:         checkAdvanceOverdue},
	{Key: "retirement_mismatch", Label: "Retirement does not add up", DefaultEnabled: true,
		Description: "A report on an advance where spent plus handed back is not the amount given.",
		Run:         checkRetirementMismatch},
	{Key: "restricted_misuse", Label: "Restricted money used elsewhere", DefaultEnabled: true,
		Description: "Money given only for one purpose is no longer all there because it was spent on something else.",
		Run:         checkRestrictedMisuse},
	{Key: "category_over_budget", Label: "Category over budget", DefaultEnabled: true,
		Description: "Spending in a category (or on a project) is above its budget.",
		Params:      []paramDef{{"serious_percent", "Call it serious from this percent of the budget", 101, 1000, 120}},
		Run:         checkOverBudget},
	{Key: "odd_timing", Label: "Odd timing", DefaultEnabled: true,
		Description: "Entries made late at night, and attempts to enter a line into a month that was already closed.",
		Params: []paramDef{{"lookback_days", "Look back this many days", 1, 60, 7}, {"from_hour", "Night starts at this hour (24-hour, Nigerian time)", 0, 23, 23},
			{"to_hour", "Night ends at this hour", 1, 12, 5}},
		Run: checkOddTiming},
	{Key: "reversal_cluster", Label: "Many reversals by one person", DefaultEnabled: true,
		Description: "One Finance holder made several reversals within a few days.",
		Params:      []paramDef{{"min_count", "Number of reversals", 2, 20, 3}, {"days", "Within this many days", 1, 30, 7}},
		Run:         checkReversalCluster},
	{Key: "month_end_prep", Label: "Month-end preparation", DefaultEnabled: true,
		Description: "From a day late in the month, lists what still blocks a clean close; also months that ended but were not closed.",
		Params:      []paramDef{{"from_day", "Start telling me from this day of the month", 20, 31, 25}},
		Run:         checkMonthEnd},
	{Key: "allocation_pace", Label: "Church allocation pace", DefaultEnabled: true,
		Description: "The share of the church allocation already used is well ahead of the share of the period that has passed.",
		Params:      []paramDef{{"margin", "Warn when use is this many percentage points ahead", 1, 100, 15}},
		Run:         checkAllocationPace},
	{Key: "large_payment", Label: "Large payment", DefaultEnabled: false,
		Description: "A note on your own list when one payment is above a size you choose. Informational only; it never blocks anything.",
		Params:      []paramDef{{"threshold_kobo", "Size in kobo (100 kobo = 1 naira)", 0, 1_000_000_000_000, 5_000_000}, {"lookback_days", "Look back this many days", 1, 30, 3}},
		Run:         checkLargePayment},
	{Key: "confirm_not_answered", Label: "Payee has not confirmed", DefaultEnabled: true,
		Description: "A confirm link was sent for a payment voucher or advance slip and the payee has not answered after a few days. Informational only.",
		Params:      []paramDef{{"wait_days", "Days to wait before telling me", 1, 14, 7}},
		Run:         checkConfirmNotAnswered},
	{Key: "account_low", Label: "Account low", DefaultEnabled: false,
		Description: "An account holds less than a floor you choose.",
		Params:      []paramDef{{"floor_kobo", "Floor in kobo (100 kobo = 1 naira)", 0, 1_000_000_000_000, 1_000_000}},
		Run:         checkAccountLow},
}

// ---------------------------------------------------------------- helpers

func fmtDay(date string) string {
	t, err := time.Parse("2006-01-02", date)
	if err != nil {
		return date
	}
	return t.Format("2 Jan")
}

func liveExpenseRows(db *gorm.DB, from, to string) []model.LedgerEntry {
	var rows []model.LedgerEntry
	db.Raw(`SELECT l.* FROM fin_ledger l WHERE l.kind = 'expense' AND l.occurred_on >= ? AND l.occurred_on <= ?
		AND NOT EXISTS (SELECT 1 FROM fin_ledger x WHERE x.reverses_id = l.id) ORDER BY l.id`, from, to).Scan(&rows)
	return rows
}

func categoryNames(db *gorm.DB) map[uint]string {
	m := map[uint]string{}
	var cl []model.Category
	db.Find(&cl)
	for _, c := range cl {
		m[c.ID] = c.Name
	}
	return m
}

func median(v []int64) int64 {
	if len(v) == 0 {
		return 0
	}
	s := append([]int64(nil), v...)
	sort.Slice(s, func(i, j int) bool { return s[i] < s[j] })
	n := len(s)
	if n%2 == 1 {
		return s[n/2]
	}
	return (s[n/2-1] + s[n/2]) / 2
}

// madOf is the median absolute deviation around med.
func madOf(v []int64, med int64) int64 {
	d := make([]int64, len(v))
	for i, x := range v {
		d[i] = absInt64(x - med)
	}
	return median(d)
}

func periodDays(period string, t time.Time) (start time.Time, total int, ok bool) {
	switch len(period) {
	case 7:
		s, err := time.Parse("2006-01", period)
		if err != nil {
			return start, 0, false
		}
		return s, spanDays(s, s.AddDate(0, 1, 0)), true
	case 4:
		s, err := time.Parse("2006", period)
		if err != nil {
			return start, 0, false
		}
		return s, spanDays(s, s.AddDate(1, 0, 0)), true
	}
	return start, 0, false
}
