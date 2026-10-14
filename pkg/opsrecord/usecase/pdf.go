package usecase

// The PDF of the record. Pure Go (github.com/go-pdf/fpdf), core fonts only (nothing is downloaded): A4, a portrait
// cover and portrait pages for narrow tables, landscape pages for wide ones. The core fonts only know Latin-1
// letters, so every other character is printed as "?". The same data and the same generated-at moment always give
// the same bytes. Never panics: any failure comes back as an error.

import (
	"bytes"
	"fmt"
	"strings"
	"time"

	"github.com/go-pdf/fpdf"
	"github.com/ksf-service/pkg/opsrecord/model"
)

const (
	pageW      = 210.0
	pageH      = 297.0
	margin     = 10.0
	topBody    = 26.0
	bottomGap  = 16.0
	lineH      = 4.0
	maxCellLn  = 12
	maxCellTxt = 1500
)

// pdfText makes any text safe for a core font: control characters (newlines included) become spaces, anything
// outside Latin-1 becomes "?", and the text is cut to max letters.
func pdfText(s string, max int) string {
	var sb strings.Builder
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
		sb.WriteByte(byte(r))
		n++
	}
	return strings.Join(strings.Fields(sb.String()), " ")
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

type pdfDoc struct {
	f         *fpdf.Fpdf
	opName    string
	generated time.Time
}

func newPDF(opName string, generated time.Time) *pdfDoc {
	d := &pdfDoc{opName: pdfText(opName, 80), generated: generated}
	f := fpdf.New("P", "mm", "A4", "")
	f.SetCreationDate(generated.UTC())
	f.SetModificationDate(generated.UTC())
	f.SetCatalogSort(true)
	f.SetCompression(pdfCompress)
	f.SetTitle("Koinonia Special Forces - Operation record", false)
	f.SetAuthor("Koinonia Special Forces", false)
	f.SetCreator("Koinonia Special Forces", false)
	f.SetMargins(margin, topBody, margin)
	f.SetAutoPageBreak(false, bottomGap)
	f.AliasNbPages("{nb}")
	f.SetHeaderFunc(func() {
		w, _ := f.GetPageSize()
		f.SetY(8)
		f.SetFont("Helvetica", "B", 11)
		f.SetTextColor(20, 20, 20)
		f.CellFormat(w-2*margin, 5, "Koinonia Special Forces - Operation record", "", 1, "L", false, 0, "")
		f.SetFont("Helvetica", "", 9)
		f.SetTextColor(90, 90, 90)
		f.CellFormat(w-2*margin, 4.5, d.opName, "", 1, "L", false, 0, "")
		f.SetDrawColor(180, 180, 180)
		f.Line(margin, 19, w-margin, 19)
		f.SetY(topBody)
		f.SetTextColor(0, 0, 0)
	})
	f.SetFooterFunc(func() {
		w, h := f.GetPageSize()
		f.SetY(h - 11)
		f.SetFont("Helvetica", "", 8)
		f.SetTextColor(90, 90, 90)
		f.CellFormat((w-2*margin)*0.7, 4, "Generated "+atLocal(d.generated)+" (Nigerian time). Prepared for the Admin.", "", 0, "L", false, 0, "")
		f.CellFormat((w-2*margin)*0.3, 4, fmt.Sprintf("Page %d of {nb}", f.PageNo()), "", 0, "R", false, 0, "")
		f.SetTextColor(0, 0, 0)
	})
	d.f = f
	return d
}

func (d *pdfDoc) page(orient string) {
	d.f.AddPageFormat(orient, fpdf.SizeType{Wd: pageW, Ht: pageH})
}

func (d *pdfDoc) heading(text string, size float64) {
	d.f.SetFont("Helvetica", "B", size)
	w, _ := d.f.GetPageSize()
	d.f.MultiCell(w-2*margin, size*0.5, pdfText(text, 200), "", "L", false)
	d.f.SetFont("Helvetica", "", 9)
}

func (d *pdfDoc) paragraph(text string) {
	if text == "" {
		return
	}
	d.f.SetFont("Helvetica", "", 9)
	w, _ := d.f.GetPageSize()
	d.f.MultiCell(w-2*margin, 4.5, pdfText(text, 1200), "", "L", false)
}

func (d *pdfDoc) widths(cols []column) []float64 {
	w, _ := d.f.GetPageSize()
	usable := w - 2*margin
	sum := 0.0
	for _, c := range cols {
		sum += c.W
	}
	out := make([]float64, len(cols))
	for i, c := range cols {
		out[i] = usable * c.W / sum
	}
	return out
}

func (d *pdfDoc) headRow(cols []column, ws []float64) {
	f := d.f
	f.SetFont("Helvetica", "B", 8)
	f.SetFillColor(228, 232, 238)
	f.SetDrawColor(160, 160, 160)
	x, y := margin, f.GetY()
	h := 0.0
	cells := make([]string, len(cols))
	for i, c := range cols {
		cells[i] = clipLines(f, pdfText(c.Head, 60), ws[i]-2, 3)
		if n := float64(len(f.SplitLines([]byte(cells[i]), ws[i]-2))); n*lineH+2 > h {
			h = n*lineH + 2
		}
	}
	for i := range cols {
		f.Rect(x, y, ws[i], h, "FD")
		f.SetXY(x+1, y+1)
		f.MultiCell(ws[i]-2, lineH, cells[i], "", "L", false)
		x += ws[i]
	}
	f.SetXY(margin, y+h)
	f.SetFont("Helvetica", "", 8)
}

// drawTable prints a table, starting a new page (same orientation) whenever a row will not fit.
func (d *pdfDoc) drawTable(t table, orient string, capRows int) {
	f := d.f
	ws := d.widths(t.Cols)
	if len(t.Rows) == 0 {
		d.paragraph(t.Empty)
		return
	}
	d.headRow(t.Cols, ws)
	f.SetFont("Helvetica", "", 8)
	f.SetDrawColor(190, 190, 190)
	_, ph := f.GetPageSize()
	shown := t.Rows
	if len(shown) > capRows {
		shown = shown[:capRows]
	}
	for _, r := range shown {
		cells := make([]string, len(t.Cols))
		h := 0.0
		for i := range t.Cols {
			txt := ""
			if i < len(r) {
				txt = pdfText(r[i], maxCellTxt)
			}
			cells[i] = clipLines(f, txt, ws[i]-2, maxCellLn)
			if n := float64(len(f.SplitLines([]byte(cells[i]), ws[i]-2))); n < 1 {
				if lineH+2 > h {
					h = lineH + 2
				}
			} else if n*lineH+2 > h {
				h = n*lineH + 2
			}
		}
		if f.GetY()+h > ph-bottomGap {
			d.page(orient)
			d.headRow(t.Cols, ws)
		}
		x, y := margin, f.GetY()
		for i := range t.Cols {
			f.Rect(x, y, ws[i], h, "D")
			f.SetXY(x+1, y+1)
			f.MultiCell(ws[i]-2, lineH, cells[i], "", "L", false)
			x += ws[i]
		}
		f.SetXY(margin, y+h)
	}
	f.Ln(2)
	if t.Cut || len(t.Rows) > capRows {
		d.paragraph(fmt.Sprintf("Showing the first %s of %s - use CSV for everything.", thousands(minInt(len(shown), capRows)), thousands(t.Total)))
	}
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func thousands(n int) string {
	s := fmt.Sprint(n)
	var out []byte
	for i, c := range []byte(s) {
		if i > 0 && (len(s)-i)%3 == 0 {
			out = append(out, ',')
		}
		out = append(out, c)
	}
	return string(out)
}

func filterWords(f model.Filters) string {
	var parts []string
	if f.From != "" {
		parts = append(parts, "from "+f.From)
	}
	if f.To != "" {
		parts = append(parts, "to "+f.To)
	}
	if f.PersonID != 0 {
		n := f.Person
		if n == "" {
			n = fmt.Sprint("person ", f.PersonID)
		}
		parts = append(parts, "person: "+n)
	}
	if f.Q != "" {
		parts = append(parts, "search: \""+f.Q+"\"")
	}
	if f.Severity != "" {
		parts = append(parts, "severity: "+f.Severity)
	}
	if f.Status != "" {
		parts = append(parts, "status: "+f.Status)
	}
	if f.Kind != "" {
		parts = append(parts, "kind: "+f.Kind)
	}
	if len(parts) == 0 {
		return "Filters used: none (everything is shown)."
	}
	return "Filters used: " + strings.Join(parts, "; ") + "."
}

func (b *builder) opLines() string {
	i := b.info()
	when := i.EventDate
	if i.EndDate != "" && i.EndDate != i.EventDate {
		when += " to " + i.EndDate
	}
	if i.StartTime != "" || i.EndTime != "" {
		when += " (" + strings.TrimSpace(i.StartTime+" - "+i.EndTime) + ")"
	}
	s := "Venue: " + i.Venue + ". Date: " + when + ". Status: " + i.Status + "."
	if i.GideonName != "" {
		s += " Gideon: " + i.GideonName + "."
	}
	return s
}

// buildPDF makes the PDF for one category, or the full record for "all". It recovers from any panic.
func (b *builder) buildPDF(category string, q model.Query, generated time.Time) (out []byte, err error) {
	defer func() {
		if r := recover(); r != nil {
			out, err = nil, fmt.Errorf("the PDF could not be built")
		}
	}()
	d := newPDF(b.op.Name, generated)
	used := b.filtersUsed(q)
	if category == model.CatAll {
		if err := b.pdfCover(d, q, used); err != nil {
			return nil, err
		}
		for _, c := range []string{model.CatIncidents, model.CatRoutineChecks, model.CatAttendance, model.CatActivity, model.CatGPS} {
			t, err := b.tableFor(c, q, pdfRowCap+1)
			if err != nil {
				return nil, err
			}
			b.pdfSection(d, t, c)
		}
	} else {
		t, err := b.tableFor(category, q, pdfRowCap+1)
		if err != nil {
			return nil, err
		}
		orient := "P"
		if t.Wide {
			orient = "L"
		}
		d.page(orient)
		d.heading(b.op.Name, 16)
		d.paragraph(b.opLines())
		d.paragraph(filterWords(used))
		d.f.Ln(2)
		d.heading(t.Title, 13)
		d.paragraph(fmt.Sprintf("%s matching entries.", thousands(t.Total)))
		d.f.Ln(1)
		d.drawTable(t, orient, pdfRowCap)
	}
	var buf bytes.Buffer
	if err := d.f.Output(&buf); err != nil {
		return nil, fmt.Errorf("the PDF could not be built")
	}
	return buf.Bytes(), nil
}

func (b *builder) pdfSection(d *pdfDoc, t table, cat string) {
	orient := "P"
	if t.Wide {
		orient = "L"
	}
	d.page(orient)
	d.heading(t.Title, 14)
	d.paragraph(fmt.Sprintf("%s matching entries.", thousands(t.Total)))
	d.f.Ln(1)
	d.drawTable(t, orient, pdfRowCap)
}

// pdfCover is the first page of the full record: who, where, when, the filters and how much there is of each thing.
func (b *builder) pdfCover(d *pdfDoc, q model.Query, used model.Filters) error {
	// the full counts (not narrowed by the Admin's filters), so the cover says how much exists
	var counts model.Counts
	inc, err := b.incidentRows()
	if err != nil {
		return err
	}
	rc, err := b.routineRows()
	if err != nil {
		return err
	}
	att, err := b.attendanceRows()
	if err != nil {
		return err
	}
	actv, _ := b.activityRows()
	counts.Incidents, counts.Attendance, counts.Activity = len(inc), len(att), len(actv)
	for _, r := range rc {
		if r.Kind == "request" {
			counts.RoutineRequests++
		} else {
			counts.RoutineChecks++
		}
	}
	if tr, err := b.trails(0, time.Time{}, time.Time{}); err == nil {
		for _, p := range tr {
			if len(p) > 0 {
				counts.GPSPeople++
				counts.GPSPoints += len(p)
			}
		}
	}
	d.page("P")
	d.heading(b.op.Name, 20)
	d.f.Ln(1)
	d.paragraph(b.opLines())
	d.paragraph(filterWords(used))
	d.f.Ln(4)
	d.heading("What is on file", 13)
	d.f.Ln(1)
	t := table{Cols: []column{{"Part", 70}, {"How many", 30}}, Rows: [][]string{
		{"Incidents", fmt.Sprint(counts.Incidents)},
		{"Routine checks", fmt.Sprint(counts.RoutineChecks)},
		{"Routine check requests", fmt.Sprint(counts.RoutineRequests)},
		{"Check-ins and check-outs", fmt.Sprint(counts.Attendance)},
		{"Activity entries", fmt.Sprint(counts.Activity)},
		{"People with a location trail", fmt.Sprint(counts.GPSPeople)},
		{"Remembered positions", fmt.Sprint(counts.GPSPoints)},
	}}
	d.drawTable(t, "P", pdfRowCap)
	d.paragraph("The pages that follow show each part in turn, narrowed by the filters above.")
	if len(b.notes) > 0 {
		d.f.Ln(2)
		for _, n := range b.notes {
			d.paragraph(n)
		}
	}
	return nil
}
