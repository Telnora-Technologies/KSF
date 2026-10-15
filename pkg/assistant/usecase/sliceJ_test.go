package usecase

import (
	"strings"
	"testing"

	"github.com/ksf-service/pkg/assistant/model"
	invUsecase "github.com/ksf-service/pkg/inventory/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

// settle answers every remaining question with "skip" (or the first person offered), until the summary shows.
func settle(t *testing.T, who userModel.Users, r model.Response) model.Response {
	t.Helper()
	for i := 0; r.Ask != nil && i < 8; i++ {
		if r.Ask.Kind == model.KindPerson && len(r.Ask.Options) > 0 {
			r = send(t, who, r, "", r.Ask.Options[0].Value, false)
			continue
		}
		r = send(t, who, r, "", model.Skip, false)
	}
	return r
}

func TestHandoutDeskBySentence(t *testing.T) {
	w := newInvAsstWorld(t)
	_, err := invUsecase.AddStock(w.g, invUsecase.AddStockRequest{Name: "Radio", Quantity: 4, Kind: "tracked"})
	require.NoError(t, err)
	_, err = invUsecase.AddStock(w.g, invUsecase.AddStockRequest{Name: "Vest", Quantity: 20, Kind: "counted"})
	require.NoError(t, err)

	// "collected" = in person: received at once, nothing pending for her
	r := say(t, w.g, "mia obi collected 2 radios and a vest")
	require.Equal(t, "inv2-handout", r.Flow, said(r))
	require.Contains(t, said(r), "collected in person")
	r = settle(t, w.g, r)
	require.Contains(t, strings.Join(r.Summary, " "), "Hand out 2 Radio and 1 Vest to Mia Obi")
	require.Contains(t, strings.Join(r.Summary, " "), "collected it in person")
	r = yes(t, w.g, r)
	require.Contains(t, said(r), "Handed out")
	pend, _ := invUsecase.PendingHandovers(w.mia)
	require.Empty(t, pend)
	require.Equal(t, 19, stock(t, w, "Vest"))

	// "give ... to ..." keeps the confirm-by-receiver behaviour
	r = say(t, w.g, "give 2 vests and a radio to mia obi")
	require.Equal(t, "inv2-handout", r.Flow, said(r))
	r = settle(t, w.g, r)
	require.Contains(t, strings.Join(r.Summary, " "), "notice to confirm")
	r = yes(t, w.g, r)
	pend, _ = invUsecase.PendingHandovers(w.mia)
	require.Len(t, pend, 1)

	// what is she holding
	r = say(t, w.g, "what is mia obi holding")
	require.Equal(t, "inv-who-has", r.Flow, said(r))
	require.Contains(t, said(r), "Mia Obi is holding 6 things")
	require.Contains(t, said(r), "waiting for Mia to confirm")

	// several things back in one action
	r = say(t, w.g, "mia obi returned the radios and the vests")
	require.Equal(t, "inv2-takeback", r.Flow, said(r))
	r = settle(t, w.g, r)
	require.Contains(t, strings.Join(r.Summary, " "), "Take back from Mia Obi")
	r = yes(t, w.g, r)
	require.Contains(t, said(r), "Took back")
	require.Equal(t, 20, stock(t, w, "Vest"))
	r = say(t, w.g, "what is mia obi holding")
	require.Contains(t, said(r), "not holding anything")

	// one thing coming back: everything she holds of it, without being asked how many
	_, err = invUsecase.HandOut(w.g, invUsecase.HandOutRequest{UserID: w.mia.ID, Lines: []invUsecase.HandOutLine{{Name: "Vest", Quantity: 5}}})
	require.NoError(t, err)
	r = say(t, w.g, "mark mia's vests returned")
	require.Equal(t, "inv-return", r.Flow, said(r))
	require.Contains(t, said(r), "holds 5 Vest")
	r = settle(t, w.g, r)
	require.Contains(t, strings.Join(r.Summary, " "), "Take back 5 Vest")
	yes(t, w.g, r)
	require.Equal(t, 20, stock(t, w, "Vest"))

	// one thing collected, in person, through the single-item flow
	r = say(t, w.g, "mia obi took a radio")
	require.Equal(t, "inv-issue", r.Flow, said(r))
	r = settle(t, w.g, r)
	require.Contains(t, strings.Join(r.Summary, " "), "collected it in person")
	yes(t, w.g, r)
	pend, _ = invUsecase.PendingHandovers(w.mia)
	// Everything handed out earlier was taken back, so nothing is left to confirm (an old handover whose items the
	// person no longer holds is not shown any more), and the radio she took in person never waits.
	require.Empty(t, pend, "taken-back handovers and the radio she took in person do not wait for her confirmation")
	for _, p := range pend {
		require.NotContains(t, p.Text, "Radio 4")
	}

	// a plain team member cannot use any of it
	r = say(t, w.mia, "mia obi collected 2 radios and a vest")
	require.NotEqual(t, "inv2-handout", r.Flow)
}
