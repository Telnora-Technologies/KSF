package usecase

import (
	"encoding/base64"
	"encoding/json"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/finance/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func finDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, _ := db.DB()
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &userModel.Audit{}, &opModel.Operations{}, &srModel.SpecialRoleAssignment{}))
	require.NoError(t, db.AutoMigrate(model.Tables()...))
	model.SeedDefaults(db)
	database.SetTestDB(db)
	now = time.Now
	return db
}

func finUser(t *testing.T, db *gorm.DB, name string, roles ...userModel.Role) userModel.Users {
	t.Helper()
	u := userModel.Users{Firstname: name, Lastname: "T", UserName: name, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&u).Error)
	for _, role := range roles {
		r := userModel.Roles{}
		require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
		require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
		u.Roles = append(u.Roles, userModel.UserRoles{UserId: u.ID, RoleID: &r.ID, Role: &r})
	}
	return u
}

type world struct {
	db      *gorm.DB
	steward userModel.Users
	cash    AccountView
	bank    AccountView
	exp     map[string]uint
	inc     map[string]uint
}

func newWorld(t *testing.T) world {
	db := finDB(t)
	w := world{db: db, exp: map[string]uint{}, inc: map[string]uint{}}
	w.steward = finUser(t, db, "steward", userModel.ROLE_FINANCE)
	var cats []model.Category
	db.Find(&cats)
	for _, c := range cats {
		if c.Kind == model.KindExpenseCat {
			w.exp[c.Name] = c.ID
		} else {
			w.inc[c.Name] = c.ID
		}
	}
	var err error
	w.cash, err = CreateAccount(w.steward, CreateAccountIn{Name: "Cash on hand", Type: "cash", OpeningBalance: amt("100000")})
	require.NoError(t, err)
	w.bank, err = CreateAccount(w.steward, CreateAccountIn{Name: "Bank", Type: "bank"})
	require.NoError(t, err)
	return w
}

func amt(s string) Amount {
	k, err := ParseKobo(s)
	if err != nil {
		return Amount{Err: err.Error()}
	}
	return Amount{Kobo: k, Set: true}
}

func (w world) pay(t *testing.T, acct uint, payee, a, cat string) (EntryView, error) {
	return RecordPayment(w.steward, PaymentIn{Payee: payee, Amount: amt(a), AccountID: acct, CategoryID: w.exp[cat]})
}

func (w world) income(t *testing.T, acct uint, src, a string) EntryView {
	v, err := RecordIncome(w.steward, IncomeIn{Source: src, Amount: amt(a), AccountID: acct, CategoryID: w.inc["Donations"]})
	require.NoError(t, err)
	return v
}

func bal(_ *testing.T, w world, id uint) int64 {
	return balanceOf(w.db, id)
}

// ---------------------------------------------------------------- money

func TestParseKobo(t *testing.T) {
	good := map[string]Kobo{
		"15000": 1500000, "15,000": 1500000, "15,000.50": 1500050, "15000.5": 1500050, "₦15,000.50": 1500050,
		"0.01": 1, "1": 100, " 250 ": 25000, "10000000000": 1_000_000_000_000,
	}
	for in, want := range good {
		got, err := ParseKobo(in)
		require.NoError(t, err, in)
		require.Equal(t, want, got, in)
	}
	for _, bad := range []string{"", " ", "0", "0.00", "-5", "-0.50", "15.505", "15.", "abc", "15k", "1e5", "1.2.3", "10,000 00", "10000000000.01", "99999999999999", ".", "₦"} {
		_, err := ParseKobo(bad)
		if bad == "15." { // "15." reads as 15 naira; allowed
			require.NoError(t, err)
			continue
		}
		require.Error(t, err, bad)
	}
}

func TestKoboFormat(t *testing.T) {
	require.Equal(t, "₦15,000", Kobo(1500000).Format())
	require.Equal(t, "₦15,000.50", Kobo(1500050).Format())
	require.Equal(t, "₦0.05", Kobo(5).Format())
	require.Equal(t, "₦1,234,567.89", Kobo(123456789).Format())
	require.Equal(t, "₦100", Kobo(10000).Format())
	require.Equal(t, "15000.50", Kobo(1500050).Plain())
}

func TestAmountJSON(t *testing.T) {
	var v struct {
		A Amount `json:"a"`
	}
	for in, want := range map[string]Kobo{`{"a":"15,000.50"}`: 1500050, `{"a":15000.5}`: 1500050, `{"a":2500}`: 250000} {
		v.A = Amount{}
		require.NoError(t, json.Unmarshal([]byte(in), &v))
		k, err := v.A.Check()
		require.NoError(t, err)
		require.Equal(t, want, k)
	}
	for _, in := range []string{`{"a":"abc"}`, `{"a":-5}`, `{"a":0}`, `{"a":1e3}`, `{"a":null}`, `{}`} {
		v.A = Amount{}
		require.NoError(t, json.Unmarshal([]byte(in), &v), in)
		_, err := v.A.Check()
		require.Error(t, err, in)
	}
}

// ---------------------------------------------------------------- ledger arithmetic

func TestLedgerBalancesAreSums(t *testing.T) {
	w := newWorld(t)
	require.EqualValues(t, 10000000, bal(t, w, w.cash.ID))
	w.income(t, w.cash.ID, "Mrs Ade", "5,000.50")
	_, err := w.pay(t, w.cash.ID, "Musa Fuel", "2000", "Transport")
	require.NoError(t, err)
	require.EqualValues(t, 10000000+500050-200000, bal(t, w, w.cash.ID))
	accts, _ := ListAccounts(w.steward, false)
	require.Equal(t, "₦103,000.50", accts[0].Balance)
}

func TestNegativeBalanceIsBlocked(t *testing.T) {
	w := newWorld(t)
	_, err := w.pay(t, w.cash.ID, "Big Vendor", "100000.01", "Equipment running costs")
	require.Error(t, err)
	require.Contains(t, err.Error(), "below zero")
	require.EqualValues(t, 10000000, bal(t, w, w.cash.ID))
	_, err = w.pay(t, w.cash.ID, "Exact Vendor", "100000", "Equipment running costs")
	require.NoError(t, err, "spending exactly everything is allowed")
	_, err = w.pay(t, w.bank.ID, "Nobody", "1", "Other")
	require.Error(t, err, "an empty account cannot pay")
	var n int64
	w.db.Model(&model.LedgerEntry{}).Where("kind = ?", "expense").Count(&n)
	require.EqualValues(t, 1, n)
}

func TestLedgerHasNoUpdatePathAndDatabaseKeepsReversalsUnique(t *testing.T) {
	w := newWorld(t)
	e, _ := w.pay(t, w.cash.ID, "Musa", "1000", "Transport")
	_, err := Reverse(w.steward, e.ID, "wrong payee")
	require.NoError(t, err)
	// Even a direct second reversal row is refused by the unique index on reverses_id.
	id := e.ID
	err = w.db.Create(&model.LedgerEntry{AccountID: w.cash.ID, Direction: "in", AmountKobo: 1, Kind: "reversal", ReversesID: &id, Month: "2026-01", OccurredOn: "2026-01-01"}).Error
	require.Error(t, err)
}

func TestReversalRules(t *testing.T) {
	w := newWorld(t)
	e, err := w.pay(t, w.cash.ID, "Musa", "1000", "Transport")
	require.NoError(t, err)
	before := bal(t, w, w.cash.ID)

	_, err = Reverse(w.steward, e.ID, "")
	require.Error(t, err, "reason required")
	_, err = Reverse(w.steward, e.ID, "ab")
	require.Error(t, err, "too short")
	_, err = Reverse(w.steward, e.ID, strings.Repeat("x", 201))
	require.Error(t, err, "too long")
	_, err = Reverse(w.steward, 9999, "no such entry")
	require.Error(t, err)

	rev, err := Reverse(w.steward, e.ID, "paid the wrong person")
	require.NoError(t, err)
	require.Len(t, rev, 1)
	require.Equal(t, model.LineReversal, rev[0].Kind)
	require.Equal(t, model.DirIn, rev[0].Direction)
	require.Equal(t, e.ID, *rev[0].ReversesID)
	require.Equal(t, before+100000, bal(t, w, w.cash.ID), "the reversal restores the balance")

	_, err = Reverse(w.steward, e.ID, "again")
	require.Error(t, err, "only once")
	require.Contains(t, err.Error(), "already been reversed")
	_, err = Reverse(w.steward, rev[0].ID, "undo the undo")
	require.Error(t, err, "a reversal cannot be reversed")
	require.Contains(t, err.Error(), "cannot be reversed")

	// The original shows as reversed in the ledger.
	page, _ := ListLedger(w.steward, LedgerFilter{Kind: "expense"})
	require.True(t, page.Items[0].Reversed)
	require.False(t, page.Items[0].ReceiptMissing, "a reversed payment is not chased for a receipt")
}

func TestReversingIncomeCannotTakeAccountBelowZero(t *testing.T) {
	w := newWorld(t)
	in := w.income(t, w.bank.ID, "Donor", "5000")
	_, err := w.pay(t, w.bank.ID, "Spend", "4000", "Other")
	require.NoError(t, err)
	_, err = Reverse(w.steward, in.ID, "entered twice")
	require.Error(t, err)
	require.Contains(t, err.Error(), "below zero")
}

func TestClosedMonthRefusesAndReversalGoesIntoOpenMonth(t *testing.T) {
	w := newWorld(t)
	now = func() time.Time { return time.Date(2026, 9, 15, 10, 0, 0, 0, wat) }
	e, err := RecordPayment(w.steward, PaymentIn{Payee: "Sept Vendor", Amount: amt("500"), AccountID: w.cash.ID, CategoryID: w.exp["Transport"], Date: "2026-09-10"})
	require.NoError(t, err)

	_, err = CloseMonth(w.steward, "2026-09", "")
	require.Error(t, err, "September has not ended")
	now = func() time.Time { return time.Date(2026, 10, 2, 10, 0, 0, 0, wat) }
	mv, err := CloseMonth(w.steward, "2026-09", "all checked")
	require.NoError(t, err)
	require.Equal(t, 1, mv.ReceiptsMissing)
	_, err = CloseMonth(w.steward, "2026-09", "")
	require.Error(t, err, "already closed")

	_, err = RecordPayment(w.steward, PaymentIn{Payee: "Late", Amount: amt("500"), AccountID: w.cash.ID, CategoryID: w.exp["Transport"], Date: "2026-09-20"})
	require.Error(t, err)
	require.Contains(t, err.Error(), "closed")
	_, err = RecordIncome(w.steward, IncomeIn{Source: "Late donor", Amount: amt("500"), AccountID: w.cash.ID, CategoryID: w.inc["Donations"], Date: "2026-09-30"})
	require.Error(t, err)
	_, err = Transfer(w.steward, TransferIn{FromAccountID: w.cash.ID, ToAccountID: w.bank.ID, Amount: amt("5"), Date: "2026-09-01"})
	require.Error(t, err)

	// The only way to correct September is a reversal dated into the open month (October).
	rev, err := Reverse(w.steward, e.ID, "wrong amount in September")
	require.NoError(t, err)
	require.Equal(t, "2026-10", rev[0].Month)
	require.Equal(t, "2026-10-02", rev[0].OccurredOn)
	// September's own figures do not change.
	st, _ := MonthlyStatement(w.steward, "2026-09")
	require.Equal(t, "closed", st.Status)
	require.EqualValues(t, 50000, st.ExpensesKobo)
	oct, _ := MonthlyStatement(w.steward, "2026-10")
	require.EqualValues(t, -50000, oct.ExpensesKobo, "the correction shows in October")
}

func TestFutureDatesAndBadDatesRefused(t *testing.T) {
	w := newWorld(t)
	_, err := RecordPayment(w.steward, PaymentIn{Payee: "Future", Amount: amt("5"), AccountID: w.cash.ID, CategoryID: w.exp["Other"], Date: time.Now().In(wat).AddDate(0, 0, 3).Format("2006-01-02")})
	require.Error(t, err)
	_, err = RecordPayment(w.steward, PaymentIn{Payee: "Bad", Amount: amt("5"), AccountID: w.cash.ID, CategoryID: w.exp["Other"], Date: "31/10/2026"})
	require.Error(t, err)
}

func TestTransferIsAtomicAndLinked(t *testing.T) {
	w := newWorld(t)
	res, err := Transfer(w.steward, TransferIn{FromAccountID: w.cash.ID, ToAccountID: w.bank.ID, Amount: amt("40000")})
	require.NoError(t, err)
	require.Equal(t, res.Out.GroupID, res.In.GroupID)
	require.EqualValues(t, 6000000, bal(t, w, w.cash.ID))
	require.EqualValues(t, 4000000, bal(t, w, w.bank.ID))

	// Too much: nothing is written on either side.
	_, err = Transfer(w.steward, TransferIn{FromAccountID: w.cash.ID, ToAccountID: w.bank.ID, Amount: amt("60000.01")})
	require.Error(t, err)
	require.EqualValues(t, 6000000, bal(t, w, w.cash.ID))
	require.EqualValues(t, 4000000, bal(t, w, w.bank.ID))
	// Unknown destination: nothing written.
	_, err = Transfer(w.steward, TransferIn{FromAccountID: w.cash.ID, ToAccountID: 999, Amount: amt("5")})
	require.Error(t, err)
	_, err = Transfer(w.steward, TransferIn{FromAccountID: w.cash.ID, ToAccountID: w.cash.ID, Amount: amt("5")})
	require.Error(t, err)
	var n int64
	w.db.Model(&model.LedgerEntry{}).Where("kind IN ?", []string{"transfer_in", "transfer_out"}).Count(&n)
	require.EqualValues(t, 2, n)

	// Reversing one half reverses both.
	rev, err := Reverse(w.steward, res.In.ID, "moved by mistake")
	require.NoError(t, err)
	require.Len(t, rev, 2)
	require.EqualValues(t, 10000000, bal(t, w, w.cash.ID))
	require.EqualValues(t, 0, bal(t, w, w.bank.ID))
}

func TestAccountsAreNeverDeleted(t *testing.T) {
	w := newWorld(t)
	f := false
	_, err := UpdateAccount(w.steward, w.cash.ID, UpdateAccountIn{Active: &f})
	require.Error(t, err, "cannot switch off an account that holds money")
	_, err = UpdateAccount(w.steward, w.bank.ID, UpdateAccountIn{Active: &f})
	require.NoError(t, err)
}

func TestSwitchedOffAccountRefusesNewLines(t *testing.T) {
	w := newWorld(t)
	f := false
	_, err := UpdateAccount(w.steward, w.bank.ID, UpdateAccountIn{Active: &f})
	require.NoError(t, err)
	_, err = RecordIncome(w.steward, IncomeIn{Source: "Donor", Amount: amt("5"), AccountID: w.bank.ID, CategoryID: w.inc["Donations"]})
	require.Error(t, err)
	n := "Renamed Bank"
	v, err := UpdateAccount(w.steward, w.bank.ID, UpdateAccountIn{Name: &n})
	require.NoError(t, err)
	require.Equal(t, "Renamed Bank", v.Name)
}

// ---------------------------------------------------------------- receipt numbers and photos

func TestReceiptNumbersAreSequentialAndUnique(t *testing.T) {
	w := newWorld(t)
	seen := map[string]bool{}
	for i := 1; i <= 12; i++ {
		v := w.income(t, w.cash.ID, "Giver", "10")
		require.Equal(t, strings.ToUpper(v.ReceiptNumber), v.ReceiptNumber)
		want := "KSF-" + time.Now().In(wat).Format("2006") + "-" + pad4(i)
		require.Equal(t, want, v.ReceiptNumber)
		require.False(t, seen[v.ReceiptNumber])
		seen[v.ReceiptNumber] = true
	}
	// A refused income does not burn a number.
	_, err := RecordIncome(w.steward, IncomeIn{Source: "x", Amount: amt("0"), AccountID: w.cash.ID, CategoryID: w.inc["Donations"]})
	require.Error(t, err)
	_, err = RecordIncome(w.steward, IncomeIn{Source: "Giver", Amount: amt("10"), AccountID: 999, CategoryID: w.inc["Donations"]})
	require.Error(t, err)
	v := w.income(t, w.cash.ID, "Giver", "10")
	require.True(t, strings.HasSuffix(v.ReceiptNumber, "-0013"), v.ReceiptNumber)
}

func pad4(i int) string {
	s := "000" + itoa(i)
	return s[len(s)-4:]
}

func itoa(i int) string { return strconv.Itoa(i) }

func TestReceiptNumbersUniqueUnderConcurrency(t *testing.T) {
	w := newWorld(t)
	var wg sync.WaitGroup
	var mu sync.Mutex
	nums := map[string]bool{}
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			v, err := RecordIncome(w.steward, IncomeIn{Source: "Giver", Amount: amt("10"), AccountID: w.cash.ID, CategoryID: w.inc["Donations"]})
			if err == nil {
				mu.Lock()
				nums[v.ReceiptNumber] = true
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	require.Len(t, nums, 8)
}

func png(n int) string {
	b := append([]byte("\x89PNG\r\n\x1a\n"), make([]byte, n)...)
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(b)
}

func fakeUploader(t *testing.T) *[]string {
	var urls []string
	old := PhotoUploader
	PhotoUploader = func(data []byte, ct string) (string, error) {
		u := "https://fake.s3/finance_receipts/" + itoa(len(urls)+1) + ".png"
		urls = append(urls, u)
		return u, nil
	}
	t.Cleanup(func() { PhotoUploader = old })
	return &urls
}

func TestPaymentReceiptChaseAndPhotoValidation(t *testing.T) {
	w := newWorld(t)
	urls := fakeUploader(t)

	small, err := w.pay(t, w.cash.ID, "Musa", "1000", "Transport")
	require.NoError(t, err)
	require.True(t, small.ReceiptMissing)
	require.Equal(t, time.Now().In(wat).AddDate(0, 0, 7).Format("2006-01-02"), small.ReceiptDueOn)
	large, err := w.pay(t, w.cash.ID, "Vendor", "20000", "Equipment running costs")
	require.NoError(t, err)
	require.Equal(t, time.Now().In(wat).AddDate(0, 0, 3).Format("2006-01-02"), large.ReceiptDueOn, "N20,000 and above is large")

	d, _ := GetDashboard(w.steward)
	require.Equal(t, 2, d.ReceiptsMissing)

	// Bad photos.
	_, err = AttachReceipt(w.steward, small.ID, "")
	require.Error(t, err)
	_, err = AttachReceipt(w.steward, small.ID, "not a data url")
	require.Error(t, err)
	gif := "data:image/gif;base64," + base64.StdEncoding.EncodeToString([]byte("GIF89a......"))
	_, err = AttachReceipt(w.steward, small.ID, gif)
	require.Error(t, err)
	_, err = AttachReceipt(w.steward, small.ID, png(MaxReceiptPhotoBytes+1))
	require.Error(t, err)
	require.Contains(t, err.Error(), "8 MB")
	require.Empty(t, *urls, "nothing was uploaded for refused photos")

	// Good photo.
	v, err := AttachReceipt(w.steward, small.ID, png(100))
	require.NoError(t, err)
	require.True(t, v.HasReceipt)
	require.False(t, v.ReceiptMissing)
	require.Len(t, *urls, 1)
	d, _ = GetDashboard(w.steward)
	require.Equal(t, 1, d.ReceiptsMissing)

	// Replace: new photo is current, the old address stays in the audit trail.
	v, err = AttachReceipt(w.steward, small.ID, png(200))
	require.NoError(t, err)
	require.Equal(t, (*urls)[1], v.ReceiptURL)
	var a model.Audit
	require.NoError(t, w.db.Where("action = ?", "receipt_replaced").First(&a).Error)
	require.Contains(t, a.Details, (*urls)[0])
	var cnt int64
	w.db.Model(&model.Receipt{}).Where("ledger_id = ?", small.ID).Count(&cnt)
	require.EqualValues(t, 2, cnt, "the old receipt row is kept")

	// Photo at payment time.
	p, err := RecordPayment(w.steward, PaymentIn{Payee: "With photo", Amount: amt("50"), AccountID: w.cash.ID, CategoryID: w.exp["Other"], Receipt: png(50)})
	require.NoError(t, err)
	require.True(t, p.HasReceipt)

	// Not a payment / reversed payment.
	in := w.income(t, w.cash.ID, "Donor", "10")
	_, err = AttachReceipt(w.steward, in.ID, png(10))
	require.Error(t, err)
	_, err = Reverse(w.steward, large.ID, "duplicate")
	require.NoError(t, err)
	_, err = AttachReceipt(w.steward, large.ID, png(10))
	require.Error(t, err)
	miss, _ := MissingReceipts(w.steward)
	require.Len(t, miss, 0)
}

func TestFakeUploaderFailureIsPlain(t *testing.T) {
	w := newWorld(t)
	old := PhotoUploader
	PhotoUploader = func([]byte, string) (string, error) { return "", jsonErr{} }
	defer func() { PhotoUploader = old }()
	_, err := RecordPayment(w.steward, PaymentIn{Payee: "Pay Ee", Amount: amt("5"), AccountID: w.cash.ID, CategoryID: w.exp["Other"], Receipt: png(10)})
	require.Error(t, err)
	require.Contains(t, err.Error(), "could not be saved")
	var n int64
	w.db.Model(&model.LedgerEntry{}).Where("kind = 'expense'").Count(&n)
	require.EqualValues(t, 0, n)
}

type jsonErr struct{}

func (jsonErr) Error() string { return "boom" }

// ---------------------------------------------------------------- restricted money

func TestRestrictedMoneyWarnsButAllows(t *testing.T) {
	w := newWorld(t)
	_, err := RecordIncome(w.steward, IncomeIn{Source: "Welfare giver", Amount: amt("30000"), AccountID: w.bank.ID, CategoryID: w.inc["Donations"], RestrictedCategoryID: w.exp["Welfare"]})
	require.NoError(t, err)
	// Bank holds only the restricted N30,000. Paying transport from it dips into welfare money.
	v, err := w.pay(t, w.bank.ID, "Transport guy", "5000", "Transport")
	require.NoError(t, err, "allowed")
	require.Len(t, v.Warnings, 1)
	require.Contains(t, v.Warnings[0], "Welfare")
	// Paying welfare from it is fine.
	v, err = w.pay(t, w.bank.ID, "Widow", "5000", "Welfare")
	require.NoError(t, err)
	require.Empty(t, v.Warnings)
	// Unrestricted money present: no warning.
	w.income(t, w.bank.ID, "Plain donor", "50000")
	v, err = w.pay(t, w.bank.ID, "Transport guy", "5000", "Transport")
	require.NoError(t, err)
	require.Empty(t, v.Warnings)
	// Bad tags refused.
	_, err = RecordIncome(w.steward, IncomeIn{Source: "x", Amount: amt("5"), AccountID: w.bank.ID, CategoryID: w.inc["Donations"], RestrictedCategoryID: w.inc["Donations"]})
	require.Error(t, err)
}

// ---------------------------------------------------------------- budgets, allocations

func TestBudgetMath(t *testing.T) {
	w := newWorld(t)
	month := time.Now().In(wat).Format("2006-01")
	b, err := CreateBudget(w.steward, BudgetIn{Scope: "category", Period: month, Amount: amt("10000"), CategoryID: w.exp["Transport"]})
	require.NoError(t, err)
	require.EqualValues(t, 0, b.SpentKobo)
	require.EqualValues(t, 1000000, b.LeftKobo)
	require.EqualValues(t, 0, b.CommittedKobo)

	_, err = CreateBudget(w.steward, BudgetIn{Scope: "category", Period: month, Amount: amt("1"), CategoryID: w.exp["Transport"]})
	require.Error(t, err, "one budget per category and period")

	e1, _ := w.pay(t, w.cash.ID, "Alpha", "2500", "Transport")
	_, _ = w.pay(t, w.cash.ID, "Bravo", "4000.50", "Transport")
	_, _ = w.pay(t, w.cash.ID, "Charlie", "999", "Welfare") // another category does not count
	list, err := ListBudgets(w.steward, month)
	require.NoError(t, err)
	require.Len(t, list, 1)
	require.EqualValues(t, 650050, list[0].SpentKobo)
	require.EqualValues(t, 349950, list[0].LeftKobo)
	require.Equal(t, 65, list[0].Percent)

	// A reversal gives the money back to the budget.
	_, err = Reverse(w.steward, e1.ID, "wrong category")
	require.NoError(t, err)
	list, _ = ListBudgets(w.steward, month)
	require.EqualValues(t, 400050, list[0].SpentKobo)

	// Over budget: left goes negative, percent over 100.
	_, _ = w.pay(t, w.cash.ID, "Delta", "7000", "Transport")
	list, _ = ListBudgets(w.steward, month)
	require.Less(t, list[0].LeftKobo, int64(0))
	require.Greater(t, list[0].Percent, 100)

	// Yearly budget counts the whole year; changes need a reason and are recorded.
	yb, err := CreateBudget(w.steward, BudgetIn{Scope: "category", Period: month[:4], Amount: amt("100000"), CategoryID: w.exp["Transport"]})
	require.NoError(t, err)
	require.EqualValues(t, 1100050, yb.SpentKobo)
	_, err = ChangeBudget(w.steward, b.ID, amt("20000"), "")
	require.Error(t, err)
	nb, err := ChangeBudget(w.steward, b.ID, amt("20000"), "church released more")
	require.NoError(t, err)
	require.EqualValues(t, 2000000, nb.AmountKobo)
	ch, _ := BudgetChanges(w.steward, b.ID)
	require.Len(t, ch, 2)
	require.EqualValues(t, 1000000, ch[1].OldKobo)
	require.Equal(t, "church released more", ch[1].Reason)

	// Project budget.
	pr, err := CreateProject(w.steward, ProjectIn{Name: "Youth camp"})
	require.NoError(t, err)
	pb, err := CreateBudget(w.steward, BudgetIn{Scope: "project", Amount: amt("5000"), ProjectID: pr.ID})
	require.NoError(t, err)
	_, err = RecordPayment(w.steward, PaymentIn{Payee: "Caterer", Amount: amt("1250"), AccountID: w.cash.ID, CategoryID: w.exp["Events"], ProjectID: pr.ID})
	require.NoError(t, err)
	list, _ = ListBudgets(w.steward, "")
	for _, v := range list {
		if v.ID == pb.ID {
			require.EqualValues(t, 125000, v.SpentKobo)
			require.Equal(t, 25, v.Percent)
		}
	}
	// Bad input.
	_, err = CreateBudget(w.steward, BudgetIn{Scope: "category", Period: "2026-13", Amount: amt("5"), CategoryID: w.exp["Transport"]})
	require.Error(t, err)
	_, err = CreateBudget(w.steward, BudgetIn{Scope: "category", Period: month, Amount: amt("5"), CategoryID: w.inc["Donations"]})
	require.Error(t, err, "budgets are for expense categories")
}

func TestAllocations(t *testing.T) {
	w := newWorld(t)
	year := time.Now().In(wat).Format("2006")
	a, err := CreateAllocation(w.steward, AllocationIn{Period: year + "-Q1", Amount: amt("500000"), Note: "first quarter"})
	require.NoError(t, err)
	require.False(t, a.Received)
	b, err := CreateAllocation(w.steward, AllocationIn{Period: year, Amount: amt("200000"), Received: true, AccountID: w.bank.ID})
	require.NoError(t, err)
	require.True(t, b.Received)
	require.EqualValues(t, 20000000, bal(t, w, w.bank.ID))
	_, err = CreateAllocation(w.steward, AllocationIn{Period: "soon", Amount: amt("5")})
	require.Error(t, err)

	_, err = MarkAllocationReceived(w.steward, a.ID, w.bank.ID, "")
	require.NoError(t, err)
	_, err = MarkAllocationReceived(w.steward, a.ID, w.bank.ID, "")
	require.Error(t, err, "only once")
	require.EqualValues(t, 20000000+50000000, bal(t, w, w.bank.ID))

	_, _ = w.pay(t, w.bank.ID, "Spend", "70000", "Transport")
	s, err := AllocationsSummary(w.steward, year)
	require.NoError(t, err)
	require.EqualValues(t, 70000000, s.PromisedKobo)
	require.EqualValues(t, 70000000, s.ReceivedKobo)
	require.EqualValues(t, 7000000, s.UsedKobo)
	require.Equal(t, 10, s.UsedPercent)
	require.Len(t, s.Allocations, 2)
}

func TestReports(t *testing.T) {
	w := newWorld(t)
	w.income(t, w.cash.ID, "Giver", "5000")
	_, _ = w.pay(t, w.cash.ID, "Musa", "1000", "Transport")
	m := currentMonth()
	st, err := MonthlyStatement(w.steward, m)
	require.NoError(t, err)
	require.EqualValues(t, 500000, st.IncomeKobo)
	require.EqualValues(t, 100000, st.ExpensesKobo)
	require.Equal(t, "Transport", st.Expenses[0].Name)
	require.EqualValues(t, 10000000+500000-100000, st.ClosingKobo)
	_, err = MonthlyStatement(w.steward, "2026-1")
	require.Error(t, err)

	d := today()
	bc, err := SpendByCategory(w.steward, d, d)
	require.NoError(t, err)
	require.EqualValues(t, 100000, bc.ExpensesKobo)
	_, err = SpendByCategory(w.steward, d, "")
	require.Error(t, err)

	rows, err := AuditPack(w.steward, d, d)
	require.NoError(t, err)
	require.GreaterOrEqual(t, len(rows), 3)
	csvb, err := AuditPackCSV(w.steward, d, d)
	require.NoError(t, err)
	require.Contains(t, string(csvb), "amount_naira")
	require.Contains(t, string(csvb), "1000.00")

	// A payee that looks like a formula is neutralised in the spreadsheet.
	_, err = w.pay(t, w.cash.ID, "=HYPERLINK(\"x\")", "5", "Other")
	require.NoError(t, err)
	csvb, _ = AuditPackCSV(w.steward, d, d)
	require.Contains(t, string(csvb), "'=HYPERLINK")

	dash, err := GetDashboard(w.steward)
	require.NoError(t, err)
	require.EqualValues(t, 10000000+500000-100000-500, dash.TotalKobo)
	require.EqualValues(t, 500000, dash.MonthInKobo)

	page, err := ListLedger(w.steward, LedgerFilter{Q: "mus", Limit: 5})
	require.NoError(t, err)
	require.Equal(t, int64(1), page.Total)
	page, _ = ListLedger(w.steward, LedgerFilter{AccountID: w.cash.ID, Month: m, Kind: "income"})
	require.Equal(t, int64(1), page.Total)
}

func TestSettingsAndAudit(t *testing.T) {
	w := newWorld(t)
	s, err := SaveSettings(w.steward, map[string]int64{"receipt_days_small": 10})
	require.NoError(t, err)
	require.EqualValues(t, 10, s["receipt_days_small"])
	require.EqualValues(t, 3, s["receipt_days_large"])
	_, err = SaveSettings(w.steward, map[string]int64{"receipt_days_small": 0})
	require.Error(t, err)
	_, err = SaveSettings(w.steward, map[string]int64{"large_payment_notice_kobo": 5})
	require.Error(t, err, "no such setting: nothing notifies anyone about money")
	p, err := w.pay(t, w.cash.ID, "Musa", "10", "Other")
	require.NoError(t, err)
	require.Equal(t, time.Now().In(wat).AddDate(0, 0, 10).Format("2006-01-02"), p.ReceiptDueOn)

	pg, err := ListAudit(w.steward, 1, 100)
	require.NoError(t, err)
	require.NotEmpty(t, pg.Items)
	require.Equal(t, w.steward.ID, pg.Items[0].UserID)
	require.Contains(t, pg.Items[0].UserName, "steward")
}

func TestOperationCheck(t *testing.T) {
	w := newWorld(t)
	_, err := RecordPayment(w.steward, PaymentIn{Payee: "P", Amount: amt("5"), AccountID: w.cash.ID, CategoryID: w.exp["Other"], OperationID: 77})
	require.Error(t, err)
	_, err = CreateProject(w.steward, ProjectIn{Name: "Op project", OperationID: 77})
	require.Error(t, err)
}

// ---------------------------------------------------------------- who may use it

func TestOnlyFinanceHoldersCanUseAnything(t *testing.T) {
	w := newWorld(t)
	admin := finUser(t, w.db, "admin", userModel.ROLE_ADMIN)
	gideon := finUser(t, w.db, "gideon", userModel.ROLE_GIDEON)
	guardian := finUser(t, w.db, "guardian", userModel.ROLE_INVENTORY)
	secretary := finUser(t, w.db, "secretary", userModel.ROLE_SECRETARIAT)
	me := finUser(t, w.db, "me", userModel.ROLE_MONITORING)
	officer := finUser(t, w.db, "officer", userModel.ROLE_ACCESS_CONTROL)
	nobody := finUser(t, w.db, "nobody")
	adminFinance := finUser(t, w.db, "both", userModel.ROLE_ADMIN, userModel.ROLE_FINANCE) // an Admin who is also a holder is a holder
	second := finUser(t, w.db, "steward2", userModel.ROLE_FINANCE)

	entry, _ := w.pay(t, w.cash.ID, "Musa", "10", "Other")
	before := countFin(w.db)

	for _, u := range []userModel.Users{admin, gideon, guardian, secretary, me, officer, nobody} {
		calls := map[string]func() error{
			"me":          func() error { _, e := WhoAmI(u); return e },
			"dashboard":   func() error { _, e := GetDashboard(u); return e },
			"audit":       func() error { _, e := ListAudit(u, 1, 10); return e },
			"settings":    func() error { _, e := GetSettings(u); return e },
			"savesetting": func() error { _, e := SaveSettings(u, map[string]int64{"receipt_days_small": 5}); return e },
			"accounts":    func() error { _, e := ListAccounts(u, true); return e },
			"newaccount":  func() error { _, e := CreateAccount(u, CreateAccountIn{Name: "Mine", Type: "cash"}); return e },
			"upaccount":   func() error { _, e := UpdateAccount(u, w.cash.ID, UpdateAccountIn{}); return e },
			"categories":  func() error { _, e := ListCategories(u, "", true); return e },
			"newcat":      func() error { _, e := CreateCategory(u, CategoryIn{Name: "Mine", Kind: "expense"}); return e },
			"upcat":       func() error { _, e := UpdateCategory(u, 1, "x", nil); return e },
			"projects":    func() error { _, e := ListProjects(u, true); return e },
			"newproject":  func() error { _, e := CreateProject(u, ProjectIn{Name: "Mine"}); return e },
			"upproject":   func() error { _, e := UpdateProject(u, 1, ProjectIn{}); return e },
			"income": func() error {
				_, e := RecordIncome(u, IncomeIn{Source: "x", Amount: amt("5"), AccountID: w.cash.ID, CategoryID: w.inc["Donations"]})
				return e
			},
			"payment": func() error {
				_, e := RecordPayment(u, PaymentIn{Payee: "x", Amount: amt("5"), AccountID: w.cash.ID, CategoryID: w.exp["Other"]})
				return e
			},
			"receipt": func() error { _, e := AttachReceipt(u, entry.ID, png(5)); return e },
			"missing": func() error { _, e := MissingReceipts(u); return e },
			"transfer": func() error {
				_, e := Transfer(u, TransferIn{FromAccountID: w.cash.ID, ToAccountID: w.bank.ID, Amount: amt("5")})
				return e
			},
			"reverse":     func() error { _, e := Reverse(u, entry.ID, "no good reason"); return e },
			"ledger":      func() error { _, e := ListLedger(u, LedgerFilter{}); return e },
			"statement":   func() error { _, e := MonthlyStatement(u, currentMonth()); return e },
			"bycategory":  func() error { _, e := SpendByCategory(u, today(), today()); return e },
			"auditpack":   func() error { _, e := AuditPack(u, today(), today()); return e },
			"auditcsv":    func() error { _, e := AuditPackCSV(u, today(), today()); return e },
			"months":      func() error { _, e := ListMonths(u); return e },
			"closemonth":  func() error { _, e := CloseMonth(u, "2020-01", ""); return e },
			"budgets":     func() error { _, e := ListBudgets(u, ""); return e },
			"newbudget":   func() error { _, e := CreateBudget(u, BudgetIn{Scope: "project", Amount: amt("5")}); return e },
			"chgbudget":   func() error { _, e := ChangeBudget(u, 1, amt("5"), "because"); return e },
			"budgetlog":   func() error { _, e := BudgetChanges(u, 1); return e },
			"allocations": func() error { _, e := ListAllocations(u); return e },
			"newalloc":    func() error { _, e := CreateAllocation(u, AllocationIn{Period: "2026", Amount: amt("5")}); return e },
			"allocrecv":   func() error { _, e := MarkAllocationReceived(u, 1, w.cash.ID, ""); return e },
			"allocsum":    func() error { _, e := AllocationsSummary(u, ""); return e },
		}
		for name, call := range calls {
			err := call()
			require.ErrorIs(t, err, ErrNotFinance, "%s should be refused for %s", name, u.UserName)
			require.Equal(t, "Only the Finance role can see this.", err.Error())
		}
	}
	require.Equal(t, before, countFin(w.db), "nothing was written by the refused calls")

	// Both holders (and an Admin who also holds the role) can use it, and every line records which one did it.
	_, err := WhoAmI(adminFinance)
	require.NoError(t, err)
	v2, err := RecordPayment(second, PaymentIn{Payee: "By second", Amount: amt("5"), AccountID: w.cash.ID, CategoryID: w.exp["Other"]})
	require.NoError(t, err)
	require.Equal(t, second.ID, v2.CreatedByID)
	require.Contains(t, v2.CreatedByName, "steward2")
}

func countFin(db *gorm.DB) int64 {
	var total, n int64
	for _, tbl := range []string{"fin_ledger", "fin_accounts", "fin_categories", "fin_projects", "fin_budgets", "fin_allocations", "fin_months", "fin_settings", "fin_audit", "fin_receipts", "fin_receipt_numbers"} {
		db.Table(tbl).Count(&n)
		total += n
	}
	return total
}

func TestNothingAboutMoneyReachesTheSharedAuditLog(t *testing.T) {
	w := newWorld(t)
	w.income(t, w.cash.ID, "Secret Donor Name", "123456")
	_, _ = w.pay(t, w.cash.ID, "Secret Payee", "777", "Transport")
	var n int64
	w.db.Model(&userModel.Audit{}).Count(&n)
	require.EqualValues(t, 0, n, "the shared audit log (readable by the Admin) must stay empty")
	w.db.Model(&model.Audit{}).Count(&n)
	require.GreaterOrEqual(t, n, int64(3))
}

func TestDefaultCategoriesSeeded(t *testing.T) {
	finDB(t)
	cats, err := ListCategories(userModel.Users{Roles: []userModel.UserRoles{{Role: &userModel.Roles{Name: userModel.ROLE_FINANCE}}}}, "", false)
	require.NoError(t, err)
	names := map[string]bool{}
	for _, c := range cats {
		names[c.Name] = true
	}
	for _, n := range []string{"Transport", "Welfare", "Equipment running costs", "Communication", "Training", "Events", "Administration", "Other", "Church allocation", "Contributions", "Donations", "Other income"} {
		require.True(t, names[n], n)
	}
}
