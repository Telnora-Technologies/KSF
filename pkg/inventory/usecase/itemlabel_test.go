package usecase

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/ksf-service/pkg/inventory/model"
	"github.com/stretchr/testify/require"
)

func TestItemLabel(t *testing.T) {
	cases := []struct {
		name, code, want string
	}{
		{"Vest", "Vest", "Vest"},
		{"Radio", "Radio 3", "Radio 3"},
		{"walkie 3", "Radio 3", "walkie 3 (Radio 3)"},
		{"", "Radio 3", "Radio 3"},
		// a rename that is only the first letters of the code is a different name: both are shown
		{"Radio 1", "Radio 14", "Radio 1 (Radio 14)"},
		{"Rad", "Radio 3", "Rad (Radio 3)"},
		{"radio", "Radio 3", "Radio 3"},
		{"Radio", "Radio-3", "Radio-3"},
	}
	for _, c := range cases {
		if got := itemLabel(model.Item{Name: c.name, Code: c.code}); got != c.want {
			t.Errorf("itemLabel(%q,%q) = %q, want %q", c.name, c.code, got, c.want)
		}
	}
}

// A renamed item always shows its name with the code beside it, even when the new name is just the code's own word.
func TestItemLabelRenamed(t *testing.T) {
	cases := []struct {
		name, code, want string
		renamed          bool
	}{
		{"Radio", "Radio 3", "Radio (Radio 3)", true},
		{"radio", "Radio 3", "radio (Radio 3)", true},
		{"Radio", "Radio 3", "Radio 3", false},
		{"Vest", "Vest", "Vest", true},
		{"vest", "VEST", "VEST", true},
		{"walkie 3", "Radio 3", "walkie 3 (Radio 3)", true},
	}
	for _, c := range cases {
		if got := itemLabel(model.Item{Name: c.name, Code: c.code, Renamed: c.renamed}); got != c.want {
			t.Errorf("itemLabel(%q,%q,renamed=%v) = %q, want %q", c.name, c.code, c.renamed, got, c.want)
		}
	}
}

func TestRenamingSetsTheRenamedFlagAndItIsSent(t *testing.T) {
	w := newInvWorld(t)
	r, err := AddStock(w.g, AddStockRequest{Name: "Radio", Quantity: 2, Kind: "tracked"})
	require.NoError(t, err)
	it := r.Items[1]
	require.False(t, it.Renamed, "a new item is not renamed")

	// the other radio is renamed first so the plain word "Radio" is free; then this one is renamed away and back to
	// exactly the type word: the flag stays on and the label shows both
	_, err = UpdateItem(w.g, r.Items[0].ID, UpdateItemRequest{Name: strp("Spare set")})
	require.NoError(t, err)
	_, err = UpdateItem(w.g, it.ID, UpdateItemRequest{Name: strp("Handset")})
	require.NoError(t, err)
	v, err := UpdateItem(w.g, it.ID, UpdateItemRequest{Name: strp("Radio")})
	require.NoError(t, err)
	require.True(t, v.Renamed)
	require.Equal(t, "Radio (Radio 2)", itemLabel(v.Item))
	b, _ := json.Marshal(v)
	require.True(t, strings.Contains(string(b), `"renamed":true`), string(b))

	// the other radio was renamed too; saving without a name change does not set it
	var other model.Item
	require.NoError(t, w.db.First(&other, r.Items[0].ID).Error)
	require.True(t, other.Renamed)
	// a new item is not renamed, and saving without a name change does not set the flag
	r2, err := AddStock(w.g, AddStockRequest{Name: "Torch", Quantity: 1, Kind: "counted"})
	require.NoError(t, err)
	v2, err := UpdateItem(w.g, r2.Items[0].ID, UpdateItemRequest{Notes: strp("spare")})
	require.NoError(t, err)
	require.False(t, v2.Renamed)
	b2, _ := json.Marshal(v2)
	require.True(t, strings.Contains(string(b2), `"renamed":false`), string(b2))

	// the hand-out desk / people page / holdings carry it too
	_, err = Issue(w.g, IssueRequest{ItemID: it.ID, Quantity: 1, HolderType: "user", HolderID: w.mia.ID})
	require.NoError(t, err)
	hs, err := PreviewPersonHoldings(w.mia.ID)
	require.NoError(t, err)
	require.Len(t, hs, 1)
	require.True(t, hs[0].ItemRenamed)
	hb, _ := json.Marshal(hs[0])
	require.True(t, strings.Contains(string(hb), `"item_renamed":true`), string(hb))
}
