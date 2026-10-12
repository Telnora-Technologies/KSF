package usecase

// The Operation File: one tap collects everything the system already knows about an operation into a clean,
// printable pack: summary, dates and venue, who was on it, attendance, incidents and how they closed, routine
// checks, equipment still out, and the paperwork tied to it. Built only from data the Admin already sees.

import (
	"errors"
	"fmt"
	"strings"
	"time"

	userModel "github.com/ksf-service/pkg/users/model"
)

type FilePerson struct {
	Name string `json:"name"`
	Role string `json:"role"`
}

type FileAttendance struct {
	Name      string  `json:"name"`
	Days      int     `json:"days"`
	Hours     float64 `json:"hours"`
	CheckedIn string  `json:"first_check_in,omitempty"`
}

type FileIncident struct {
	Title    string `json:"title"`
	Severity string `json:"severity"`
	Status   string `json:"status"`
	When     string `json:"when"`
	Outcome  string `json:"outcome,omitempty"`
}

type FileHolding struct {
	Item string `json:"item"`
	N    int    `json:"n"`
}

type OperationFileData struct {
	Name       string           `json:"name"`
	Venue      string           `json:"venue"`
	Dates      string           `json:"dates"`
	Times      string           `json:"times,omitempty"`
	Status     string           `json:"status"`
	Gideon     string           `json:"gideon,omitempty"`
	Roster     []FilePerson     `json:"roster"`
	Attendance []FileAttendance `json:"attendance"`
	Incidents  []FileIncident   `json:"incidents"`
	ChecksOK   int              `json:"checks_ok"`
	ChecksBad  int              `json:"checks_issue"`
	Issues     []string         `json:"issue_notes"`
	StillOut   []FileHolding    `json:"equipment_still_out"`
	Paperwork  []string         `json:"paperwork"`
	Actions    []string         `json:"open_actions"`
	Body       string           `json:"body"` // the finished, printable file
	BuiltAt    string           `json:"built_at"`
}

// OperationFile builds the pack. Secretary or Admin only.
func OperationFile(actor userModel.Users, opID uint) (OperationFileData, error) {
	if err := requireSecretary(actor); err != nil {
		return OperationFileData{}, err
	}
	db := dbh()
	var o opRow
	var venue, status string
	db.Raw(`SELECT id, name, event_date, end_date, start_time, end_time, gideon_id FROM operations WHERE id = ?`, opID).Scan(&o)
	if o.ID == 0 {
		return OperationFileData{}, errors.New("that operation was not found")
	}
	db.Raw(`SELECT venue FROM operations WHERE id = ?`, opID).Scan(&venue)
	db.Raw(`SELECT status FROM operations WHERE id = ?`, opID).Scan(&status)
	f := OperationFileData{Name: o.Name, Venue: venue, Status: status, Gideon: personName(db, o.GideonID),
		Roster: []FilePerson{}, Attendance: []FileAttendance{}, Incidents: []FileIncident{}, Issues: []string{},
		StillOut: []FileHolding{}, Paperwork: []string{}, Actions: []string{}, BuiltAt: time.Now().In(WAT).Format("2 Jan 2006, 3:04 pm")}
	f.Dates = o.EventDate
	if o.EndDate != nil && *o.EndDate != "" && *o.EndDate != o.EventDate {
		f.Dates = o.EventDate + " to " + *o.EndDate
	}
	if o.StartTime != "" || o.EndTime != "" {
		f.Times = strings.TrimSpace(o.StartTime + " to " + o.EndTime)
	}

	type rr struct {
		First, Last, Role string
	}
	var rs []rr
	db.Raw(`SELECT u.firstname AS first, u.lastname AS last, s.role AS role FROM special_role_assignments s
		JOIN users u ON u.id = s.user_id WHERE s.operation_id = ? ORDER BY s.role, u.firstname`, opID).Scan(&rs)
	for _, r := range rs {
		f.Roster = append(f.Roster, FilePerson{Name: strings.TrimSpace(r.First + " " + r.Last), Role: r.Role})
	}

	type ar struct {
		First, Last string
		Days        int
		Hours       float64
		Firstin     time.Time
	}
	var as []ar
	db.Raw(`SELECT u.firstname AS first, u.lastname AS last, COUNT(*) AS days, COALESCE(SUM(a.hours_worked),0) AS hours, MIN(a.checked_in_at) AS firstin
		FROM attendances a JOIN users u ON u.id = a.user_id WHERE a.operation_id = ? GROUP BY a.user_id, u.firstname, u.lastname ORDER BY u.firstname`, opID).Scan(&as)
	for _, a := range as {
		f.Attendance = append(f.Attendance, FileAttendance{Name: strings.TrimSpace(a.First + " " + a.Last), Days: a.Days, Hours: a.Hours, CheckedIn: a.Firstin.In(WAT).Format("2 Jan 15:04")})
	}

	type ir struct {
		Title, Severity, Status, Outcome string
		CreatedAt                        time.Time
	}
	var is []ir
	db.Raw(`SELECT title, severity, status, outcome, created_at FROM incidents WHERE operation_id = ? ORDER BY created_at`, opID).Scan(&is)
	for _, i := range is {
		f.Incidents = append(f.Incidents, FileIncident{Title: i.Title, Severity: i.Severity, Status: i.Status, Outcome: i.Outcome, When: i.CreatedAt.In(WAT).Format("2 Jan 15:04")})
	}

	type cr struct {
		Status, Notes string
		CreatedAt     time.Time
	}
	var cs []cr
	db.Raw(`SELECT status, notes, created_at FROM routine_checks WHERE operation_id = ? ORDER BY created_at`, opID).Scan(&cs)
	for _, c := range cs {
		if c.Status == "issue" {
			f.ChecksBad++
			f.Issues = append(f.Issues, c.CreatedAt.In(WAT).Format("2 Jan 15:04")+": "+trim(c.Notes, 200))
		} else {
			f.ChecksOK++
		}
	}

	var hs []FileHolding
	db.Raw(`SELECT i.name AS item, SUM(m.holder_delta) AS n FROM inventory_moves m JOIN inventory_items i ON i.id = m.item_id
		WHERE m.operation_id = ? AND m.holder_type <> '' GROUP BY i.name HAVING SUM(m.holder_delta) > 0 ORDER BY i.name`, opID).Scan(&hs)
	f.StillOut = append(f.StillOut, hs...)

	var docs []struct{ Kind, Subject, RefCode string }
	db.Raw(`SELECT kind, subject, ref_code FROM sec_documents WHERE operation_id = ? AND status = 'sealed' ORDER BY id`, opID).Scan(&docs)
	for _, d := range docs {
		f.Paperwork = append(f.Paperwork, fmt.Sprintf("%s (%s): %s", d.RefCode, d.Kind, d.Subject))
	}
	var acts []struct{ Text string }
	db.Raw(`SELECT text FROM sec_actions WHERE operation_id = ? AND status = 'open'`, opID).Scan(&acts)
	for _, a := range acts {
		f.Actions = append(f.Actions, a.Text)
	}
	f.Body = formatFile(f)
	audit(actor, "built the operation file for "+f.Name)
	return f, nil
}

func formatFile(f OperationFileData) string {
	var b strings.Builder
	b.WriteString("OPERATION FILE: " + strings.ToUpper(f.Name) + "\n")
	b.WriteString("Built " + f.BuiltAt + "\n\n")
	b.WriteString("SUMMARY\n")
	b.WriteString(fmt.Sprintf("Venue: %s\nDate: %s\n", f.Venue, f.Dates))
	if f.Times != "" {
		b.WriteString("Time: " + f.Times + "\n")
	}
	b.WriteString("Status: " + f.Status + "\n")
	if f.Gideon != "" {
		b.WriteString("Commander (Gideon): " + f.Gideon + "\n")
	}
	b.WriteString(fmt.Sprintf("\nPEOPLE (%d)\n", len(f.Roster)))
	for _, p := range f.Roster {
		b.WriteString(fmt.Sprintf("- %s (%s)\n", p.Name, p.Role))
	}
	b.WriteString(fmt.Sprintf("\nATTENDANCE (%d checked in)\n", len(f.Attendance)))
	for _, a := range f.Attendance {
		b.WriteString(fmt.Sprintf("- %s: %d day(s), %.1f hours, first in %s\n", a.Name, a.Days, a.Hours, a.CheckedIn))
	}
	b.WriteString(fmt.Sprintf("\nINCIDENTS (%d)\n", len(f.Incidents)))
	for _, i := range f.Incidents {
		line := fmt.Sprintf("- %s: %s (%s, %s)", i.When, i.Title, i.Severity, i.Status)
		if i.Outcome != "" {
			line += ". Outcome: " + i.Outcome
		}
		b.WriteString(line + "\n")
	}
	b.WriteString(fmt.Sprintf("\nROUTINE CHECKS: %d all OK, %d with an issue\n", f.ChecksOK, f.ChecksBad))
	for _, s := range f.Issues {
		b.WriteString("- " + s + "\n")
	}
	if len(f.StillOut) > 0 {
		b.WriteString("\nEQUIPMENT STILL OUT\n")
		for _, h := range f.StillOut {
			b.WriteString(fmt.Sprintf("- %d %s\n", h.N, h.Item))
		}
	} else {
		b.WriteString("\nEQUIPMENT: nothing is out for this operation.\n")
	}
	if len(f.Paperwork) > 0 {
		b.WriteString("\nPAPERWORK\n")
		for _, p := range f.Paperwork {
			b.WriteString("- " + p + "\n")
		}
	}
	if len(f.Actions) > 0 {
		b.WriteString("\nOPEN ACTIONS\n")
		for _, a := range f.Actions {
			b.WriteString("- " + a + "\n")
		}
	}
	return b.String()
}
