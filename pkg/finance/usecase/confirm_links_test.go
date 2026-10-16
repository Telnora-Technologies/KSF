package usecase

import (
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

// linkWorld has an issued payment voucher for "Musa Fuel" (N20,000) and the address of its confirm link.
type linkWorld struct {
	world
	pay  EntryView
	made ConfirmLinkMade
	tok  string
	mail *fakeMail
}

func tokenOf(t *testing.T, url string) string {
	t.Helper()
	i := strings.LastIndex(url, "/confirm/")
	require.GreaterOrEqual(t, i, 0, url)
	return url[i+len("/confirm/"):]
}

func newLinkWorld(t *testing.T) linkWorld {
	w := docWorld(t)
	lw := linkWorld{world: w, mail: &fakeMail{}}
	t.Cleanup(SetEmailSenderForTest(lw.mail))
	t.Setenv("FINANCE_ALERT_EMAIL", "owner@example.org")
	var err error
	lw.pay, err = w.pay(t, w.cash.ID, "Musa Fuel", "20000", "Transport")
	require.NoError(t, err)
	_, err = IssueDocument(w.steward, "voucher", lw.pay.ID, "")
	require.NoError(t, err)
	lw.made, err = MakeConfirmLink(w.steward, "voucher", lw.pay.ID)
	require.NoError(t, err)
	lw.tok = tokenOf(t, lw.made.URL)
	return lw
}

func (lw linkWorld) confirm(t *testing.T, tok string) (ConfirmResult, error) {
	return RespondToConfirmLink(tok, ConfirmAnswer{Action: "confirm", Name: "Musa Ibrahim"},
		ConfirmMeta{IP: "203.0.113.7", UserAgent: "Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile Safari/537.36"})
}

func (lw linkWorld) pay2(t *testing.T) EntryView {
	p, err := lw.world.pay(t, lw.cash.ID, "Sade Power", "7500", "Transport")
	require.NoError(t, err)
	_, err = IssueDocument(lw.steward, "voucher", p.ID, "")
	require.NoError(t, err)
	return p
}

func mapKeys(m map[string]interface{}) []string {
	var out []string
	for k := range m {
		out = append(out, k)
	}
	return out
}

func TestTheLinkIsRandomAndOnlyItsHashIsKept(t *testing.T) {
	lw := newLinkWorld(t)
	require.Equal(t, "https://koinoniaspecialforces.vercel.app/confirm/"+lw.tok, lw.made.URL)
	require.Len(t, lw.tok, 43, "32 random bytes")
	require.Equal(t, 14, lw.made.Days)
	require.WithinDuration(t, now().Add(14*24*time.Hour), lw.made.ExpiresAt, 2*time.Second)

	// Another link has a different secret.
	again, err := MakeConfirmLink(lw.steward, "voucher", lw.pay.ID)
	require.NoError(t, err)
	tok2 := tokenOf(t, again.URL)
	require.NotEqual(t, lw.tok, tok2)

	// The secret is nowhere in the database; its hash is.
	var rows []model.ConfirmLink
	lw.db.Find(&rows)
	require.Len(t, rows, 2)
	require.Equal(t, HashToken(lw.tok), rows[0].TokenHash)
	require.Len(t, rows[0].TokenHash, 64)
	for _, tbl := range []string{"fin_confirm_links", "fin_audit", "fin_document_issues", "notifications"} {
		var all []map[string]interface{}
		lw.db.Table(tbl).Find(&all)
		raw, _ := json.Marshal(all)
		require.NotContains(t, string(raw), lw.tok, tbl)
		require.NotContains(t, string(raw), tok2, tbl)
	}

	// The Steward can never read it back: not from the status, the document views or the list.
	st, err := ConfirmLinkStatus(lw.steward, "voucher", lw.pay.ID)
	require.NoError(t, err)
	raw, _ := json.Marshal(st)
	require.NotContains(t, string(raw), tok2)
	require.NotContains(t, string(raw), "/confirm/")
	pv, _ := PreviewDocument(lw.steward, "voucher", lw.pay.ID)
	raw, _ = json.Marshal(pv)
	require.NotContains(t, string(raw), tok2)
	list, _ := ListDocuments(lw.steward, DocumentFilter{})
	raw, _ = json.Marshal(list)
	require.NotContains(t, string(raw), tok2)
	require.NotContains(t, string(raw), "token")
	require.NotContains(t, string(raw), "hash")
}

func TestBaseUrlComesFromTheSetting(t *testing.T) {
	lw := newLinkWorld(t)
	t.Setenv("FINANCE_CONFIRM_BASE_URL", "https://pay.example.org/")
	m, err := MakeConfirmLink(lw.steward, "voucher", lw.pay.ID)
	require.NoError(t, err)
	require.True(t, strings.HasPrefix(m.URL, "https://pay.example.org/confirm/"), m.URL)
	t.Setenv("FINANCE_CONFIRM_BASE_URL", "not a url")
	require.Equal(t, DefaultConfirmBaseURL, ConfirmBaseURL())
}

func TestThePayeeSeesOnlyTheFactsTheyNeed(t *testing.T) {
	lw := newLinkWorld(t)
	v, err := PublicConfirmFor(lw.tok)
	require.NoError(t, err)
	require.Equal(t, "Payment voucher", v.KindTitle)
	require.Equal(t, "PV-2026-0001", v.Number)
	require.Equal(t, "Musa Fuel", v.PaidTo)
	require.Equal(t, "NGN 20,000.00", v.AmountNGN)
	require.Equal(t, "Twenty thousand naira only", v.AmountWords)
	require.Equal(t, "open", v.Status)
	require.Equal(t, "the Steward", v.From)
	raw, _ := json.Marshal(v)
	s := strings.ToLower(string(raw))
	for _, banned := range []string{"cash on hand", "account", "balance", "steward t", "bank", "issued_by", "category", "transport"} {
		require.NotContains(t, s, banned)
	}
	var keys map[string]interface{}
	require.NoError(t, json.Unmarshal(raw, &keys))
	require.ElementsMatch(t, []string{"heading", "kind", "kind_title", "number", "date", "party_label", "paid_to", "purpose", "amount_ngn", "amount_words", "from", "status"}, mapKeys(keys))
}

func TestAnAdvanceSlipLinkSaysGivenTo(t *testing.T) {
	w := docWorld(t)
	kemi := finUser(t, w.db, "kemi")
	adv := w.give(t, kemi.ID, "20000", "2026-10-20", true)
	_, err := IssueDocument(w.steward, "advance", adv.ID, "")
	require.NoError(t, err)
	m, err := MakeConfirmLink(w.steward, "advance", adv.ID)
	require.NoError(t, err)
	v, err := PublicConfirmFor(tokenOf(t, m.URL))
	require.NoError(t, err)
	require.Equal(t, "Advance slip", v.KindTitle)
	require.Equal(t, "Given to", v.PartyLabel)
	require.Equal(t, "AS-2026-0001", v.Number)
	_, err = RespondToConfirmLink(tokenOf(t, m.URL), ConfirmAnswer{Action: "confirm", Name: "Kemi Adeyemi"}, ConfirmMeta{})
	require.NoError(t, err)
	st, _ := ConfirmLinkStatus(w.steward, "advance", adv.ID)
	require.Equal(t, "confirmed", st.Status)
}

func TestConfirmWorksOnceAndIsRecordedAndTold(t *testing.T) {
	lw := newLinkWorld(t)
	r, err := lw.confirm(t, lw.tok)
	require.NoError(t, err)
	require.Equal(t, "confirmed", r.Status)

	var l model.ConfirmLink
	require.NoError(t, lw.db.First(&l).Error)
	require.Equal(t, model.ConfirmConfirmed, l.Status)
	require.Equal(t, "Musa Ibrahim", l.TypedName)
	require.NotNil(t, l.RespondedAt)
	require.Len(t, l.ResponseIP, 64)
	require.NotContains(t, l.ResponseIP, "203.0.113.7")
	require.Equal(t, "Android / Chrome", l.ResponseAgent)

	// A second answer, of either kind, is refused with the same plain sentence and changes nothing.
	_, err = lw.confirm(t, lw.tok)
	require.ErrorIs(t, err, ErrConfirmAnswered)
	_, err = RespondToConfirmLink(lw.tok, ConfirmAnswer{Action: "dispute", Name: "Someone"}, ConfirmMeta{})
	require.ErrorIs(t, err, ErrConfirmAnswered)
	require.NoError(t, lw.db.First(&l).Error)
	require.Equal(t, model.ConfirmConfirmed, l.Status)

	// Reopening an answered link shows it as answered.
	v, err := PublicConfirmFor(lw.tok)
	require.NoError(t, err)
	require.Equal(t, "confirmed", v.Status)

	// The Steward sees it on the document and in the list.
	pv, _ := PreviewDocument(lw.steward, "voucher", lw.pay.ID)
	require.Equal(t, "confirmed", pv.PayeeConfirmation.Status)
	require.Equal(t, "Musa Ibrahim", pv.PayeeConfirmation.TypedName)
	page, _ := ListDocuments(lw.steward, DocumentFilter{Kind: "voucher"})
	require.Equal(t, "confirmed", page.Items[0].PayeeConfirmation.Status)

	// Finance's own trail has the lines, and the holder is told in the app, with the amount.
	var a []model.Audit
	lw.db.Where("action IN ?", []string{"confirm_link_made", "payee_confirmed"}).Order("id").Find(&a)
	require.Len(t, a, 2)
	require.Contains(t, a[1].Details, "NGN 20,000.00")
	require.Contains(t, a[1].Details, "PV-2026-0001")
	notes := lw.notes(lw.steward.ID)
	require.Len(t, notes, 1)
	require.Equal(t, "Musa Ibrahim (Musa Fuel) confirmed they received NGN 20,000.00 (PV-2026-0001)", notes[0].Body)
	// Never by email, and never in the shared audit log.
	require.Empty(t, lw.mail.sent)
	var shared int64
	lw.db.Model(&userModel.Audit{}).Count(&shared)
	require.Zero(t, shared)
}

func TestTheNoticeGoesToFinanceHoldersOnly(t *testing.T) {
	lw := newLinkWorld(t)
	admin := finUser(t, lw.db, "theadmin", userModel.ROLE_ADMIN)
	other := finUser(t, lw.db, "second", userModel.ROLE_FINANCE)
	plain := finUser(t, lw.db, "plain")
	_, err := lw.confirm(t, lw.tok)
	require.NoError(t, err)
	require.Len(t, lw.notes(lw.steward.ID), 1)
	require.Len(t, lw.notes(other.ID), 1)
	require.Empty(t, lw.notes(admin.ID))
	require.Empty(t, lw.notes(plain.ID))
}

func TestNameRulesDoNotUseUpTheLink(t *testing.T) {
	lw := newLinkWorld(t)
	for _, bad := range []string{"", " ", "A", strings.Repeat("x", 81)} {
		_, err := RespondToConfirmLink(lw.tok, ConfirmAnswer{Action: "confirm", Name: bad}, ConfirmMeta{})
		var ue UserError
		require.ErrorAs(t, err, &ue, "%q", bad)
	}
	_, err := RespondToConfirmLink(lw.tok, ConfirmAnswer{Action: "maybe", Name: "Musa Ibrahim"}, ConfirmMeta{})
	require.Error(t, err)
	_, err = RespondToConfirmLink(lw.tok, ConfirmAnswer{Action: "dispute", Note: strings.Repeat("n", 256)}, ConfirmMeta{})
	require.Error(t, err)
	// Control characters and extra spaces are cleaned.
	_, err = RespondToConfirmLink(lw.tok, ConfirmAnswer{Action: "confirm", Name: "  Musa \n\t  Ibrahim​ "}, ConfirmMeta{})
	require.NoError(t, err)
	var l model.ConfirmLink
	lw.db.First(&l)
	require.Equal(t, "Musa Ibrahim", l.TypedName)
}

func TestDisputePathAndAFreshLinkAfterwards(t *testing.T) {
	lw := newLinkWorld(t)
	r, err := RespondToConfirmLink(lw.tok, ConfirmAnswer{Action: "dispute", Note: "I was paid 15,000 not 20,000"}, ConfirmMeta{IP: "1.2.3.4", UserAgent: "x"})
	require.NoError(t, err)
	require.Equal(t, "disputed", r.Status)
	st, _ := ConfirmLinkStatus(lw.steward, "voucher", lw.pay.ID)
	require.Equal(t, "disputed", st.Status)
	require.Equal(t, "I was paid 15,000 not 20,000", st.DisputeNote)
	notes := lw.notes(lw.steward.ID)
	require.Len(t, notes, 1)
	require.Contains(t, notes[0].Body, "disputed NGN 20,000.00 (PV-2026-0001)")
	require.Contains(t, notes[0].Body, "I was paid 15,000")
	var a []model.Audit
	lw.db.Where("action = ?", "payee_disputed").Find(&a)
	require.Len(t, a, 1)
	require.Empty(t, lw.mail.sent)

	// A dispute does not block a fresh link; the disputed one stays final.
	m2, err := MakeConfirmLink(lw.steward, "voucher", lw.pay.ID)
	require.NoError(t, err)
	_, err = RespondToConfirmLink(lw.tok, ConfirmAnswer{Action: "confirm", Name: "Musa Ibrahim"}, ConfirmMeta{})
	require.ErrorIs(t, err, ErrConfirmAnswered)
	_, err = lw.confirm(t, tokenOf(t, m2.URL))
	require.NoError(t, err)
}

func TestExpiryAfterFourteenDays(t *testing.T) {
	lw := newLinkWorld(t)
	start := now()
	now = func() time.Time { return start.Add(13*24*time.Hour + 23*time.Hour) }
	_, err := PublicConfirmFor(lw.tok)
	require.NoError(t, err, "still works on day 14")
	now = func() time.Time { return start.Add(14*24*time.Hour + time.Minute) }
	_, err = PublicConfirmFor(lw.tok)
	require.ErrorIs(t, err, ErrConfirmInvalid)
	_, err = lw.confirm(t, lw.tok)
	require.ErrorIs(t, err, ErrConfirmInvalid)
	st, _ := ConfirmLinkStatus(lw.steward, "voucher", lw.pay.ID)
	require.Equal(t, "expired", st.Status)
	// Making a new one afterwards works; the old one is marked expired, not withdrawn.
	_, err = MakeConfirmLink(lw.steward, "voucher", lw.pay.ID)
	require.NoError(t, err)
	var l model.ConfirmLink
	lw.db.First(&l, 1)
	require.Equal(t, model.ConfirmExpired, l.Status)
}

func TestWithdrawAndANewLinkWithdrawsTheOld(t *testing.T) {
	lw := newLinkWorld(t)
	st, err := WithdrawConfirmLink(lw.steward, "voucher", lw.pay.ID)
	require.NoError(t, err)
	require.Equal(t, "withdrawn", st.Status)
	_, err = PublicConfirmFor(lw.tok)
	require.ErrorIs(t, err, ErrConfirmInvalid)
	_, err = lw.confirm(t, lw.tok)
	require.ErrorIs(t, err, ErrConfirmInvalid)
	_, err = WithdrawConfirmLink(lw.steward, "voucher", lw.pay.ID)
	require.EqualError(t, err, "There is no waiting link to take back.")

	m2, err := MakeConfirmLink(lw.steward, "voucher", lw.pay.ID)
	require.NoError(t, err)
	require.False(t, m2.Replaced)
	m3, err := MakeConfirmLink(lw.steward, "voucher", lw.pay.ID)
	require.NoError(t, err)
	require.True(t, m3.Replaced)
	_, err = PublicConfirmFor(tokenOf(t, m2.URL))
	require.ErrorIs(t, err, ErrConfirmInvalid)
	_, err = PublicConfirmFor(tokenOf(t, m3.URL))
	require.NoError(t, err)
	var open int64
	lw.db.Model(&model.ConfirmLink{}).Where("status = ?", model.ConfirmOpen).Count(&open)
	require.EqualValues(t, 1, open, "one open link per document")
	var a []model.Audit
	lw.db.Where("action = ?", "confirm_link_withdrawn").Find(&a)
	require.Len(t, a, 2)
}

func TestACancelledDocumentGetsNoLinkAndItsLinkStops(t *testing.T) {
	lw := newLinkWorld(t)
	_, err := Reverse(lw.steward, lw.pay.ID, "wrong payee")
	require.NoError(t, err)
	_, err = PublicConfirmFor(lw.tok)
	require.ErrorIs(t, err, ErrConfirmInvalid, "a link whose document was cancelled stops working")
	_, err = lw.confirm(t, lw.tok)
	require.ErrorIs(t, err, ErrConfirmInvalid)
	_, err = MakeConfirmLink(lw.steward, "voucher", lw.pay.ID)
	require.EqualError(t, err, "This document was cancelled, so it cannot be confirmed.")

	w := lw.world
	kemi := finUser(t, w.db, "kemi")
	adv := w.give(t, kemi.ID, "5000", "2026-10-20", false)
	_, err = Reverse(w.steward, adv.LedgerID, "mistake")
	require.NoError(t, err)
	_, err = IssueDocument(w.steward, "advance", adv.ID, "")
	require.NoError(t, err)
	_, err = MakeConfirmLink(w.steward, "advance", adv.ID)
	require.EqualError(t, err, "This document was cancelled, so it cannot be confirmed.")
}

func TestOnlyIssuedVouchersAndSlips(t *testing.T) {
	w := docWorld(t)
	inc := w.income(t, w.cash.ID, "Giver", "100")
	_, err := MakeConfirmLink(w.steward, "receipt", inc.ID)
	require.EqualError(t, err, confirmKindsMessage)
	_, err = MakeConfirmLink(w.steward, "nonsense", 1)
	require.Error(t, err)
	p, _ := w.pay(t, w.cash.ID, "Not Issued Yet", "100", "Transport")
	_, err = MakeConfirmLink(w.steward, "voucher", p.ID)
	require.EqualError(t, err, "Issue the document first, then make the link.")
	_, err = MakeConfirmLink(w.steward, "voucher", 9999)
	require.Error(t, err)
	var n int64
	w.db.Model(&model.ConfirmLink{}).Count(&n)
	require.Zero(t, n)
}

func TestEveryBadLinkGetsTheSameAnswer(t *testing.T) {
	lw := newLinkWorld(t)
	m2, _ := MakeConfirmLink(lw.steward, "voucher", lw.pay.ID) // withdraws the first
	cases := map[string]string{
		"unknown":      strings.Repeat("A", 43),
		"wrong length": "short",
		"bad letters":  strings.Repeat("!", 43),
		"empty":        "",
		"withdrawn":    lw.tok,
		"sql":          "' OR 1=1 --",
	}
	for name, tok := range cases {
		_, err := PublicConfirmFor(tok)
		require.EqualError(t, err, "This link is not valid any more. Ask the Steward for a new one.", name)
		require.ErrorIs(t, err, ErrConfirmInvalid, name)
		_, err = RespondToConfirmLink(tok, ConfirmAnswer{Action: "confirm", Name: "Musa Ibrahim"}, ConfirmMeta{})
		require.ErrorIs(t, err, ErrConfirmInvalid, name)
	}
	_, err := PublicConfirmFor(tokenOf(t, m2.URL))
	require.NoError(t, err)
	var n int64
	lw.db.Model(&model.ConfirmLink{}).Where("status = ?", model.ConfirmConfirmed).Count(&n)
	require.Zero(t, n)
}

func TestTwoAnswersAtOnceExactlyOneWins(t *testing.T) {
	lw := newLinkWorld(t)
	var wg sync.WaitGroup
	results := make(chan error, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			act := "confirm"
			if i%2 == 1 {
				act = "dispute"
			}
			_, err := RespondToConfirmLink(lw.tok, ConfirmAnswer{Action: act, Name: fmt.Sprintf("Person %d", i)}, ConfirmMeta{})
			results <- err
		}(i)
	}
	wg.Wait()
	close(results)
	wins, answered := 0, 0
	for err := range results {
		switch {
		case err == nil:
			wins++
		case err == ErrConfirmAnswered:
			answered++
		default:
			t.Fatalf("unexpected: %v", err)
		}
	}
	require.Equal(t, 1, wins)
	require.Equal(t, 7, answered)
	require.Len(t, lw.notes(lw.steward.ID), 1, "one notice, from the one answer that counted")
	var a int64
	lw.db.Model(&model.Audit{}).Where("action IN ?", []string{"payee_confirmed", "payee_disputed"}).Count(&a)
	require.EqualValues(t, 1, a)
}

func TestSeveralNewLinksAtOnceLeaveOneOpen(t *testing.T) {
	lw := newLinkWorld(t)
	var wg sync.WaitGroup
	for i := 0; i < 6; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, _ = MakeConfirmLink(lw.steward, "voucher", lw.pay.ID)
		}()
	}
	wg.Wait()
	var open int64
	lw.db.Model(&model.ConfirmLink{}).Where("status = ?", model.ConfirmOpen).Count(&open)
	require.EqualValues(t, 1, open)
}

func TestOnlyFinanceHoldersUseTheStewardSide(t *testing.T) {
	lw := newLinkWorld(t)
	admin := finUser(t, lw.db, "theadmin", userModel.ROLE_ADMIN)
	plain := finUser(t, lw.db, "plain")
	var before int64
	lw.db.Model(&model.ConfirmLink{}).Count(&before)
	for _, u := range []userModel.Users{admin, plain} {
		_, err := MakeConfirmLink(u, "voucher", lw.pay.ID)
		require.ErrorIs(t, err, ErrNotFinance)
		_, err = ConfirmLinkStatus(u, "voucher", lw.pay.ID)
		require.ErrorIs(t, err, ErrNotFinance)
		_, err = WithdrawConfirmLink(u, "voucher", lw.pay.ID)
		require.ErrorIs(t, err, ErrNotFinance)
		_, err = ListConfirmations(u, false, "", 10)
		require.ErrorIs(t, err, ErrNotFinance)
	}
	var after int64
	lw.db.Model(&model.ConfirmLink{}).Count(&after)
	require.Equal(t, before, after)
}

func TestPdfShowsTheConfirmationLine(t *testing.T) {
	lw := newLinkWorld(t)
	var is model.DocumentIssue
	lw.db.First(&is)
	before, _, err := DocumentPDF(lw.steward, "voucher", lw.pay.ID, is.ID)
	require.NoError(t, err)
	again, _, _ := DocumentPDF(lw.steward, "voucher", lw.pay.ID, is.ID)
	require.Equal(t, before, again, "same issue, same bytes while nobody has answered")
	require.NotContains(t, string(before), "Confirmed online")

	clock(2026, time.October, 15, 14, 30)
	_, err = lw.confirm(t, lw.tok)
	require.NoError(t, err)
	after, _, err := DocumentPDF(lw.steward, "voucher", lw.pay.ID, is.ID)
	require.NoError(t, err)
	require.NotEqual(t, before, after)
	require.Contains(t, string(after), "Confirmed online by Musa Ibrahim on 15 Oct 2026, 14:30 WAT")
	require.Contains(t, string(after), "Page 1 of 1")
	again, _, _ = DocumentPDF(lw.steward, "voucher", lw.pay.ID, is.ID)
	require.Equal(t, after, again)

	// A duplicate printed later shows it too.
	dup, err := IssueDocument(lw.steward, "voucher", lw.pay.ID, "")
	require.NoError(t, err)
	require.Equal(t, model.DocDuplicate, dup.Status)
	b, _, _ := DocumentPDF(lw.steward, "voucher", lw.pay.ID, dup.IssueID)
	require.Contains(t, string(b), "Confirmed online by Musa Ibrahim")
}

func TestPdfShowsADisputeAndAdvanceSlipsKeepOnePage(t *testing.T) {
	w := docWorld(t)
	kemi := finUser(t, w.db, "kemi")
	adv := w.give(t, kemi.ID, "20000", "2026-10-20", true)
	iss, err := IssueDocument(w.steward, "advance", adv.ID, "")
	require.NoError(t, err)
	m, _ := MakeConfirmLink(w.steward, "advance", adv.ID)
	_, err = RespondToConfirmLink(tokenOf(t, m.URL), ConfirmAnswer{Action: "dispute", Note: "wrong"}, ConfirmMeta{})
	require.NoError(t, err)
	b, _, err := DocumentPDF(w.steward, "advance", adv.ID, iss.IssueID)
	require.NoError(t, err)
	require.Contains(t, string(b), "Disputed online on ")
	require.Contains(t, string(b), "Page 1 of 1")
	require.Contains(t, string(b), "To be accounted for by 2026-10-20")
}

func TestUnansweredLinkWarningAfterSevenDays(t *testing.T) {
	lw := newLinkWorld(t)
	start := now()
	_, err := RunWarningsNow(lw.steward)
	require.NoError(t, err)
	ws, _ := ListWarnings(lw.steward, "")
	for _, w := range ws {
		require.NotEqual(t, "confirm_not_answered", w.CheckKey)
	}
	now = func() time.Time { return start.Add(8 * 24 * time.Hour) }
	_, err = RunWarningsNow(lw.steward)
	require.NoError(t, err)
	ws, _ = ListWarnings(lw.steward, "")
	found := false
	for _, w := range ws {
		if w.CheckKey == "confirm_not_answered" {
			found = true
			require.Equal(t, model.SevInfo, w.Severity)
			require.Equal(t, "Voucher PV-2026-0001 to Musa Fuel was not confirmed after 7 days", w.Title)
		}
	}
	require.True(t, found)
	// An answer clears it.
	_, err = lw.confirm(t, lw.tok)
	require.NoError(t, err)
	now = func() time.Time { return start.Add(8*24*time.Hour + 5*time.Minute) }
	_, err = RunWarningsNow(lw.steward)
	require.NoError(t, err)
	ws, _ = ListWarnings(lw.steward, "open")
	for _, w := range ws {
		require.NotEqual(t, "confirm_not_answered", w.CheckKey)
	}
}

func TestListConfirmations(t *testing.T) {
	lw := newLinkWorld(t)
	lw.pay2(t)
	rows, err := ListConfirmations(lw.steward, false, "", 50)
	require.NoError(t, err)
	require.Len(t, rows, 2)
	status := map[string]string{}
	for _, r := range rows {
		status[r.PartyName] = r.Status
	}
	require.Equal(t, "open", status["Musa Fuel"])
	require.Equal(t, "none", status["Sade Power"])
	_, _ = lw.confirm(t, lw.tok)
	rows, _ = ListConfirmations(lw.steward, true, "", 50)
	require.Len(t, rows, 1)
	require.Equal(t, "Sade Power", rows[0].PartyName)
	rows, _ = ListConfirmations(lw.steward, false, "musa", 50)
	require.Len(t, rows, 1)
	require.Equal(t, "confirmed", rows[0].Status)
	require.Equal(t, "Musa Ibrahim", rows[0].TypedName)
}

func TestAgentSummary(t *testing.T) {
	require.Equal(t, "Android / Chrome", agentSummary("Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36"))
	require.Equal(t, "iPhone / Safari", agentSummary("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1"))
	require.Equal(t, "other / other", agentSummary(""))
	require.LessOrEqual(t, len(agentSummary(strings.Repeat("x", 5000))), 120)
}
