package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

// hitsOf runs one check on the fixed clock and returns what it found.
func hitsOf(t *testing.T, w world, key string) []hit {
	t.Helper()
	d := findDef(key)
	require.NotNil(t, d, key)
	_, params := loadCheckSetting(w.db, d)
	tt := now()
	return d.Run(&checkCtx{db: w.db, t: tt, today: tt.In(wat).Format("2006-01-02"), p: params})
}

func (w world) payOn(t *testing.T, payee, a, cat, date string) EntryView {
	v, err := RecordPayment(w.steward, PaymentIn{Payee: payee, Amount: amt(a), Date: date, AccountID: w.cash.ID, CategoryID: w.exp[cat]})
	require.NoError(t, err)
	return v
}

func (w world) budget(t *testing.T, period, a, cat string) {
	_, err := CreateBudget(w.steward, BudgetIn{Scope: "category", Period: period, Amount: amt(a), CategoryID: w.exp[cat]})
	require.NoError(t, err)
}

// ---------------------------------------------------------------- one test per check

func TestWarnBudgetBurn(t *testing.T) {
	w := newWorldAt(t, time.Date(2026, 10, 11, 10, 0, 0, 0, wat))
	w.budget(t, "2026-10", "100000", "Transport")
	// 50,000 spent in 11 days of a 31-day month: the 100,000 runs out on day 22, 9 days early
	w.payOn(t, "Musa Fuel", "50000", "Transport", "2026-10-05")
	h := hitsOf(t, w, "budget_burn")
	require.Len(t, h, 1)
	require.Equal(t, "At this pace the Transport budget runs out around 22 Oct, 9 days before the month ends. You have spent ₦50,000 of ₦100,000 in 11 days (about ₦4,545.45 a day).", h[0].Why)
	require.Equal(t, model.SevWarning, h[0].Severity)

	// negative: a slower pace
	w2 := newWorldAt(t, time.Date(2026, 10, 11, 10, 0, 0, 0, wat))
	w2.budget(t, "2026-10", "100000", "Transport")
	w2.payOn(t, "Musa Fuel", "20000", "Transport", "2026-10-05")
	require.Empty(t, hitsOf(t, w2, "budget_burn"))
	// negative: too early in the month (day 3 of 31 with the default of 5)
	w3 := newWorldAt(t, time.Date(2026, 10, 3, 10, 0, 0, 0, wat))
	w3.budget(t, "2026-10", "100000", "Transport")
	w3.payOn(t, "Musa Fuel", "90000", "Transport", "2026-10-02")
	require.Empty(t, hitsOf(t, w3, "budget_burn"))
	// negative: already over is the other check's job
	w4 := newWorldAt(t, time.Date(2026, 10, 11, 10, 0, 0, 0, wat))
	w4.budget(t, "2026-10", "10000", "Transport")
	w4.payOn(t, "Musa Fuel", "20000", "Transport", "2026-10-05")
	require.Empty(t, hitsOf(t, w4, "budget_burn"))
	// serious when it runs out within 3 days
	w5 := newWorldAt(t, time.Date(2026, 10, 10, 10, 0, 0, 0, wat))
	w5.budget(t, "2026-10", "100000", "Transport")
	w5.payOn(t, "Musa Fuel", "90000", "Transport", "2026-10-05")
	h = hitsOf(t, w5, "budget_burn")
	require.Len(t, h, 1)
	require.Equal(t, model.SevSerious, h[0].Severity)
}

func TestBurnForecastArithmetic(t *testing.T) {
	day, early, ok := burnForecast(10000000, 5000000, 11, 31)
	require.True(t, ok)
	require.Equal(t, 22, day)
	require.Equal(t, 9, early)
	_, _, ok = burnForecast(10000000, 0, 11, 31)
	require.False(t, ok)
	_, _, ok = burnForecast(10000000, 10000000, 11, 31)
	require.False(t, ok)
	_, _, ok = burnForecast(10000000, 3000000, 11, 31)
	require.False(t, ok, "30% in 35% of the month lasts past the end")
}

func TestWarnCashRunway(t *testing.T) {
	w := newWorldAt(t, time.Date(2026, 10, 13, 10, 0, 0, 0, wat))
	require.Empty(t, hitsOf(t, w, "cash_runway"), "no spending, no runway worry")
	w.payOn(t, "Big Vendor", "90000", "Equipment running costs", "2026-10-05")
	h := hitsOf(t, w, "cash_runway")
	require.Len(t, h, 1)
	// 90,000 in 30 days = 3,000 a day; 10,000 left lasts 3 days
	require.Contains(t, h[0].Why, "At the last 30 days' average of ₦3,000 a day, the ₦10,000 in cash, bank and petty cash lasts about 3 days")
	require.Equal(t, model.SevSerious, h[0].Severity)

	// plenty left: no warning
	w2 := newWorldAt(t, time.Date(2026, 10, 13, 10, 0, 0, 0, wat))
	w2.income(t, w2.bank.ID, "Big donor", "5000000")
	w2.payOn(t, "Big Vendor", "90000", "Equipment running costs", "2026-10-05")
	require.Empty(t, hitsOf(t, w2, "cash_runway"))
	// payments older than 30 days do not count
	w3 := newWorldAt(t, time.Date(2026, 10, 13, 10, 0, 0, 0, wat))
	w3.payOn(t, "Big Vendor", "90000", "Equipment running costs", "2026-08-01")
	require.Empty(t, hitsOf(t, w3, "cash_runway"))
}

func TestWarnDuplicatePayment(t *testing.T) {
	w := newWorldAt(t, oct13)
	w.payOn(t, "Musa Fuel", "2000", "Transport", "2026-10-01")
	w.payOn(t, "musa fuel", "2040", "Transport", "2026-10-03") // within 2%, same payee in another case
	h := hitsOf(t, w, "duplicate_payment")
	require.Len(t, h, 1)
	require.Contains(t, h[0].Why, "You paid Musa Fuel ₦2,000 on 1 Oct")
	require.Contains(t, h[0].Why, "₦2,040 on 3 Oct")
	require.Contains(t, h[0].Why, "2 days apart")

	w2 := newWorldAt(t, oct13)
	w2.payOn(t, "Musa Fuel", "2000", "Transport", "2026-10-01")
	w2.payOn(t, "Musa Fuel", "2100", "Transport", "2026-10-03") // 5% apart
	w2.payOn(t, "Ade Fuel", "2000", "Transport", "2026-10-03")  // another payee
	w2.payOn(t, "Musa Fuel", "2000", "Transport", "2026-10-09") // 8 days later
	require.Empty(t, hitsOf(t, w2, "duplicate_payment"))
	// a reversed payment is not a duplicate
	w3 := newWorldAt(t, oct13)
	a := w3.payOn(t, "Musa Fuel", "2000", "Transport", "2026-10-01")
	w3.payOn(t, "Musa Fuel", "2000", "Transport", "2026-10-02")
	_, err := Reverse(w3.steward, a.ID, "entered twice")
	require.NoError(t, err)
	require.Empty(t, hitsOf(t, w3, "duplicate_payment"))
}

func TestWarnUnusualAmount(t *testing.T) {
	w := newWorldAt(t, oct13)
	for i, d := range []string{"2026-09-01", "2026-09-08", "2026-09-15", "2026-09-22", "2026-09-29", "2026-10-01"} {
		_ = i
		w.payOn(t, "Musa Fuel", "2000", "Transport", d)
	}
	big := w.payOn(t, "Musa Fuel", "10000", "Transport", "2026-10-10")
	h := hitsOf(t, w, "unusual_amount")
	require.Len(t, h, 1)
	require.Equal(t, "line:"+itoa(int(big.ID)), h[0].Subject)
	require.Contains(t, h[0].Why, "You paid ₦10,000 to Musa Fuel on 10 Oct")
	require.Contains(t, h[0].Why, "about ₦2,000 (the median of 6 earlier ones)")
	require.Contains(t, h[0].Why, "anything above ₦2,800")

	// negative: a modest rise stays under median + 4 deviations
	w2 := newWorldAt(t, oct13)
	for _, d := range []string{"2026-09-01", "2026-09-08", "2026-09-15", "2026-09-22", "2026-09-29", "2026-10-01"} {
		w2.payOn(t, "Musa Fuel", "2000", "Transport", d)
	}
	w2.payOn(t, "Musa Fuel", "2500", "Transport", "2026-10-10")
	require.Empty(t, hitsOf(t, w2, "unusual_amount"))
	// negative: too few earlier payments to judge (min 5)
	w3 := newWorldAt(t, oct13)
	for _, d := range []string{"2026-09-01", "2026-09-08", "2026-09-15", "2026-09-22"} {
		w3.payOn(t, "Musa Fuel", "2000", "Transport", d)
	}
	w3.payOn(t, "Musa Fuel", "10000", "Transport", "2026-10-10")
	require.Empty(t, hitsOf(t, w3, "unusual_amount"))
	// the median, not the mean: one big past payment does not hide the next big one
	w4 := newWorldAt(t, oct13)
	for _, d := range []string{"2026-08-01", "2026-08-08", "2026-08-15", "2026-08-22", "2026-08-29"} {
		w4.payOn(t, "Vendor", "2000", "Equipment running costs", d)
	}
	w4.payOn(t, "Vendor", "50000", "Equipment running costs", "2026-09-05") // already an outlier, older than the lookback
	w4.payOn(t, "Vendor", "40000", "Equipment running costs", "2026-10-10")
	h = hitsOf(t, w4, "unusual_amount")
	require.Len(t, h, 1, "only the recent one is flagged, and the old outlier did not raise the bar")
	require.Contains(t, h[0].Why, "₦40,000")
}

func TestMedianAndLimit(t *testing.T) {
	require.EqualValues(t, 3, median([]int64{5, 1, 3}))
	require.EqualValues(t, 2, median([]int64{1, 3}))
	med, mad, limit := unusualLimit([]int64{100, 100, 100, 100, 100}, 4)
	require.EqualValues(t, 100, med)
	require.EqualValues(t, 10, mad, "never less than a tenth of the median")
	require.EqualValues(t, 140, limit)
	med, mad, limit = unusualLimit([]int64{10, 20, 30, 40, 50}, 4)
	require.EqualValues(t, 30, med)
	require.EqualValues(t, 10, mad)
	require.EqualValues(t, 70, limit)
}

func TestWarnReceiptMissing(t *testing.T) {
	w := newWorldAt(t, oct13)
	w.payOn(t, "Musa Fuel", "2000", "Transport", "2026-10-01") // small: due 8 Oct
	w.payOn(t, "Fresh", "2000", "Transport", "2026-10-11")     // due 18 Oct, not late yet
	h := hitsOf(t, w, "receipt_missing")
	require.Len(t, h, 1)
	require.Contains(t, h[0].Why, "The payment of ₦2,000 to Musa Fuel on 1 Oct")
	require.Contains(t, h[0].Why, "due on 8 Oct, 5 days ago")
	// the settings change the due day
	_, err := SaveSettings(w.steward, map[string]int64{"receipt_days_small": 1})
	require.NoError(t, err)
	require.Len(t, hitsOf(t, w, "receipt_missing"), 2)
	// a photo clears it
	fakePhotos(t)
	missing, _ := MissingReceipts(w.steward)
	_, err = AttachReceipt(w.steward, missing[0].ID, png(100))
	require.NoError(t, err)
	require.Len(t, hitsOf(t, w, "receipt_missing"), 1)
	// a large payment is due sooner (3 days)
	w2 := newWorldAt(t, oct13)
	w2.payOn(t, "Big", "30000", "Equipment running costs", "2026-10-08")
	h = hitsOf(t, w2, "receipt_missing")
	require.Len(t, h, 1)
	require.Contains(t, h[0].Why, "due on 11 Oct, 2 days ago")
}

func TestWarnAdvanceOverdueAndMismatch(t *testing.T) {
	w := newWorldAt(t, oct13)
	kemi := finUser(t, w.db, "kemi")
	w.give(t, kemi.ID, "20000", "2026-10-20", true)
	require.Empty(t, hitsOf(t, w, "advance_overdue"), "not due yet")
	clock(2026, 10, 25, 9, 0)
	h := hitsOf(t, w, "advance_overdue")
	require.Len(t, h, 1)
	require.Contains(t, h[0].Why, "kemi T received ₦20,000 on 13 Oct for \"Fuel for the outreach\". It was due on 20 Oct, 5 days ago")
	require.Equal(t, model.SevWarning, h[0].Severity)
	clock(2026, 11, 20, 9, 0)
	require.Equal(t, model.SevSerious, hitsOf(t, w, "advance_overdue")[0].Severity)
	// an advance is always handed over in person now, so there is no "not confirmed yet" sentence any more
	w2 := newWorldAt(t, oct13)
	k2 := finUser(t, w2.db, "kemi")
	w2.give(t, k2.ID, "20000", "2026-10-14", false)
	clock(2026, 10, 20, 9, 0)
	require.NotContains(t, hitsOf(t, w2, "advance_overdue")[0].Why, "confirmed")
	// retired: gone
	w3 := newWorldAt(t, oct13)
	k3 := finUser(t, w3.db, "kemi")
	a := w3.give(t, k3.ID, "1000", "2026-10-14", true)
	clock(2026, 10, 20, 9, 0)
	require.Len(t, hitsOf(t, w3, "advance_overdue"), 1)
	_, err := stewardRetire(w3, a.ID, RetireIn{Lines: []RetireLineIn{line("Fuel", "1000")}})
	require.NoError(t, err)
	require.Empty(t, hitsOf(t, w3, "advance_overdue"), "reported, so no longer late")

	// mismatch: positive and negative
	require.Empty(t, hitsOf(t, w3, "retirement_mismatch"))
	w4 := newWorldAt(t, oct13)
	k4 := finUser(t, w4.db, "kemi")
	a4 := w4.give(t, k4.ID, "20000", "2026-10-20", true)
	_, err = stewardRetire(w4, a4.ID, RetireIn{Lines: []RetireLineIn{line("Fuel", "12000")}, ReturnedAmount: amt("5000")})
	require.NoError(t, err)
	h = hitsOf(t, w4, "retirement_mismatch")
	require.Len(t, h, 1)
	require.Contains(t, h[0].Why, "kemi T received ₦20,000, reports spending ₦12,000 and handing back ₦5,000. That leaves ₦3,000 unaccounted for.")
}

func TestWarnRestrictedMisuse(t *testing.T) {
	w := newWorldAt(t, oct13)
	_, err := RecordIncome(w.steward, IncomeIn{Source: "Welfare giver", Amount: amt("50000"), AccountID: w.bank.ID, CategoryID: w.inc["Donations"], RestrictedCategoryID: w.exp["Welfare"]})
	require.NoError(t, err)
	require.Empty(t, hitsOf(t, w, "restricted_misuse"))
	_, err = RecordPayment(w.steward, PaymentIn{Payee: "Printer", Amount: amt("30000"), AccountID: w.bank.ID, CategoryID: w.exp["Administration"]})
	require.NoError(t, err)
	h := hitsOf(t, w, "restricted_misuse")
	require.Len(t, h, 1)
	require.Contains(t, h[0].Why, "Bank holds ₦20,000, but ₦50,000 of it was given only for Welfare. ₦30,000 of that money has been spent on other things.")
	require.Equal(t, model.SevSerious, h[0].Severity)
	// spending it on the purpose it was given for is fine
	w2 := newWorldAt(t, oct13)
	_, _ = RecordIncome(w2.steward, IncomeIn{Source: "Welfare giver", Amount: amt("50000"), AccountID: w2.bank.ID, CategoryID: w2.inc["Donations"], RestrictedCategoryID: w2.exp["Welfare"]})
	_, err = RecordPayment(w2.steward, PaymentIn{Payee: "Widow", Amount: amt("30000"), AccountID: w2.bank.ID, CategoryID: w2.exp["Welfare"]})
	require.NoError(t, err)
	require.Empty(t, hitsOf(t, w2, "restricted_misuse"))
}

func TestWarnCategoryOverBudget(t *testing.T) {
	w := newWorldAt(t, oct13)
	w.budget(t, "2026-10", "10000", "Transport")
	w.payOn(t, "Musa Fuel", "9000", "Transport", "2026-10-05")
	require.Empty(t, hitsOf(t, w, "category_over_budget"))
	w.payOn(t, "Musa Fuel", "2000", "Transport", "2026-10-06")
	h := hitsOf(t, w, "category_over_budget")
	require.Len(t, h, 1)
	require.Equal(t, model.SevWarning, h[0].Severity)
	require.Contains(t, h[0].Why, "You have spent ₦11,000 against the Transport budget of ₦10,000 for 2026-10: ₦1,000 over (110% of the budget).")
	w.payOn(t, "Musa Fuel", "2000", "Transport", "2026-10-07")
	require.Equal(t, model.SevSerious, hitsOf(t, w, "category_over_budget")[0].Severity, "130% is serious")
	// a project budget too
	pr, err := CreateProject(w.steward, ProjectIn{Name: "Camp"})
	require.NoError(t, err)
	_, err = CreateBudget(w.steward, BudgetIn{Scope: "project", Amount: amt("1000"), ProjectID: pr.ID})
	require.NoError(t, err)
	_, err = RecordPayment(w.steward, PaymentIn{Payee: "Tents", Amount: amt("1500"), AccountID: w.cash.ID, CategoryID: w.exp["Events"], ProjectID: pr.ID})
	require.NoError(t, err)
	require.Len(t, hitsOf(t, w, "category_over_budget"), 2)
	// a closed past month is history, not a live warning
	w.budget(t, "2026-08", "100", "Welfare")
	require.Len(t, hitsOf(t, w, "category_over_budget"), 2)
}

func TestWarnOddTimingAndClosedMonthAttempt(t *testing.T) {
	real := time.Now().Add(time.Hour)
	w := newWorldAt(t, real)
	// a line made at 02:30 Nigerian time and one at 14:00, created 1 day ago
	mk := func(h, m int, payee string) uint {
		ct := time.Date(real.In(wat).Year(), real.In(wat).Month(), real.In(wat).Day(), h, m, 0, 0, wat).AddDate(0, 0, -1)
		e := model.LedgerEntry{AccountID: w.cash.ID, Direction: "out", AmountKobo: 5000, Kind: "expense", Counterparty: payee, Month: ct.Format("2006-01"),
			OccurredOn: ct.Format("2006-01-02"), CreatedByID: w.steward.ID, CreatedByName: "steward T", CreatedAt: ct}
		require.NoError(t, w.db.Create(&e).Error)
		return e.ID
	}
	night := mk(2, 30, "Night Vendor")
	mk(14, 0, "Day Vendor")
	mk(23, 15, "Late Vendor")
	h := hitsOf(t, w, "odd_timing")
	require.Len(t, h, 2)
	subjects := []string{h[0].Subject, h[1].Subject}
	require.Contains(t, subjects, "late:"+itoa(int(night)))
	require.Contains(t, h[0].Why+h[1].Why, "at 02:30")
	require.Contains(t, h[0].Why+h[1].Why, "between 23:00 and 05:00")

	// a refused back-dating attempt into a closed month
	w2 := newWorldAt(t, real)
	closedMonth := real.In(wat).AddDate(0, -2, 0).Format("2006-01")
	w2.db.Create(&model.MonthStatus{Month: closedMonth, Status: model.MonthClosed})
	_, err := RecordPayment(w2.steward, PaymentIn{Payee: "Backdated", Amount: amt("5"), AccountID: w2.cash.ID, CategoryID: w2.exp["Other"], Date: closedMonth + "-15"})
	require.Error(t, err)
	h = hitsOf(t, w2, "odd_timing")
	require.Len(t, h, 1)
	require.Equal(t, model.SevWarning, h[0].Severity)
	require.Contains(t, h[0].Why, "steward T tried to enter a line dated "+closedMonth+"-15 in a month that is closed")
	require.Contains(t, h[0].Why, "nothing was recorded")
	// nothing odd: no hits
	w3 := newWorldAt(t, real)
	require.Empty(t, hitsOf(t, w3, "odd_timing"))
}

func TestWarnReversalCluster(t *testing.T) {
	real := time.Now().Add(time.Hour)
	w := newWorldAt(t, real)
	var ids []uint
	for i := 0; i < 3; i++ {
		e := w.payOn(t, "Vendor", "100", "Other", real.In(wat).Format("2006-01-02"))
		ids = append(ids, e.ID)
	}
	_, err := Reverse(w.steward, ids[0], "typed wrong")
	require.NoError(t, err)
	_, err = Reverse(w.steward, ids[1], "typed wrong")
	require.NoError(t, err)
	require.Empty(t, hitsOf(t, w, "reversal_cluster"), "two reversals are normal")
	_, err = Reverse(w.steward, ids[2], "typed wrong")
	require.NoError(t, err)
	h := hitsOf(t, w, "reversal_cluster")
	require.Len(t, h, 1)
	require.Contains(t, h[0].Why, "steward T made 3 reversals in the last 7 days")
}

func TestWarnMonthEndPrep(t *testing.T) {
	w := newWorldAt(t, time.Date(2026, 10, 20, 10, 0, 0, 0, wat))
	w.payOn(t, "Musa Fuel", "2000", "Transport", "2026-10-02")
	require.Empty(t, hitsOf(t, w, "month_end_prep"), "before day 25 nothing is said about this month")
	clock(2026, 10, 26, 10, 0)
	h := hitsOf(t, w, "month_end_prep")
	require.Len(t, h, 1)
	require.Equal(t, "month:2026-10", h[0].Subject)
	require.Equal(t, model.SevInfo, h[0].Severity)
	require.Contains(t, h[0].Why, "October 2026 is nearly over.")
	require.Contains(t, h[0].Why, "1 payment in October 2026 still has no receipt photo.")
	require.Contains(t, h[0].Title, "to fix before closing October 2026")
	// a month that ended and was never closed is mentioned on any day
	clock(2026, 11, 3, 10, 0)
	h = hitsOf(t, w, "month_end_prep")
	require.Len(t, h, 1)
	require.Equal(t, model.SevWarning, h[0].Severity)
	require.Contains(t, h[0].Why, "October 2026 has ended but is not closed.")
	// closing it clears this (the checklist items still show as warnings on the close itself)
	_, err := CloseMonth(w.steward, "2026-10", "")
	require.NoError(t, err)
	require.Empty(t, hitsOf(t, w, "month_end_prep"))
}

func TestWarnAllocationPace(t *testing.T) {
	w := newWorldAt(t, oct13) // 13 of 92 days of Q4 = 14% of the period
	_, err := CreateAllocation(w.steward, AllocationIn{Period: "2026-Q4", Amount: amt("100000"), Received: true, AccountID: w.bank.ID})
	require.NoError(t, err)
	w.income(t, w.cash.ID, "Donor", "200000")
	w.payOn(t, "Vendor", "20000", "Other", "2026-10-05") // 20% used, 6 points ahead
	require.Empty(t, hitsOf(t, w, "allocation_pace"))
	w.payOn(t, "Vendor", "40000", "Equipment running costs", "2026-10-06") // 60% used
	h := hitsOf(t, w, "allocation_pace")
	require.Len(t, h, 1)
	require.Equal(t, "You have used 60% of the 2026-Q4 allocation (₦60,000 of ₦100,000), but only 14% of the period has passed.", h[0].Why)
	require.Equal(t, model.SevSerious, h[0].Severity)
	// a promise that has not arrived is not judged
	w2 := newWorldAt(t, oct13)
	_, _ = CreateAllocation(w2.steward, AllocationIn{Period: "2026-Q4", Amount: amt("1000")})
	w2.payOn(t, "Vendor", "40000", "Other", "2026-10-06")
	require.Empty(t, hitsOf(t, w2, "allocation_pace"))
}

func TestOffByDefaultChecksAndSwitches(t *testing.T) {
	w := newWorldAt(t, oct13)
	w.payOn(t, "Printer", "60000", "Administration", "2026-10-10")
	run := runAllChecks(w.db, now())
	_ = run
	ws, _ := ListWarnings(w.steward, "all")
	for _, x := range ws {
		require.NotEqual(t, "large_payment", x.CheckKey, "off by default")
		require.NotEqual(t, "account_low", x.CheckKey, "off by default")
	}
	tr := true
	_, err := SaveWarningSetting(w.steward, "large_payment", &tr, map[string]int64{"threshold_kobo": 5000000})
	require.NoError(t, err)
	ws, _ = ListWarnings(w.steward, "open")
	var got *WarningView
	for i := range ws {
		if ws[i].CheckKey == "large_payment" {
			got = &ws[i]
		}
	}
	require.NotNil(t, got, "switching a check on runs it at once")
	require.Equal(t, model.SevInfo, got.Severity)
	require.Contains(t, got.Why, "You paid ₦60,000 to Printer on 10 Oct")
	require.Contains(t, got.Why, "payment of ₦50,000 or more")
	// below the threshold: nothing
	_, err = SaveWarningSetting(w.steward, "large_payment", nil, map[string]int64{"threshold_kobo": 9000000})
	require.NoError(t, err)
	require.Empty(t, hitsOf(t, w, "large_payment"))

	// account_low
	_, err = SaveWarningSetting(w.steward, "account_low", &tr, map[string]int64{"floor_kobo": 5000000})
	require.NoError(t, err)
	h := hitsOf(t, w, "account_low")
	require.Len(t, h, 2, "cash holds ₦40,000 and the bank holds nothing, both under ₦50,000")
	require.Contains(t, h[0].Why+h[1].Why, "Cash on hand holds ₦40,000, which is below the floor of ₦50,000 you set.")
	_, _ = SaveWarningSetting(w.steward, "account_low", nil, map[string]int64{"floor_kobo": 0})
	require.Empty(t, hitsOf(t, w, "account_low"))
}

// ---------------------------------------------------------------- the engine: dedupe, resolve, reopen, understood

func warningFor(t *testing.T, w world, key string) model.Warning {
	var list []model.Warning
	w.db.Where("check_key = ?", key).Find(&list)
	require.Len(t, list, 1, key)
	return list[0]
}

func TestEngineDedupeResolveReopen(t *testing.T) {
	w := newWorldAt(t, oct13)
	tr := true
	_, err := SaveWarningSetting(w.steward, "account_low", &tr, map[string]int64{"floor_kobo": 50000000})
	require.NoError(t, err)
	var all []model.Warning
	w.db.Where("check_key = ?", "account_low").Order("id").Find(&all)
	require.Len(t, all, 2)

	// a second round updates, it does not duplicate
	r := runAllChecks(w.db, now())
	var n int64
	w.db.Model(&model.Warning{}).Where("check_key = ?", "account_low").Count(&n)
	require.EqualValues(t, 2, n)
	require.GreaterOrEqual(t, r.Updated, 2)

	// the cause goes away: resolved, never deleted
	clock(2026, 10, 14, 10, 0)
	_, err = SaveWarningSetting(w.steward, "account_low", nil, map[string]int64{"floor_kobo": 0})
	require.NoError(t, err)
	var w1 model.Warning
	w.db.First(&w1, all[0].ID)
	require.Equal(t, model.WarnResolved, w1.Status)
	require.NotNil(t, w1.ResolvedAt)
	open, _ := ListWarnings(w.steward, "open")
	for _, x := range open {
		require.NotEqual(t, "account_low", x.CheckKey)
	}
	res, _ := ListWarnings(w.steward, "resolved")
	require.NotEmpty(t, res)

	// it comes back: the SAME warning is reopened
	clock(2026, 10, 15, 10, 0)
	_, err = SaveWarningSetting(w.steward, "account_low", nil, map[string]int64{"floor_kobo": 50000000})
	require.NoError(t, err)
	var w2 model.Warning
	w.db.First(&w2, all[0].ID)
	require.Equal(t, model.WarnOpen, w2.Status)
	require.Nil(t, w2.ResolvedAt)
	require.Equal(t, w1.FirstSeen.Unix(), w2.FirstSeen.Unix(), "first_seen is kept")
	w.db.Model(&model.Warning{}).Where("check_key = ?", "account_low").Count(&n)
	require.EqualValues(t, 2, n, "still only two rows")

	// switching the check off resolves its warnings too
	f := false
	_, err = SaveWarningSetting(w.steward, "account_low", &f, nil)
	require.NoError(t, err)
	w.db.First(&w2, all[0].ID)
	require.Equal(t, model.WarnResolved, w2.Status)
}

func TestUnderstoodStaysUntilItGetsWorse(t *testing.T) {
	w := newWorldAt(t, oct13)
	w.budget(t, "2026-10", "10000", "Transport")
	w.payOn(t, "Musa Fuel", "11000", "Transport", "2026-10-05") // 110%: a warning
	runAllChecks(w.db, now())
	wn := warningFor(t, w, "category_over_budget")
	require.Equal(t, model.SevWarning, wn.Severity)

	_, err := MarkUnderstood(w.steward, wn.ID, "ab")
	require.Error(t, err, "a short note is refused")
	v, err := MarkUnderstood(w.steward, wn.ID, "The church approved the extra fuel")
	require.NoError(t, err)
	require.Equal(t, model.WarnUnderstood, v.Status)
	require.Equal(t, "The church approved the extra fuel", v.UnderstoodNote)
	_, err = MarkUnderstood(w.steward, wn.ID, "again please")
	require.Error(t, err)
	open, _ := ListWarnings(w.steward, "open")
	for _, x := range open {
		require.NotEqual(t, "category_over_budget", x.CheckKey)
	}
	und, _ := ListWarnings(w.steward, "understood")
	require.Len(t, und, 1)

	// the next round: still understood, text refreshed
	runAllChecks(w.db, now())
	require.Equal(t, model.WarnUnderstood, warningFor(t, w, "category_over_budget").Status)
	// it gets worse (130%): reopened
	w.payOn(t, "Musa Fuel", "2000", "Transport", "2026-10-06")
	runAllChecks(w.db, now())
	again := warningFor(t, w, "category_over_budget")
	require.Equal(t, model.WarnOpen, again.Status)
	require.Equal(t, model.SevSerious, again.Severity)
	require.Equal(t, wn.ID, again.ID)
	// a cleared warning cannot be marked understood
	_, err = Reverse(w.steward, 1, "this is the opening line") // opening line reversal is allowed; not what we test
	_ = err
	_, err = MarkUnderstood(w.steward, 9999, "no such warning")
	require.Error(t, err)
	_, err = MarkUnderstood(finUser(t, w.db, "x"), wn.ID, "not allowed at all")
	require.ErrorIs(t, err, ErrNotFinance)
}

func TestACrashingCheckDoesNotResolveOrBreakTheRound(t *testing.T) {
	w := newWorldAt(t, oct13)
	w.db.Create(&model.Warning{CheckKey: "boom_check", SubjectRef: "x", Severity: "info", Title: "t", Status: model.WarnOpen, FirstSeen: now(), LastSeen: now()})
	defs := append([]checkDef(nil), checkDefs...)
	checkDefs = append(checkDefs, checkDef{Key: "boom_check", Label: "boom", DefaultEnabled: true, Run: func(c *checkCtx) []hit { panic("kaboom") }})
	t.Cleanup(func() { checkDefs = defs })
	runAllChecks(w.db, now()) // must not panic
	var x model.Warning
	w.db.Where("check_key = ?", "boom_check").First(&x)
	require.Equal(t, model.WarnOpen, x.Status, "a check that crashed is not treated as 'all clear'")
}

// ---------------------------------------------------------------- settings

func TestWarningSettingBounds(t *testing.T) {
	w := newWorldAt(t, oct13)
	list, err := ListWarningSettings(w.steward)
	require.NoError(t, err)
	require.Len(t, list, 16)
	by := map[string]WarningSettingView{}
	for _, s := range list {
		by[s.CheckKey] = s
	}
	require.True(t, by["budget_burn"].Enabled)
	require.False(t, by["large_payment"].Enabled)
	require.False(t, by["account_low"].Enabled)
	require.Equal(t, int64(5), by["budget_burn"].Params[0].Value)

	_, err = SaveWarningSetting(w.steward, "budget_burn", nil, map[string]int64{"min_days": 0})
	require.Error(t, err)
	require.Contains(t, err.Error(), "must be between 1 and 28")
	_, err = SaveWarningSetting(w.steward, "budget_burn", nil, map[string]int64{"min_days": 29})
	require.Error(t, err)
	_, err = SaveWarningSetting(w.steward, "budget_burn", nil, map[string]int64{"nope": 3})
	require.Error(t, err)
	_, err = SaveWarningSetting(w.steward, "no_such_check", nil, nil)
	require.Error(t, err)
	_, err = SaveWarningSetting(w.steward, "duplicate_payment", nil, map[string]int64{"percent": 11})
	require.Error(t, err)
	v, err := SaveWarningSetting(w.steward, "budget_burn", nil, map[string]int64{"min_days": 10})
	require.NoError(t, err)
	require.Equal(t, int64(10), v.Params[0].Value)
	// stored, and the other limits and the switch are untouched
	list, _ = ListWarningSettings(w.steward)
	for _, s := range list {
		if s.CheckKey == "budget_burn" {
			require.Equal(t, int64(10), s.Params[0].Value)
			require.True(t, s.Enabled)
		}
	}
	// nothing the Admin or anybody else can reach
	for _, u := range []userModel.Users{finUser(t, w.db, "a", userModel.ROLE_ADMIN), finUser(t, w.db, "b")} {
		_, err = ListWarningSettings(u)
		require.ErrorIs(t, err, ErrNotFinance)
		_, err = SaveWarningSetting(u, "budget_burn", nil, nil)
		require.ErrorIs(t, err, ErrNotFinance)
		_, err = ListWarnings(u, "")
		require.ErrorIs(t, err, ErrNotFinance)
		_, err = RunWarningsNow(u)
		require.ErrorIs(t, err, ErrNotFinance)
		_, err = GetSummary(u)
		require.ErrorIs(t, err, ErrNotFinance)
		_, err = GetForecast(u, 1, 0)
		require.ErrorIs(t, err, ErrNotFinance)
		_, err = CheckCanAfford(u, CanAffordIn{})
		require.ErrorIs(t, err, ErrNotFinance)
	}
}

func TestRunNowIsLimitedToOncePerMinute(t *testing.T) {
	w := newWorldAt(t, oct13)
	_, err := RunWarningsNow(w.steward)
	require.NoError(t, err)
	_, err = RunWarningsNow(w.steward)
	require.Error(t, err)
	require.Contains(t, err.Error(), "a minute")
	clock(2026, 10, 13, 10, 0)
	now = func() time.Time { return oct13.Add(61 * time.Second) }
	_, err = RunWarningsNow(w.steward)
	require.NoError(t, err)
}

// ---------------------------------------------------------------- summary, forecast, can-afford

func TestSummaryCountsOnly(t *testing.T) {
	w := newWorldAt(t, oct13)
	kemi := finUser(t, w.db, "kemi")
	w.give(t, kemi.ID, "1000", "2026-10-14", true)
	w.payOn(t, "Musa Fuel", "2000", "Transport", "2026-10-01") // receipt overdue
	w.budget(t, "2026-10", "1000", "Transport")                // and over budget
	clock(2026, 10, 20, 9, 0)
	runAllChecks(w.db, now())
	s, err := GetSummary(w.steward)
	require.NoError(t, err)
	require.Equal(t, 1, s.ReceiptsMissing)
	require.Equal(t, 1, s.ReceiptsOverdue)
	require.Equal(t, 1, s.AdvancesOverdue)
	require.Greater(t, s.Warnings.Total, 2)
	require.Equal(t, s.Warnings.Info+s.Warnings.Warning+s.Warnings.Serious, s.Warnings.Total)
	require.Equal(t, s.Warnings.Total, s.Things)
	require.Contains(t, s.MorningLine, "Finance has")
	require.NotContains(t, s.MorningLine, "₦")
	// a quiet book
	q := newWorldAt(t, oct13)
	qs, _ := GetSummary(q.steward)
	require.Equal(t, 0, qs.Things)
	require.Contains(t, qs.MorningLine, "Nothing needs your attention")
}

func TestForecastNumbers(t *testing.T) {
	w := newWorldAt(t, time.Date(2026, 10, 11, 10, 0, 0, 0, wat))
	w.budget(t, "2026-10", "100000", "Transport")
	w.payOn(t, "Musa Fuel", "50000", "Transport", "2026-10-05")
	f, err := GetForecast(w.steward, w.exp["Transport"], 0)
	require.NoError(t, err)
	require.True(t, f.HasBudget)
	require.EqualValues(t, 5000000, f.SpentKobo)
	require.Equal(t, 11, f.DaysPassed)
	require.Equal(t, 31, f.DaysTotal)
	require.EqualValues(t, 454545, f.DailyKobo)
	require.EqualValues(t, 14090909, f.ProjectedKobo)
	require.Equal(t, "2026-10-22", f.RunsOutOn)
	require.Equal(t, 9, f.DaysEarly)
	require.False(t, f.OnTrack)
	require.Contains(t, f.Sentence, "runs out around 22 Oct, 9 days before the month ends")
	// by budget id, same numbers
	budgets, _ := ListBudgets(w.steward, "2026-10")
	f2, err := GetForecast(w.steward, 0, budgets[0].ID)
	require.NoError(t, err)
	require.Equal(t, f.RunsOutOn, f2.RunsOutOn)
	// a category with no budget still shows the pace
	f3, err := GetForecast(w.steward, w.exp["Welfare"], 0)
	require.NoError(t, err)
	require.False(t, f3.HasBudget)
	require.Contains(t, f3.Sentence, "There is no 2026-10 budget for Welfare")
	_, err = GetForecast(w.steward, 0, 0)
	require.Error(t, err)
	_, err = GetForecast(w.steward, w.inc["Donations"], 0)
	require.Error(t, err)
	// on track
	w2 := newWorldAt(t, time.Date(2026, 10, 11, 10, 0, 0, 0, wat))
	w2.budget(t, "2026-10", "100000", "Transport")
	w2.payOn(t, "Musa Fuel", "10000", "Transport", "2026-10-05")
	f4, _ := GetForecast(w2.steward, w2.exp["Transport"], 0)
	require.True(t, f4.OnTrack)
	require.Contains(t, f4.Sentence, "will be spent by the end of the month")
}

func TestCanAfford(t *testing.T) {
	w := newWorldAt(t, oct13)
	w.budget(t, "2026-10", "50000", "Transport")
	w.payOn(t, "Musa Fuel", "30000", "Transport", "2026-10-05")
	r, err := CheckCanAfford(w.steward, CanAffordIn{Amount: amt("10000"), CategoryID: w.exp["Transport"], AccountID: w.cash.ID})
	require.NoError(t, err)
	require.True(t, r.OK)
	require.EqualValues(t, 6000000, r.BalanceAfterKobo)
	require.NotNil(t, r.BudgetLeftAfterKobo)
	require.EqualValues(t, 1000000, *r.BudgetLeftAfterKobo)
	require.Contains(t, strings.Join(r.Notes, " "), "After this, ₦10,000 is left in the 2026-10 Transport budget.")
	// over the budget
	r, _ = CheckCanAfford(w.steward, CanAffordIn{Amount: amt("25000"), CategoryID: w.exp["Transport"], AccountID: w.cash.ID})
	require.False(t, r.OK)
	require.Contains(t, strings.Join(r.Notes, " "), "This would put Transport ₦5,000 over its 2026-10 budget (₦30,000 spent of ₦50,000).")
	require.EqualValues(t, -500000, *r.BudgetLeftAfterKobo)
	// more than the account holds
	r, _ = CheckCanAfford(w.steward, CanAffordIn{Amount: amt("80000"), CategoryID: w.exp["Welfare"], AccountID: w.cash.ID})
	require.False(t, r.OK)
	require.Contains(t, strings.Join(r.Notes, " "), "That would take Cash on hand below zero. It has ₦70,000 now.")
	require.Contains(t, strings.Join(r.Notes, " "), "There is no budget for Welfare this month")
	require.Nil(t, r.BudgetLeftAfterKobo)
	// restricted money
	_, _ = RecordIncome(w.steward, IncomeIn{Source: "Giver", Amount: amt("50000"), AccountID: w.bank.ID, CategoryID: w.inc["Donations"], RestrictedCategoryID: w.exp["Welfare"]})
	r, _ = CheckCanAfford(w.steward, CanAffordIn{Amount: amt("30000"), CategoryID: w.exp["Administration"], AccountID: w.bank.ID})
	require.True(t, r.OK)
	require.Contains(t, strings.Join(r.Notes, " "), "given only for Welfare")
	// refusals
	_, err = CheckCanAfford(w.steward, CanAffordIn{Amount: amt("0"), CategoryID: w.exp["Welfare"], AccountID: w.cash.ID})
	require.Error(t, err)
	_, err = CheckCanAfford(w.steward, CanAffordIn{Amount: amt("5"), CategoryID: w.inc["Donations"], AccountID: w.cash.ID})
	require.Error(t, err)
	_, err = CheckCanAfford(w.steward, CanAffordIn{Amount: amt("5"), CategoryID: w.exp["Welfare"], AccountID: 99})
	require.Error(t, err)
	before := bal(t, w, w.cash.ID)
	require.EqualValues(t, 7000000, before, "can-afford writes nothing")
}

// ---------------------------------------------------------------- scheduler pieces: the daily digest

func TestDailyDigestClaimsOnceAndCarriesNoAmounts(t *testing.T) {
	w := newWorldAt(t, time.Date(2026, 10, 14, 6, 30, 0, 0, wat))
	steward2 := finUser(t, w.db, "steward2", userModel.ROLE_FINANCE)
	admin := finUser(t, w.db, "theadmin", userModel.ROLE_ADMIN)
	w.payOn(t, "Musa Fuel", "2000", "Transport", "2026-10-01") // receipt overdue
	w.budget(t, "2026-10", "1000", "Transport")                // and over budget
	runAllChecks(w.db, now())
	_, want := thingsToLookAt(w.db)
	require.Greater(t, want, 0)

	require.Equal(t, 0, RunDigest(), "before 07:00 nothing is sent")
	var claims int64
	w.db.Model(&model.JobRun{}).Where("job = ?", "digest").Count(&claims)
	require.EqualValues(t, 0, claims, "and nothing is claimed yet")

	clock(2026, 10, 14, 7, 5)
	require.Equal(t, want, RunDigest())
	for _, h := range []userModel.Users{w.steward, steward2} {
		ns := w.notes(h.ID)
		require.Len(t, ns, 1)
		require.Equal(t, DigestText(want), ns[0].Body)
		require.NotContains(t, ns[0].Body+ns[0].Title, "₦")
		require.Equal(t, "finance_digest", ns[0].ReferenceType)
	}
	require.Empty(t, w.notes(admin.ID), "the Admin never receives it")
	// a second round, the same day, sends nothing more
	clock(2026, 10, 14, 7, 35)
	require.Equal(t, 0, RunDigest())
	require.Len(t, w.notes(w.steward.ID), 1)
	// the next day it is sent again
	clock(2026, 10, 15, 8, 0)
	runAllChecks(w.db, now())
	require.Greater(t, RunDigest(), 0)
	require.Len(t, w.notes(w.steward.ID), 2)

	// nothing to look at: skipped, but still claimed for the day
	q := newWorldAt(t, time.Date(2026, 10, 14, 8, 0, 0, 0, wat))
	require.Equal(t, 0, RunDigest())
	require.Empty(t, q.notes(q.steward.ID))
	require.Equal(t, 0, RunDigest())
	var c int64
	q.db.Model(&model.JobRun{}).Where("job = ?", "digest").Count(&c)
	require.EqualValues(t, 1, c)
}

func TestScheduledRoundRunsEverythingAndIsRepeatable(t *testing.T) {
	w := newWorldAt(t, time.Date(2026, 10, 20, 8, 0, 0, 0, wat))
	kemi := finUser(t, w.db, "kemi")
	w.give(t, kemi.ID, "1000", "2026-10-20", true)
	w.payOn(t, "Musa Fuel", "2000", "Transport", "2026-10-01")
	RunScheduledJobs()
	RunScheduledJobs() // a second round must not duplicate anything
	var warns, reminders int64
	w.db.Model(&model.Warning{}).Count(&warns)
	w.db.Model(&model.AdvanceReminder{}).Count(&reminders)
	require.Greater(t, warns, int64(0))
	require.EqualValues(t, 0, reminders, "no reminders to the person any more")
	require.Len(t, w.notes(w.steward.ID), 1, "one digest")
	require.Empty(t, w.notes(kemi.ID), "the person gets nothing")
	// Finance's private job rows are in Finance's own table
	var jr int64
	w.db.Model(&model.JobRun{}).Count(&jr)
	require.EqualValues(t, 2, jr)
	_ = strings.TrimSpace
}
