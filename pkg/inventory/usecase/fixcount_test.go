package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/inventory/model"
	"github.com/stretchr/testify/require"
)

func vestOf(t *testing.T, w invWorld, n int) model.Item {
	t.Helper()
	r, err := AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: n, Kind: "counted"})
	require.NoError(t, err)
	return r.Items[0].Item
}

func TestFixCountChangesTheStoreAndSaysWhy(t *testing.T) {
	w := newInvWorld(t)
	vest := vestOf(t, w, 3)
	res, err := SetCount(w.g, vest.ID, 50, "Counted again")
	require.NoError(t, err)
	require.Equal(t, "Vest count changed from 3 to 50. Reason: counted again.", res.Message)
	require.Equal(t, 3, res.Old)
	require.Equal(t, 50, res.New)
	require.NotZero(t, res.MoveID)
	require.Equal(t, 50, onHandOf(w.db, vest.ID))

	var m model.Move
	require.NoError(t, w.db.First(&m, res.MoveID).Error)
	require.Equal(t, model.MoveAdjust, m.Kind)
	require.Equal(t, 47, m.StoreDelta)
	require.Equal(t, "Counted again", m.Note)

	// the Admin may do it too, 0 is a real count, the same number changes nothing
	_, err = SetCount(w.admin, vest.ID, 0, "Entered by mistake")
	require.NoError(t, err)
	require.Equal(t, 0, onHandOf(w.db, vest.ID))
	res, err = SetCount(w.admin, vest.ID, 0, "Counted again")
	require.NoError(t, err)
	require.Zero(t, res.MoveID)
	require.Contains(t, res.Message, "Nothing was changed")
}

func TestFixCountRules(t *testing.T) {
	w := newInvWorld(t)
	vest := vestOf(t, w, 10)
	_, err := SetCount(w.outsider, vest.ID, 5, "Counted again")
	require.Error(t, err, "only the Guardian or the Admin")
	_, err = SetCount(w.g, vest.ID, -1, "Counted again")
	require.Error(t, err)
	_, err = SetCount(w.g, vest.ID, 5, "  ")
	require.ErrorContains(t, err, "say why")
	_, err = SetCount(w.g, vest.ID, 5, "ab")
	require.ErrorContains(t, err, "say why")
	_, err = SetCount(w.g, 9999, 5, "Counted again")
	require.ErrorContains(t, err, "not found")
	require.Equal(t, 10, onHandOf(w.db, vest.ID))

	// things out with people are separate: the store count may be below what is held out
	_, err = Issue(w.g, IssueRequest{Name: "Vest", Quantity: 6, HolderType: model.HolderUser, HolderID: w.mia.ID})
	require.NoError(t, err)
	_, err = SetCount(w.g, vest.ID, 1, "Counted again")
	require.NoError(t, err)
	require.Equal(t, 6, heldBy(w.db, vest.ID, model.HolderUser, w.mia.ID))
}

func TestFixCountRefusesASingleTrackedPiece(t *testing.T) {
	w := newInvWorld(t)
	r, err := AddStock(w.g, AddStockRequest{Name: "Radio", Quantity: 2, Kind: "tracked"})
	require.NoError(t, err)
	_, err = SetCount(w.g, r.Items[0].ID, 50, "Counted again")
	require.ErrorContains(t, err, "one single piece")
	require.ErrorContains(t, err, "write it off")
}

func TestFixCountCanBeUndoneForTenMinutes(t *testing.T) {
	w := newInvWorld(t)
	vest := vestOf(t, w, 8)
	res, err := SetCount(w.g, vest.ID, 20, "Bought more")
	require.NoError(t, err)
	_, err = Undo(w.g, res.MoveID)
	require.NoError(t, err)
	require.Equal(t, 8, onHandOf(w.db, vest.ID))
	// too late
	res, err = SetCount(w.g, vest.ID, 20, "Bought more")
	require.NoError(t, err)
	require.NoError(t, w.db.Model(&model.Move{}).Where("id = ?", res.MoveID).Update("created_at", time.Now().Add(-11*time.Minute)).Error)
	_, err = Undo(w.g, res.MoveID)
	require.ErrorContains(t, err, "10 minutes")
}

// ---------------------------------------------------------------- retire

func TestRetireHidesTheItemButKeepsTheHistory(t *testing.T) {
	w := newInvWorld(t)
	vest := vestOf(t, w, 40)

	// the store still has some: needs the second yes
	_, err := RetireItem(w.g, vest.ID, "No longer used", false)
	var need *ConfirmStockError
	require.ErrorAs(t, err, &need)
	require.Equal(t, "This hides 40 Vest from the store (they stay in the history). Retire it?", need.Msg)
	_, err = RetireItem(w.g, vest.ID, "ab", true)
	require.ErrorContains(t, err, "say why")

	res, err := RetireItem(w.g, vest.ID, "No longer used", true)
	require.NoError(t, err)
	require.Equal(t, 40, res.Hidden)
	require.Contains(t, res.Message, "history stays")

	items, _ := ListItems(w.g, "", "")
	require.Empty(t, items, "hidden from the lists")
	var it model.Item
	require.NoError(t, w.db.First(&it, vest.ID).Error)
	require.False(t, it.Active)
	require.Equal(t, 0, onHandOf(w.db, vest.ID), "hidden stock is not counted")
	var moves int64
	w.db.Model(&model.Move{}).Where("item_id = ?", vest.ID).Count(&moves)
	require.EqualValues(t, 2, moves, "the receive row and the retire row are both still there")

	hist, _ := History(w.g, vest.ID, 10)
	require.Len(t, hist, 2)
	require.Contains(t, hist[0].Note, "Retired: No longer used")

	// it cannot be undone as a plain move, and cannot be fixed or retired twice
	_, err = Undo(w.g, hist[0].ID)
	require.ErrorContains(t, err, "Bring back")
	_, err = SetCount(w.g, vest.ID, 5, "Counted again")
	require.ErrorContains(t, err, "retired")
	_, err = RetireItem(w.g, vest.ID, "No longer used", true)
	require.ErrorContains(t, err, "already retired")
	_, err = AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 5})
	require.ErrorContains(t, err, "retired")

	retired, err := ListRetired(w.g)
	require.NoError(t, err)
	require.Len(t, retired, 1)
	require.Equal(t, 40, retired[0].Hidden)
	require.Equal(t, "No longer used", retired[0].Reason)

	// bring it back with its stock
	back, err := RestoreItem(w.g, vest.ID)
	require.NoError(t, err)
	require.Contains(t, back.Message, "with 40 in the store")
	require.Equal(t, 40, onHandOf(w.db, vest.ID))
	items, _ = ListItems(w.g, "", "")
	require.Len(t, items, 1)
	retired, _ = ListRetired(w.g)
	require.Empty(t, retired)
	_, err = RestoreItem(w.g, vest.ID)
	require.ErrorContains(t, err, "not retired")
	// no move was ever deleted
	w.db.Model(&model.Move{}).Where("item_id = ?", vest.ID).Count(&moves)
	require.EqualValues(t, 3, moves)
}

func TestRetireAnEmptyItemNeedsNoSecondYes(t *testing.T) {
	w := newInvWorld(t)
	vest := vestOf(t, w, 4)
	_, err := WriteOff(w.g, vest.ID, "", 4, "worn out")
	require.NoError(t, err)
	_, err = RetireItem(w.g, vest.ID, "Not used any more", false)
	require.NoError(t, err)
}

func TestRetireRefusedWhileSomeoneHoldsIt(t *testing.T) {
	w := newInvWorld(t)
	vest := vestOf(t, w, 10)
	_, err := Issue(w.g, IssueRequest{Name: "Vest", Quantity: 2, HolderType: model.HolderUser, HolderID: w.mia.ID})
	require.NoError(t, err)
	_, err = RetireItem(w.g, vest.ID, "No longer used", true)
	require.ErrorContains(t, err, "still out")
	require.ErrorContains(t, err, "mia T has 2")
	c, err := RetireCheck(w.g, vest.ID)
	require.NoError(t, err)
	require.NotEmpty(t, c.Blocked)
	var it model.Item
	w.db.First(&it, vest.ID)
	require.True(t, it.Active)
}

func TestRetireRefusedWhileARequestIsWaiting(t *testing.T) {
	w := newInvWorld(t)
	vest := vestOf(t, w, 10)
	_, err := CreateRequest(w.admin, w.op.ID, []LineIn{{Name: "Vest", Quantity: 2}}, "")
	require.NoError(t, err)
	_, err = RetireItem(w.g, vest.ID, "No longer used", true)
	require.ErrorContains(t, err, "waiting for a decision")
}

func TestRetireOneNumberedRadioLeavesTheOthers(t *testing.T) {
	w := newInvWorld(t)
	r, err := AddStock(w.g, AddStockRequest{Name: "Radio", Quantity: 2, Kind: "tracked"})
	require.NoError(t, err)
	_, err = CreateRequest(w.admin, w.op.ID, []LineIn{{Name: "Radio", Quantity: 1}}, "")
	require.NoError(t, err)
	_, err = RetireItem(w.g, r.Items[0].ID, "Broken beyond repair", true)
	require.NoError(t, err, "another Radio remains for the waiting request")
	items, _ := ListItems(w.g, "", "")
	require.Len(t, items, 1)
	_, err = RetireItem(w.g, r.Items[1].ID, "Broken beyond repair", true)
	require.ErrorContains(t, err, "waiting for a decision", "the last Radio would leave the request with nothing")
	_, err = RestoreItem(w.g, r.Items[0].ID)
	require.NoError(t, err)
	items, _ = ListItems(w.g, "", "")
	require.Len(t, items, 2)
}

func TestRetireOnlyForTheGuardian(t *testing.T) {
	w := newInvWorld(t)
	vest := vestOf(t, w, 1)
	_, err := RetireItem(w.outsider, vest.ID, "No longer used", true)
	require.Error(t, err)
	_, err = RestoreItem(w.outsider, vest.ID)
	require.Error(t, err)
	_, err = ListRetired(w.outsider)
	require.Error(t, err)
}

// ---------------------------------------------------------------- purchase details

func TestParsePriceKobo(t *testing.T) {
	k := func(s string) int64 {
		p, err := ParsePriceKobo(s)
		require.NoError(t, err, s)
		require.NotNil(t, p, s)
		return *p
	}
	require.EqualValues(t, 150000, k("1500"))
	require.EqualValues(t, 150050, k("1,500.50"))
	require.EqualValues(t, 150050, k("₦1500.5"))
	require.EqualValues(t, 5, k("0.05"))
	p, err := ParsePriceKobo("  ")
	require.NoError(t, err)
	require.Nil(t, p)
	for _, bad := range []string{"abc", "12.345", "-5", "0", "0.00", "1e5", "9999999999"} {
		_, err := ParsePriceKobo(bad)
		require.Error(t, err, bad)
	}
}

func TestAddStockKeepsPurchaseDetails(t *testing.T) {
	w := newInvWorld(t)
	today := time.Now().Format("2006-01-02")
	res, err := AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 20, Kind: "counted", PriceNaira: "4,500", Supplier: "  Lagos   Wear ", Invoice: "INV-77", BoughtOn: "2026-10-01"})
	require.NoError(t, err)
	id := res.Items[0].ID
	list, err := Purchases(w.g, id, 0)
	require.NoError(t, err)
	require.Len(t, list, 1)
	require.Equal(t, 20, list[0].Quantity)
	require.EqualValues(t, 450000, *list[0].UnitPriceKobo)
	require.EqualValues(t, 9000000, *list[0].TotalKobo)
	require.Equal(t, "Lagos Wear", list[0].Supplier)
	require.Equal(t, "INV-77", list[0].Invoice)
	require.Equal(t, "2026-10-01", list[0].BoughtOn)

	// no detail given: no purchase row; the count is the same either way
	_, err = AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 5, BoughtOn: today})
	require.NoError(t, err)
	list, _ = Purchases(w.g, id, 0)
	require.Len(t, list, 1)
	require.Equal(t, 25, onHandOf(w.db, id))

	// a supplier alone counts; the date defaults to today
	_, err = AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 2, Supplier: "Market"})
	require.NoError(t, err)
	list, _ = Purchases(w.g, id, 0)
	require.Len(t, list, 2)
	require.Nil(t, list[0].UnitPriceKobo)
	require.Nil(t, list[0].TotalKobo)
	require.Equal(t, today, list[0].BoughtOn)

	// undoing that Add stock takes its purchase off the list
	_, err = Undo(w.g, list[0].MoveID)
	require.NoError(t, err)
	list, _ = Purchases(w.g, id, 0)
	require.Len(t, list, 1)

	_, err = Purchases(w.outsider, id, 0)
	require.Error(t, err)
}

func TestAddStockRefusesBadPurchaseDetails(t *testing.T) {
	w := newInvWorld(t)
	future := time.Now().AddDate(0, 0, 3).Format("2006-01-02")
	for name, req := range map[string]AddStockRequest{
		"future date":  {Name: "Vest", Quantity: 1, Kind: "counted", BoughtOn: future},
		"bad date":     {Name: "Vest", Quantity: 1, Kind: "counted", BoughtOn: "yesterday"},
		"bad price":    {Name: "Vest", Quantity: 1, Kind: "counted", PriceNaira: "cheap"},
		"long name":    {Name: "Vest", Quantity: 1, Kind: "counted", Supplier: strings.Repeat("a", 121)},
		"long receipt": {Name: "Vest", Quantity: 1, Kind: "counted", Invoice: strings.Repeat("1", 61)},
	} {
		_, err := AddStock(w.g, req)
		require.Error(t, err, name)
	}
	var n int64
	w.db.Model(&model.Item{}).Count(&n)
	require.Zero(t, n, "nothing was added")
}

func TestPurchaseRowPerNumberedItem(t *testing.T) {
	w := newInvWorld(t)
	res, err := AddStock(w.g, AddStockRequest{Name: "Radio", Quantity: 3, Kind: "tracked", PriceNaira: "25000", Supplier: "Tech Hub"})
	require.NoError(t, err)
	for _, it := range res.Items {
		list, _ := Purchases(w.g, it.ID, 0)
		require.Len(t, list, 1)
		require.Equal(t, 1, list[0].Quantity)
		require.EqualValues(t, 2500000, *list[0].UnitPriceKobo)
	}
}
