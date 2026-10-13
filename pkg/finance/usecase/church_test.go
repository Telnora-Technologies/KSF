package usecase

import (
	"encoding/csv"
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

// churchWorld is a busy October: income, an allocation, payments, a transfer, an open advance, a count
// adjustment and a reversal.
func churchWorld(t *testing.T) (world, userModel.Users) {
	w := newWorldAt(t, time.Date(2026, 10, 25, 10, 0, 0, 0, wat))
	kemi := finUser(t, w.db, "kemi")
	w.income(t, w.cash.ID, "Mrs Ade", "200000")
	_, err := CreateAllocation(w.steward, AllocationIn{Period: "2026-Q4", Amount: amt("500000"), Received: true, AccountID: w.bank.ID, Date: "2026-10-02"})
	require.NoError(t, err)
	w.payOn(t, "Musa Fuel", "30000", "Transport", "2026-10-05")
	wrong := w.payOn(t, "Wrong Payee", "7000", "Welfare", "2026-10-06")
	_, err = Reverse(w.steward, wrong.ID, "paid the wrong person")
	require.NoError(t, err)
	w.payOn(t, "Widow Ngozi", "20000", "Welfare", "2026-10-07")
	_, err = Transfer(w.steward, TransferIn{FromAccountID: w.bank.ID, ToAccountID: w.cash.ID, Amount: amt("10000")})
	require.NoError(t, err)
	w.give(t, kemi.ID, "10000", "2026-10-30", true)
	k := balanceOf(w.db, w.cash.ID) - 5000
	_, err = RecordCount(w.steward, CountIn{AccountID: w.cash.ID, CountedKobo: &k, Reason: "Small change lost"})
	require.NoError(t, err)
	_, err = CreateBudget(w.steward, BudgetIn{Scope: "category", Period: "2026-10", Amount: amt("50000"), CategoryID: w.exp["Transport"]})
	require.NoError(t, err)
	return w, kemi
}

func sumKobo(w world, where string, args ...interface{}) int64 {
	var r sumRow
	w.db.Model(&model.LedgerEntry{}).Select("COALESCE(SUM(amount_kobo),0) AS s").Where(where, args...).Scan(&r)
	return r.S
}

func TestChurchReportNumbersEqualTheLedgerAndTheStatement(t *testing.T) {
	w, _ := churchWorld(t)
	rep, err := BuildChurchReport(w.steward, "2026-10")
	require.NoError(t, err)

	// against the monthly statement
	st, err := MonthlyStatement(w.steward, "2026-10")
	require.NoError(t, err)
	require.Equal(t, st.IncomeKobo, rep.IncomeKobo)
	require.Equal(t, st.ExpensesKobo, rep.ExpensesKobo)
	require.Equal(t, st.OpeningKobo, rep.OpeningKobo)
	require.Equal(t, st.ClosingKobo, rep.ClosingKobo)
	require.Equal(t, len(st.Accounts), len(rep.Accounts))
	for i, a := range rep.Accounts {
		require.Equal(t, st.Accounts[i], a)
		require.Equal(t, a.ClosingKobo, a.OpeningKobo+a.InKobo-a.OutKobo, "opening + in - out = closing for "+a.Name)
	}
	// against raw sums of the ledger
	income := sumKobo(w, "kind = 'income'")
	require.EqualValues(t, income, rep.IncomeKobo, "200,000 donation + 500,000 allocation")
	require.EqualValues(t, 70000000, rep.IncomeKobo)
	require.EqualValues(t, 5000000, rep.ExpensesKobo, "30,000 + 20,000; the reversed 7,000 nets to nothing; advances are not spending")
	require.EqualValues(t, rep.ExpensesKobo, sumKobo(w, "kind = 'expense'")-sumKobo(w, "kind = 'reversal'"))
	var all int64
	w.db.Model(&model.LedgerEntry{}).Select("COALESCE(SUM(CASE WHEN direction='in' THEN amount_kobo ELSE -amount_kobo END),0)").Scan(&all)
	require.EqualValues(t, all, rep.ClosingKobo, "closing = every line summed")
	// categories add up to the totals
	var sum int64
	for _, c := range rep.ExpensesByCategory {
		sum += c.TotalKobo
	}
	require.Equal(t, rep.ExpensesKobo, sum)
	sum = 0
	for _, c := range rep.IncomeByCategory {
		sum += c.TotalKobo
	}
	require.Equal(t, rep.IncomeKobo, sum)

	// allocation
	require.EqualValues(t, 50000000, rep.Allocation.PromisedKobo)
	require.EqualValues(t, 50000000, rep.Allocation.ReceivedKobo)
	require.EqualValues(t, 5000000, rep.Allocation.UsedKobo)
	require.Equal(t, 10, rep.Allocation.UsedPercent)
	// the cash count adjustment is its own line
	require.EqualValues(t, -5000, rep.AdjustmentsKobo)
	// budget against actual
	require.Len(t, rep.BudgetVsActual, 1)
	require.Equal(t, "Transport", rep.BudgetVsActual[0].Category)
	require.EqualValues(t, 3000000, rep.BudgetVsActual[0].SpentKobo)
	require.EqualValues(t, 5000000, rep.BudgetVsActual[0].BudgetKobo)
	require.EqualValues(t, 2000000, rep.BudgetVsActual[0].LeftKobo)
	require.Equal(t, 60, rep.BudgetVsActual[0].Percent)
	// advances outstanding
	require.Len(t, rep.AdvancesOutstanding, 1)
	require.EqualValues(t, 1000000, rep.AdvancesOutstandingKbo)
	require.Equal(t, "kemi T", rep.AdvancesOutstanding[0].Person)
	// receipt numbers: two incomes (the donation and the allocation)
	require.Equal(t, 2, rep.Receipts.Count)
	require.Equal(t, "KSF-2026-0001", rep.Receipts.First)
	require.Equal(t, "KSF-2026-0002", rep.Receipts.Last)
	require.Equal(t, "open", rep.Status)
	require.Equal(t, "October 2026", rep.Title)
	require.Len(t, rep.Signatures, 1)
	require.Equal(t, "steward T", rep.Signatures[0].Name)

	// the quarter says the same (October is the first month with any lines)
	q, err := BuildChurchReport(w.steward, "2026-Q4")
	require.NoError(t, err)
	require.Equal(t, rep.IncomeKobo, q.IncomeKobo)
	require.Equal(t, rep.ExpensesKobo, q.ExpensesKobo)
	require.Equal(t, rep.ClosingKobo, q.ClosingKobo)
	require.Equal(t, "2026-10", q.FromMonth[:7]) // Q4 starts in October
	require.Equal(t, "2026-12", q.ToMonth)
	require.Contains(t, q.Title, "Q4 2026")
	// a quarter with nothing in it is just empty
	e, err := BuildChurchReport(w.steward, "2026-Q1")
	require.NoError(t, err)
	require.EqualValues(t, 0, e.IncomeKobo)
	require.Empty(t, e.Accounts)
	// the year
	y, err := BuildChurchReport(w.steward, "2026")
	require.NoError(t, err)
	require.Equal(t, rep.ClosingKobo, y.ClosingKobo)
	require.Equal(t, "2026", y.Title)
	// refusals
	for _, bad := range []string{"", "2026-13", "2026-Q5", "next month", "26"} {
		_, err = BuildChurchReport(w.steward, bad)
		require.Error(t, err, bad)
	}
	_, err = BuildChurchReport(finUser(t, w.db, "adm", userModel.ROLE_ADMIN), "2026-10")
	require.ErrorIs(t, err, ErrNotFinance)
}

func TestChurchReportOpeningBalanceAndStatus(t *testing.T) {
	w := newWorldAt(t, time.Date(2026, 9, 20, 10, 0, 0, 0, wat))
	w.payOn(t, "Sept Vendor", "5000", "Transport", "2026-09-10")
	clock(2026, 10, 3, 9, 0)
	_, err := CloseMonth(w.steward, "2026-09", "")
	require.NoError(t, err)
	w.income(t, w.cash.ID, "Giver", "1000")
	oct, _ := BuildChurchReport(w.steward, "2026-10")
	require.EqualValues(t, 9500000, oct.OpeningKobo, "October opens with what September closed with")
	require.EqualValues(t, 9600000, oct.ClosingKobo)
	sep, _ := BuildChurchReport(w.steward, "2026-09")
	require.Equal(t, "closed", sep.Status)
	require.EqualValues(t, 9500000, sep.ClosingKobo, "September's figures do not move")
	q3, _ := BuildChurchReport(w.steward, "2026-Q3")
	require.Equal(t, "partly_closed", func() string {
		// July and August have no row, September is closed
		return q3.Status
	}())
}

func TestChurchReportCSV(t *testing.T) {
	w, _ := churchWorld(t)
	b, err := ChurchReportCSV(w.steward, "2026-10")
	require.NoError(t, err)
	rows, err := csv.NewReader(strings.NewReader(string(b))).ReadAll()
	require.NoError(t, err)
	require.Equal(t, []string{"section", "label", "amount_naira", "detail"}, rows[0])
	find := func(section, label string) []string {
		for _, r := range rows {
			if r[0] == section && r[1] == label {
				return r
			}
		}
		t.Fatalf("no row %s / %s", section, label)
		return nil
	}
	require.Equal(t, "700000.00", find("income", "Total income")[2])
	require.Equal(t, "50000.00", find("expense", "Total spending")[2])
	require.Equal(t, "10000.00", find("advance", "Total outstanding advances")[2])
	require.Equal(t, "Transport", find("budget", "Transport")[1])
	find("signature", "steward T")
	// spreadsheet formulas in names are neutralised
	_, err = CreateCategory(w.steward, CategoryIn{Name: "=HYPERLINK(\"http://x\")", Kind: "expense"})
	require.NoError(t, err)
	var c model.Category
	w.db.Where("name LIKE ?", "=HYPER%").First(&c)
	_, err = RecordPayment(w.steward, PaymentIn{Payee: "Someone", Amount: amt("100"), AccountID: w.cash.ID, CategoryID: c.ID, Date: "2026-10-20"})
	require.NoError(t, err)
	b, _ = ChurchReportCSV(w.steward, "2026-10")
	require.Contains(t, string(b), "'=HYPERLINK")
	require.NotContains(t, "\n"+string(b), "\n"+"expense,=HYPERLINK")
}

func TestChurchReportHTMLIsSelfContainedAndEscapesEverything(t *testing.T) {
	w, kemi := churchWorld(t)
	evil := `<script>alert("x")</script>`
	_, err := CreateCategory(w.steward, CategoryIn{Name: evil, Kind: "expense"})
	require.NoError(t, err)
	var c model.Category
	w.db.Where("name = ?", evil).First(&c)
	_, err = RecordPayment(w.steward, PaymentIn{Payee: "Someone", Amount: amt("100"), AccountID: w.cash.ID, CategoryID: c.ID, Date: "2026-10-20"})
	require.NoError(t, err)
	// hostile account name, person name and signature name
	bn := `<img src=x onerror=alert(1)>`
	w.db.Model(&model.Account{}).Where("id = ?", w.bank.ID).Update("name", bn)
	w.db.Model(&userModel.Users{}).Where("id = ?", kemi.ID).Update("firstname", `<b onmouseover=alert(2)>Kemi`)
	w.db.Model(&userModel.Users{}).Where("id = ?", w.steward.ID).Update("firstname", `</td><script>steal()</script>`)
	w.db.Model(&model.Advance{}).Where("person_id = ?", kemi.ID).Update("person_name", `<b onmouseover=alert(2)>Kemi T`)

	b, err := ChurchReportHTML(w.steward, "2026-10")
	require.NoError(t, err)
	page := string(b)
	require.True(t, strings.HasPrefix(page, "<!doctype html>"))
	for _, raw := range []string{evil, bn, "<b onmouseover", "<script>steal", "</td><script>"} {
		require.NotContains(t, page, raw, "raw hostile text must not appear")
	}
	require.Contains(t, page, "&lt;script&gt;alert(&#34;x&#34;)&lt;/script&gt;")
	require.Contains(t, page, "&lt;img src=x onerror=alert(1)&gt;")
	// the only script-like or external things are absent
	require.NotContains(t, strings.ToLower(page), "<script")
	require.NotContains(t, page, "http://")
	require.NotContains(t, page, "https://")
	require.NotContains(t, strings.ToLower(page), "<link")
	require.NotContains(t, strings.ToLower(page), "<img")
	require.Contains(t, page, "<style>")
	// it shows the real numbers
	require.Contains(t, page, "₦700,000")
	require.Contains(t, page, "₦50,000")
	require.Contains(t, page, "Received for Koinonia Global")
	// the printable page is refused to everyone else
	_, err = ChurchReportHTML(kemi, "2026-10")
	require.ErrorIs(t, err, ErrNotFinance)
}
