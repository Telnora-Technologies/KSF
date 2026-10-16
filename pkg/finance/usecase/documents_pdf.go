package usecase

// The PDF of an official document. Pure Go (github.com/go-pdf/fpdf), core fonts only (no downloads), A5
// portrait, always exactly one page. The core fonts have no naira sign and only Latin-1 letters, so the amount is
// printed as "NGN 15,000.00" together with the words, and any other character becomes "?". The same input always
// gives the same bytes (the PDF dates are the time of the issue).

import (
	"bytes"
	_ "embed"
	"fmt"
	"strings"
	"time"

	"github.com/go-pdf/fpdf"
	"github.com/ksf-service/pkg/finance/model"
)

// pdfText makes any text safe for a core font: control characters (newlines included) become spaces, anything
// outside Latin-1 becomes "?", and the text is cut to max letters.
func pdfText(s string, max int) string {
	var b strings.Builder
	n := 0
	for _, r := range s {
		if n >= max {
			break
		}
		switch {
		case r < 0x20:
			r = ' '
		case r >= 0x7F && r <= 0x9F:
			r = '?'
		case r > 0xFF:
			r = '?'
		}
		b.WriteByte(byte(r)) // Latin-1 bytes are what the core fonts expect
		n++
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

// clipLines cuts text to at most maxLines lines of the given width in the current font, ending in "..." when cut.
func clipLines(f *fpdf.Fpdf, text string, w float64, maxLines int) string {
	if text == "" {
		return ""
	}
	lines := f.SplitLines([]byte(text), w)
	if len(lines) <= maxLines {
		return text
	}
	last := strings.TrimSpace(string(lines[maxLines-1]))
	for f.GetStringWidth(last+"...") > w && len(last) > 0 {
		last = last[:len(last)-1]
	}
	parts := make([]string, 0, maxLines)
	for _, l := range lines[:maxLines-1] {
		parts = append(parts, strings.TrimSpace(string(l)))
	}
	return strings.Join(append(parts, last+"..."), " ")
}

// ksfLogoPNG is the KSF badge printed at the top left of every document (the same picture the apps use).
//
//go:embed assets/logoksf.png
var ksfLogoPNG []byte

type pdfRow struct{ label, value string }

func documentRows(v DocView, hideAccount bool) []pdfRow {
	var rows []pdfRow
	add := func(label, value string) {
		if strings.TrimSpace(value) != "" {
			rows = append(rows, pdfRow{label, value})
		}
	}
	switch v.Kind {
	case model.DocReceipt:
		add("Received from", v.PartyName)
		add("Date", v.Date)
		add("Category", v.CategoryName)
		add("Paid into", ifNot(hideAccount, v.AccountName))
		add("Method", v.Method)
		add("Reference", v.Reference)
		add("Note", v.Purpose)
		add("Project", v.ProjectName)
	case model.DocVoucher:
		add("Paid to", v.PartyName)
		add("Date", v.Date)
		add("Category", v.CategoryName)
		add("Paid from", ifNot(hideAccount, v.AccountName))
		add("Method", v.Method)
		add("Reference", v.Reference)
		add("Being payment for", v.Purpose)
		add("Project", v.ProjectName)
	default:
		add("Given to", v.PartyName)
		add("Role", v.PartyRole)
		add("Date given", v.Date)
		add("Purpose", v.Purpose)
		add("Due date", v.DueOn)
		add("Category", v.CategoryName)
		add("Paid from", ifNot(hideAccount, v.AccountName))
		add("Project", v.ProjectName)
		add("Note", v.Note)
	}
	return rows
}

func ifNot(hide bool, s string) string {
	if hide {
		return ""
	}
	return s
}

// renderDocumentPDF draws the document. hideAccount leaves the account name off (the person's own copy of an
// advance slip). It never panics: a failure inside the library comes back as an error.
func renderDocumentPDF(v DocView, issuedAt time.Time, hideAccount bool) (out []byte, err error) {
	defer func() {
		if r := recover(); r != nil {
			out, err = nil, fmt.Errorf("%v", r)
		}
	}()
	const (
		pageW   = 148.0
		margin  = 12.0
		contenW = pageW - 2*margin
	)
	f := fpdf.NewCustom(&fpdf.InitType{OrientationStr: "P", UnitStr: "mm", SizeStr: "A5"})
	f.SetCompression(false)
	f.SetCatalogSort(true)
	f.SetCreationDate(issuedAt.UTC())
	f.SetModificationDate(issuedAt.UTC())
	f.SetProducer("Koinonia Special Forces", false)
	f.SetCreator("Koinonia Special Forces", false)
	f.SetTitle(pdfText(v.Title+" "+deref(v.Number), 80), false)
	f.SetAuthor("Koinonia Special Forces", false)
	f.SetAutoPageBreak(false, 0)
	f.SetMargins(margin, margin, margin)
	f.AliasNbPages("{nb}")
	f.AddPage()

	cancelled := v.Status == model.DocCancelled
	duplicate := v.Status == model.DocDuplicate

	// Watermark first, so the text is written over it.
	if cancelled || duplicate {
		word := "DUPLICATE"
		if cancelled {
			word = "CANCELLED"
		}
		f.SetAlpha(0.13, "Normal")
		f.SetFont("Helvetica", "B", 50)
		f.SetTextColor(190, 30, 30)
		w := f.GetStringWidth(word)
		f.TransformBegin()
		f.TransformRotate(40, pageW/2, 105)
		f.Text(pageW/2-w/2, 105, word)
		f.TransformEnd()
		f.SetAlpha(1, "Normal")
	}
	f.SetTextColor(0, 0, 0)

	// Header. The badge sits at the left; the name stays centred on the page.
	f.RegisterImageOptionsReader("ksflogo", fpdf.ImageOptions{ImageType: "PNG"}, bytes.NewReader(ksfLogoPNG))
	f.ImageOptions("ksflogo", margin, 11, 14, 0, false, fpdf.ImageOptions{ImageType: "PNG"}, 0, "")
	f.SetXY(margin, 12)
	f.SetFont("Helvetica", "B", 15)
	f.CellFormat(contenW, 7, "KOINONIA SPECIAL FORCES", "", 1, "C", false, 0, "")
	f.SetFont("Helvetica", "I", 9)
	f.CellFormat(contenW, 5, "A department of Koinonia Global", "", 1, "C", false, 0, "")
	f.SetDrawColor(60, 60, 60)
	f.SetLineWidth(0.4)
	f.Line(margin, 26, pageW-margin, 26)

	// Title and number.
	f.SetXY(margin, 29)
	f.SetFont("Helvetica", "B", 12)
	f.CellFormat(contenW, 6, v.Title, "", 1, "C", false, 0, "")
	f.SetFont("Helvetica", "B", 22)
	f.CellFormat(contenW, 11, pdfText(deref(v.Number), 20), "", 1, "C", false, 0, "")

	// Status banner.
	y := 50.0
	switch {
	case duplicate:
		f.SetFillColor(190, 30, 30)
		f.SetTextColor(255, 255, 255)
		f.SetFont("Helvetica", "B", 11)
		f.SetXY(margin, y)
		f.CellFormat(contenW, 7, fmt.Sprintf("DUPLICATE - copy %d", v.CopyNo), "", 1, "C", true, 0, "")
		y += 10
	case cancelled:
		f.SetDrawColor(190, 30, 30)
		f.SetFillColor(253, 232, 232)
		f.SetTextColor(190, 30, 30)
		f.SetLineWidth(0.5)
		f.Rect(margin, y, contenW, 15, "DF")
		f.SetFont("Helvetica", "B", 11)
		f.SetXY(margin, y+1)
		f.CellFormat(contenW, 6, "CANCELLED", "", 1, "C", false, 0, "")
		f.SetFont("Helvetica", "", 8)
		reason, date := "", ""
		if v.Reversed != nil {
			reason, date = v.Reversed.Reason, v.Reversed.Date
		}
		line := pdfText("Reversed on "+date+": "+reason, 200)
		f.SetXY(margin+2, y+7)
		f.MultiCell(contenW-4, 3.6, clipLines(f, line, contenW-4, 2), "", "C", false)
		y += 18
	default:
		f.SetTextColor(110, 110, 110)
		f.SetFont("Helvetica", "B", 8)
		f.SetXY(margin, y)
		f.CellFormat(contenW, 5, "ORIGINAL", "", 1, "C", false, 0, "")
		y += 8
	}
	f.SetTextColor(0, 0, 0)

	// Fields.
	const labelW = 34.0
	valueW := contenW - labelW
	f.SetDrawColor(200, 200, 200)
	f.SetLineWidth(0.2)
	for _, r := range documentRows(v, hideAccount) {
		if y > 118 {
			break
		}
		maxLines := 2
		if r.label == "Being payment for" || r.label == "Purpose" || r.label == "Note" {
			maxLines = 3
		}
		f.SetFont("Helvetica", "", 9)
		val := clipLines(f, pdfText(r.value, 200), valueW, maxLines)
		n := len(f.SplitLines([]byte(val), valueW))
		if n < 1 {
			n = 1
		}
		h := float64(n)*4.6 + 1.4
		f.SetFont("Helvetica", "B", 9)
		f.SetXY(margin, y)
		f.CellFormat(labelW, 4.6, r.label, "", 0, "L", false, 0, "")
		f.SetFont("Helvetica", "", 9)
		f.SetXY(margin+labelW, y)
		f.MultiCell(valueW, 4.6, val, "", "L", false)
		y += h
		f.Line(margin, y-0.7, pageW-margin, y-0.7)
	}

	// Amount box.
	f.SetFillColor(244, 244, 244)
	f.SetDrawColor(40, 40, 40)
	f.SetLineWidth(0.5)
	f.Rect(margin, 124, contenW, 30, "DF")
	f.SetFont("Helvetica", "B", 8)
	f.SetXY(margin, 126)
	f.CellFormat(contenW, 4, "AMOUNT", "", 1, "C", false, 0, "")
	f.SetFont("Helvetica", "B", 19)
	f.SetX(margin)
	f.CellFormat(contenW, 10, pdfText(v.AmountNGN, 30), "", 1, "C", false, 0, "")
	f.SetFont("Helvetica", "I", 9)
	f.SetXY(margin+3, 141)
	words := clipLines(f, pdfText(v.AmountWords, 240), contenW-6, 3)
	f.MultiCell(contenW-6, 4.2, words, "", "C", false)

	// Signatures.
	f.SetDrawColor(40, 40, 40)
	f.SetLineWidth(0.3)
	steward := pdfText(v.StewardName, 60)
	line := func(x, w, y float64, caption, name string) {
		f.Line(x, y, x+w, y)
		f.SetFont("Helvetica", "", 8)
		f.SetXY(x, y+0.8)
		f.CellFormat(w, 4, caption, "", 0, "L", false, 0, "")
		if name != "" {
			f.SetFont("Helvetica", "B", 8)
			f.SetXY(x, y+4.6)
			f.CellFormat(w, 4, name, "", 0, "L", false, 0, "")
		}
	}
	const sigY = 173.0
	half := (contenW - 8) / 2
	switch v.Kind {
	case model.DocReceipt:
		line(margin, 70, sigY, "Received by (the Steward)", steward)
	case model.DocVoucher:
		line(margin, half, sigY, "Paid by (the Steward)", steward)
		line(margin+half+8, half, sigY, "Received by (payee)", "Date: ____________")
	default:
		line(margin, half, sigY, "Given by (the Steward)", steward)
		line(margin+half+8, half, sigY, "Received by "+pdfText(v.PartyName, 40), "Date: ____________")
		f.SetFont("Helvetica", "B", 9)
		f.SetXY(margin, sigY+13)
		f.CellFormat(contenW, 5, "To be accounted for by "+pdfText(v.DueOn, 12), "", 0, "L", false, 0, "")
	}

	// The payee's answer by link, when there is one: one small line under the signatures.
	if a := v.answered; a != nil && a.RespondedAt != nil && (v.Kind == model.DocVoucher || v.Kind == model.DocAdvance) {
		when := a.RespondedAt.In(wat).Format("2 Jan 2006, 15:04") + " WAT"
		text := ""
		if a.Status == model.ConfirmConfirmed {
			f.SetTextColor(20, 100, 40)
			text = "Confirmed online by " + pdfText(a.TypedName, 40) + " on " + when
		} else {
			f.SetTextColor(190, 30, 30)
			text = "Disputed online on " + when
		}
		f.SetFont("Helvetica", "B", 7.5)
		f.SetXY(margin, 182.2)
		f.CellFormat(contenW, 3.6, clipLines(f, text, contenW, 1), "", 0, "L", false, 0, "")
		f.SetTextColor(0, 0, 0)
	}

	// Footer.
	f.SetDrawColor(150, 150, 150)
	f.SetLineWidth(0.2)
	f.Line(margin, 192, pageW-margin, 192)
	f.SetFont("Helvetica", "", 7.5)
	f.SetTextColor(90, 90, 90)
	f.SetXY(margin, 194)
	f.CellFormat(45, 4, "No. "+pdfText(deref(v.Number), 20), "", 0, "L", false, 0, "")
	f.CellFormat(contenW-45-25, 4, "Generated "+issuedAt.In(wat).Format("2006-01-02 15:04")+" WAT", "", 0, "C", false, 0, "")
	f.CellFormat(25, 4, fmt.Sprintf("Page %d of {nb}", f.PageNo()), "", 0, "R", false, 0, "")

	var buf bytes.Buffer
	if err := f.Output(&buf); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}
