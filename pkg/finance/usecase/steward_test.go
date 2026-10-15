package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/finance/model"
	notifModel "github.com/ksf-service/pkg/notifications/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

// clock fixes "now" to a Nigerian date and time.
func clock(y int, m time.Month, d, h, min int) time.Time {
	t := time.Date(y, m, d, h, min, 0, 0, wat)
	now = func() time.Time { return t }
	return t
}

// newWorldAt is newWorld with the clock fixed BEFORE the accounts are made, so every date in a test is known.
func newWorldAt(t *testing.T, at time.Time) world {
	db := finDB(t)
	now = func() time.Time { return at }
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
	require.NoError(t, db.AutoMigrate(&notifModel.Notification{}))
	var err error
	w.cash, err = CreateAccount(w.steward, CreateAccountIn{Name: "Cash on hand", Type: "cash", OpeningBalance: amt("100000"), OpeningDate: at.In(wat).Format("2006-01-02")})
	require.NoError(t, err)
	w.bank, err = CreateAccount(w.steward, CreateAccountIn{Name: "Bank", Type: "bank"})
	require.NoError(t, err)
	t.Cleanup(func() { now = time.Now })
	return w
}

var oct13 = time.Date(2026, 10, 13, 10, 0, 0, 0, wat)

func (w world) notes(userID uint) []notifModel.Notification {
	var list []notifModel.Notification
	w.db.Where("user_id = ?", userID).Order("id").Find(&list)
	return list
}

func (w world) give(t *testing.T, person uint, a, due string, inPerson bool) AdvanceView {
	v, err := GiveAdvance(w.steward, AdvanceIn{PersonID: person, Amount: amt(a), AccountID: w.cash.ID, Purpose: "Fuel for the outreach", CategoryID: w.exp["Transport"],
		DueOn: due, CollectedInPerson: inPerson})
	require.NoError(t, err)
	return v
}

func line(desc, a string) RetireLineIn { return RetireLineIn{Description: desc, Amount: amt(a)} }

func fakePhotos(t *testing.T) {
	old := PhotoUploader
	PhotoUploader = func(data []byte, ct string) (string, error) {
		return "https://files.test/finance_receipts/x" + ct[6:], nil
	}
	t.Cleanup(func() { PhotoUploader = old })
}

func noMoneyInText(t *testing.T, list []notifModel.Notification) {
	for _, n := range list {
		for _, s := range []string{n.Title, n.Body} {
			require.NotContains(t, s, "₦", n.Title)
			require.NotContains(t, strings.ToLower(s), "naira")
			require.NotContains(t, strings.ToLower(s), "kobo")
		}
	}
}

// ---------------------------------------------------------------- advances

// stewardRetire is how every report is recorded now: the Steward writes it for the person (owner decision 2026-10-15).
func stewardRetire(w world, id uint, in RetireIn) (AdvanceView, error) {
	return RetireForPerson(w.steward, id, in)
}

func TestAdvanceHappyPath(t *testing.T) {
	fakePhotos(t)
	w := newWorldAt(t, oct13)
	kemi := finUser(t, w.db, "kemi")
	// even when the old "collected in person" flag is false, the advance is open at once: it is always handed over in person
	adv := w.give(t, kemi.ID, "20000", "2026-10-20", false)
	require.Equal(t, model.AdvOpen, adv.Status)
	require.Equal(t, "in_person", adv.ConfirmMethod)
	require.NotNil(t, adv.ConfirmedAt)
	require.True(t, adv.CollectedInPerson)
	require.EqualValues(t, 8000000, bal(t, w, w.cash.ID), "the cash left the account")
	var ln model.LedgerEntry
	require.NoError(t, w.db.First(&ln, adv.LedgerID).Error)
	require.Equal(t, model.LineAdvance, ln.Kind)
	require.Equal(t, model.DirOut, ln.Direction)

	// nobody is notified: not the person, not the Steward
	require.Empty(t, w.notes(kemi.ID))
	require.Empty(t, w.notes(w.steward.ID))

	// the report: fuel with a receipt photo, parking without, and 5,000 handed back, recorded by the Steward
	l1 := RetireLineIn{Description: "Fuel", Amount: amt("12000"), Receipt: png(100)}
	view, err := stewardRetire(w, adv.ID, RetireIn{Lines: []RetireLineIn{l1, line("Parking", "3000")}, ReturnedAmount: amt("5000"), Note: "all done"})
	require.NoError(t, err)
	require.Equal(t, model.AdvRetirementPending, view.Status)
	require.Len(t, view.Retirements, 1)
	require.True(t, view.Retirements[0].AddsUp)
	require.True(t, view.Retirements[0].OnBehalf)
	_, err = stewardRetire(w, adv.ID, RetireIn{Lines: []RetireLineIn{line("Again", "1000")}})
	require.Error(t, err, "a second report cannot be made")
	require.Empty(t, w.notes(w.steward.ID), "no notice to the holders either: the Steward is the one recording it")

	// the Steward accepts: the books settle
	done, err := AcceptRetirement(w.steward, adv.ID, AcceptIn{})
	require.NoError(t, err)
	require.Equal(t, model.AdvRetired, done.Status)
	require.EqualValues(t, 8500000, bal(t, w, w.cash.ID), "100,000 - 15,000 really spent")
	var expense int64
	w.db.Model(&model.LedgerEntry{}).Select("COALESCE(SUM(amount_kobo),0)").Where("kind = ?", model.LineExpense).Scan(&expense)
	require.EqualValues(t, 1500000, expense)
	st, err := MonthlyStatement(w.steward, "2026-10")
	require.NoError(t, err)
	require.EqualValues(t, 1500000, st.ExpensesKobo, "only the real spending counts as spending")
	require.EqualValues(t, 0, st.IncomeKobo, "settling an advance is not income")
	var receipts int64
	w.db.Model(&model.Receipt{}).Count(&receipts)
	require.EqualValues(t, 1, receipts, "the fuel receipt photo moved onto the expense line")
	missing, _ := MissingReceipts(w.steward)
	require.Len(t, missing, 1, "the parking line has no photo and is chased")
	require.Equal(t, "Parking", missing[0].Counterparty)
	// the person is never notified about any of it
	require.Empty(t, w.notes(kemi.ID))
	// it cannot be accepted twice
	_, err = AcceptRetirement(w.steward, adv.ID, AcceptIn{})
	require.Error(t, err)
}

func TestAdvanceIsAlwaysOpenAtOnceAndOldFlagIsIgnored(t *testing.T) {
	w := newWorldAt(t, oct13)
	musa := finUser(t, w.db, "musa")
	for _, flag := range []bool{true, false} {
		adv := w.give(t, musa.ID, "10000", "2026-10-15", flag)
		require.Equal(t, model.AdvOpen, adv.Status)
		require.Equal(t, "in_person", adv.ConfirmMethod)
		require.NotNil(t, adv.ConfirmedAt)
	}
	require.Empty(t, w.notes(musa.ID), "nothing to confirm, so no notice")
	var waiting int64
	w.db.Model(&model.Advance{}).Where("status = ?", model.AdvWaitingConfirm).Count(&waiting)
	require.Zero(t, waiting)
	// the Steward records the report for the person and accepts it
	v, err := RetireForPerson(w.steward, 1, RetireIn{Lines: []RetireLineIn{line("Water", "10000")}})
	require.NoError(t, err)
	require.Equal(t, model.AdvRetirementPending, v.Status)
	require.True(t, v.Retirements[0].OnBehalf)
	_, err = AcceptRetirement(w.steward, 1, AcceptIn{})
	require.NoError(t, err)
	require.EqualValues(t, 9000000-1000000, bal(t, w, w.cash.ID))
}

func TestOldWaitingAdvancesAreOpenedOnce(t *testing.T) {
	w := newWorldAt(t, oct13)
	kemi := finUser(t, w.db, "kemi")
	adv := w.give(t, kemi.ID, "5000", "2026-10-20", true)
	// make it look like an advance given before the change
	w.db.Model(&model.Advance{}).Where("id = ?", adv.ID).Updates(map[string]interface{}{"status": model.AdvWaitingConfirm, "confirmed_at": nil, "confirm_method": "", "collected_in_person": false})
	require.EqualValues(t, 1, model.OpenWaitingAdvances(w.db))
	v, err := GetAdvance(w.steward, adv.ID)
	require.NoError(t, err)
	require.Equal(t, model.AdvOpen, v.Status)
	require.True(t, v.CollectedInPerson)
	require.NotNil(t, v.ConfirmedAt)
	require.Equal(t, "migrated", v.ConfirmMethod, "marked as migrated, not as a real confirmation")
	require.Equal(t, "2026-10-13", v.ConfirmedAt.In(time.FixedZone("WAT", 3600)).Format("2006-01-02"), "the day it was given, not the day of the upgrade")
	var lines int64
	w.db.Model(&model.Audit{}).Where("action = ? AND details LIKE ?", "advance_opened", "%opened at upgrade: recorded as handed over in person%").Count(&lines)
	require.EqualValues(t, 1, lines, "one Finance trail line per advance opened")
	require.EqualValues(t, 0, model.OpenWaitingAdvances(w.db), "safe to run again")
	w.db.Model(&model.Audit{}).Where("action = ?", "advance_opened").Count(&lines)
	require.EqualValues(t, 1, lines, "and no second line")
	// and it can be accounted for straight away
	_, err = RetireForPerson(w.steward, adv.ID, RetireIn{Lines: []RetireLineIn{line("Fuel", "5000")}})
	require.NoError(t, err)
}

func TestOnlyFinanceHoldersCanTouchAdvances(t *testing.T) {
	w := newWorldAt(t, oct13)
	kemi := finUser(t, w.db, "kemi")
	other := finUser(t, w.db, "other")
	admin := finUser(t, w.db, "admin", userModel.ROLE_ADMIN)
	adv := w.give(t, kemi.ID, "20000", "2026-10-20", false)

	for _, u := range []userModel.Users{kemi, other, admin} {
		// every advance function is refused, the person who holds the advance included
		_, err := GiveAdvance(u, AdvanceIn{PersonID: kemi.ID, Amount: amt("1")})
		require.ErrorIs(t, err, ErrNotFinance)
		_, err = ListAdvances(u, AdvanceFilter{})
		require.ErrorIs(t, err, ErrNotFinance)
		_, err = GetAdvance(u, adv.ID)
		require.ErrorIs(t, err, ErrNotFinance)
		_, err = Holdings(u)
		require.ErrorIs(t, err, ErrNotFinance)
		_, err = AcceptRetirement(u, adv.ID, AcceptIn{})
		require.ErrorIs(t, err, ErrNotFinance)
		_, err = SendBackRetirement(u, adv.ID, "nope nope")
		require.ErrorIs(t, err, ErrNotFinance)
		_, err = RetireForPerson(u, adv.ID, RetireIn{})
		require.ErrorIs(t, err, ErrNotFinance)
	}
	// nothing was changed by the attempts
	v, _ := GetAdvance(w.steward, adv.ID)
	require.Equal(t, model.AdvOpen, v.Status)
	// the Steward cannot give themselves an advance
	_, err := GiveAdvance(w.steward, AdvanceIn{PersonID: w.steward.ID, Amount: amt("5"), AccountID: w.cash.ID, Purpose: "for me", CategoryID: w.exp["Transport"], DueOn: "2026-10-20"})
	require.Error(t, err)
	require.Contains(t, err.Error(), "yourself")
	// a person who is not active cannot receive one
	gone := finUser(t, w.db, "gone")
	w.db.Model(&gone).Update("status", "suspended")
	_, err = GiveAdvance(w.steward, AdvanceIn{PersonID: gone.ID, Amount: amt("5"), AccountID: w.cash.ID, Purpose: "for gone", CategoryID: w.exp["Transport"], DueOn: "2026-10-20"})
	require.Error(t, err)
}

func TestAdvanceInputRules(t *testing.T) {
	w := newWorldAt(t, oct13)
	kemi := finUser(t, w.db, "kemi")
	base := AdvanceIn{PersonID: kemi.ID, Amount: amt("5000"), AccountID: w.cash.ID, Purpose: "Fuel", CategoryID: w.exp["Transport"], DueOn: "2026-10-20"}
	bad := func(mod func(*AdvanceIn), contains string) {
		in := base
		mod(&in)
		_, err := GiveAdvance(w.steward, in)
		require.Error(t, err)
		require.Contains(t, err.Error(), contains)
	}
	bad(func(i *AdvanceIn) { i.Purpose = "ab" }, "what the advance is for")
	bad(func(i *AdvanceIn) { i.DueOn = "" }, "date")
	bad(func(i *AdvanceIn) { i.DueOn = "2026-10-01" }, "before the day")
	bad(func(i *AdvanceIn) { i.DueOn = "2028-01-01" }, "too far")
	bad(func(i *AdvanceIn) { i.Amount = amt("0") }, "more than zero")
	bad(func(i *AdvanceIn) { i.Amount = amt("999999") }, "below zero")
	bad(func(i *AdvanceIn) { i.CategoryID = w.inc["Donations"] }, "expense category")
	bad(func(i *AdvanceIn) { i.PersonID = 9999 }, "not found")
	require.EqualValues(t, 10000000, bal(t, w, w.cash.ID), "nothing was written by the refusals")
}

func TestRetirementNotAddingUp(t *testing.T) {
	w := newWorldAt(t, oct13)
	kemi := finUser(t, w.db, "kemi")
	adv := w.give(t, kemi.ID, "20000", "2026-10-20", true)

	// 12,000 spent + 5,000 returned = 17,000: 3,000 unaccounted
	_, err := stewardRetire(w, adv.ID, RetireIn{Lines: []RetireLineIn{line("Fuel", "12000")}, ReturnedAmount: amt("5000")})
	require.NoError(t, err)
	v, _ := GetAdvance(w.steward, adv.ID)
	r := v.Retirements[0]
	require.False(t, r.AddsUp)
	require.EqualValues(t, 300000, r.DiffKobo)
	require.Contains(t, r.Problem, "does not add up")
	// its warning explains with the numbers
	runAllChecks(w.db, now())
	ws, _ := ListWarnings(w.steward, "open")
	found := false
	for _, x := range ws {
		if x.CheckKey == "retirement_mismatch" {
			found = true
			require.Contains(t, x.Why, "₦20,000")
			require.Contains(t, x.Why, "₦3,000 unaccounted for")
		}
	}
	require.True(t, found)

	// accepting needs a reason
	_, err = AcceptRetirement(w.steward, adv.ID, AcceptIn{})
	require.Error(t, err)
	require.Contains(t, err.Error(), "Give a reason")
	_, err = AcceptRetirement(w.steward, adv.ID, AcceptIn{Reason: "ab"})
	require.Error(t, err)
	require.EqualValues(t, 8000000, bal(t, w, w.cash.ID), "nothing booked by the refusals")

	// outcome 1: accept with a reason -> the shortfall is booked as an "Unaccounted" expense
	done, err := AcceptRetirement(w.steward, adv.ID, AcceptIn{Reason: "Kemi lost a receipt, I trust her"})
	require.NoError(t, err)
	require.Equal(t, model.AdvRetired, done.Status)
	require.EqualValues(t, 8500000, bal(t, w, w.cash.ID), "12,000 spent + 3,000 unaccounted = 15,000 gone")
	var un model.LedgerEntry
	require.NoError(t, w.db.Where("counterparty = ?", "Unaccounted").First(&un).Error)
	require.EqualValues(t, 300000, un.AmountKobo)
	require.Equal(t, "Kemi lost a receipt, I trust her", un.Note)
	var cat model.Category
	w.db.First(&cat, *un.CategoryID)
	require.Equal(t, "Unaccounted", cat.Name)
	missing, _ := MissingReceipts(w.steward)
	for _, m := range missing {
		require.NotEqual(t, "Unaccounted", m.Counterparty, "the accepted shortfall is never chased for a receipt")
	}
	runAllChecks(w.db, now())
	ws, _ = ListWarnings(w.steward, "open")
	for _, x := range ws {
		require.NotEqual(t, "retirement_mismatch", x.CheckKey, "accepted, so the warning cleared")
	}
}

func TestRetirementSentBackThenCorrected(t *testing.T) {
	w := newWorldAt(t, oct13)
	kemi := finUser(t, w.db, "kemi")
	adv := w.give(t, kemi.ID, "20000", "2026-10-20", true)
	// she says she spent 18,000 and gives back 5,000: 3,000 MORE than was given
	_, err := stewardRetire(w, adv.ID, RetireIn{Lines: []RetireLineIn{line("Fuel", "18000")}, ReturnedAmount: amt("5000")})
	require.NoError(t, err)
	_, err = AcceptRetirement(w.steward, adv.ID, AcceptIn{Reason: "just accept it please"})
	require.Error(t, err, "more than was given can never be accepted")
	require.Contains(t, err.Error(), "₦3,000 more than was given")

	_, err = SendBackRetirement(w.steward, adv.ID, "no")
	require.Error(t, err, "note too short")
	back, err := SendBackRetirement(w.steward, adv.ID, "Please check the fuel total")
	require.NoError(t, err)
	require.Equal(t, model.AdvOpen, back.Status)
	require.Equal(t, "Please check the fuel total", back.SendBackNote)
	require.Equal(t, "Please check the fuel total", back.SendBackNote)
	_, err = SendBackRetirement(w.steward, adv.ID, "again please")
	require.Error(t, err, "nothing is waiting any more")
	require.Empty(t, w.notes(kemi.ID), "the person is not told: the Steward records the report")

	// outcome 2: she corrects it and it adds up
	_, err = stewardRetire(w, adv.ID, RetireIn{Lines: []RetireLineIn{line("Fuel", "15000")}, ReturnedAmount: amt("5000")})
	require.NoError(t, err)
	_, err = AcceptRetirement(w.steward, adv.ID, AcceptIn{})
	require.NoError(t, err)
	require.EqualValues(t, 8500000, bal(t, w, w.cash.ID))
	v, _ := GetAdvance(w.steward, adv.ID)
	require.Len(t, v.Retirements, 2, "the first report stays on record")
	require.Equal(t, model.RetSentBack, v.Retirements[1].Status)
}

func TestRetirementReturnedToAnotherAccountAndAllReturned(t *testing.T) {
	w := newWorldAt(t, oct13)
	kemi := finUser(t, w.db, "kemi")
	adv := w.give(t, kemi.ID, "8000", "2026-10-20", true)
	// nothing spent, everything handed back; the Steward says it went to the bank
	_, err := RetireForPerson(w.steward, adv.ID, RetireIn{ReturnedAmount: amt("8000"), ReturnedAccountID: w.bank.ID})
	require.NoError(t, err)
	_, err = AcceptRetirement(w.steward, adv.ID, AcceptIn{})
	require.NoError(t, err)
	require.EqualValues(t, 9200000, bal(t, w, w.cash.ID))
	require.EqualValues(t, 800000, bal(t, w, w.bank.ID))
	// an empty report is refused
	adv2 := w.give(t, kemi.ID, "1000", "2026-10-20", true)
	_, err = stewardRetire(w, adv2.ID, RetireIn{})
	require.Error(t, err)
	_, err = stewardRetire(w, adv2.ID, RetireIn{Lines: []RetireLineIn{{Description: "Fuel", Amount: amt("0")}}})
	require.Error(t, err)
	_, err = stewardRetire(w, adv2.ID, RetireIn{Lines: []RetireLineIn{{Description: "Fuel", Amount: amt("5"), Receipt: "not a photo"}}})
	require.Error(t, err, "receipts get the same checks as payment receipts")
	_, err = stewardRetire(w, adv2.ID, RetireIn{Lines: []RetireLineIn{{Description: "Fuel", Amount: amt("5"), CategoryID: w.inc["Donations"]}}})
	require.Error(t, err, "an income category cannot be used for spending")
}

func TestReversingAnAdvanceCancelsItOnlyWhileUnretired(t *testing.T) {
	w := newWorldAt(t, oct13)
	kemi := finUser(t, w.db, "kemi")
	adv := w.give(t, kemi.ID, "5000", "2026-10-20", false)
	_, err := Reverse(w.steward, adv.LedgerID, "gave it to the wrong person")
	require.NoError(t, err)
	v, _ := GetAdvance(w.steward, adv.ID)
	require.Equal(t, model.AdvCancelled, v.Status)
	require.EqualValues(t, 10000000, bal(t, w, w.cash.ID))
	_, err = stewardRetire(w, adv.ID, RetireIn{Lines: []RetireLineIn{line("Fuel", "5000")}})
	require.Error(t, err, "a cancelled advance cannot be reported on")

	adv2 := w.give(t, kemi.ID, "5000", "2026-10-20", true)
	_, err = stewardRetire(w, adv2.ID, RetireIn{Lines: []RetireLineIn{line("Fuel", "5000")}})
	require.NoError(t, err)
	_, err = Reverse(w.steward, adv2.LedgerID, "too late")
	require.Error(t, err, "a report is waiting")
	_, err = AcceptRetirement(w.steward, adv2.ID, AcceptIn{})
	require.NoError(t, err)
	_, err = Reverse(w.steward, adv2.LedgerID, "too late")
	require.Error(t, err, "already retired")
	var settle model.LedgerEntry
	w.db.Where("kind = ?", model.LineAdvanceReturn).First(&settle)
	_, err = Reverse(w.steward, settle.ID, "no")
	require.Error(t, err, "settling lines are not reversed one by one")
}

func TestHoldingsAndFilters(t *testing.T) {
	w := newWorldAt(t, oct13)
	kemi := finUser(t, w.db, "kemi")
	musa := finUser(t, w.db, "musa")
	w.give(t, kemi.ID, "5000", "2026-10-14", false) // will be late by the time we look
	w.give(t, kemi.ID, "3000", "2026-10-30", true)
	w.give(t, musa.ID, "2000", "2026-10-30", true)
	clock(2026, 10, 16, 9, 0)
	h, err := Holdings(w.steward)
	require.NoError(t, err)
	require.Len(t, h, 2)
	require.Equal(t, "kemi T", h[0].PersonName)
	require.EqualValues(t, 800000, h[0].HoldingKobo)
	require.Equal(t, 2, h[0].Count)
	require.Equal(t, 1, h[0].OverdueCount)
	require.Equal(t, "2026-10-14", h[0].OldestDueOn)
	od, _ := ListAdvances(w.steward, AdvanceFilter{Overdue: true})
	require.Len(t, od, 1)
	require.True(t, od[0].Overdue)
	require.Equal(t, 2, od[0].DaysOverdue)
	byPerson, _ := ListAdvances(w.steward, AdvanceFilter{PersonID: musa.ID})
	require.Len(t, byPerson, 1)
	open, _ := ListAdvances(w.steward, AdvanceFilter{Status: "open"})
	require.Len(t, open, 3, "all three are open at once now")
	_, err = ListAdvances(w.steward, AdvanceFilter{Status: "weird"})
	require.Error(t, err)
}

func TestNoReminderIsEverSentToThePerson(t *testing.T) {
	w := newWorldAt(t, oct13)
	kemi := finUser(t, w.db, "kemi")
	adv := w.give(t, kemi.ID, "20000", "2026-10-20", true)
	// well past the due date, many rounds of the Finance job
	for _, d := range []int{20, 23, 27} {
		clock(2026, 10, d, 8, 0)
		RunScheduledJobs()
	}
	clock(2026, 11, 17, 8, 0)
	RunScheduledJobs()
	require.Empty(t, w.notes(kemi.ID), "the person is never reminded: overdue advances are only on the Stewards own Warnings")
	var rows int64
	w.db.Model(&model.AdvanceReminder{}).Count(&rows)
	require.Zero(t, rows)
	// the Steward still sees it as overdue
	v, err := GetAdvance(w.steward, adv.ID)
	require.NoError(t, err)
	require.True(t, v.Overdue)
	runAllChecks(w.db, now())
	ws, _ := ListWarnings(w.steward, "open")
	found := false
	for _, x := range ws {
		found = found || x.CheckKey == "advance_overdue"
	}
	require.True(t, found, "overdue advances stay on the Steward's Warnings list")
}

// ---------------------------------------------------------------- cash counts

func TestCashCountDifferenceNeedsReasonAndWritesAdjustment(t *testing.T) {
	w := newWorldAt(t, oct13)
	k := int64(9950000) // 99,500 counted; the books expect 100,000

	// a dry run shows the difference and writes nothing
	d, err := RecordCount(w.steward, CountIn{AccountID: w.cash.ID, CountedKobo: &k, DryRun: true})
	require.NoError(t, err)
	require.True(t, d.DryRun)
	require.True(t, d.NeedsReason)
	require.EqualValues(t, 10000000, d.ExpectedKobo)
	require.EqualValues(t, -50000, d.DiffKobo)
	var n int64
	w.db.Model(&model.Count{}).Count(&n)
	require.EqualValues(t, 0, n)

	_, err = RecordCount(w.steward, CountIn{AccountID: w.cash.ID, CountedKobo: &k})
	require.Error(t, err)
	require.Contains(t, err.Error(), "₦500 less")
	_, err = RecordCount(w.steward, CountIn{AccountID: w.cash.ID, CountedKobo: &k, Reason: "ab"})
	require.Error(t, err)
	w.db.Model(&model.Count{}).Count(&n)
	require.EqualValues(t, 0, n, "a refused count is not stored")
	require.EqualValues(t, 10000000, bal(t, w, w.cash.ID))

	c, err := RecordCount(w.steward, CountIn{AccountID: w.cash.ID, CountedKobo: &k, Reason: "Small change given to a visitor"})
	require.NoError(t, err)
	require.NotNil(t, c.Adjustment)
	require.Equal(t, model.LineCountAdjustment, c.Adjustment.Kind)
	require.Equal(t, model.DirOut, c.Adjustment.Direction)
	require.EqualValues(t, 50000, c.Adjustment.AmountKobo)
	require.EqualValues(t, 9950000, bal(t, w, w.cash.ID), "the balance now equals the count")
	require.Equal(t, "Small change given to a visitor", c.Adjustment.Note)
	// the adjustment is a line; nothing was edited
	var lines int64
	w.db.Model(&model.LedgerEntry{}).Where("account_id = ?", w.cash.ID).Count(&lines)
	require.EqualValues(t, 2, lines)

	// counted more than expected: an "in" adjustment, written in naira too
	c2, err := RecordCount(w.steward, CountIn{AccountID: w.cash.ID, Counted: amt("99,600"), Reason: "Found money in the tin"})
	require.NoError(t, err)
	require.Equal(t, model.DirIn, c2.Adjustment.Direction)
	require.EqualValues(t, 10000, c2.Adjustment.AmountKobo)

	// exactly right: no reason, no adjustment line
	k3 := int64(9960000)
	c3, err := RecordCount(w.steward, CountIn{AccountID: w.cash.ID, CountedKobo: &k3})
	require.NoError(t, err)
	require.Nil(t, c3.Adjustment)
	require.False(t, c3.NeedsReason)

	// "0" counted is allowed when the cash really is gone; a negative or missing count is not
	zero := int64(0)
	_, err = RecordCount(w.steward, CountIn{AccountID: w.cash.ID, CountedKobo: &zero, Reason: "Everything was spent"})
	require.NoError(t, err)
	require.EqualValues(t, 0, bal(t, w, w.cash.ID))
	neg := int64(-5)
	_, err = RecordCount(w.steward, CountIn{AccountID: w.cash.ID, CountedKobo: &neg})
	require.Error(t, err)
	_, err = RecordCount(w.steward, CountIn{AccountID: w.cash.ID})
	require.Error(t, err)
	_, err = RecordCount(w.steward, CountIn{AccountID: 999, CountedKobo: &zero})
	require.Error(t, err)

	hist, err := ListCounts(w.steward, w.cash.ID)
	require.NoError(t, err)
	require.Len(t, hist, 4)
	require.Equal(t, "Cash on hand", hist[0].AccountName)
	other, _ := ListCounts(w.steward, w.bank.ID)
	require.Empty(t, other)
	_, err = ListCounts(finUser(t, w.db, "x"), 0)
	require.ErrorIs(t, err, ErrNotFinance)
	_, err = RecordCount(finUser(t, w.db, "y", userModel.ROLE_ADMIN), CountIn{AccountID: w.cash.ID, CountedKobo: &zero})
	require.ErrorIs(t, err, ErrNotFinance)
}

// ---------------------------------------------------------------- bank check

func TestBankCheckMatching(t *testing.T) {
	w := newWorldAt(t, oct13)
	mk := func(src, a, date string) {
		_, err := RecordIncome(w.steward, IncomeIn{Source: src, Amount: amt(a), Date: date, AccountID: w.bank.ID, CategoryID: w.inc["Donations"]})
		require.NoError(t, err)
	}
	mk("Mrs Ade", "5000", "2026-10-01")
	mk("Mr Bode", "3000", "2026-10-05")
	mk("Late donor", "700", "2026-10-09") // not on the statement yet
	_, err := RecordPayment(w.steward, PaymentIn{Payee: "Printer", Amount: amt("2000"), Date: "2026-10-06", AccountID: w.bank.ID, CategoryID: w.exp["Administration"]})
	require.NoError(t, err)
	// reversed AFTER the statement date: the books of that date still had it, so it stays in the comparison
	wrong, _ := RecordPayment(w.steward, PaymentIn{Payee: "Oops", Amount: amt("111"), Date: "2026-10-07", AccountID: w.bank.ID, CategoryID: w.exp["Other"]})
	_, err = Reverse(w.steward, wrong.ID, "paid twice by mistake")
	require.NoError(t, err)
	// reversed ON or before the statement date: the pair cancels out and is left out of the comparison
	clock(2026, 10, 9, 9, 0)
	pair, err := RecordPayment(w.steward, PaymentIn{Payee: "Pair", Amount: amt("50"), Date: "2026-10-09", AccountID: w.bank.ID, CategoryID: w.exp["Other"]})
	require.NoError(t, err)
	_, err = Reverse(w.steward, pair.ID, "entered by mistake")
	require.NoError(t, err)
	clock(2026, 10, 13, 10, 0)
	ledgerLines := func() int64 { var n int64; w.db.Model(&model.LedgerEntry{}).Count(&n); return n }
	before := ledgerLines()

	// books as of 10 Oct: 5000+3000+700-2000-111 = 6589 ; the bank shows 5900
	sb := int64(590000)
	v, err := CheckBank(w.steward, BankCheckIn{AccountID: w.bank.ID, StatementDate: "2026-10-10", StatementBalanceKobo: &sb, Lines: []BankLineIn{
		{Date: "2026-10-02", Description: "Transfer Ade", Amount: amt("5000"), Direction: "in"}, // a day later than the books: matches
		{Date: "2026-10-05", Description: "Transfer Bode", Amount: amt("3000"), Direction: "in"},
		{Date: "2026-10-08", Description: "Printer", Amount: amt("2000"), Direction: "out"}, // 2 days later: matches
		{Date: "2026-10-07", Description: "Bank charge", Amount: amt("100"), Direction: "out"},
	}})
	require.NoError(t, err)
	require.EqualValues(t, 658900, v.LedgerKobo)
	require.EqualValues(t, -68900, v.DiffKobo)
	require.Len(t, v.Matched, 3)
	require.Len(t, v.UnmatchedStatement, 1)
	require.Equal(t, "Bank charge", v.UnmatchedStatement[0].Description)
	require.Len(t, v.UnmatchedLedger, 2)
	require.EqualValues(t, 70000, v.UnmatchedLedger[0].AmountKobo)
	require.EqualValues(t, 11100, v.UnmatchedLedger[1].AmountKobo)
	require.EqualValues(t, -10000, v.StatementNetKobo)
	require.EqualValues(t, 58900, v.LedgerNetKobo)
	require.EqualValues(t, 0, v.UnexplainedKobo, "the two unmatched sides explain the whole difference")
	require.Contains(t, v.Summary, "₦689 less than the books (₦6,589)")
	require.Equal(t, before, ledgerLines(), "a bank check never changes the ledger")

	// an agreeing statement with no lines
	ok := int64(658900)
	v2, err := CheckBank(w.steward, BankCheckIn{AccountID: w.bank.ID, StatementDate: "2026-10-10", StatementBalanceKobo: &ok})
	require.NoError(t, err)
	require.EqualValues(t, 0, v2.DiffKobo)
	require.Contains(t, v2.Summary, "agrees")
	// the balance as of an earlier date
	e := int64(800000)
	v3, _ := CheckBank(w.steward, BankCheckIn{AccountID: w.bank.ID, StatementDate: "2026-10-05", StatementBalanceKobo: &e})
	require.EqualValues(t, 800000, v3.LedgerKobo)
	require.EqualValues(t, 0, v3.DiffKobo)

	// two equal statement lines match two distinct ledger lines, never the same one twice
	mk("Twin one", "100", "2026-10-11")
	mk("Twin two", "100", "2026-10-11")
	tw := int64(0)
	v4, _ := CheckBank(w.steward, BankCheckIn{AccountID: w.bank.ID, StatementDate: "2026-10-12", StatementBalanceKobo: &tw, Lines: []BankLineIn{
		{Date: "2026-10-11", Amount: amt("100"), Direction: "in"}, {Date: "2026-10-11", Amount: amt("100"), Direction: "in"}, {Date: "2026-10-11", Amount: amt("100"), Direction: "in"}}})
	require.Len(t, v4.Matched, 2)
	require.Len(t, v4.UnmatchedStatement, 1)
	// the same amount more than 3 days apart does not match
	v5, _ := CheckBank(w.steward, BankCheckIn{AccountID: w.bank.ID, StatementDate: "2026-10-12", StatementBalanceKobo: &tw, Lines: []BankLineIn{
		{Date: "2026-10-12", Amount: amt("5000"), Direction: "in"}}})
	require.Len(t, v5.UnmatchedStatement, 1, "the 5,000 in the books is dated 1 Oct, 11 days before")
	// wrong direction does not match
	v6, _ := CheckBank(w.steward, BankCheckIn{AccountID: w.bank.ID, StatementDate: "2026-10-12", StatementBalanceKobo: &tw, Lines: []BankLineIn{
		{Date: "2026-10-05", Amount: amt("3000"), Direction: "out"}}})
	require.Empty(t, v6.Matched)

	hist, err := ListBankChecks(w.steward, w.bank.ID)
	require.NoError(t, err)
	require.Len(t, hist, 6)
	require.Equal(t, "Bank", hist[0].AccountName)
	require.Len(t, hist[5].Matched, 3, "the stored comparison comes back whole")

	// refusals
	_, err = CheckBank(w.steward, BankCheckIn{AccountID: w.bank.ID, StatementDate: "2026-10-10"})
	require.Error(t, err)
	_, err = CheckBank(w.steward, BankCheckIn{AccountID: w.bank.ID, StatementDate: "2030-01-01", StatementBalanceKobo: &ok})
	require.Error(t, err)
	_, err = CheckBank(w.steward, BankCheckIn{AccountID: w.bank.ID, StatementDate: "2026-10-10", StatementBalanceKobo: &ok, Lines: []BankLineIn{{Date: "2026-10-05", Amount: amt("1"), Direction: "sideways"}}})
	require.Error(t, err)
	_, err = CheckBank(w.steward, BankCheckIn{AccountID: 77, StatementDate: "2026-10-10", StatementBalanceKobo: &ok})
	require.Error(t, err)
	_, err = CheckBank(finUser(t, w.db, "nobody"), BankCheckIn{AccountID: w.bank.ID, StatementDate: "2026-10-10", StatementBalanceKobo: &ok})
	require.ErrorIs(t, err, ErrNotFinance)
	require.Equal(t, before+2, ledgerLines(), "only the two twin incomes were added to the ledger, none by the checks")
}

// ---------------------------------------------------------------- checklist and closing

func TestMonthChecklistAndCloseWarnings(t *testing.T) {
	sept := time.Date(2026, 9, 20, 10, 0, 0, 0, wat)
	w := newWorldAt(t, sept)
	kemi := finUser(t, w.db, "kemi")
	_, err := w.pay(t, w.cash.ID, "Musa Fuel", "2000", "Transport") // no receipt
	require.NoError(t, err)
	adv := w.give(t, kemi.ID, "4000", "2026-09-28", true) // due in September, never retired
	_ = adv
	_, err = CreateBudget(w.steward, BudgetIn{Scope: "category", Period: "2026-09", Amount: amt("1000"), CategoryID: w.exp["Transport"]})
	require.NoError(t, err)

	clock(2026, 10, 2, 9, 0)
	cl, err := MonthChecklist(w.steward, "2026-09")
	require.NoError(t, err)
	by := map[string]ChecklistItem{}
	for _, it := range cl.Items {
		by[it.Key] = it
	}
	require.Equal(t, 1, by["receipts_missing"].Count)
	require.Contains(t, by["receipts_missing"].Detail, "1 payment in September 2026 still has no receipt photo")
	require.Equal(t, 1, by["open_advances"].Count)
	require.Equal(t, 1, by["unretired_advances"].Count)
	require.Equal(t, 1, by["budgets_over"].Count)
	require.Equal(t, 1, by["counts_done"].Count, "the cash account was never counted in September")
	require.Equal(t, 1, by["unmatched"].Count, "the bank account has no bank check for September")
	require.True(t, cl.Ended)
	require.GreaterOrEqual(t, cl.OpenItems, 4)

	// closing is never refused for these: it succeeds and returns them as warnings
	mv, err := CloseMonth(w.steward, "2026-09", "closing anyway")
	require.NoError(t, err)
	require.Equal(t, "closed", mv.Status)
	require.NotEmpty(t, mv.Warnings)
	joined := strings.Join(mv.Warnings, " | ")
	require.Contains(t, joined, "no receipt photo")
	require.Contains(t, joined, "not been retired")
	require.Contains(t, joined, "overspent")

	// a clean month: counted and everything in order
	clock(2026, 10, 20, 9, 0)
	_, err = w.pay(t, w.cash.ID, "Quiet", "10", "Other")
	require.NoError(t, err)
	exp := balanceOf(w.db, w.cash.ID)
	k := exp
	_, err = RecordCount(w.steward, CountIn{AccountID: w.cash.ID, CountedKobo: &k})
	require.NoError(t, err)
	cl2, _ := MonthChecklist(w.steward, "2026-10")
	for _, it := range cl2.Items {
		if it.Key == "counts_done" {
			require.Equal(t, 0, it.Count)
		}
	}
	_, err = MonthChecklist(w.steward, "2026-13")
	require.Error(t, err)
	_, err = MonthChecklist(finUser(t, w.db, "z"), "2026-10")
	require.ErrorIs(t, err, ErrNotFinance)
}

func TestClosedMonthAttemptIsWrittenToFinanceAudit(t *testing.T) {
	w := newWorldAt(t, time.Date(2026, 9, 20, 10, 0, 0, 0, wat))
	clock(2026, 10, 2, 9, 0)
	_, err := CloseMonth(w.steward, "2026-09", "")
	require.NoError(t, err)
	_, err = RecordPayment(w.steward, PaymentIn{Payee: "Backdated", Amount: amt("5"), AccountID: w.cash.ID, CategoryID: w.exp["Other"], Date: "2026-09-15"})
	require.Error(t, err)
	var a model.Audit
	require.NoError(t, w.db.Where("action = ?", "closed_month_attempt").First(&a).Error)
	require.Contains(t, a.Details, "2026-09-15")
	require.Equal(t, w.steward.ID, a.UserID)
}
