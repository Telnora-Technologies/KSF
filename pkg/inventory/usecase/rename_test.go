package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/inventory/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func strp(s string) *string { return &s }

func TestRenameAnItemKeepsHistoryCountsAndCodes(t *testing.T) {
	w := newInvWorld(t)
	r, err := AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 40, Kind: "counted", Notes: "yellow"})
	require.NoError(t, err)
	id := r.Items[0].ID
	_, err = Issue(w.g, IssueRequest{ItemID: id, Quantity: 5, HolderType: "user", HolderID: w.mia.ID})
	require.NoError(t, err)
	var before model.Item
	require.NoError(t, w.db.First(&before, id).Error)
	var moves int64
	w.db.Model(&model.Move{}).Where("item_id = ?", id).Count(&moves)

	v, err := UpdateItem(w.g, id, UpdateItemRequest{Name: strp("  High   visibility vest ")})
	require.NoError(t, err)
	require.Equal(t, "High visibility vest", v.Name)
	require.Equal(t, before.Code, v.Code, "the code does not change")
	require.Equal(t, 35, v.OnHand, "the count does not change")
	var after model.Item
	require.NoError(t, w.db.First(&after, id).Error)
	require.Equal(t, before.Notes, after.Notes, "nothing is added to the notes")
	var movesAfter int64
	w.db.Model(&model.Move{}).Where("item_id = ?", id).Count(&movesAfter)
	require.Equal(t, moves, movesAfter, "the history stays with the item")

	require.Eventually(t, func() bool { // the audit line is written in the background
		var logs []userModel.Audit
		w.db.Find(&logs)
		for _, a := range logs {
			if strings.Contains(a.Details, "renamed") && strings.Contains(a.Details, "\"Vest\"") {
				return true
			}
		}
		return false
	}, 2*time.Second, 20*time.Millisecond, "the old name is written into the audit line")
}

func TestRenameRefusesEmptyLongAndTakenNames(t *testing.T) {
	w := newInvWorld(t)
	a, err := AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 4, Kind: "counted"})
	require.NoError(t, err)
	b, err := AddStock(w.g, AddStockRequest{Name: "Torch", Quantity: 4, Kind: "counted"})
	require.NoError(t, err)

	_, err = UpdateItem(w.g, a.Items[0].ID, UpdateItemRequest{Name: strp("   ")})
	require.Error(t, err)
	_, err = UpdateItem(w.g, a.Items[0].ID, UpdateItemRequest{Name: strp(strings.Repeat("x", 81))})
	require.Error(t, err)
	_, err = UpdateItem(w.g, a.Items[0].ID, UpdateItemRequest{Name: strp("tORCH")})
	require.EqualError(t, err, "There is already an item called tORCH.")

	// its own name in other letters is fine; a retired item's name is free again
	v, err := UpdateItem(w.g, a.Items[0].ID, UpdateItemRequest{Name: strp("VEST")})
	require.NoError(t, err)
	require.Equal(t, "VEST", v.Name)
	_, err = UpdateItem(w.g, b.Items[0].ID, UpdateItemRequest{Name: strp("Spare torch")})
	require.NoError(t, err)
	_, err = UpdateItem(w.g, a.Items[0].ID, UpdateItemRequest{Name: strp("Torch")})
	require.NoError(t, err, "the name Torch is free after the rename")

	// only the Guardian and the Admin may rename
	_, err = UpdateItem(w.outsider, a.Items[0].ID, UpdateItemRequest{Name: strp("Nope")})
	require.Error(t, err)
	_, err = UpdateItem(w.admin, a.Items[0].ID, UpdateItemRequest{Name: strp("Admin name")})
	require.NoError(t, err)
}

func TestRenameATrackedItemChangesOnlyThatOne(t *testing.T) {
	w := newInvWorld(t)
	r, err := AddStock(w.g, AddStockRequest{Name: "Radio", Quantity: 3, Kind: "tracked"})
	require.NoError(t, err)
	v, err := UpdateItem(w.g, r.Items[1].ID, UpdateItemRequest{Name: strp("Handset 2")})
	require.NoError(t, err)
	require.Equal(t, "Handset 2", v.Name)
	require.Equal(t, "Radio 2", v.Code)
	var n int64
	w.db.Model(&model.Item{}).Where("name = ?", "Radio").Count(&n)
	require.EqualValues(t, 2, n)
}

// A new name may not be the code of another numbered item ("Radio 14"), or two things would answer to one name.
func TestRenameRefusesAnotherNumberedItemsCode(t *testing.T) {
	w := newInvWorld(t)
	r, err := AddStock(w.g, AddStockRequest{Name: "Radio", Quantity: 3, Kind: "tracked"})
	require.NoError(t, err)
	require.GreaterOrEqual(t, len(r.Items), 2)
	first, second := r.Items[0], r.Items[1]
	_, err = UpdateItem(w.g, first.ID, UpdateItemRequest{Name: strp(second.Code)})
	require.EqualError(t, err, "There is already an item called "+second.Code+".")
	// the item's own code is fine
	_, err = UpdateItem(w.g, first.ID, UpdateItemRequest{Name: strp(first.Code)})
	require.NoError(t, err)
}
