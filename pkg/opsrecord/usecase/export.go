package usecase

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"log"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/ksf-service/pkg/opsrecord/model"
	"github.com/ksf-service/pkg/opsrecord/repository"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
)

// File is a finished download.
type File struct {
	Name        string
	ContentType string
	Data        []byte
}

// column is one column of an exported table; W is its share of the page width.
type column struct {
	Head string
	W    float64
}

// table is what both the CSV and the PDF are made from.
type table struct {
	Title   string
	Cols    []column
	Rows    [][]string
	Total   int  // rows that matched
	Cut     bool // true when Rows holds fewer than Total
	Wide    bool // needs a landscape page
	Intro   string
	Empty   string
	Section string
}

var exportCategories = map[string]bool{model.CatAll: true, model.CatTimeline: true, model.CatIncidents: true,
	model.CatRoutineChecks: true, model.CatAttendance: true, model.CatActivity: true, model.CatGPS: true}

var categoryTitles = map[string]string{
	model.CatTimeline: "Timeline (everything together)", model.CatIncidents: "Incidents", model.CatRoutineChecks: "Routine checks",
	model.CatAttendance: "Attendance", model.CatActivity: "Activity", model.CatGPS: "Where people were (GPS)", model.CatAll: "Everything",
}

var unsafeName = regexp.MustCompile(`[^A-Za-z0-9_-]+`)

// fileName makes a safe download name such as "Jericho-March_incidents_2026-10-14.csv".
func fileName(opName, category, ext string, at time.Time) string {
	n := unsafeName.ReplaceAllString(strings.Join(strings.Fields(opName), "-"), "")
	n = strings.Trim(n, "-_")
	if len(n) > 60 {
		n = n[:60]
	}
	if n == "" {
		n = "operation"
	}
	return n + "_" + category + "_" + at.In(timeutil.WAT).Format("2006-01-02") + "." + ext
}

var numberCell = regexp.MustCompile(`^-?[0-9]+(\.[0-9]+)?$`)

// safeCell stops a spreadsheet from running a cell as a formula: text that starts with = + - @ (or a tab or a return)
// gets a single quote in front. Plain numbers are left alone so they stay numbers.
func safeCell(s string) string {
	if s == "" || numberCell.MatchString(s) {
		return s
	}
	switch s[0] {
	case '=', '+', '-', '@', '\t', '\r':
		return "'" + s
	}
	return s
}

func catLabel(c string) string {
	switch c {
	case model.CatIncidents:
		return "Incident"
	case model.CatRoutineChecks:
		return "Routine check"
	case model.CatAttendance:
		return "Attendance"
	case model.CatActivity:
		return "Activity"
	}
	return c
}

func (b *builder) str(r Row, key string) string {
	v, ok := r.Extra[key]
	if !ok || v == nil {
		return ""
	}
	switch x := v.(type) {
	case string:
		return x
	case uid:
		return b.name(uint(x))
	case int:
		return strconv.Itoa(x)
	case uint:
		return strconv.Itoa(int(x))
	case bool:
		return yesNo(x)
	case *bool:
		if x == nil {
			return ""
		}
		return yesNo(*x)
	}
	return fmt.Sprint(v)
}

func yesNo(v bool) string {
	if v {
		return "Yes"
	}
	return "No"
}

func (b *builder) when(r Row) string { return atLocal(r.At) }

func (b *builder) who(r Row) string { return b.name(r.personID()) }

func (b *builder) roles(r Row) string { return strings.Join(b.roleLabelsFor(r.personID()), ", ") }

func sevStatus(r Row) string { return strings.Join(nonEmpty(r.Severity, r.Status), ", ") }

// tableFor builds the rows of one category as text, after the Admin's filters, capped at max rows.
func (b *builder) tableFor(cat string, q model.Query, max int) (table, error) {
	if cat == model.CatGPS {
		return b.gpsTable(q, max)
	}
	rows, err := b.rowsFor(cat)
	if err != nil {
		return table{}, err
	}
	rows = b.filterRows(rows, q)
	t := table{Title: categoryTitles[cat], Total: len(rows), Empty: "Nothing matching was recorded for this part."}
	if len(rows) > max {
		rows = rows[:max]
		t.Cut = true
	}
	switch cat {
	case model.CatTimeline:
		t.Wide = true
		t.Cols = []column{{"When (Nigerian time)", 14}, {"Part", 10}, {"Who", 14}, {"What", 20}, {"Details", 34}, {"Level / status", 10}}
		for _, r := range rows {
			t.Rows = append(t.Rows, []string{b.when(r), catLabel(r.Cat), b.who(r), r.Title, r.Detail, sevStatus(r)})
		}
	case model.CatIncidents:
		t.Wide = true
		t.Cols = []column{{"When (Nigerian time)", 12}, {"Code", 12}, {"Type", 8}, {"Severity", 7}, {"Status", 7}, {"Reported by", 10}, {"Assigned to", 10}, {"Where", 12}, {"What happened", 24}, {"Photos", 4}}
		for _, r := range rows {
			t.Rows = append(t.Rows, []string{b.when(r), b.str(r, "code"), b.str(r, "type"), r.Severity, r.Status, b.str(r, "reporter"), b.str(r, "assigned_to"), b.str(r, "location_text"), r.Detail, b.str(r, "media_count")})
		}
	case model.CatRoutineChecks:
		t.Wide = true
		t.Cols = []column{{"When (Nigerian time)", 14}, {"Kind", 7}, {"Who", 14}, {"Result", 9}, {"Note", 30}, {"Asked by", 12}, {"Asked of", 8}, {"Answered at", 14}}
		for _, r := range rows {
			result := b.str(r, "check_status")
			if r.Kind == "request" {
				result = r.Status
			}
			answered := ""
			if v, ok := r.Extra["answered_at"].(string); ok && v != "" {
				if tt, err := time.Parse(time.RFC3339, v); err == nil {
					answered = atLocal(tt)
				}
			}
			t.Rows = append(t.Rows, []string{b.when(r), capFirst(r.Kind), b.who(r), result, b.str(r, "note"), b.str(r, "asked_by"), b.str(r, "asked_scope"), answered})
		}
	case model.CatAttendance:
		t.Cols = []column{{"When (Nigerian time)", 17}, {"Who", 15}, {"Roles", 14}, {"Event", 9}, {"How", 9}, {"At venue", 7}, {"Mins late", 6}, {"Details", 23}}
		for _, r := range rows {
			ev := "Checked in"
			if r.Kind == "check_out" {
				ev = "Checked out"
			}
			t.Rows = append(t.Rows, []string{b.when(r), b.who(r), b.roles(r), ev, b.str(r, "method"), b.str(r, "within_venue"), b.str(r, "late_minutes"), r.Detail})
		}
	case model.CatActivity:
		t.Wide = true
		t.Cols = []column{{"When (Nigerian time)", 14}, {"Who", 14}, {"Source", 10}, {"What", 22}, {"Details", 40}}
		for _, r := range rows {
			t.Rows = append(t.Rows, []string{b.when(r), b.who(r), b.str(r, "source"), r.Title, r.Detail})
		}
	}
	return t, nil
}

// gpsTable is one row per person for the PDF (their trail in short), and one row per remembered point for the CSV.
func (b *builder) gpsTable(q model.Query, max int) (table, error) {
	trails, err := b.sortedTrails(q)
	if err != nil {
		return table{}, err
	}
	t := table{Title: categoryTitles[model.CatGPS], Empty: "No remembered positions were found for the people on duty."}
	t.Cols = []column{{"Who", 28}, {"Roles", 24}, {"Points", 8}, {"First position", 20}, {"Last position", 20}, {"Distance (m)", 10}}
	for _, tr := range trails {
		t.Total++
		if len(t.Rows) >= max {
			t.Cut = true
			continue
		}
		t.Rows = append(t.Rows, []string{b.name(tr.id), strings.Join(b.roleLabelsFor(tr.id), ", "), strconv.Itoa(len(tr.pts)),
			atLocal(tr.pts[0].at), atLocal(tr.pts[len(tr.pts)-1].at), strconv.FormatFloat(distance(tr.pts), 'f', 0, 64)})
	}
	return t, nil
}

// gpsPointsTable is the CSV form: one row per remembered position, all of them (up to the cap).
func (b *builder) gpsPointsTable(q model.Query, max int) (table, error) {
	trails, err := b.sortedTrails(q)
	if err != nil {
		return table{}, err
	}
	t := table{Title: categoryTitles[model.CatGPS]}
	t.Cols = []column{{"Who", 20}, {"Time (Nigerian time)", 20}, {"Latitude", 12}, {"Longitude", 12}, {"Accuracy (m)", 10}}
	for _, tr := range trails {
		for _, p := range tr.pts {
			t.Total++
			if len(t.Rows) >= max {
				t.Cut = true
				continue
			}
			t.Rows = append(t.Rows, []string{b.name(tr.id), atLocal(p.at), strconv.FormatFloat(p.lat, 'f', 6, 64), strconv.FormatFloat(p.lng, 'f', 6, 64), ""})
		}
	}
	return t, nil
}

// ---------------------------------------------------------------- CSV

func writeCSV(t table) ([]byte, error) {
	var buf bytes.Buffer
	buf.WriteString("\xEF\xBB\xBF") // so Excel opens it as UTF-8
	w := csv.NewWriter(&buf)
	head := make([]string, len(t.Cols))
	for i, c := range t.Cols {
		head[i] = safeCell(c.Head)
	}
	if err := w.Write(head); err != nil {
		return nil, err
	}
	for _, r := range t.Rows {
		out := make([]string, len(r))
		for i, c := range r {
			out[i] = safeCell(c)
		}
		if err := w.Write(out); err != nil {
			return nil, err
		}
	}
	if t.Cut {
		line := fmt.Sprintf("This file was cut: it shows the first %d of %d rows. Narrow the dates or the person to see the rest.", len(t.Rows), t.Total)
		if err := w.Write([]string{line}); err != nil {
			return nil, err
		}
	}
	w.Flush()
	return buf.Bytes(), w.Error()
}

// ---------------------------------------------------------------- Export

// Export builds a CSV or PDF download of one part of the record (or all of it) and files one audit line.
func Export(actor userModel.Users, opID uint, category, format string, q model.Query) (*File, error) {
	if err := requireAdmin(actor); err != nil {
		return nil, err
	}
	category = strings.ToLower(strings.TrimSpace(category))
	if category == "" {
		category = model.CatAll
	}
	if !exportCategories[category] {
		return nil, bad("That is not a part of the record. Choose all, timeline, incidents, routine_checks, attendance, activity or gps.")
	}
	format = strings.ToLower(strings.TrimSpace(format))
	if format == "" {
		format = "csv"
	}
	if format != "csv" && format != "pdf" {
		return nil, bad("The file type must be csv or pdf.")
	}
	b, err := newBuilder(opID, now())
	if err != nil {
		return nil, err
	}
	if q.Order == "" {
		q.Order = "asc" // a printed record reads oldest first
	}
	generated := now()
	var data []byte
	var ctype string
	switch format {
	case "csv":
		var t table
		switch category {
		case model.CatAll:
			t, err = b.tableFor(model.CatTimeline, q, exportRowCap)
		case model.CatGPS:
			t, err = b.gpsPointsTable(q, exportRowCap)
		default:
			t, err = b.tableFor(category, q, exportRowCap)
		}
		if err != nil {
			return nil, err
		}
		if data, err = writeCSV(t); err != nil {
			return nil, err
		}
		ctype = "text/csv; charset=utf-8"
	case "pdf":
		if data, err = b.buildPDF(category, q, generated); err != nil {
			return nil, err
		}
		ctype = "application/pdf"
	}
	if err := repository.AddAudit(actor.ID, "opsrecord", "opsrecord: exported "+category+" for "+b.op.Name); err != nil {
		log.Println("opsrecord: could not write the audit line:", err)
		return nil, fmt.Errorf("the export could not be recorded in the audit log, so it was not given out")
	}
	return &File{Name: fileName(b.op.Name, category, format, generated), ContentType: ctype, Data: data}, nil
}

func capFirst(s string) string {
	if s == "" {
		return s
	}
	return strings.ToUpper(s[:1]) + s[1:]
}
