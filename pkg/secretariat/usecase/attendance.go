package usecase

// The Secretary takes attendance. This gives the Secretary (and the Admin):
//   - the list of users (names, rank, username, roles and teams only: no phone numbers or emails),
//   - the attendance of every operation, read from the check-ins the phones made (never changed here),
//   - roll calls: attendance taken by hand for an operation, for a meeting, or for any other gathering. A meeting
//     is NOT an operation, so its roll call is kept apart from operation check-ins.
// A roll call is pre-filled (from the roster and check-ins, or from the invitations), corrected by tapping, and then
// closed. Nothing is deleted: a closed roll call can be reopened with a reason.

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// ---------------------------------------------------------------- the list of users

type PersonRow struct {
	ID       uint     `json:"id"`
	Name     string   `json:"name"`
	Username string   `json:"user_name"`
	Rank     string   `json:"rank,omitempty"`
	Status   string   `json:"status"`
	Roles    []string `json:"roles"` // permanent roles on the account (admin, inventory, ...)
	Teams    []string `json:"teams"` // "Rising Sun: access_control" on operations that are running or scheduled
}

// ListUsers is the directory the Secretary ticks attendance from. Secretary or Admin.
func ListUsers(actor userModel.Users, search string, limit int) ([]PersonRow, int, error) {
	if err := requireSecretary(actor); err != nil {
		return nil, 0, err
	}
	if limit <= 0 || limit > 1000 {
		limit = 400
	}
	db := dbh()
	q := db.Model(&userModel.Users{}).Select("id, firstname, lastname, user_name, `rank`, status")
	if s := strings.TrimSpace(search); s != "" {
		like := "%" + strings.ToLower(s) + "%"
		full := "LOWER(CONCAT(firstname, ' ', lastname))"
		if db.Dialector.Name() == "sqlite" {
			full = "LOWER(firstname || ' ' || lastname)"
		}
		q = q.Where("LOWER(firstname) LIKE ? OR LOWER(lastname) LIKE ? OR LOWER(user_name) LIKE ? OR "+full+" LIKE ?", like, like, like, like)
	}
	var total int64
	q.Count(&total)
	var us []userModel.Users
	if err := q.Order("firstname, lastname").Limit(limit).Find(&us).Error; err != nil {
		return nil, 0, err
	}
	ids := make([]uint, 0, len(us))
	for _, u := range us {
		ids = append(ids, u.ID)
	}
	roles := map[uint][]string{}
	teams := map[uint][]string{}
	if len(ids) > 0 {
		var rr []struct {
			UserID uint
			Name   string
		}
		db.Raw(`SELECT ur.user_id AS user_id, r.name AS name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id IN ?`, ids).Scan(&rr)
		for _, r := range rr {
			roles[r.UserID] = append(roles[r.UserID], r.Name)
		}
		var tt []struct {
			UserID uint
			Op     string
			Role   string
		}
		db.Raw(`SELECT s.user_id AS user_id, o.name AS op, s.role AS role FROM special_role_assignments s
			JOIN operations o ON o.id = s.operation_id AND o.status IN ('active','scheduled') WHERE s.user_id IN ?`, ids).Scan(&tt)
		for _, t := range tt {
			teams[t.UserID] = append(teams[t.UserID], t.Op+": "+t.Role)
		}
		var gg []struct {
			UserID uint
			Op     string
		}
		db.Raw(`SELECT gideon_id AS user_id, name AS op FROM operations WHERE status IN ('active','scheduled') AND gideon_id IN ?`, ids).Scan(&gg)
		for _, g := range gg {
			teams[g.UserID] = append(teams[g.UserID], g.Op+": gideon")
		}
	}
	out := make([]PersonRow, 0, len(us))
	for _, u := range us {
		r := PersonRow{ID: u.ID, Name: strings.TrimSpace(u.Firstname + " " + u.Lastname), Username: u.UserName, Rank: u.Rank, Status: u.Status, Roles: roles[u.ID], Teams: teams[u.ID]}
		if r.Roles == nil {
			r.Roles = []string{}
		}
		if r.Teams == nil {
			r.Teams = []string{}
		}
		out = append(out, r)
	}
	return out, int(total), nil
}

// nameMap reads the names of many users at once.
func nameMap(db *gorm.DB, ids []uint) map[uint]string {
	out := map[uint]string{}
	if len(ids) == 0 {
		return out
	}
	var us []userModel.Users
	db.Select("id, firstname, lastname").Where("id IN ?", ids).Find(&us)
	for _, u := range us {
		out[u.ID] = strings.TrimSpace(u.Firstname + " " + u.Lastname)
	}
	return out
}

// ---------------------------------------------------------------- attendance of operations (from the check-ins)

type OpAttRow struct {
	UserID       uint       `json:"user_id"`
	Name         string     `json:"name"`
	Role         string     `json:"role"`
	IsLead       bool       `json:"is_lead,omitempty"`
	OnRoster     bool       `json:"on_roster"`
	CheckedIn    *time.Time `json:"checked_in_at,omitempty"`
	CheckedOut   *time.Time `json:"checked_out_at,omitempty"`
	Hours        float64    `json:"hours,omitempty"`
	OutsideVenue bool       `json:"outside_venue,omitempty"`
}

type OpAttendance struct {
	ID           uint       `json:"id"`
	Name         string     `json:"name"`
	Status       string     `json:"status"`
	Dates        string     `json:"dates"`
	Rows         []OpAttRow `json:"rows"`
	Roster       int        `json:"roster"`
	CheckedIn    int        `json:"checked_in"`
	StillIn      int        `json:"still_in"`
	NotCheckedIn []string   `json:"not_checked_in"`
	Lines        []string   `json:"lines"`
}

type attRow struct {
	UserID         uint
	CheckedInAt    time.Time
	CheckedOutAt   *time.Time
	HoursWorked    float64
	InOutsideVenue bool
}

// OperationAttendance is who is on an operation and who has checked in, read from the real check-in records.
func OperationAttendance(actor userModel.Users, opID uint) (OpAttendance, error) {
	if err := requireSecretary(actor); err != nil {
		return OpAttendance{}, err
	}
	return operationAttendance(dbh(), opID)
}

func operationAttendance(db *gorm.DB, opID uint) (OpAttendance, error) {
	var o opRow
	var status string
	db.Raw(`SELECT id, name, event_date, end_date, start_time, end_time, gideon_id FROM operations WHERE id = ?`, opID).Scan(&o)
	if o.ID == 0 {
		return OpAttendance{}, errors.New("that operation was not found")
	}
	db.Raw(`SELECT status FROM operations WHERE id = ?`, opID).Scan(&status)
	res := OpAttendance{ID: o.ID, Name: o.Name, Status: status, Rows: []OpAttRow{}, NotCheckedIn: []string{}}
	res.Dates = o.EventDate
	if o.EndDate != nil && *o.EndDate != "" && *o.EndDate != o.EventDate {
		res.Dates += " to " + *o.EndDate
	}
	type rosterRow struct {
		UserID uint
		Role   string
		IsLead bool
	}
	var roster []rosterRow
	db.Raw(`SELECT s.user_id AS user_id, s.role AS role, s.is_lead AS is_lead FROM special_role_assignments s
		JOIN users u ON u.id = s.user_id AND u.deleted_at IS NULL WHERE s.operation_id = ?`, opID).Scan(&roster)
	if o.GideonID != 0 {
		roster = append(roster, rosterRow{UserID: o.GideonID, Role: "gideon"})
	}
	var checks []attRow
	db.Raw(`SELECT user_id, checked_in_at, checked_out_at, hours_worked, in_outside_venue FROM attendances WHERE operation_id = ? ORDER BY checked_in_at`, opID).Scan(&checks)
	byUser := map[uint]attRow{}
	for _, c := range checks {
		if _, seen := byUser[c.UserID]; !seen {
			byUser[c.UserID] = c
		}
	}
	var ids []uint
	seen := map[uint]bool{}
	for _, r := range roster {
		if !seen[r.UserID] {
			seen[r.UserID] = true
			ids = append(ids, r.UserID)
		}
	}
	for uid := range byUser {
		if !seen[uid] {
			seen[uid] = true
			ids = append(ids, uid)
		}
	}
	names := nameMap(db, ids)
	done := map[uint]bool{}
	add := func(uid uint, role string, lead, onRoster bool) {
		if done[uid] {
			return
		}
		done[uid] = true
		row := OpAttRow{UserID: uid, Name: names[uid], Role: role, IsLead: lead, OnRoster: onRoster}
		if c, ok := byUser[uid]; ok {
			ci := c.CheckedInAt
			row.CheckedIn, row.CheckedOut, row.Hours, row.OutsideVenue = &ci, c.CheckedOutAt, c.HoursWorked, c.InOutsideVenue
			res.CheckedIn++
			if c.CheckedOutAt == nil {
				res.StillIn++
			}
		} else {
			res.NotCheckedIn = append(res.NotCheckedIn, names[uid])
		}
		if onRoster {
			res.Roster++
		}
		res.Rows = append(res.Rows, row)
	}
	for _, r := range roster {
		add(r.UserID, r.Role, r.IsLead, true)
	}
	for uid := range byUser {
		add(uid, "not on the roster", false, false)
	}
	sort.SliceStable(res.Rows, func(i, j int) bool {
		if (res.Rows[i].CheckedIn == nil) != (res.Rows[j].CheckedIn == nil) {
			return res.Rows[i].CheckedIn != nil
		}
		return res.Rows[i].Name < res.Rows[j].Name
	})
	res.Lines = append(res.Lines, fmt.Sprintf("%s (%s, %s): %d of %d on the roster have checked in; %d still on duty.", res.Name, res.Status, res.Dates, res.CheckedIn, res.Roster, res.StillIn))
	if len(res.NotCheckedIn) > 0 {
		res.Lines = append(res.Lines, "Not checked in: "+strings.Join(res.NotCheckedIn, ", ")+".")
	}
	return res, nil
}

// PreviewOperationAttendance is the read-only version for the Assistant's summary (the action re-checks the role).
func PreviewOperationAttendance(opID uint) (OpAttendance, error) {
	return operationAttendance(dbh(), opID)
}

type OpAttSummary struct {
	ID        uint   `json:"id"`
	Name      string `json:"name"`
	Status    string `json:"status"`
	Dates     string `json:"dates"`
	Roster    int    `json:"roster"`
	CheckedIn int    `json:"checked_in"`
	StillIn   int    `json:"still_in"`
}

// AllOperationsAttendance lists every operation with its counts. scope "running" (default) or "all".
func AllOperationsAttendance(actor userModel.Users, scope string) ([]OpAttSummary, error) {
	if err := requireSecretary(actor); err != nil {
		return nil, err
	}
	db := dbh()
	q := `SELECT id FROM operations WHERE status IN ('active','scheduled') ORDER BY event_date DESC, id DESC`
	if scope == "all" {
		q = `SELECT id FROM operations WHERE status <> 'archived' ORDER BY event_date DESC, id DESC LIMIT 100`
	}
	var ids []uint
	db.Raw(q).Scan(&ids)
	out := []OpAttSummary{}
	for _, id := range ids {
		a, err := operationAttendance(db, id)
		if err != nil {
			continue
		}
		out = append(out, OpAttSummary{ID: a.ID, Name: a.Name, Status: a.Status, Dates: a.Dates, Roster: a.Roster, CheckedIn: a.CheckedIn, StillIn: a.StillIn})
	}
	return out, nil
}

// ---------------------------------------------------------------- roll calls

type RollIn struct {
	Kind        string   `json:"kind"` // operation, meeting or other
	Title       string   `json:"title"`
	OperationID uint     `json:"operation_id"`
	MeetingID   uint     `json:"meeting_id"`
	Day         string   `json:"day"` // YYYY-MM-DD, default today
	Note        string   `json:"note"`
	PeopleIDs   []uint   `json:"people_ids"`
	Guests      []string `json:"guests"`
}

type EntryView struct {
	model.RollCallEntry
	Name  string `json:"name"`
	Label string `json:"label,omitempty"` // role or team
}

type RollCounts struct {
	Present  int `json:"present"`
	Late     int `json:"late"`
	Absent   int `json:"absent"`
	Excused  int `json:"excused"`
	Unmarked int `json:"unmarked"`
	Total    int `json:"total"`
}

// RemovedView is one person withdrawn from an open roll call (kept on record, never counted).
type RemovedView struct {
	EntryID       uint      `json:"entry_id"`
	UserID        uint      `json:"user_id"`
	Name          string    `json:"name"`
	WithdrawnBy   string    `json:"withdrawn_by"`
	WithdrawnByID uint      `json:"withdrawn_by_id"`
	Reason        string    `json:"reason"`
	RemovedAt     time.Time `json:"removed_at"`
	WasMarked     string    `json:"was_marked"` // the status they had when they were withdrawn
}

type RollCallView struct {
	model.RollCall
	TakenByName string        `json:"taken_by_name"`
	Entries     []EntryView   `json:"entries"`
	Removed     []RemovedView `json:"removed"`
	Counts      RollCounts    `json:"counts"`
}

func countOf(es []model.RollCallEntry) RollCounts {
	var c RollCounts
	for _, e := range es {
		c.Total++
		switch e.Status {
		case model.AttPresent:
			c.Present++
		case model.AttLate:
			c.Late++
		case model.AttAbsent:
			c.Absent++
		case model.AttExcused:
			c.Excused++
		default:
			c.Unmarked++
		}
	}
	return c
}

func rollView(db *gorm.DB, rc model.RollCall) RollCallView {
	v := RollCallView{RollCall: rc, TakenByName: personName(db, rc.TakenBy), Entries: []EntryView{}, Removed: []RemovedView{}}
	var es []model.RollCallEntry
	db.Scopes(model.NotRemoved).Where("roll_call_id = ?", rc.ID).Order("id").Find(&es)
	ids := []uint{}
	for _, e := range es {
		if e.UserID != 0 {
			ids = append(ids, e.UserID)
		}
	}
	names := nameMap(db, ids)
	labels := map[uint]string{}
	if rc.OperationID != 0 && len(ids) > 0 {
		var rr []struct {
			UserID uint
			Role   string
		}
		db.Raw(`SELECT user_id, role FROM special_role_assignments WHERE operation_id = ? AND user_id IN ?`, rc.OperationID, ids).Scan(&rr)
		for _, r := range rr {
			labels[r.UserID] = r.Role
		}
		var gid uint
		db.Raw(`SELECT gideon_id FROM operations WHERE id = ?`, rc.OperationID).Scan(&gid)
		if gid != 0 {
			labels[gid] = "gideon"
		}
	}
	for _, e := range es {
		n := e.GuestName
		if e.UserID != 0 {
			n = names[e.UserID]
		}
		v.Entries = append(v.Entries, EntryView{RollCallEntry: e, Name: n, Label: labels[e.UserID]})
	}
	sort.SliceStable(v.Entries, func(i, j int) bool { return strings.ToLower(v.Entries[i].Name) < strings.ToLower(v.Entries[j].Name) })
	v.Counts = countOf(es)
	// People withdrawn from the working list stay on record here (never counted above).
	var gone []model.RollCallEntry
	db.Where("roll_call_id = ? AND removed_at IS NOT NULL", rc.ID).Order("removed_at, id").Find(&gone)
	for _, e := range gone {
		n := e.GuestName
		if e.UserID != 0 {
			n = personName(db, e.UserID)
		}
		rv := RemovedView{EntryID: e.ID, UserID: e.UserID, Name: n, Reason: e.RemovedReason, WasMarked: e.Status}
		if e.RemovedAt != nil {
			rv.RemovedAt = *e.RemovedAt
		}
		if e.RemovedByID != nil {
			rv.WithdrawnByID, rv.WithdrawnBy = *e.RemovedByID, personName(db, *e.RemovedByID)
		}
		v.Removed = append(v.Removed, rv)
	}
	return v
}

// StartRollCall opens a roll call, pre-filled from what the system already knows.
func StartRollCall(actor userModel.Users, in RollIn) (RollCallView, error) {
	if err := requireSecretary(actor); err != nil {
		return RollCallView{}, err
	}
	db := dbh()
	kind := in.Kind
	if kind != model.RollOperation && kind != model.RollMeeting && kind != model.RollOther {
		return RollCallView{}, errors.New("the roll call is for an operation, a meeting or something else")
	}
	day := strings.TrimSpace(in.Day)
	if day == "" {
		day = today()
	} else if d, ok := ParseDue(day, time.Now()); ok {
		day = d
	} else {
		return RollCallView{}, fmt.Errorf("I could not read the date %q", in.Day)
	}
	rc := model.RollCall{Kind: kind, Title: trim(in.Title, 160), OperationID: in.OperationID, MeetingID: in.MeetingID, Day: day, Status: model.RollOpen, Note: trim(in.Note, 255), TakenBy: actor.ID}
	var prefill []model.RollCallEntry
	switch kind {
	case model.RollOperation:
		a, err := operationAttendance(db, in.OperationID)
		if err != nil {
			return RollCallView{}, err
		}
		if rc.Title == "" {
			rc.Title = a.Name + ": roll call"
		}
		for _, r := range a.Rows {
			e := model.RollCallEntry{UserID: r.UserID, Status: model.AttUnmarked, Source: "secretary"}
			if r.CheckedIn != nil {
				e.Status, e.Source, e.ArrivedAt = model.AttPresent, "checkin", r.CheckedIn
			}
			prefill = append(prefill, e)
		}
	case model.RollMeeting:
		if in.MeetingID != 0 {
			var m model.Meeting
			if err := db.First(&m, in.MeetingID).Error; err != nil {
				return RollCallView{}, errors.New("that meeting was not found")
			}
			if rc.Title == "" {
				rc.Title = m.Title
			}
			var ps []model.MeetingPerson
			db.Where("meeting_id = ?", m.ID).Find(&ps)
			for _, p := range ps {
				e := model.RollCallEntry{UserID: p.UserID, GuestName: p.GuestName, Status: model.AttUnmarked, Source: "secretary"}
				if p.Present {
					e.Status = model.AttPresent
				}
				if p.Reply == model.ReplyCannot && !p.Present {
					e.Note = "said they could not come"
				}
				prefill = append(prefill, e)
			}
			if day == today() {
				rc.Day = dayOf(m.StartsAt)
			}
		}
		if rc.Title == "" {
			return RollCallView{}, errors.New("give the meeting a name, or choose a planned meeting")
		}
	default:
		if rc.Title == "" {
			return RollCallView{}, errors.New("say what the roll call is for, for example Sunday service")
		}
	}
	// an open roll call for the same thing already exists: use it instead of making a second
	var existing model.RollCall
	q := db.Where("status = ? AND kind = ? AND day = ?", model.RollOpen, kind, rc.Day)
	switch kind {
	case model.RollOperation:
		q = q.Where("operation_id = ?", in.OperationID)
	case model.RollMeeting:
		if in.MeetingID != 0 {
			q = q.Where("meeting_id = ?", in.MeetingID)
		} else {
			q = q.Where("LOWER(title) = ?", strings.ToLower(rc.Title))
		}
	default:
		q = q.Where("LOWER(title) = ?", strings.ToLower(rc.Title))
	}
	if q.First(&existing).Error == nil {
		return rollView(db, existing), nil
	}
	err := db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&rc).Error; err != nil {
			return err
		}
		seen := map[uint]bool{}
		for _, e := range prefill {
			if e.UserID != 0 {
				if seen[e.UserID] {
					continue
				}
				seen[e.UserID] = true
			}
			e.RollCallID = rc.ID
			if err := tx.Create(&e).Error; err != nil {
				return err
			}
		}
		for _, id := range dedupe(in.PeopleIDs) {
			if seen[id] {
				continue
			}
			seen[id] = true
			if err := tx.Create(&model.RollCallEntry{RollCallID: rc.ID, UserID: id, Status: model.AttUnmarked, Source: "secretary"}).Error; err != nil {
				return err
			}
		}
		for _, g := range in.Guests {
			if g = trim(g, 120); g != "" {
				if err := tx.Create(&model.RollCallEntry{RollCallID: rc.ID, GuestName: g, Status: model.AttUnmarked, Source: "secretary"}).Error; err != nil {
					return err
				}
			}
		}
		return nil
	})
	if err != nil {
		return RollCallView{}, err
	}
	audit(actor, fmt.Sprintf("started the roll call %q for %s", rc.Title, rc.Day))
	return rollView(db, rc), nil
}

func openRoll(db *gorm.DB, id uint) (model.RollCall, error) {
	var rc model.RollCall
	if err := db.First(&rc, id).Error; err != nil {
		return rc, errors.New("that roll call was not found")
	}
	if rc.Status != model.RollOpen {
		return rc, errors.New("that roll call is closed: reopen it first to change it")
	}
	return rc, nil
}

func cleanAttStatus(s string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(s)) {
	case model.AttPresent, "here", "came", "attended":
		return model.AttPresent, true
	case model.AttLate:
		return model.AttLate, true
	case model.AttAbsent, "not here", "missing":
		return model.AttAbsent, true
	case model.AttExcused, "apology", "apologies", "permitted":
		return model.AttExcused, true
	case model.AttUnmarked, "":
		return model.AttUnmarked, true
	}
	return "", false
}

// MarkEntries sets the status of several people at once. A person not yet on the roll call is added.
func MarkEntries(actor userModel.Users, callID uint, userIDs []uint, status, note string) (RollCallView, error) {
	if err := requireSecretary(actor); err != nil {
		return RollCallView{}, err
	}
	db := dbh()
	rc, err := openRoll(db, callID)
	if err != nil {
		return RollCallView{}, err
	}
	st, ok := cleanAttStatus(status)
	if !ok {
		return RollCallView{}, errors.New("the status must be present, late, absent or excused")
	}
	now := time.Now()
	for _, uid := range dedupe(userIDs) {
		var n int64
		db.Model(&userModel.Users{}).Where("id = ?", uid).Count(&n)
		if n == 0 {
			continue
		}
		var e model.RollCallEntry
		upd := map[string]interface{}{"status": st, "marked_by": actor.ID, "source": "secretary"}
		if note != "" {
			upd["note"] = trim(note, 255)
		}
		if st == model.AttPresent || st == model.AttLate {
			upd["arrived_at"] = now
		}
		if db.Scopes(model.NotRemoved).Where("roll_call_id = ? AND user_id = ?", callID, uid).First(&e).Error == nil {
			// a check-in made on the phone keeps its own arrival time and source unless the Secretary overrides the status
			if e.Source == "checkin" {
				delete(upd, "source") // it stays on record as a phone check-in; marked_by shows who changed the status
				if st == model.AttPresent || st == model.AttLate {
					delete(upd, "arrived_at")
				}
			}
			db.Model(&model.RollCallEntry{}).Where("id = ?", e.ID).Updates(upd)
		} else {
			ne := model.RollCallEntry{RollCallID: callID, UserID: uid, Status: st, Source: "secretary", MarkedBy: actor.ID, Note: trim(note, 255)}
			if st == model.AttPresent || st == model.AttLate {
				ne.ArrivedAt = &now
			}
			db.Create(&ne)
		}
	}
	db.Model(&model.RollCall{}).Where("id = ?", rc.ID).Update("updated_at", now)
	return rollView(db, rc), nil
}

// MarkGuest sets the status of a guest on the roll call (added by name when new).
func MarkGuest(actor userModel.Users, callID uint, name, status string) (RollCallView, error) {
	if err := requireSecretary(actor); err != nil {
		return RollCallView{}, err
	}
	db := dbh()
	rc, err := openRoll(db, callID)
	if err != nil {
		return RollCallView{}, err
	}
	st, ok := cleanAttStatus(status)
	if !ok {
		return RollCallView{}, errors.New("the status must be present, late, absent or excused")
	}
	name = trim(name, 120)
	if name == "" {
		return RollCallView{}, errors.New("give the guest's name")
	}
	var e model.RollCallEntry
	if db.Scopes(model.NotRemoved).Where("roll_call_id = ? AND user_id = 0 AND LOWER(guest_name) = ?", callID, strings.ToLower(name)).First(&e).Error == nil {
		db.Model(&model.RollCallEntry{}).Where("id = ?", e.ID).Updates(map[string]interface{}{"status": st, "marked_by": actor.ID})
	} else {
		db.Create(&model.RollCallEntry{RollCallID: callID, GuestName: name, Status: st, Source: "secretary", MarkedBy: actor.ID})
	}
	return rollView(db, rc), nil
}

// MarkAll sets everyone still unmarked (or everyone) to one status: "mark everyone present, then fix the exceptions".
func MarkAll(actor userModel.Users, callID uint, status string, onlyUnmarked bool) (RollCallView, error) {
	if err := requireSecretary(actor); err != nil {
		return RollCallView{}, err
	}
	db := dbh()
	rc, err := openRoll(db, callID)
	if err != nil {
		return RollCallView{}, err
	}
	st, ok := cleanAttStatus(status)
	if !ok || st == model.AttUnmarked {
		return RollCallView{}, errors.New("the status must be present, late, absent or excused")
	}
	q := db.Model(&model.RollCallEntry{}).Scopes(model.NotRemoved).Where("roll_call_id = ?", callID)
	if onlyUnmarked {
		q = q.Where("status = ?", model.AttUnmarked)
	}
	q.Updates(map[string]interface{}{"status": st, "marked_by": actor.ID})
	return rollView(db, rc), nil
}

// RemoveEntry withdraws a person from an OPEN roll call, with a reason. Nothing is deleted: the entry is marked
// removed, stays in the record (the "removed" list of the roll call) and is ignored by every count and report.
func RemoveEntry(actor userModel.Users, callID, entryID uint, reason string) (RollCallView, error) {
	if err := requireSecretary(actor); err != nil {
		return RollCallView{}, err
	}
	reason = strings.TrimSpace(reason)
	if reason == "" {
		return RollCallView{}, errors.New("give the reason this person is taken off the roll call")
	}
	if len([]rune(reason)) > 200 {
		return RollCallView{}, errors.New("the reason is too long: keep it to 200 characters")
	}
	db := dbh()
	rc, err := openRoll(db, callID)
	if err != nil {
		return RollCallView{}, err
	}
	var e model.RollCallEntry
	if err := db.Scopes(model.NotRemoved).Where("id = ? AND roll_call_id = ?", entryID, callID).First(&e).Error; err != nil {
		return RollCallView{}, errors.New("that person is not on this roll call")
	}
	if e.Source == "checkin" {
		return RollCallView{}, errors.New("this person checked in on their phone: mark them absent instead of removing them")
	}
	now := time.Now()
	by := actor.ID
	if err := db.Model(&model.RollCallEntry{}).Where("id = ?", e.ID).Updates(map[string]interface{}{
		"removed_at": now, "removed_by_id": by, "removed_reason": reason}).Error; err != nil {
		return RollCallView{}, err
	}
	name := e.GuestName
	if e.UserID != 0 {
		name = personName(db, e.UserID)
	}
	audit(actor, fmt.Sprintf("withdrew %s from the roll call %q (not deleted): %s", name, rc.Title, reason))
	return rollView(db, rc), nil
}

// RemovePerson is RemoveEntry for a person's account id instead of the entry id.
func RemovePerson(actor userModel.Users, callID, userID uint, reason string) (RollCallView, error) {
	var e model.RollCallEntry
	if err := dbh().Scopes(model.NotRemoved).Where("roll_call_id = ? AND user_id = ? AND user_id <> 0", callID, userID).First(&e).Error; err != nil {
		if err2 := requireSecretary(actor); err2 != nil {
			return RollCallView{}, err2
		}
		return RollCallView{}, errors.New("that person is not on this roll call")
	}
	return RemoveEntry(actor, callID, e.ID, reason)
}

// CloseRollCall finishes it: anyone still unmarked is recorded as absent, and a meeting's own present list is
// brought in line with the roll call.
func CloseRollCall(actor userModel.Users, id uint) (RollCallView, error) {
	if err := requireSecretary(actor); err != nil {
		return RollCallView{}, err
	}
	db := dbh()
	rc, err := openRoll(db, id)
	if err != nil {
		return RollCallView{}, err
	}
	now := time.Now()
	db.Model(&model.RollCallEntry{}).Scopes(model.NotRemoved).Where("roll_call_id = ? AND status = ?", id, model.AttUnmarked).Update("status", model.AttAbsent)
	db.Model(&model.RollCall{}).Where("id = ?", id).Updates(map[string]interface{}{"status": model.RollClosed, "closed_at": now})
	if rc.MeetingID != 0 {
		var es []model.RollCallEntry
		db.Scopes(model.NotRemoved).Where("roll_call_id = ?", id).Find(&es)
		for _, e := range es {
			here := e.Status == model.AttPresent || e.Status == model.AttLate
			upd := map[string]interface{}{"present": here, "apology": e.Status == model.AttExcused}
			if e.UserID != 0 {
				db.Model(&model.MeetingPerson{}).Where("meeting_id = ? AND user_id = ?", rc.MeetingID, e.UserID).Updates(upd)
			} else {
				db.Model(&model.MeetingPerson{}).Where("meeting_id = ? AND user_id = 0 AND LOWER(guest_name) = ?", rc.MeetingID, strings.ToLower(e.GuestName)).Updates(upd)
			}
		}
		// anyone who came but was not invited joins the meeting's people as present
		for _, e := range es {
			if e.UserID == 0 || (e.Status != model.AttPresent && e.Status != model.AttLate) {
				continue
			}
			var n int64
			db.Model(&model.MeetingPerson{}).Where("meeting_id = ? AND user_id = ?", rc.MeetingID, e.UserID).Count(&n)
			if n == 0 {
				db.Create(&model.MeetingPerson{MeetingID: rc.MeetingID, UserID: e.UserID, Reply: model.ReplyComing, Present: true})
			}
		}
	}
	db.First(&rc, id)
	audit(actor, fmt.Sprintf("closed the roll call %q", rc.Title))
	return rollView(db, rc), nil
}

// ReopenRollCall lets a closed roll call be corrected; the reason is kept in the audit log.
func ReopenRollCall(actor userModel.Users, id uint, reason string) (RollCallView, error) {
	if err := requireSecretary(actor); err != nil {
		return RollCallView{}, err
	}
	reason = trim(reason, 255)
	if reason == "" {
		return RollCallView{}, errors.New("give the reason it is reopened")
	}
	db := dbh()
	var rc model.RollCall
	if err := db.First(&rc, id).Error; err != nil || rc.Status != model.RollClosed {
		return RollCallView{}, errors.New("that closed roll call was not found")
	}
	db.Model(&model.RollCall{}).Where("id = ?", id).Updates(map[string]interface{}{"status": model.RollOpen, "closed_at": nil})
	audit(actor, fmt.Sprintf("reopened the roll call %q: %s", rc.Title, reason))
	db.First(&rc, id)
	return rollView(db, rc), nil
}

func GetRollCall(actor userModel.Users, id uint) (RollCallView, error) {
	if err := requireSecretary(actor); err != nil {
		return RollCallView{}, err
	}
	db := dbh()
	var rc model.RollCall
	if err := db.First(&rc, id).Error; err != nil {
		return RollCallView{}, errors.New("that roll call was not found")
	}
	return rollView(db, rc), nil
}

type RollSummary struct {
	model.RollCall
	Counts RollCounts `json:"counts"`
}

// ListRollCalls: newest first. Filter by kind, operation, status.
func ListRollCalls(actor userModel.Users, kind string, opID uint, status string) ([]RollSummary, error) {
	if err := requireSecretary(actor); err != nil {
		return nil, err
	}
	db := dbh()
	q := db.Order("created_at DESC").Limit(150)
	if kind != "" {
		q = q.Where("kind = ?", kind)
	}
	if opID != 0 {
		q = q.Where("operation_id = ?", opID)
	}
	if status != "" {
		q = q.Where("status = ?", status)
	}
	var rcs []model.RollCall
	if err := q.Find(&rcs).Error; err != nil {
		return nil, err
	}
	out := make([]RollSummary, 0, len(rcs))
	for _, rc := range rcs {
		var es []model.RollCallEntry
		db.Scopes(model.NotRemoved).Where("roll_call_id = ?", rc.ID).Find(&es)
		out = append(out, RollSummary{RollCall: rc, Counts: countOf(es)})
	}
	return out, nil
}

// ---------------------------------------------------------------- one person's record

type PersonAttendance struct {
	Name         string        `json:"name"`
	RollCalls    RollCounts    `json:"roll_calls"`
	Meetings     RollCounts    `json:"meetings"`
	OperationsIn int           `json:"operation_check_ins"`
	Recent       []PersonEvent `json:"recent"`
}

type PersonEvent struct {
	Day    string `json:"day"`
	Kind   string `json:"kind"`
	Title  string `json:"title"`
	Status string `json:"status"`
}

// AttendanceOf is one person's attendance across roll calls (meetings and other gatherings) and their operation
// check-ins, for the last 180 days.
func AttendanceOf(actor userModel.Users, userID uint) (PersonAttendance, error) {
	if err := requireSecretary(actor); err != nil {
		return PersonAttendance{}, err
	}
	db := dbh()
	var u userModel.Users
	if err := db.Select("id, firstname, lastname").First(&u, userID).Error; err != nil {
		return PersonAttendance{}, errors.New("that person was not found")
	}
	out := PersonAttendance{Name: strings.TrimSpace(u.Firstname + " " + u.Lastname), Recent: []PersonEvent{}}
	since := time.Now().AddDate(0, 0, -180).In(WAT).Format("2006-01-02")
	var rows []struct {
		Day, Kind, Title, Status string
	}
	db.Raw(`SELECT c.day AS day, c.kind AS kind, c.title AS title, e.status AS status FROM sec_roll_call_entries e
		JOIN sec_roll_calls c ON c.id = e.roll_call_id WHERE e.user_id = ? AND e.removed_at IS NULL AND c.status = 'closed' AND c.day >= ? ORDER BY c.day DESC, c.id DESC`, userID, since).Scan(&rows)
	var all, meet []model.RollCallEntry
	for i, r := range rows {
		e := model.RollCallEntry{Status: r.Status}
		all = append(all, e)
		if r.Kind == model.RollMeeting {
			meet = append(meet, e)
		}
		if i < 10 {
			out.Recent = append(out.Recent, PersonEvent{Day: r.Day, Kind: r.Kind, Title: r.Title, Status: r.Status})
		}
	}
	out.RollCalls, out.Meetings = countOf(all), countOf(meet)
	var n int64
	db.Table("attendances").Where("user_id = ? AND operation_id <> 0", userID).Count(&n)
	out.OperationsIn = int(n)
	return out, nil
}
