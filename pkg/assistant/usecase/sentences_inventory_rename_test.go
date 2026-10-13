package usecase

// The sentence table for renaming a store item (see sentences_harness_test.go).

import (
	"strings"
	"testing"

	invUsecase "github.com/ksf-service/pkg/inventory/usecase"
	"github.com/stretchr/testify/require"
)

func TestSentencesInventoryRename(t *testing.T) {
	g := func(text, want string) sentenceCase { return sc("guardian", text, want) }
	a := func(text, want string) sentenceCase { return sc("admin", text, want) }
	cases := []sentenceCase{
		g("rename the vests to high visibility vests", "inv2-edit-item"),
		g("rename vest to safety vest", "inv2-edit-item"),
		g("please rename the vests to high visibility vests", "inv2-edit-item"),
		g("rename radio 14 to handset 14", "inv2-edit-item"),
		g("call radio 14 handset 14", "inv2-edit-item"),
		g("call the vests high visibility vests", "inv2-edit-item"),
		g("call the torches head torches please", "inv2-edit-item"),
		g("change the name of the torch to head torch", "inv2-edit-item"),
		g("change the name of drone 3 to scout 3", "inv2-edit-item"),
		g("call drone 2 scout 2", "inv2-edit-item"),
		g("rename drone 1 to scout 1", "inv2-edit-item"),
		g("edit the name of the vests to bright vests", "inv2-edit-item"),
		g("rename the torch as flashlight", "inv2-edit-item"),
		g("abeg rename the vests to reflective vests", "inv2-edit-item"),
		a("rename the vests to high visibility vests", "inv2-edit-item"),
		a("call radio 14 handset 14", "inv2-edit-item"),
		a("change the name of the torch to head torch", "inv2-edit-item"),

		// ---- these keep going where they always went
		g("where is radio 14", "inv-where"),
		g("how many vests do we have", "inv-stock"),
		g("edit the vest item", "inv2-edit-item"),
		g("set the minimum for torches to 10", "inv2-edit-item"),
		g("change the shelf of the radios", "inv2-edit-item"),
		g("call Kemi", "call-person|"),
		g("rename the vests", "inv2-edit-item|"),

		// ---- other roles: nothing starts
		sc("secretary", "rename the vests to high visibility vests", ""),
		sc("lead", "call radio 14 handset 14", ""),
		sc("member", "rename the torch as flashlight", ""),
		sc("gideon", "change the name of the torch to head torch", ""),
	}
	w := newSentenceWorld(t)
	// numbered single items have codes ("Drone 2"): the world's radios are counted, so add some that are not
	_, err := invUsecase.AddStock(w.actors["guardian"], invUsecase.AddStockRequest{Name: "Drone", Quantity: 3, Kind: "tracked"})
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
