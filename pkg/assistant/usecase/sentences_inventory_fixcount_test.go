package usecase

// The sentence table for updating an item's count, retiring ("deleting") an item and bringing it back
// (see sentences_harness_test.go).

import (
	"strings"
	"testing"

	invUsecase "github.com/ksf-service/pkg/inventory/usecase"
	"github.com/stretchr/testify/require"
)

func TestSentencesInventoryFixCount(t *testing.T) {
	g := func(text, want string) sentenceCase { return sc("guardian", text, want) }
	a := func(text, want string) sentenceCase { return sc("admin", text, want) }
	cases := []sentenceCase{
		// ---- update the count of one counted item
		g("update radio 001 to 50", "inv2-count-item"),
		g("update vests to 20", "inv2-count-item"),
		g("update the vests to 20", "inv2-count-item"),
		g("set vest count to 20", "inv2-count-item"),
		g("change the number of torches to 12", "inv2-count-item"),
		g("change the number of vests to twelve", "inv2-count-item"),
		g("there are 30 vests now", "inv2-count-item"),
		g("we now have 30 torches", "inv2-count-item"),
		g("fix vest count 40", "inv2-count-item"),
		g("correct the torch count to 25", "inv2-count-item"),
		g("update vests to 20 because we counted again", "inv2-count-item"),
		g("abeg update vests to 20, reason: bought more", "inv2-count-item"),
		g("set the torch quantity to 18", "inv2-count-item"),
		// typos
		g("updte vests to 20", "inv2-count-item"),
		g("chnage the number of torches to 12", "inv2-count-item"),
		g("set vest cuont to 20", "inv2-count-item"),
		g("fix vest cuont 40", "inv2-count-item"),
		g("upadte the vests to 20", "inv2-count-item"),
		a("update vests to 20", "inv2-count-item"),
		a("there are 30 vests now", "inv2-count-item"),
		a("update radio 001 to 50", "inv2-count-item"),

		// ---- a numbered piece is explained, not counted
		g("update drone 1 to 50", "inv-count-single"),
		g("there are 30 drone 2 now", "inv-count-single"),
		g("set drone 3 count to 5", "inv-count-single"),
		// the name alone could be any of the drones: it asks which
		g("update drones to 5", "inv2-count-item"),

		// ---- these keep going where they always went
		g("i counted 58 vests", "inv2-count-item"),
		g("set the minimum for torches to 10", "inv2-edit-item"),
		g("rename the vests to high visibility vests", "inv2-edit-item"),
		g("how many vests do we have", "inv-stock"),
		g("where is radio 001", "inv-where"),
		g("update vests", ""),
		g("update the incident to 5", ""),
		g("kemi now has 30 vests", "inv2-count-item|"),

		// ---- retire: "delete" hides, nothing is erased
		g("delete radio 001", "inv-retire"),
		g("delete the vests", "inv-retire"),
		g("delete vest", "inv-retire"),
		g("remove item torch from the store", "inv-retire"),
		g("remove the torches from the store", "inv-retire"),
		g("retire the torches", "inv-retire"),
		g("hide the vests", "inv-retire"),
		g("get rid of the vests", "inv-retire"),
		g("deleet the vests", "inv-retire"),
		g("delete drone 2", "inv-retire"),
		g("delete the vests because they are worn out", "inv-retire"),
		a("delete radio 001", "inv-retire"),
		a("retire the torches", "inv-retire"),
		g("delete everything", ""),
		g("delete the incident", ""),

		// ---- bring a retired item back, and see the retired ones
		g("bring back the cones", "inv-restore"),
		g("restore cone", "inv-restore"),
		g("unretire the cones", "inv-restore"),
		g("put the cones back on the list", "inv-restore"),
		a("bring back the cones", "inv-restore"),
		g("show retired items", "inv-retired-list"),
		g("which items are retired", "inv-retired-list"),
		g("what items are hidden", "inv-retired-list"),

		// ---- other roles: nothing starts (and nothing is deleted)
		sc("secretary", "update vests to 20", ""),
		sc("lead", "there are 30 vests now", ""),
		sc("member", "set vest count to 20", ""),
		sc("gideon", "update radio 001 to 50", ""),
		sc("me", "update vests to 20", ""),
		sc("secretary", "delete the vests", ""),
		sc("lead", "delete radio 001", ""),
		sc("member", "retire the torches", ""),
		sc("gideon", "bring back the cones", ""),
		sc("member", "show retired items", ""),
	}
	w := newSentenceWorld(t)
	guardian := w.actors["guardian"]
	for _, s := range []invUsecase.AddStockRequest{
		{Name: "Drone", Quantity: 3, Kind: "tracked"},
		{Name: "Radio 001", Quantity: 4, Kind: "counted"},
		{Name: "Cone", Quantity: 5, Kind: "counted"},
	} {
		_, err := invUsecase.AddStock(guardian, s)
		require.NoError(t, err)
	}
	// the cones are retired (so they can be brought back)
	var cone struct{ ID uint }
	w.db.Table("inventory_items").Select("id").Where("code = ?", "Cone").Scan(&cone)
	_, err := invUsecase.RetireItem(guardian, cone.ID, "No longer used", true)
	require.NoError(t, err)

	misses, todo, _ := runSentences(t, w, cases)
	t.Logf("%d sentences, %d misses, %d todo", len(cases), len(misses), len(todo))
	if len(todo) > 0 {
		t.Logf("todo:\n  %s", strings.Join(todo, "\n  "))
	}
	if len(misses) > 0 {
		t.Errorf("%d sentence(s) reached the wrong task:\n  %s", len(misses), strings.Join(misses, "\n  "))
	}
}
