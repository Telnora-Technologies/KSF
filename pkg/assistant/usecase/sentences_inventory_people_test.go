package usecase

// The sentence table for the Hand-out desk by sentence (see sentences_harness_test.go and sliceJ_handout.go): several
// things handed to one person, things coming back from one person, and "what is Kemi holding". Only the Guardian and
// the Admin may do this; for everyone else no task starts.

import (
	"strings"
	"testing"

	invModel "github.com/ksf-service/pkg/inventory/model"
	invUsecase "github.com/ksf-service/pkg/inventory/usecase"
	"github.com/stretchr/testify/require"
)

// handoutWorld is the sentence world with numbered radios (Radio 1 ... Radio 20) and a John to hand things to.
func handoutWorld(t *testing.T) sentenceWorld {
	t.Helper()
	w := newSentenceWorld(t)
	require.NoError(t, w.db.Model(&invModel.Item{}).Where("code = ?", "Radio").Update("active", false).Error)
	_, err := invUsecase.AddStock(w.actors["guardian"], invUsecase.AddStockRequest{Name: "Radio", Quantity: 20, Kind: "tracked"})
	require.NoError(t, err)
	asstUser(t, w.db, "John", "Doe", "john")
	return w
}

func TestSentencesInventoryHandoutDesk(t *testing.T) {
	var rows []sentenceCase
	say := func(role, want string, texts ...string) {
		for _, s := range texts {
			rows = append(rows, sc(role, s, want))
		}
	}
	multi := []string{
		"kemi collected 2 radios and a vest",
		"Kemi collected two radios and one vest",
		"give radio 14 and radio 15 to john",
		"give Kemi 2 radios and 3 torches",
		"hand tom two torches and a vest",
		"abeg give mia a radio and 2 vests",
		"john collected radio 3 and radio 4",
		"kemi has collected 3 vests, 2 torches and a radio",
		// spelling slips and Nigerian English
		"kemi collected 2 radios and a vesst",
		"john took 3 torchs and a vest",
		"kemy collected a radio and 2 vests",
		"kemi don collect 2 radios and a vest",
		"please give john 5 torches and 2 vests",
	}
	for _, role := range []string{"guardian", "admin"} {
		say(role, "inv2-handout", multi...)
	}
	// one thing: the single-item hand-out
	say("guardian", "inv-issue", "kemi collected a radio", "tom took a torch", "give Kemi a radio", "issue 10 vests to Mia")
	// two people in one sentence, or an operation: where they always went
	say("guardian", "inv-issue", "issue 2 radios to Kemi and 2 torches to Tom")
	say("guardian", "inv-return-op", "take back all the equipment from Ops Rising", "collect everything from Ops Rising")

	back := []string{
		"kemi returned the radios and the vests",
		"tom brought back the vest and the torch",
		"kemi returned everything",
		"take back everything from kemi",
		"mark all of kemi's things returned",
		"john gave back all the equipment",
		"kemi has returned 2 vests and a torch",
		"kemy returned evrything",
	}
	for _, role := range []string{"guardian", "admin"} {
		say(role, "inv2-takeback", back[:7]...)
	}
	say("guardian", "inv2-takeback", back[7])
	say("guardian", "inv-return", "mark kemi's radios returned", "mark kemis vests as returned", "kemi returned the vest", "Mia has returned the vests", "take back 2 torches from Kemi")
	say("admin", "inv-return", "mark kemi's radios returned")

	holding := []string{
		"what is kemi holding",
		"what is kemi carrying",
		"what has kemi collected",
		"what does tom have",
		"what equipment does mia have",
		"show me what Mia has",
		"what is kemi holdin",
		"wetin kemi dey carry",
	}
	for _, role := range []string{"guardian", "admin"} {
		say(role, "inv-who-has", holding[:7]...)
	}
	say("guardian", "inv-who-has", holding[7])

	// everyone else: nothing of the store starts
	for _, role := range []string{"secretary", "lead", "gideon", "member", "me", "traffic"} {
		say(role, "", "kemi collected 2 radios and a vest", "give radio 14 and radio 15 to john", "kemi returned everything", "mark kemi's radios returned")
	}
	for _, role := range []string{"secretary", "me", "traffic"} {
		say(role, "", "what is kemi holding", "take back everything from kemi")
	}
	t.Logf("rows: %d", len(rows))
	w := handoutWorld(t)
	misses, todo, _ := runSentences(t, w, rows)
	t.Logf("%d sentences, %d misses, %d todo", len(rows), len(misses), len(todo))
	if len(todo) > 0 {
		t.Logf("todo:\n  %s", strings.Join(todo, "\n  "))
	}
	if len(misses) > 0 {
		t.Errorf("%d sentence(s) reached the wrong task:\n  %s", len(misses), strings.Join(misses, "\n  "))
	}
}
