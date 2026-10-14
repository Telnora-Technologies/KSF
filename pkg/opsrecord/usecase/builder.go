package usecase

// The builder reads one operation's tables and turns them into plain rows. Everything the Admin can browse (and
// export) is first turned into a Row; filtering, paging, CSV and PDF all work on rows.

import (
	"errors"
	"log"
	"sort"
	"strings"
	"time"

	opModel "github.com/ksf-service/pkg/operations/model"
	"github.com/ksf-service/pkg/opsrecord/model"
	"github.com/ksf-service/pkg/opsrecord/repository"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

// ErrNotFound is returned when the operation does not exist.
var ErrNotFound = errors.New("That operation was not found.")

// ErrForbidden is returned to anyone who is not the Admin.
var ErrForbidden = errors.New("Unauthorized access")

// InputError is a mistake in what the caller asked for; Msg is a plain sentence for the person.
type InputError struct{ Msg string }

func (e *InputError) Error() string { return e.Msg }

func bad(msg string) error { return &InputError{Msg: msg} }

// uid marks an Extra value that is a person's id and is shown as that person's name.
type uid uint

// Row is one line of the record.
type Row struct {
	Cat      string
	Kind     string
	ID       string
	At       time.Time
	People   []uint // the first one is "the person" the line is about
	Title    string
	Detail   string
	Severity string
	Status   string
	RefType  string
	RefID    uint
	Extra    map[string]interface{}
}

func (r Row) personID() uint {
	for _, p := range r.People {
		if p != 0 {
			return p
		}
	}
	return 0
}

type builder struct {
	op       *opModel.Operations
	winStart time.Time
	winEnd   time.Time
	now      time.Time
	roster   map[uint][]srModel.SpecialRoleAssignment
	names    map[uint]userModel.Users
	perm     map[uint][]string
	notes    []string
}

func newBuilder(opID uint, now time.Time) (*builder, error) {
	op, err := repository.GetOperation(opID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	b := &builder{op: op, now: now, roster: map[uint][]srModel.SpecialRoleAssignment{},
		names: map[uint]userModel.Users{}, perm: map[uint][]string{}}
	b.winStart, b.winEnd = operationWindow(op)
	rows, err := repository.Roster(op.ID)
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		b.roster[r.UserID] = append(b.roster[r.UserID], r)
	}
	return b, nil
}

// operationWindow is when the operation was meant to run, in real moments (UTC).
func operationWindow(op *opModel.Operations) (time.Time, time.Time) {
	start := parseWAT(op.EventDate, op.StartTime, false)
	endDate := op.EventDate
	if op.EndDate != nil && *op.EndDate != "" {
		endDate = *op.EndDate
	}
	end := parseWAT(endDate, op.EndTime, true)
	if start.IsZero() {
		start = op.CreatedAt
	}
	if end.IsZero() || !end.After(start) {
		end = start.Add(24 * time.Hour)
	}
	return start.UTC(), end.UTC()
}

// parseWAT reads a date and an optional "HH:MM" in Nigerian time. With no time of day it gives the start of the
// day, or (endOfDay) the end of it.
func parseWAT(date, clock string, endOfDay bool) time.Time {
	if clock != "" {
		if t, err := time.ParseInLocation("2006-01-02 15:04", date+" "+clock, timeutil.WAT); err == nil {
			return t
		}
	}
	d, err := time.ParseInLocation("2006-01-02", date, timeutil.WAT)
	if err != nil {
		return time.Time{}
	}
	if endOfDay {
		return d.Add(24*time.Hour - time.Second)
	}
	return d
}

func rfc(t time.Time) string { return t.UTC().Format(time.RFC3339) }

func rfcPtr(t *time.Time) interface{} {
	if t == nil || t.IsZero() {
		return nil
	}
	return rfc(*t)
}

// atLocal is the moment as people in Nigeria read it, e.g. "Tue 14 Oct 2026, 14:05".
func atLocal(t time.Time) string { return t.In(timeutil.WAT).Format("Mon 2 Jan 2006, 15:04") }

// ---------------------------------------------------------------- people

var roleLabels = map[string]string{
	"admin": "Admin", "gideon": "Gideon", "monitoring_evaluation": "Monitoring and Evaluation",
	"surveillance": "Surveillance", "access_control": "Access Control", "traffic_unit": "Traffic Unit",
	"crowd_control": "Crowd Control", "quick_response": "QRF", "transport_lead": "Transport Lead",
	"transport_dispatcher": "Transport Dispatcher", "transport_coordinator": "Transport Coordinator",
	"transport_conductor": "Transport Conductor", "inventory": "Inventory", "secretariat": "Secretariat",
}

func roleLabel(role string) string {
	if l, ok := roleLabels[role]; ok {
		return l
	}
	return strings.ReplaceAll(role, "_", " ")
}

// prefetch loads names and roles for the people not loaded yet, in two queries.
func (b *builder) prefetch(ids []uint) {
	var need []uint
	seen := map[uint]bool{}
	for _, id := range ids {
		if id == 0 || seen[id] {
			continue
		}
		seen[id] = true
		if _, ok := b.names[id]; !ok {
			need = append(need, id)
		}
	}
	if len(need) == 0 {
		return
	}
	names, err := repository.UserNames(need)
	if err != nil {
		log.Println("opsrecord: could not read names:", err)
		b.note("Some names could not be read, so they show as unknown.")
	}
	for _, id := range need {
		u, ok := names[id]
		if !ok {
			u = userModel.Users{ID: id} // a person that no longer exists
		}
		b.names[id] = u
	}
	perm, err := repository.PermanentRoles(need)
	if err != nil {
		log.Println("opsrecord: could not read roles:", err)
		b.note("Some roles could not be read, so they are left out.")
	}
	for id, v := range perm {
		b.perm[id] = v
	}
}

func (b *builder) note(s string) {
	for _, n := range b.notes {
		if n == s {
			return
		}
	}
	b.notes = append(b.notes, s)
}

func (b *builder) name(id uint) string {
	if id == 0 {
		return ""
	}
	u, ok := b.names[id]
	if !ok {
		return "Unknown person"
	}
	n := strings.TrimSpace(u.Firstname + " " + u.Lastname)
	if n == "" {
		n = strings.TrimSpace(u.UserName)
	}
	if n == "" {
		return "A removed account"
	}
	return n
}

// roleLabelsFor lists what the person does on this operation first (their roster role, with "team lead"), then their
// permanent roles. Finance is never shown to the Admin.
func (b *builder) roleLabelsFor(id uint) []string {
	out := []string{}
	seen := map[string]bool{}
	add := func(l string) {
		if l != "" && !seen[l] {
			seen[l] = true
			out = append(out, l)
		}
	}
	for _, r := range b.roster[id] {
		l := roleLabel(string(r.Role))
		if r.IsLead {
			l += " (team lead)"
		}
		add(l)
	}
	perm := append([]string(nil), b.perm[id]...)
	sort.Strings(perm)
	for _, p := range perm {
		if p == "finance" {
			continue
		}
		add(roleLabel(p))
	}
	return out
}

func (b *builder) person(id uint) *model.Person {
	if id == 0 {
		return nil
	}
	return &model.Person{ID: id, Name: b.name(id), RoleLabels: b.roleLabelsFor(id)}
}

// item turns a row into the JSON object the screens read.
func (b *builder) item(r Row) map[string]interface{} {
	m := map[string]interface{}{}
	for k, v := range r.Extra {
		if u, ok := v.(uid); ok {
			if u == 0 {
				m[k] = ""
			} else {
				m[k] = b.name(uint(u))
			}
			continue
		}
		m[k] = v
	}
	m["id"] = r.ID
	m["category"] = r.Cat
	m["kind"] = r.Kind
	m["at"] = rfc(r.At)
	m["at_local"] = atLocal(r.At)
	if p := b.person(r.personID()); p != nil {
		m["person"] = p
	} else {
		m["person"] = nil
	}
	m["title"] = r.Title
	m["detail"] = r.Detail
	m["severity"] = nilIfEmpty(r.Severity)
	m["status"] = nilIfEmpty(r.Status)
	m["ref"] = model.Ref{Type: r.RefType, ID: r.RefID}
	return m
}

func nilIfEmpty(s string) interface{} {
	if s == "" {
		return nil
	}
	return s
}

// searchText is everything a free-text search looks through, lower case.
func (b *builder) searchText(r Row) string {
	parts := []string{r.Title, r.Detail, b.name(r.personID())}
	for _, v := range r.Extra {
		switch x := v.(type) {
		case string:
			parts = append(parts, x)
		case uid:
			parts = append(parts, b.name(uint(x)))
		}
	}
	return strings.ToLower(strings.Join(parts, " \n "))
}

// prefetchRows loads every person any of the rows mention.
func (b *builder) prefetchRows(rows []Row) {
	var ids []uint
	for _, r := range rows {
		ids = append(ids, r.People...)
		for _, v := range r.Extra {
			if u, ok := v.(uid); ok {
				ids = append(ids, uint(u))
			}
		}
	}
	b.prefetch(ids)
}

// rowsFor builds the rows of one category (timeline = all four merged, kinds prefixed by their category).
func (b *builder) rowsFor(cat string) ([]Row, error) {
	var rows []Row
	var err error
	switch cat {
	case model.CatIncidents:
		rows, err = b.incidentRows()
	case model.CatRoutineChecks:
		rows, err = b.routineRows()
	case model.CatAttendance:
		rows, err = b.attendanceRows()
	case model.CatActivity:
		rows, err = b.activityRows()
	case model.CatTimeline:
		for _, c := range []string{model.CatIncidents, model.CatRoutineChecks, model.CatAttendance, model.CatActivity} {
			part, e := b.rowsFor(c)
			if e != nil {
				return nil, e
			}
			for _, r := range part {
				r.Kind = c + "." + r.Kind
				rows = append(rows, r)
			}
		}
		return rows, nil
	default:
		return nil, bad("That is not a part of the record. Choose timeline, incidents, routine_checks, attendance, activity or gps.")
	}
	if err != nil {
		return nil, err
	}
	b.prefetchRows(rows)
	return rows, nil
}
