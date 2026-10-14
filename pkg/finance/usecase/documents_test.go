package usecase

import (
	"math/rand"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

// ---------------------------------------------------------------- amounts in words

func TestAmountInWordsTable(t *testing.T) {
	cases := map[int64]string{
		1:                "One kobo only",
		50:               "Fifty kobo only",
		99:               "Ninety-nine kobo only",
		100:              "One naira only",
		101:              "One naira, one kobo only",
		1100:             "Eleven naira only",
		1900:             "Nineteen naira only",
		2000:             "Twenty naira only",
		2100:             "Twenty-one naira only",
		10000:            "One hundred naira only",
		10500:            "One hundred and five naira only",
		12345:            "One hundred and twenty-three naira, forty-five kobo only",
		100000:           "One thousand naira only",
		100500:           "One thousand and five naira only",
		125000:           "One thousand, two hundred and fifty naira only",
		125050:           "One thousand, two hundred and fifty naira, fifty kobo only",
		1500000:          "Fifteen thousand naira only",
		2000000:          "Twenty thousand naira only",
		10000000:         "One hundred thousand naira only",
		10000100:         "One hundred thousand and one naira only",
		100000000:        "One million naira only",
		100000500:        "One million and five naira only",
		150000000:        "One million, five hundred thousand naira only",
		150000500:        "One million, five hundred thousand and five naira only",
		100100000:        "One million, one thousand naira only",
		100110000:        "One million, one thousand, one hundred naira only",
		100100100:        "One million, one thousand and one naira only",
		123456789000:     "One billion, two hundred and thirty-four million, five hundred and sixty-seven thousand, eight hundred and ninety naira only",
		1000000000000:    "Ten billion naira only",
		1000000000001:    "Ten billion naira, one kobo only",
		99999999900:      "Nine hundred and ninety-nine million, nine hundred and ninety-nine thousand, nine hundred and ninety-nine naira only",
		100000000000:     "One billion naira only",
		5000:             "Fifty naira only",
		1000000000000000: "Ten trillion naira only",
	}
	for k, want := range cases {
		require.Equal(t, want, AmountInWords(k), "%d kobo", k)
	}
}

func TestAmountInWordsNeverSaysZeroOrCrashes(t *testing.T) {
	require.Equal(t, "", AmountInWords(0))
	require.Equal(t, "", AmountInWords(-5))
	for _, k := range []int64{1, 99, 100, 101, 999999, 1000000000000, 1<<62 + 12345, 9223372036854775807} {
		w := AmountInWords(k)
		require.NotEmpty(t, w, k)
		require.True(t, strings.HasSuffix(w, " only"), w)
		require.NotContains(t, strings.ToLower(w), "zero")
	}
}

// parseWords is a tiny reader of what AmountInWords writes, used to check the wording round-trips.
func parseWords(t *testing.T, s string) int64 {
	s = strings.ToLower(strings.TrimSuffix(s, " only"))
	small := map[string]int64{}
	for i, w := range smallWords {
		if w != "" {
			small[w] = int64(i)
		}
	}
	for i, w := range tensWords {
		if w != "" {
			small[w] = int64(i * 10)
		}
	}
	scales := map[string]int64{"thousand": 1e3, "million": 1e6, "billion": 1e9, "trillion": 1e12, "quadrillion": 1e15}
	parseGroup := func(text string) int64 {
		var n int64
		for _, w := range strings.Fields(strings.NewReplacer(",", " ", "-", " ").Replace(text)) {
			switch {
			case w == "and":
			case w == "hundred":
				n *= 100
			default:
				v, ok := small[w]
				require.True(t, ok, "unknown word %q in %q", w, s)
				n += v
			}
		}
		return n
	}
	// naira part: split at the scale words, read each group on its own
	value := func(text string) int64 {
		var total int64
		var cur []string
		flush := func(sc int64) {
			total += parseGroup(strings.Join(cur, " ")) * sc
			cur = nil
		}
		for _, w := range strings.Fields(strings.NewReplacer(",", " ").Replace(text)) {
			if sc, ok := scales[w]; ok {
				flush(sc)
				continue
			}
			cur = append(cur, w)
		}
		flush(1)
		return total
	}
	var naira, kobo int64
	if i := strings.Index(s, " naira"); i >= 0 {
		naira = value(s[:i])
		rest := strings.TrimPrefix(s[i+len(" naira"):], ", ")
		if rest != "" {
			kobo = parseGroup(strings.TrimSuffix(rest, " kobo"))
		}
	} else {
		kobo = parseGroup(strings.TrimSuffix(s, " kobo"))
	}
	return naira*100 + kobo
}

func TestAmountInWordsRoundTrips(t *testing.T) {
	rng := rand.New(rand.NewSource(7))
	for i := 0; i < 4000; i++ {
		var k int64
		switch i % 4 {
		case 0:
			k = rng.Int63n(100000)
		case 1:
			k = rng.Int63n(100000000)
		case 2:
			k = rng.Int63n(int64(MaxKobo)) + 1
		default:
			k = (rng.Int63n(1000) + 1) * 100 * int64([]int{1, 1000, 1000000, 1000000000}[rng.Intn(4)])
		}
		if k <= 0 {
			k = 1
		}
		w := AmountInWords(k)
		require.Equal(t, k, parseWords(t, w), "%d -> %q", k, w)
	}
	// the limit: ten billion naira
	require.Equal(t, int64(MaxKobo), parseWords(t, AmountInWords(int64(MaxKobo))))
}

func TestNgnTextAlwaysTwoDecimals(t *testing.T) {
	require.Equal(t, "NGN 15,000.00", ngnText(1500000))
	require.Equal(t, "NGN 1,250.50", ngnText(125050))
	require.Equal(t, "NGN 0.05", ngnText(5))
	require.Equal(t, "NGN 10,000,000,000.00", ngnText(int64(MaxKobo)))
}

// ---------------------------------------------------------------- the documents

func docWorld(t *testing.T) world {
	w := newWorldAt(t, oct13)
	fakePhotos(t)
	return w
}

func counts(w world) (issues, numbers int64) {
	w.db.Model(&model.DocumentIssue{}).Count(&issues)
	w.db.Model(&model.DocumentNumber{}).Count(&numbers)
	return
}

func TestReceiptKeepsItsNumberAndFirstIssueIsTheOriginal(t *testing.T) {
	w := docWorld(t)
	inc := w.income(t, w.cash.ID, "Pastor John", "50000")
	require.Equal(t, "KSF-2026-0001", inc.ReceiptNumber)

	pv, err := PreviewDocument(w.steward, "receipt", inc.ID)
	require.NoError(t, err)
	require.Equal(t, "KSF-2026-0001", *pv.Number)
	require.Equal(t, model.DocOriginal, pv.Status)
	require.Equal(t, 1, pv.CopyNo)
	require.Equal(t, 0, pv.CopiesIssued)
	require.Equal(t, "Fifty thousand naira only", pv.AmountWords)
	require.Equal(t, "NGN 50,000.00", pv.AmountNGN)
	require.Nil(t, pv.Reversed)
	require.Equal(t, departmentHeader, pv.DepartmentHeader)

	first, err := IssueDocument(w.steward, "receipt", inc.ID, "")
	require.NoError(t, err)
	require.Equal(t, model.DocOriginal, first.Status)
	require.Equal(t, 1, first.CopyNo)
	require.Equal(t, "KSF-2026-0001", *first.Number)
	require.Contains(t, first.PDFURL, "/api/v1/finance/documents/receipt/")
	require.Contains(t, first.PDFURL, "issue_id=")
	require.NotZero(t, first.IssueID)

	second, err := IssueDocument(w.steward, "receipt", inc.ID, "")
	require.NoError(t, err)
	require.Equal(t, model.DocDuplicate, second.Status)
	require.Equal(t, 2, second.CopyNo)
	require.Equal(t, "KSF-2026-0001", *second.Number)
	require.Equal(t, "KSF-2026-0001-copy2.pdf", second.FileName)
	require.Equal(t, "KSF-2026-0001.pdf", first.FileName)

	// A preview now says what the next issue would be.
	pv, _ = PreviewDocument(w.steward, "receipt", inc.ID)
	require.Equal(t, model.DocDuplicate, pv.Status)
	require.Equal(t, 3, pv.CopyNo)
	require.Equal(t, 2, pv.CopiesIssued)
}

func TestPreviewNeverChangesAnyCounter(t *testing.T) {
	w := docWorld(t)
	pay, err := w.pay(t, w.cash.ID, "Musa Fuel", "2000", "Transport")
	require.NoError(t, err)
	var auditBefore int64
	w.db.Model(&model.Audit{}).Count(&auditBefore)
	for i := 0; i < 5; i++ {
		v, err := PreviewDocument(w.steward, "voucher", pay.ID)
		require.NoError(t, err)
		require.Nil(t, v.Number, "a voucher has no number until it is first issued")
		require.Equal(t, 1, v.CopyNo)
	}
	issues, numbers := counts(w)
	require.Zero(t, issues)
	require.Zero(t, numbers)
	var auditAfter int64
	w.db.Model(&model.Audit{}).Count(&auditAfter)
	require.Equal(t, auditBefore, auditAfter)
}

func TestVoucherAndSlipNumbersAreSeparateGapFreeSequences(t *testing.T) {
	w := docWorld(t)
	kemi := finUser(t, w.db, "kemi")
	p1, _ := w.pay(t, w.cash.ID, "Musa Fuel", "2000", "Transport")
	p2, _ := w.pay(t, w.cash.ID, "Bola Print", "3000", "Administration")
	adv := w.give(t, kemi.ID, "20000", "2026-10-20", true)

	v1, err := IssueDocument(w.steward, "voucher", p1.ID, "")
	require.NoError(t, err)
	require.Equal(t, "PV-2026-0001", *v1.Number)
	v1b, _ := IssueDocument(w.steward, "voucher", p1.ID, "") // a duplicate keeps the number
	require.Equal(t, "PV-2026-0001", *v1b.Number)
	v2, err := IssueDocument(w.steward, "voucher", p2.ID, "")
	require.NoError(t, err)
	require.Equal(t, "PV-2026-0002", *v2.Number)
	s1, err := IssueDocument(w.steward, "advance", adv.ID, "")
	require.NoError(t, err)
	require.Equal(t, "AS-2026-0001", *s1.Number)
	require.Equal(t, "Twenty thousand naira only", s1.AmountWords)
	require.Equal(t, "2026-10-20", s1.DueOn)

	// A refused issue (not found) uses no number.
	_, err = IssueDocument(w.steward, "voucher", 99999, "")
	require.Error(t, err)
	v3, _ := IssueDocument(w.steward, "voucher", func() uint { p, _ := w.pay(t, w.cash.ID, "Third", "100", "Transport"); return p.ID }(), "")
	require.Equal(t, "PV-2026-0003", *v3.Number)

	// A new year starts again at 0001.
	clock(2027, time.January, 5, 9, 0)
	p4, err := RecordPayment(w.steward, PaymentIn{Payee: "New Year Vendor", Amount: amt("50"), AccountID: w.cash.ID, CategoryID: w.exp["Transport"]})
	require.NoError(t, err)
	v4, err := IssueDocument(w.steward, "voucher", p4.ID, "")
	require.NoError(t, err)
	require.Equal(t, "PV-2027-0001", *v4.Number)
}

func TestNumbersAreUniqueUnderConcurrentIssues(t *testing.T) {
	w := docWorld(t)
	var ids []uint
	for i := 0; i < 6; i++ {
		p, err := w.pay(t, w.cash.ID, "Vendor", "10", "Transport")
		require.NoError(t, err)
		ids = append(ids, p.ID)
	}
	var wg sync.WaitGroup
	var mu sync.Mutex
	got := map[string]bool{}
	for _, id := range ids {
		wg.Add(1)
		go func(id uint) {
			defer wg.Done()
			v, err := IssueDocument(w.steward, "voucher", id, "")
			if err == nil {
				mu.Lock()
				got[*v.Number] = true
				mu.Unlock()
			}
		}(id)
	}
	wg.Wait()
	require.Len(t, got, 6)

	// The same document issued at the same moment: every copy number is different and one is the original.
	var wg2 sync.WaitGroup
	copies := map[int]bool{}
	originals := 0
	for i := 0; i < 6; i++ {
		wg2.Add(1)
		go func() {
			defer wg2.Done()
			v, err := IssueDocument(w.steward, "voucher", ids[0], "")
			if err == nil {
				mu.Lock()
				copies[v.CopyNo] = true
				if v.Status == model.DocOriginal {
					originals++
				}
				mu.Unlock()
			}
		}()
	}
	wg2.Wait()
	require.Len(t, copies, 6)
	require.Equal(t, 0, originals, "the first voucher in this document already had its original above")
}

func TestReversalAfterAnOriginalMakesTheNextIssueCancelled(t *testing.T) {
	w := docWorld(t)
	inc := w.income(t, w.cash.ID, "Mrs Ade", "5000")
	orig, err := IssueDocument(w.steward, "receipt", inc.ID, "")
	require.NoError(t, err)
	require.Equal(t, model.DocOriginal, orig.Status)

	clock(2026, time.October, 14, 9, 0)
	_, err = Reverse(w.steward, inc.ID, "recorded the wrong person")
	require.NoError(t, err)

	pv, _ := PreviewDocument(w.steward, "receipt", inc.ID)
	require.Equal(t, model.DocCancelled, pv.Status)
	require.NotNil(t, pv.Reversed)
	require.Equal(t, "recorded the wrong person", pv.Reversed.Reason)
	require.Equal(t, "2026-10-14", pv.Reversed.Date)

	next, err := IssueDocument(w.steward, "receipt", inc.ID, "")
	require.NoError(t, err)
	require.Equal(t, model.DocCancelled, next.Status)
	require.Equal(t, 2, next.CopyNo)

	// The earlier original, printed again now, says CANCELLED too.
	b, _, err := DocumentPDF(w.steward, "receipt", inc.ID, orig.IssueID)
	require.NoError(t, err)
	require.Contains(t, string(b), "CANCELLED")
	require.Contains(t, string(b), "recorded the wrong person")
	require.NotContains(t, string(b), "(ORIGINAL)")
}

func TestCancelledBeforeAnyIssueIsStillNotAnOriginal(t *testing.T) {
	w := docWorld(t)
	p, _ := w.pay(t, w.cash.ID, "Wrong Payee", "700", "Transport")
	_, err := Reverse(w.steward, p.ID, "wrong payee")
	require.NoError(t, err)
	v, err := IssueDocument(w.steward, "voucher", p.ID, "")
	require.NoError(t, err)
	require.Equal(t, model.DocCancelled, v.Status)
	require.Equal(t, 1, v.CopyNo)
	require.NotNil(t, v.Number)
}

func TestCancelledAdvanceSlip(t *testing.T) {
	w := docWorld(t)
	kemi := finUser(t, w.db, "kemi")
	adv := w.give(t, kemi.ID, "5000", "2026-10-20", false)
	_, err := Reverse(w.steward, adv.LedgerID, "given to the wrong person")
	require.NoError(t, err)
	v, err := IssueDocument(w.steward, "advance", adv.ID, "")
	require.NoError(t, err)
	require.Equal(t, model.DocCancelled, v.Status)
	require.Equal(t, "given to the wrong person", v.Reversed.Reason)
}

func TestIssueRowsAreRecordedOncePerIssueAndAudited(t *testing.T) {
	w := docWorld(t)
	inc := w.income(t, w.cash.ID, "Giver", "100")
	for i := 1; i <= 3; i++ {
		_, err := IssueDocument(w.steward, "receipt", inc.ID, "")
		require.NoError(t, err)
		var n int64
		w.db.Model(&model.DocumentIssue{}).Where("doc_kind = ? AND subject_id = ?", "receipt", inc.ID).Count(&n)
		require.EqualValues(t, i, n)
	}
	var rows []model.DocumentIssue
	w.db.Order("id").Find(&rows)
	require.Equal(t, []string{"original", "duplicate", "duplicate"}, []string{rows[0].Status, rows[1].Status, rows[2].Status})
	require.Equal(t, w.steward.ID, rows[0].IssuedByID)
	var a []model.Audit
	w.db.Where("action = ?", "document_issued").Find(&a)
	require.Len(t, a, 3)
	require.Contains(t, a[1].Details, "copy 2")
	// Nothing about it reaches the shared audit log.
	var shared int64
	w.db.Model(&userModel.Audit{}).Count(&shared)
	require.Zero(t, shared)
}

func TestWrongKindOrSubjectIsAPlainRefusal(t *testing.T) {
	w := docWorld(t)
	inc := w.income(t, w.cash.ID, "Giver", "100")
	pay, _ := w.pay(t, w.cash.ID, "Musa", "10", "Transport")
	_, err := PreviewDocument(w.steward, "voucher", inc.ID)
	require.EqualError(t, err, "That payment was not found.")
	_, err = PreviewDocument(w.steward, "receipt", pay.ID)
	require.EqualError(t, err, "That receipt was not found.")
	_, err = PreviewDocument(w.steward, "advance", 4242)
	require.EqualError(t, err, "That advance was not found.")
	_, err = PreviewDocument(w.steward, "cheque", 1)
	require.EqualError(t, err, DocKindMessage)
	// The opening balance line and a reversal line are not documents.
	var opening model.LedgerEntry
	w.db.Where("kind = ?", model.LineOpening).First(&opening)
	_, err = PreviewDocument(w.steward, "receipt", opening.ID)
	require.Error(t, err)
}

func TestPDFOfAnIssueAndOfAnotherSubject(t *testing.T) {
	w := docWorld(t)
	a := w.income(t, w.cash.ID, "Mrs Ade", "1250.50")
	b := w.income(t, w.cash.ID, "Mr Bello", "100")
	ia, _ := IssueDocument(w.steward, "receipt", a.ID, "")
	ib, _ := IssueDocument(w.steward, "receipt", b.ID, "")

	pdf, name, err := DocumentPDF(w.steward, "receipt", a.ID, ia.IssueID)
	require.NoError(t, err)
	require.True(t, strings.HasPrefix(string(pdf), "%PDF"))
	require.Equal(t, "KSF-2026-0001.pdf", name)
	s := string(pdf)
	require.Contains(t, s, "NGN 1,250.50")
	require.Contains(t, s, "One thousand, two hundred and fifty naira, fifty kobo only")
	require.Contains(t, s, "KOINONIA SPECIAL FORCES")
	require.Contains(t, s, "A department of Koinonia Global")
	require.Contains(t, s, "Mrs Ade")
	require.Contains(t, s, `Received by \(the Steward\)`)
	require.Contains(t, s, "Page 1 of 1")
	require.Contains(t, s, "WAT")
	require.NotContains(t, s, "DUPLICATE")

	// Same issue, same bytes.
	again, _, _ := DocumentPDF(w.steward, "receipt", a.ID, ia.IssueID)
	require.Equal(t, pdf, again)

	// Another subject's issue, a missing issue, and no issue at all are refused.
	_, _, err = DocumentPDF(w.steward, "receipt", a.ID, ib.IssueID)
	require.EqualError(t, err, "That issued copy belongs to a different document.")
	_, _, err = DocumentPDF(w.steward, "receipt", a.ID, 9999)
	require.EqualError(t, err, "That issued copy was not found.")
	_, _, err = DocumentPDF(w.steward, "receipt", a.ID, 0)
	require.Error(t, err)
	_, _, err = DocumentPDF(w.steward, "voucher", a.ID, ia.IssueID)
	require.Error(t, err)

	// The duplicate prints its banner and copy number.
	d, _ := IssueDocument(w.steward, "receipt", a.ID, "")
	dpdf, dname, err := DocumentPDF(w.steward, "receipt", a.ID, d.IssueID)
	require.NoError(t, err)
	require.Contains(t, string(dpdf), "DUPLICATE - copy 2")
	require.Equal(t, "KSF-2026-0001-copy2.pdf", dname)
}

func TestPDFSurvivesHostileText(t *testing.T) {
	w := docWorld(t)
	long := strings.Repeat("Abcdefghij", 12) // 120 letters, no spaces
	hostile := []string{
		long,
		"Chinedu É 中文 أحمد \U0001F600 ₦500",
		"Line one\nLine two\r\nLine\tthree\x00\x07 end",
		strings.Repeat("word ", 60),
		"%PDF-1.4 (unbalanced ) ( \\ \\\\ <<>> /Type",
		"   ",
	}
	for i, h := range hostile {
		pay, err := RecordPayment(w.steward, PaymentIn{Payee: "Payee " + h, Amount: amt("1500.75"), AccountID: w.cash.ID, CategoryID: w.exp["Transport"],
			Reference: h, Note: h})
		if err != nil { // a payee that is too odd to record is the ledger's business, not the PDF's
			continue
		}
		v, err := IssueDocument(w.steward, "voucher", pay.ID, "")
		require.NoError(t, err, i)
		b, _, err := DocumentPDF(w.steward, "voucher", pay.ID, v.IssueID)
		require.NoError(t, err, i)
		require.True(t, strings.HasPrefix(string(b), "%PDF"), i)
		require.True(t, strings.HasSuffix(strings.TrimSpace(string(b)), "%%EOF"), i)
		require.Equal(t, 1, strings.Count(string(b), "/Type /Page\n"), "exactly one page")
	}
	// Straight into the renderer with extreme values too.
	v := DocView{Kind: model.DocAdvance, Title: "ADVANCE SLIP", Status: model.DocDuplicate, CopyNo: 99999, PartyName: strings.Repeat("中", 500),
		Purpose: strings.Repeat("x", 5000), Note: strings.Repeat("y z ", 500), DueOn: strings.Repeat("9", 100), AmountNGN: ngnText(int64(MaxKobo)),
		AmountWords: AmountInWords(int64(MaxKobo)), StewardName: strings.Repeat("S", 500), AccountName: strings.Repeat("A", 500)}
	b, err := renderDocumentPDF(v, oct13, false)
	require.NoError(t, err)
	require.True(t, strings.HasPrefix(string(b), "%PDF"))
	b, err = renderDocumentPDF(DocView{}, oct13, true)
	require.NoError(t, err)
	require.True(t, strings.HasPrefix(string(b), "%PDF"))
}

func TestPdfTextIsLatin1SafeAndOneLine(t *testing.T) {
	require.Equal(t, "a b ? ? c", pdfText("a\nb 中 \U0001F600\tc", 100))
	require.Equal(t, "abc", pdfText("abcdef", 3))
	require.Equal(t, "\xe9", pdfText("é", 5)) // e-acute is a Latin-1 byte
}

func TestVoucherAndSlipSignatureBlocks(t *testing.T) {
	w := docWorld(t)
	kemi := finUser(t, w.db, "kemi")
	pay, _ := w.pay(t, w.cash.ID, "Musa Fuel", "2000", "Transport")
	v, _ := IssueDocument(w.steward, "voucher", pay.ID, "")
	b, _, err := DocumentPDF(w.steward, "voucher", pay.ID, v.IssueID)
	require.NoError(t, err)
	require.Contains(t, string(b), `Paid by \(the Steward\)`)
	require.Contains(t, string(b), `Received by \(payee\)`)
	require.Contains(t, string(b), "Date: ____________")
	require.Contains(t, string(b), "PAYMENT VOUCHER")
	require.Contains(t, string(b), "PV-2026-0001")

	adv := w.give(t, kemi.ID, "20000", "2026-10-20", true)
	s, _ := IssueDocument(w.steward, "advance", adv.ID, "")
	require.Contains(t, s.SignatureLines[0], "Given by (the Steward): steward T")
	require.Contains(t, s.SignatureLines[1], "Received by kemi T")
	require.Equal(t, "To be accounted for by 2026-10-20", s.SignatureLines[2])
	b, _, _ = DocumentPDF(w.steward, "advance", adv.ID, s.IssueID)
	require.Contains(t, string(b), "To be accounted for by 2026-10-20")
	require.Contains(t, string(b), `Given by \(the Steward\)`)
	require.Contains(t, string(b), "ADVANCE SLIP")
	require.Contains(t, string(b), "Cash on hand")
}

func TestOnlyFinanceHoldersUseTheDocumentFunctions(t *testing.T) {
	w := docWorld(t)
	inc := w.income(t, w.cash.ID, "Giver", "100")
	admin := finUser(t, w.db, "theadmin", userModel.ROLE_ADMIN)
	plain := finUser(t, w.db, "plain")
	for _, u := range []userModel.Users{admin, plain} {
		_, err := PreviewDocument(u, "receipt", inc.ID)
		require.ErrorIs(t, err, ErrNotFinance)
		_, err = IssueDocument(u, "receipt", inc.ID, "")
		require.ErrorIs(t, err, ErrNotFinance)
		_, _, err = DocumentPDF(u, "receipt", inc.ID, 1)
		require.ErrorIs(t, err, ErrNotFinance)
		_, err = ListDocuments(u, DocumentFilter{})
		require.ErrorIs(t, err, ErrNotFinance)
		_, _, err = FindDocumentByNumber(u, "KSF-2026-0001")
		require.ErrorIs(t, err, ErrNotFinance)
	}
	issues, _ := counts(w)
	require.Zero(t, issues)
}

func TestOwnAdvanceSlipOnlyForTheHolder(t *testing.T) {
	w := docWorld(t)
	kemi := finUser(t, w.db, "kemi")
	other := finUser(t, w.db, "other")
	admin := finUser(t, w.db, "theadmin", userModel.ROLE_ADMIN)
	adv := w.give(t, kemi.ID, "20000", "2026-10-20", false)

	for _, u := range []userModel.Users{other, admin, w.steward} { // not theirs: a missing advance gives the same answer
		_, _, err := MyAdvanceSlip(u, adv.ID)
		require.EqualError(t, err, "That advance was not found.")
	}
	_, _, err := MyAdvanceSlip(kemi, 9999)
	require.EqualError(t, err, "That advance was not found.")
	issues, _ := counts(w)
	require.Zero(t, issues, "refused calls record nothing")

	pdf, name, err := MyAdvanceSlip(kemi, adv.ID)
	require.NoError(t, err)
	require.True(t, strings.HasPrefix(string(pdf), "%PDF"))
	require.Equal(t, "AS-2026-0001.pdf", name)
	s := string(pdf)
	require.Contains(t, s, "ADVANCE SLIP")
	require.Contains(t, s, "kemi T")
	require.Contains(t, s, `Given by \(the Steward\)`)
	require.Contains(t, s, "steward T")
	require.NotContains(t, s, "Cash on hand", "the person's copy shows no account")
	require.NotContains(t, s, "Paid from")

	// It counts as an issue in the Steward's log: the Steward's next one is a duplicate.
	var is model.DocumentIssue
	require.NoError(t, w.db.First(&is).Error)
	require.Equal(t, kemi.ID, is.IssuedByID)
	next, err := IssueDocument(w.steward, "advance", adv.ID, "")
	require.NoError(t, err)
	require.Equal(t, model.DocDuplicate, next.Status)
	require.Equal(t, "AS-2026-0001", *next.Number)
	require.Equal(t, []string{"kemi T", "steward T"}, next.IssuedByNames)

	// A cancelled advance is not found for the person either.
	adv2 := w.give(t, kemi.ID, "100", "2026-10-20", false)
	_, err = Reverse(w.steward, adv2.LedgerID, "given by mistake")
	require.NoError(t, err)
	_, _, err = MyAdvanceSlip(kemi, adv2.ID)
	require.EqualError(t, err, "That advance was not found.")
}

func TestListDocuments(t *testing.T) {
	w := docWorld(t)
	kemi := finUser(t, w.db, "kemi")
	r1 := w.income(t, w.cash.ID, "Pastor John", "50000")
	r2 := w.income(t, w.cash.ID, "Mrs Ade", "1000")
	pay, _ := w.pay(t, w.cash.ID, "Musa Fuel", "2000", "Transport")
	adv := w.give(t, kemi.ID, "20000", "2026-10-20", true)
	_, _ = IssueDocument(w.steward, "receipt", r1.ID, "")
	_, _ = IssueDocument(w.steward, "receipt", r1.ID, "")
	_, _ = IssueDocument(w.steward, "receipt", r2.ID, "")
	_, _ = IssueDocument(w.steward, "voucher", pay.ID, "")
	_, _ = IssueDocument(w.steward, "advance", adv.ID, "")

	all, err := ListDocuments(w.steward, DocumentFilter{})
	require.NoError(t, err)
	require.EqualValues(t, 4, all.Total)
	require.Len(t, all.Items, 4)
	require.Equal(t, "advance", all.Items[0].Kind, "newest first")
	for _, it := range all.Items {
		if it.SubjectID == r1.ID && it.Kind == "receipt" {
			require.Equal(t, 2, it.Copies)
			require.Equal(t, "KSF-2026-0001", it.Number)
			require.Equal(t, "Pastor John", it.PartyName)
			require.Equal(t, int64(5000000), it.AmountKobo)
			require.Contains(t, it.LastPDFURL, "issue_id=")
		}
	}
	rec, _ := ListDocuments(w.steward, DocumentFilter{Kind: "receipt"})
	require.EqualValues(t, 2, rec.Total)
	q, _ := ListDocuments(w.steward, DocumentFilter{Q: "musa"})
	require.EqualValues(t, 1, q.Total)
	q, _ = ListDocuments(w.steward, DocumentFilter{Q: "pv-2026"})
	require.EqualValues(t, 1, q.Total)
	day, _ := ListDocuments(w.steward, DocumentFilter{From: "2026-10-13", To: "2026-10-13"})
	require.EqualValues(t, 4, day.Total)
	day, _ = ListDocuments(w.steward, DocumentFilter{From: "2026-10-14"})
	require.EqualValues(t, 0, day.Total)
	pg, _ := ListDocuments(w.steward, DocumentFilter{Limit: 2, Page: 2})
	require.Len(t, pg.Items, 2)
	_, err = ListDocuments(w.steward, DocumentFilter{Kind: "cheque"})
	require.EqualError(t, err, DocKindMessage)
	_, err = ListDocuments(w.steward, DocumentFilter{From: "yesterday"})
	require.Error(t, err)
}

func TestFindDocumentByNumber(t *testing.T) {
	w := docWorld(t)
	inc := w.income(t, w.cash.ID, "Pastor John", "50000")
	pay, _ := w.pay(t, w.cash.ID, "Musa", "10", "Transport")
	r, ok, err := FindDocumentByNumber(w.steward, "ksf-2026-0001")
	require.NoError(t, err)
	require.True(t, ok)
	require.Equal(t, 0, r.Copies, "found before any issue")
	require.Equal(t, inc.ID, r.SubjectID)
	_, _ = IssueDocument(w.steward, "receipt", inc.ID, "")
	_, _ = IssueDocument(w.steward, "receipt", inc.ID, "")
	r, _, _ = FindDocumentByNumber(w.steward, "KSF-2026-0001")
	require.Equal(t, 2, r.Copies)
	_, _ = IssueDocument(w.steward, "voucher", pay.ID, "")
	r, ok, _ = FindDocumentByNumber(w.steward, "PV-2026-0001")
	require.True(t, ok)
	require.Equal(t, "voucher", r.Kind)
	_, ok, _ = FindDocumentByNumber(w.steward, "KSF-2026-0099")
	require.False(t, ok)
}
