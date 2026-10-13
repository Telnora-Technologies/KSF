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

func TestAdvanceHappyPath(t *testing.T) {
	fakePhotos(t)
	w := newWorldAt(t, oct13)
	kemi := finUser(t, w.db, "kemi")
	adv := w.give(t, kemi.ID, "20000", "2026-10-20", false)
	require.Equal(t, model.AdvWaitingConfirm, adv.Status)
	require.EqualValues(t, 8000000, bal(t, w, w.cash.ID), "the cash left the account")
	var ln model.LedgerEntry
	require.NoError(t, w.db.First(&ln, adv.LedgerID).Error)
	require.Equal(t, model.LineAdvance, ln.Kind)
	require.Equal(t, model.DirOut, ln.Direction)

	// the person is told, without an amount
	ns := w.notes(kemi.ID)
	require.Len(t, ns, 1)
	require.Equal(t, "You have an advance to confirm", ns[0].Title)
	noMoneyInText(t, ns)
	require.NotRegexp(t, `\d`, ns[0].Body)

	// they see their own advance, with the amount
	my, err := MyOpenAdvances(kemi)
	require.NoError(t, err)
	require.Len(t, my.Advances, 1)
	require.Equal(t, "₦20,000", my.Advances[0].Amount)
	require.True(t, my.Advances[0].CanConfirm)
	require.NotEmpty(t, my.ExpenseCategories)

	// they cannot retire before confirming
	_, err = RetireMyAdvance(kemi, adv.ID, RetireIn{Lines: []RetireLineIn{line("Fuel", "1000")}})
	require.Error(t, err)

	// a missing unlock method is refused; fingerprint works
	_, err = ConfirmMyAdvance(kemi, adv.ID, "none", nil, nil)
	require.Error(t, err)
	msg, err := ConfirmMyAdvance(kemi, adv.ID, "biometric", nil, nil)
	require.NoError(t, err)
	require.Contains(t, msg, "confirmed")
	_, err = ConfirmMyAdvance(kemi, adv.ID, "pin", nil, nil)
	require.Error(t, err, "only once")
	require.Contains(t, err.Error(), "already confirmed")
	// the Steward who gave it is told, without amounts
	sn := w.notes(w.steward.ID)
	require.Len(t, sn, 1)
	require.Equal(t, "An advance was confirmed", sn[0].Title)

	// the report: fuel with a receipt photo, parking without, and 5,000 handed back
	l1 := RetireLineIn{Description: "Fuel", Amount: amt("12000"), Receipt: png(100)}
	view, err := RetireMyAdvance(kemi, adv.ID, RetireIn{Lines: []RetireLineIn{l1, line("Parking", "3000")}, ReturnedAmount: amt("5000"), Note: "all done"})
	require.NoError(t, err)
	require.Equal(t, model.AdvRetirementPending, view.Status)
	require.NotNil(t, view.ReportAddsUp)
	require.True(t, *view.ReportAddsUp)
	_, err = RetireMyAdvance(kemi, adv.ID, RetireIn{Lines: []RetireLineIn{line("Again", "1000")}})
	require.Error(t, err, "a second report cannot be made")
	// the Steward is told (and so is the other holder, if there is one)
	require.Len(t, w.notes(w.steward.ID), 2)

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
	// the person has nothing open now, and was thanked
	my, _ = MyOpenAdvances(kemi)
	require.Empty(t, my.Advances)
	all := w.notes(kemi.ID)
	require.Equal(t, "Your advance report was accepted", all[len(all)-1].Title)
	noMoneyInText(t, w.notes(kemi.ID))
	noMoneyInText(t, w.notes(w.steward.ID))
	// it cannot be accepted twice
	_, err = AcceptRetirement(w.steward, adv.ID, AcceptIn{})
	require.Error(t, err)
}

func TestAdvanceCollectedInPerson(t *testing.T) {
	w := newWorldAt(t, oct13)
	musa := finUser(t, w.db, "musa")
	adv := w.give(t, musa.ID, "10000", "2026-10-15", true)
	require.Equal(t, model.AdvOpen, adv.Status)
	require.Equal(t, "in_person", adv.ConfirmMethod)
	require.NotNil(t, adv.ConfirmedAt)
	require.Empty(t, w.notes(musa.ID), "nothing to confirm, so no notice")
	_, err := ConfirmMyAdvance(musa, adv.ID, "pin", nil, nil)
	require.Error(t, err)
	// the Steward can report for someone who does not use the app
	v, err := RetireForPerson(w.steward, adv.ID, RetireIn{Lines: []RetireLineIn{line("Water", "10000")}})
	require.NoError(t, err)
	require.Equal(t, model.AdvRetirementPending, v.Status)
	require.True(t, v.Retirements[0].OnBehalf)
	_, err = AcceptRetirement(w.steward, adv.ID, AcceptIn{})
	require.NoError(t, err)
	require.EqualValues(t, 9000000, bal(t, w, w.cash.ID))
}

func TestOthersCannotSeeConfirmOrRetireSomeoneElsesAdvance(t *testing.T) {
	w := newWorldAt(t, oct13)
	kemi := finUser(t, w.db, "kemi")
	other := finUser(t, w.db, "other")
	admin := finUser(t, w.db, "admin", userModel.ROLE_ADMIN)
	adv := w.give(t, kemi.ID, "20000", "2026-10-20", false)

	for _, u := range []userModel.Users{other, admin} {
		my, err := MyOpenAdvances(u)
		require.NoError(t, err)
		require.Empty(t, my.Advances, "nobody sees an advance that is not theirs")
		require.Empty(t, my.ExpenseCategories, "and no category list leaks to a person with no advance")
		_, err = ConfirmMyAdvance(u, adv.ID, "pin", nil, nil)
		require.EqualError(t, err, "That advance was not found.")
		_, err = RetireMyAdvance(u, adv.ID, RetireIn{Lines: []RetireLineIn{line("x", "1")}})
		require.EqualError(t, err, "That advance was not found.")
		// every Steward function is refused
		_, err = GiveAdvance(u, AdvanceIn{PersonID: kemi.ID, Amount: amt("1")})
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
	// the real owner still can, and the status was untouched by the attempts
	_, err := ConfirmMyAdvance(kemi, adv.ID, "pin", nil, nil)
	require.NoError(t, err)
	// the person cannot give themselves an advance, nor the Steward themselves
	_, err = GiveAdvance(w.steward, AdvanceIn{PersonID: w.steward.ID, Amount: amt("5"), AccountID: w.cash.ID, Purpose: "for me", CategoryID: w.exp["Transport"], DueOn: "2026-10-20"})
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
	_, err := RetireMyAdvance(kemi, adv.ID, RetireIn{Lines: []RetireLineIn{line("Fuel", "12000")}, ReturnedAmount: amt("5000")})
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
	_, err := RetireMyAdvance(kemi, adv.ID, RetireIn{Lines: []RetireLineIn{line("Fuel", "18000")}, ReturnedAmount: amt("5000")})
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
	my, _ := MyOpenAdvances(kemi)
	require.Equal(t, "Please check the fuel total", my.Advances[0].SendBackNote)
	require.True(t, my.Advances[0].CanRetire)
	_, err = SendBackRetirement(w.steward, adv.ID, "again please")
	require.Error(t, err, "nothing is waiting any more")
	ns := w.notes(kemi.ID)
	require.Equal(t, "Finance sent your advance report back", ns[len(ns)-1].Title)
	noMoneyInText(t, ns)

	// outcome 2: she corrects it and it adds up
	_, err = RetireMyAdvance(kemi, adv.ID, RetireIn{Lines: []RetireLineIn{line("Fuel", "15000")}, ReturnedAmount: amt("5000")})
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
	_, err = RetireMyAdvance(kemi, adv2.ID, RetireIn{})
	require.Error(t, err)
	_, err = RetireMyAdvance(kemi, adv2.ID, RetireIn{Lines: []RetireLineIn{{Description: "Fuel", Amount: amt("0")}}})
	require.Error(t, err)
	_, err = RetireMyAdvance(kemi, adv2.ID, RetireIn{Lines: []RetireLineIn{{Description: "Fuel", Amount: amt("5"), Receipt: "not a photo"}}})
	require.Error(t, err, "receipts get the same checks as payment receipts")
	_, err = RetireMyAdvance(kemi, adv2.ID, RetireIn{Lines: []RetireLineIn{{Description: "Fuel", Amount: amt("5"), CategoryID: w.inc["Donations"]}}})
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
	my, _ := MyOpenAdvances(kemi)
	require.Empty(t, my.Advances)
	_, err = ConfirmMyAdvance(kemi, adv.ID, "pin", nil, nil)
	require.Error(t, err, "a cancelled advance cannot be confirmed")

	adv2 := w.give(t, kemi.ID, "5000", "2026-10-20", true)
	_, err = RetireMyAdvance(kemi, adv2.ID, RetireIn{Lines: []RetireLineIn{line("Fuel", "5000")}})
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
	require.Len(t, open, 2)
	_, err = ListAdvances(w.steward, AdvanceFilter{Status: "weird"})
	require.Error(t, err)
}

func TestOverdueReminderCadenceAndNoAmounts(t *testing.T) {
	w := newWorldAt(t, oct13)
	kemi := finUser(t, w.db, "kemi")
	adv := w.give(t, kemi.ID, "20000", "2026-10-20", true)
	reminders := func() int {
		n := 0
		for _, x := range w.notes(kemi.ID) {
			if x.Title == "A reminder from Finance" {
				n++
			}
		}
		return n
	}
	step := func(y int, m time.Month, d int, want int) {
		clock(y, m, d, 8, 0)
		require.Equal(t, want, RunAdvanceReminders(), "%d-%d-%d", y, m, d)
	}
	step(2026, 10, 19, 0) // not due yet
	step(2026, 10, 20, 1) // due day
	step(2026, 10, 20, 0) // a second round the same day sends nothing
	step(2026, 10, 21, 0)
	step(2026, 10, 22, 0)
	step(2026, 10, 23, 1) // +3
	step(2026, 10, 26, 0)
	step(2026, 10, 27, 1) // +7
	step(2026, 11, 2, 0)
	step(2026, 11, 3, 1) // weekly from here: +14
	step(2026, 11, 9, 0)
	step(2026, 11, 10, 1) // +21
	require.Equal(t, 5, reminders())
	noMoneyInText(t, w.notes(kemi.ID))
	for _, x := range w.notes(kemi.ID) {
		require.NotRegexp(t, `\d`, x.Body)
		require.NotContains(t, x.Body, "Fuel")
	}
	require.Empty(t, w.notes(w.steward.ID), "the reminders go to the person, not to Finance")

	// a server that was off on the exact day still sends the milestone once
	clock(2026, 10, 13, 8, 0)
	adv2 := w.give(t, kemi.ID, "1000", "2026-10-14", true)
	clock(2026, 10, 18, 8, 0) // 4 days late: the +3 reminder is sent (once)
	before := reminders()
	require.Equal(t, 1, countFor(w, adv2.ID, 3))
	_ = before

	// once the person has reported, the reminders stop
	_, err := RetireMyAdvance(kemi, adv.ID, RetireIn{Lines: []RetireLineIn{line("Fuel", "20000")}})
	require.NoError(t, err)
	clock(2026, 11, 17, 8, 0)
	var n int64
	w.db.Model(&model.AdvanceReminder{}).Where("advance_id = ?", adv.ID).Count(&n)
	RunAdvanceReminders()
	var n2 int64
	w.db.Model(&model.AdvanceReminder{}).Where("advance_id = ?", adv.ID).Count(&n2)
	require.Equal(t, n, n2, "no reminder for an advance that has been reported")
}

// countFor runs the reminders and says how many milestone rows exist for the advance and milestone.
func countFor(w world, advID uint, milestone int) int {
	RunAdvanceReminders()
	var n int64
	w.db.Model(&model.AdvanceReminder{}).Where("advance_id = ? AND milestone = ?", advID, milestone).Count(&n)
	return int(n)
}

func TestReminderMilestones(t *testing.T) {
	for days, want := range map[int]int{-1: -1, 0: 0, 2: 0, 3: 3, 6: 3, 7: 7, 13: 7, 14: 14, 20: 14, 21: 21, 28: 28} {
		require.Equal(t, want, reminderMilestone(days), "%d days late", days)
	}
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
