package usecase

// Sentences for "payee confirms by link": the Finance holders get three answers (did somebody confirm, which are not
// confirmed, make a link = a pointer only); every other role gets nothing. The link itself is never made, shown or
// stored by the Assistant.

import (
	"strings"
	"testing"

	"github.com/ksf-service/pkg/assistant/model"
	finModel "github.com/ksf-service/pkg/finance/model"
	finUsecase "github.com/ksf-service/pkg/finance/usecase"
	"github.com/stretchr/testify/require"
)

func TestSentencesFinanceConfirm(t *testing.T) {
	var f finRows

	f.both("fin-confirm-who",
		"did musa confirm", "did musa confirm the voucher", "has musa confirmed", "has musa confirmed the payment", "did kemi confirm her advance", "did the fuel station confirm",
		"did mama put confirm the voucher", "has the electrician confirmed", "did musa fuel confirm receiving the money", "have they confirmed the voucher for musa",
		"did kemi confirm the advance slip", "has kemi confirmed", "did musa acknowledge the payment", "did musa respond to the link", "confirmation from musa",
		"did musa confirm yet", "has musa confirmed yet", "did musa already confirm",
	)
	f.holder("fin-confirm-who", "abeg did musa confirm", "pls has musa confirmed the voucher", "did musa confrim", "did musa confirmed")

	f.both("fin-confirm-list",
		"which vouchers are not confirmed", "which vouchers have not been confirmed", "which payments are not confirmed", "who has not confirmed", "who has not confirmed their voucher",
		"unconfirmed vouchers", "show unconfirmed vouchers", "list the vouchers not confirmed", "which advance slips are not confirmed", "any vouchers waiting for confirmation",
		"what vouchers are still waiting to be confirmed", "which payees have not confirmed", "confirmations pending", "show me payments not yet confirmed", "vouchers not confirmed",
		"which advances have not been confirmed yet", "how many vouchers are not confirmed", "who is yet to confirm", "waiting for confirmation",
	)
	f.holder("fin-confirm-list", "abeg which vouchers are not confirmed", "wich vouchers are not confirmed")

	f.both("fin-confirm-make",
		"make a confirm link for PV-2026-0001", "get a confirm link for musa", "i need a confirm link", "create a confirm link for the voucher", "generate a confirmation link for AS-2026-0001",
		"send musa a link to confirm", "make a link for musa to confirm the payment", "i want a link so musa can confirm", "give me a confirm link for the advance slip for kemi",
		"confirm link for PV-2026-0001", "make a confirmation link", "resend the confirm link for musa",
	)
	f.holder("fin-confirm-make", "abeg make a confirm link for musa", "mek a confirm link for the voucher")

	// ---------------------------------------------------------------- the papers keep their own flows
	f.both("fin-doc", "print the payment voucher for musa", "advance slip for kemi", "reprint PV-2026-0001", "give me the advance slip for kemi")
	f.both("fin-doc-show", "show me voucher PV-2026-0001", "show the last advance slip")
	f.both("fin-pay", "paid musa 15k for fuel")
	f.both("fin-receipts", "which receipts are missing")
	f.both("", "how do i make a confirm link", "how do i get a confirm link for a voucher")

	// ---------------------------------------------------------------- everybody else gets nothing
	money := []string{"make a confirm link for PV-2026-0001", "which vouchers are not confirmed", "show unconfirmed vouchers", "get a confirm link for musa"}
	f.others("", []string{"admin", "gideon", "guardian", "secretary", "me", "traffic", "lead", "member"}, money...)

	t.Logf("rows: %d", len(f.rows))
	require.GreaterOrEqual(t, len(f.rows), 100)
	w := financeSentenceWorld(t)
	misses, todo, _ := runSentences(t, w.sentenceWorld, f.rows)
	t.Logf("%d sentences, %d misses, %d todo", len(f.rows), len(misses), len(todo))
	if len(misses) > 0 {
		t.Errorf("%d sentence(s) reached the wrong task:\n  %s", len(misses), strings.Join(misses, "\n  "))
	}
}

// confirmWorld has two issued vouchers: one for Musa (a link was made and confirmed) and one for Sade (nothing yet).
func confirmWorld(t *testing.T) (financeWorld, string) {
	t.Helper()
	w := newFinanceWorld(t)
	musa := w.pay(t, "Musa Fuel", 2000000, "Transport", 0)
	sade := w.pay(t, "Sade Power", 750000, "Transport", 0)
	_, err := finUsecase.IssueDocument(w.fin1, "voucher", musa.ID, "")
	require.NoError(t, err)
	_, err = finUsecase.IssueDocument(w.fin1, "voucher", sade.ID, "")
	require.NoError(t, err)
	made, err := finUsecase.MakeConfirmLink(w.fin1, "voucher", musa.ID)
	require.NoError(t, err)
	return w, made.URL[strings.LastIndex(made.URL, "/")+1:]
}

func TestFinConfirmAnswersAndNeverShowsALink(t *testing.T) {
	w, tok := confirmWorld(t)

	r := w.start(t, "fin1", "did musa confirm")
	require.Equal(t, "fin-confirm-who", r.Flow)
	require.Contains(t, all(r), "Not yet")
	require.Contains(t, all(r), "PV-")
	require.Contains(t, all(r), "still waiting")

	r = w.start(t, "fin1", "which vouchers are not confirmed")
	require.Equal(t, "fin-confirm-list", r.Flow)
	require.Contains(t, all(r), "2 not confirmed yet")
	require.Contains(t, all(r), "Sade Power")
	require.Contains(t, all(r), "no link made")

	_, err := finUsecase.RespondToConfirmLink(tok, finUsecase.ConfirmAnswer{Action: "confirm", Name: "Musa Ibrahim"}, finUsecase.ConfirmMeta{})
	require.NoError(t, err)
	r = w.start(t, "fin1", "did musa confirm")
	require.Contains(t, all(r), "Yes. Musa Ibrahim confirmed the voucher PV-")
	r = w.start(t, "fin1", "which vouchers are not confirmed")
	require.Contains(t, all(r), "Sade Power")
	require.NotContains(t, all(r), "Musa Fuel")
	r = w.start(t, "fin1", "did bola confirm")
	require.Contains(t, all(r), "I find no payment voucher or advance slip that was issued to Bola")

	// Asking for a link only points to the Documents screen; no link exists in any answer or in the saved history.
	r = w.start(t, "fin1", "make a confirm link for PV-2026-0002")
	require.Equal(t, "fin-confirm-make", r.Flow)
	require.Contains(t, all(r), "Finance > Documents")
	require.Contains(t, all(r), "Get confirm link")
	require.NotContains(t, all(r), "/confirm/")
	require.NotContains(t, all(r), "http")
	var open int64
	w.db.Model(&finModel.ConfirmLink{}).Where("status = ?", finModel.ConfirmOpen).Count(&open)
	require.Zero(t, open, "the Assistant made no link")
	var n int64
	w.db.Model(&finModel.ConfirmLink{}).Count(&n)
	require.EqualValues(t, 1, n)
}

func TestFinConfirmIsHoldersOnly(t *testing.T) {
	w, _ := confirmWorld(t)
	for _, who := range []string{"admin", "gideon", "guardian", "secretary", "me", "member"} {
		for _, text := range []string{"which vouchers are not confirmed", "make a confirm link for PV-2026-0001"} {
			r := w.start(t, who, text)
			require.NotContains(t, r.Flow, "fin-confirm", who+": "+text)
			require.NotContains(t, all(r), "Musa Fuel", who)
			require.NotContains(t, all(r), "20,000", who)
		}
	}
	_ = model.Response{}
}
