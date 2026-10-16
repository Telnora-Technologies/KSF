package usecase

import (
	"strings"
	"testing"

	"github.com/ksf-service/pkg/assistant/model"
	invModel "github.com/ksf-service/pkg/inventory/model"
	invUsecase "github.com/ksf-service/pkg/inventory/usecase"
	"github.com/stretchr/testify/require"
)

func TestUpdateTheCountBySentenceWithAReason(t *testing.T) {
	w := newInvAsstWorld(t)
	scStoreItem(t, w, "Vest", "Vest", invModel.KindCounted, 60)

	r := say(t, w.g, "update vests to 20 because we counted again")
	require.Equal(t, "inv2-count-item", r.Flow, said(r))
	require.Equal(t, "20", r.Fields["counted"])
	require.Equal(t, "we counted again", r.Fields["reason"])
	require.True(t, r.NeedsConfirm, "item, number and reason were all in the sentence: it goes straight to the summary")
	require.Contains(t, strings.Join(r.Summary, " "), "the books say 60, you counted 20, so I record -40")
	require.Equal(t, 60, stock(t, w, "Vest"), "nothing happens before Yes")

	r = yes(t, w.g, r)
	require.Contains(t, said(r), "Vest count changed from 60 to 20. Reason: we counted again.")
	require.Equal(t, 20, stock(t, w, "Vest"))
	var mv invModel.Move
	require.NoError(t, w.db.Where("kind = ?", invModel.MoveAdjust).First(&mv).Error)
	require.Equal(t, "we counted again", mv.Note)
	// and it can be undone
	require.NotEmpty(t, r.Menu)
	require.Equal(t, "inv-undo", r.Menu[0].Flow)
}

func TestUpdateTheCountAsksWhyAndTheButtonUsesTheDefault(t *testing.T) {
	w := newInvAsstWorld(t)
	scStoreItem(t, w, "Vest", "Vest", invModel.KindCounted, 10)
	r := say(t, w.g, "there are 30 vests now")
	require.Equal(t, "inv2-count-item", r.Flow, said(r))
	require.Equal(t, "reason", r.Ask.Field)
	require.Contains(t, r.Ask.Prompt, "Why?")
	require.Contains(t, r.Ask.Prompt, "counted again")
	r = send(t, w.g, r, "", model.Skip, false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, strings.Join(r.Summary, " "), "Updated through the Assistant")
	r = yes(t, w.g, r)
	require.Equal(t, 30, stock(t, w, "Vest"))
	var mv invModel.Move
	require.NoError(t, w.db.Where("kind = ?", invModel.MoveAdjust).First(&mv).Error)
	require.Equal(t, "Updated through the Assistant", mv.Note)
}

func TestUpdateTheCountByNameAndCodeOfACountedItem(t *testing.T) {
	w := newInvAsstWorld(t)
	scStoreItem(t, w, "Radio 001", "Radio 001", invModel.KindCounted, 4)
	r := say(t, w.admin, "update radio 001 to 50")
	require.Equal(t, "inv2-count-item", r.Flow, said(r))
	require.Equal(t, "Radio 001", r.Fields["item"])
	require.Equal(t, "50", r.Fields["counted"])
	r = send(t, w.admin, r, "counted again", "", false)
	r = yes(t, w.admin, r)
	require.Equal(t, 50, stock(t, w, "Radio 001"))
}

func TestACountedPieceWithACodeIsExplainedNotCounted(t *testing.T) {
	w := newInvAsstWorld(t)
	_, err := invUsecase.AddStock(w.g, invUsecase.AddStockRequest{Name: "Drone", Quantity: 2, Kind: "tracked"})
	require.NoError(t, err)
	r := say(t, w.g, "update drone 1 to 50")
	require.Equal(t, "inv-count-single", r.Flow, said(r))
	require.Contains(t, said(r), "one single piece")
	var flows []string
	for _, o := range r.Menu {
		flows = append(flows, o.Flow)
	}
	require.Contains(t, flows, "inv-return")
	require.Contains(t, flows, "inv-lost")
	require.Contains(t, flows, "inv-writeoff")
	require.Equal(t, 2, stock(t, w, "Drone"), "nothing changed")

	// the same through the questions: typing the code is explained too
	r = scDo(t, w.g, "inv2-count-item", "Drone 1")
	require.Contains(t, said(r), "one single piece")
}

func TestSeveralItemsWithTheSameNameAreNeverGuessed(t *testing.T) {
	w := newInvAsstWorld(t)
	_, err := invUsecase.AddStock(w.g, invUsecase.AddStockRequest{Name: "Drone", Quantity: 2, Kind: "tracked"})
	require.NoError(t, err)
	r := say(t, w.g, "update drones to 12")
	require.Equal(t, "inv2-count-item", r.Flow, said(r))
	require.Empty(t, r.Fields["item"], "it asks which one")
	require.Equal(t, "item", r.Ask.Field)
}

func TestOnlyTheGuardianAndTheAdminChangeCounts(t *testing.T) {
	w := newInvAsstWorld(t)
	scStoreItem(t, w, "Vest", "Vest", invModel.KindCounted, 10)
	r := say(t, w.mia, "update vests to 20")
	require.Empty(t, r.Flow, said(r))
	r = say(t, w.lead, "there are 30 vests now")
	require.Empty(t, r.Flow, said(r))
	_, err := Message(w.mia, model.Request{Flow: "inv2-count-item", Fields: map[string]string{"item": "Vest", "counted": "20"}, Confirm: true})
	require.Error(t, err)
	require.Equal(t, 10, stock(t, w, "Vest"))
}

// ---------------------------------------------------------------- retire

func TestDeleteMeansRetireAndAsksTwiceWhenTheStoreHasSome(t *testing.T) {
	w := newInvAsstWorld(t)
	vest := scStoreItem(t, w, "Vest", "Vest", invModel.KindCounted, 40)
	r := say(t, w.g, "delete the vests because they are worn out")
	require.Equal(t, "inv-retire", r.Flow, said(r))
	require.Contains(t, said(r), "I never erase anything")
	require.Equal(t, "Vest", r.Fields["item"])
	require.Equal(t, "they are worn out", r.Fields["reason"])
	// the store has 40: the second, explicit question
	require.Equal(t, "stock_ok", r.Ask.Field)
	require.Equal(t, "This hides 40 Vest from the store (they stay in the history). Retire it?", r.Ask.Prompt)
	r = send(t, w.g, r, "", "yes", false)
	require.True(t, r.NeedsConfirm, said(r))
	sum := strings.Join(r.Summary, " ")
	require.Contains(t, sum, "This takes it off the lists. Nothing is erased; the history stays.")
	require.Contains(t, sum, "they are worn out")
	var it invModel.Item
	require.NoError(t, w.db.First(&it, vest.ID).Error)
	require.True(t, it.Active, "nothing happens before the last Yes")

	r = yes(t, w.g, r)
	require.Contains(t, said(r), "Vest is retired")
	require.NoError(t, w.db.First(&it, vest.ID).Error)
	require.False(t, it.Active)
	var moves int64
	w.db.Model(&invModel.Move{}).Where("item_id = ?", vest.ID).Count(&moves)
	require.EqualValues(t, 2, moves, "the history stays and gains a line")
	require.Contains(t, said(r), "off the lists")

	// it shows in the retired list and can be brought back by a sentence
	r = say(t, w.g, "show retired items")
	require.Equal(t, "inv-retired-list", r.Flow, said(r))
	require.Contains(t, said(r), "Vest")
	require.Contains(t, said(r), "worn out")
	r = say(t, w.g, "bring back the vests")
	require.Equal(t, "inv-restore", r.Flow, said(r))
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, strings.Join(r.Summary, " "), "40 that were in the store")
	r = yes(t, w.g, r)
	require.Equal(t, 40, stock(t, w, "Vest"))
	require.NoError(t, w.db.First(&it, vest.ID).Error)
	require.True(t, it.Active)
}

func TestSayingNoToTheSecondQuestionChangesNothing(t *testing.T) {
	w := newInvAsstWorld(t)
	vest := scStoreItem(t, w, "Vest", "Vest", invModel.KindCounted, 40)
	r := say(t, w.g, "retire the vests")
	require.Equal(t, "inv-retire", r.Flow, said(r))
	r = send(t, w.g, r, "", model.Skip, false) // no special reason
	require.Equal(t, "stock_ok", r.Ask.Field)
	r = send(t, w.g, r, "", "no", false)
	r = yes(t, w.g, r)
	require.Contains(t, said(r), "Nothing was changed")
	var it invModel.Item
	require.NoError(t, w.db.First(&it, vest.ID).Error)
	require.True(t, it.Active)
}

func TestRetireUsesTheDefaultReasonAndNeedsNoSecondQuestionForAnEmptyItem(t *testing.T) {
	w := newInvAsstWorld(t)
	cone := scStoreItem(t, w, "Cone", "Cone", invModel.KindCounted, 0)
	r := say(t, w.admin, "delete cone")
	require.Equal(t, "inv-retire", r.Flow, said(r))
	require.Equal(t, "reason", r.Ask.Field)
	r = send(t, w.admin, r, "", model.Skip, false)
	require.True(t, r.NeedsConfirm, "nothing in the store: no second question: "+said(r))
	require.Contains(t, strings.Join(r.Summary, " "), "Retired through the Assistant")
	r = yes(t, w.admin, r)
	var mv invModel.Move
	require.NoError(t, w.db.Where("item_id = ? AND note LIKE ?", cone.ID, "Retired: %").First(&mv).Error)
	require.Equal(t, "Retired: Retired through the Assistant", mv.Note)
}

func TestRetireIsRefusedWhileSomeoneHoldsIt(t *testing.T) {
	w := newInvAsstWorld(t)
	vest := scStoreItem(t, w, "Vest", "Vest", invModel.KindCounted, 10)
	_, err := invUsecase.Issue(w.g, invUsecase.IssueRequest{Name: "Vest", Quantity: 3, HolderType: invModel.HolderUser, HolderID: w.mia.ID})
	require.NoError(t, err)
	r := say(t, w.g, "delete the vests")
	require.Equal(t, "inv-retire", r.Flow, said(r))
	require.Contains(t, said(r), "still out")
	require.Contains(t, said(r), "Mia Obi has 3")
	require.Empty(t, r.Fields["item"], "it does not carry on with that item")
	// even if the name is typed as the answer
	r = send(t, w.g, r, "Vest", "", false)
	require.Contains(t, said(r), "still out")
	var it invModel.Item
	require.NoError(t, w.db.First(&it, vest.ID).Error)
	require.True(t, it.Active)
}

func TestOtherPeopleCannotRetireAndStillGetTheNeverDeleteAnswer(t *testing.T) {
	w := newInvAsstWorld(t)
	vest := scStoreItem(t, w, "Vest", "Vest", invModel.KindCounted, 10)
	r := say(t, w.mia, "delete the vests")
	require.Empty(t, r.Flow)
	require.Contains(t, said(r), "I never delete anything")
	_, err := Message(w.lead, model.Request{Flow: "inv-retire", Fields: map[string]string{"item": "Vest"}, Confirm: true})
	require.Error(t, err)
	var it invModel.Item
	require.NoError(t, w.db.First(&it, vest.ID).Error)
	require.True(t, it.Active)
}
