package usecase

import (
	"testing"

	"github.com/ksf-service/pkg/assistant/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	"github.com/stretchr/testify/require"
)

func TestSeveralActionsFromOneSentenceNeedOnlyOneYes(t *testing.T) {
	w := newLookupWorld(t)
	r := send(t, w.admin, model.Response{}, "ask ops michael for a routine check and archive ops michael", "", false)
	require.Contains(t, said(r), "say Yes once")
	require.Equal(t, "note", r.Ask.Field, "the first action still asks what it is missing")
	require.False(t, r.NeedsConfirm)

	// skip the note: the first step is put aside, the second begins (nothing is done yet)
	r = send(t, w.admin, r, "", model.Skip, false)
	require.Contains(t, said(r), "Step 1 is ready")
	require.Equal(t, "change-operation", r.Flow, said(r))
	var n int64
	w.db.Model(&rcModel.Request{}).Count(&n)
	require.Zero(t, n, "nothing is done before the one Yes")

	// the second action reaches its summary: one combined summary lists both
	for r.Ask != nil {
		r = send(t, w.admin, r, "", r.Ask.Options[0].Value, false)
	}
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, said(r), "check all 2 steps")
	joined := ""
	for _, l := range r.Summary {
		joined += l + "\n"
	}
	require.Contains(t, joined, "1. Ask everyone on an operation for a routine check")
	require.Contains(t, joined, "2. Start, end, cancel, archive or reactivate an operation")
	require.Contains(t, joined, "One Yes does all of these")

	r = send(t, w.admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "All 2 steps were carried out")
	w.db.Model(&rcModel.Request{}).Count(&n)
	require.EqualValues(t, 1, n, "step 1 was done")
	var op opModel.Operations
	require.NoError(t, w.db.First(&op, w.michael.ID).Error)
	require.Equal(t, opModel.OperationStatusArchived, op.Status, "step 2 was done")

	// the same Yes again does nothing more
	again := send(t, w.admin, model.Response{Flow: r.Flow, Fields: r.Fields}, "", "", true)
	require.NotContains(t, said(again), "All 2 steps")
}

func TestAPlanThatCannotGoAheadDoesNothing(t *testing.T) {
	w := newLookupWorld(t)
	r := send(t, w.admin, model.Response{}, "ask ops michael for a routine check and archive ops michael", "", false)
	r = send(t, w.admin, r, "", model.Skip, false)
	for r.Ask != nil {
		r = send(t, w.admin, r, "", r.Ask.Options[0].Value, false)
	}
	require.True(t, r.NeedsConfirm, said(r))
	// while the summary is on screen, the operation is archived by someone else: step 1 can no longer be done
	require.NoError(t, w.db.Model(&opModel.Operations{}).Where("id = ?", w.michael.ID).Update("status", opModel.OperationStatusArchived).Error)
	r = send(t, w.admin, r, "", "", true)
	require.True(t, r.Done)
	require.Contains(t, said(r), "cannot go ahead any more")
	require.Contains(t, said(r), "Nothing was done")
	var n int64
	w.db.Model(&rcModel.Request{}).Count(&n)
	require.Zero(t, n)
}

func TestAYesWithoutTheCombinedSummaryIsNotTrusted(t *testing.T) {
	w := newLookupWorld(t)
	r := send(t, w.admin, model.Response{}, "ask ops michael for a routine check and archive ops michael", "", false)
	r = send(t, w.admin, r, "", model.Skip, false)
	for r.Ask != nil {
		r = send(t, w.admin, r, "", r.Ask.Options[0].Value, false)
	}
	require.True(t, r.NeedsConfirm)
	forged := model.Response{Flow: r.Flow, Fields: map[string]string{}}
	for k, v := range r.Fields {
		forged.Fields[k] = v
	}
	forged.Fields["plan_id"] = "doesnotexist"
	out := send(t, w.admin, forged, "", "", true)
	require.False(t, out.NeedsConfirm && out.Done)
	var op opModel.Operations
	require.NoError(t, w.db.First(&op, w.michael.ID).Error)
	require.NotEqual(t, opModel.OperationStatusArchived, op.Status, "a made-up plan id does nothing")
}

func TestLookUpsInAPlanKeepTheOldOneByOneWay(t *testing.T) {
	w := newLookupWorld(t)
	r := send(t, w.admin, model.Response{}, "archive ops michael and then list the operations", "", false)
	if r.Flow != "" {
		require.NotContains(t, r.Fields["plan_mode"], "batch", "a look-up in the plan means each action is confirmed on its own")
	}
}
