package usecase

import (
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/pkg/opsrecord/repository"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
)

// ---------------------------------------------------------------- incidents

func mediaCount(s string) int {
	n := 0
	for _, p := range strings.Split(s, ",") {
		if strings.TrimSpace(p) != "" {
			n++
		}
	}
	return n
}

func (b *builder) incidentRows() ([]Row, error) {
	list, err := repository.Incidents(b.op.ID)
	if err != nil {
		return nil, err
	}
	rows := make([]Row, 0, len(list))
	for _, in := range list {
		title := strings.TrimSpace(in.Title)
		if title == "" {
			title = strings.TrimSpace(in.Type)
		}
		if title == "" {
			title = "Incident"
		}
		where := ""
		if in.IncidentLocation != nil {
			where = strings.TrimSpace(strings.Join(nonEmpty(in.IncidentLocation.Address, in.IncidentLocation.Region), ", "))
		}
		people := []uint{in.CreatorId}
		if in.AssignedTo != 0 {
			people = append(people, in.AssignedTo)
		}
		rows = append(rows, Row{
			Cat: "incidents", Kind: "reported", ID: fmt.Sprintf("incidents:%d", in.ID), At: in.CreatedAt,
			People: people, Title: title, Detail: strings.TrimSpace(in.Description),
			Severity: strings.ToLower(in.Severity), Status: in.Status,
			RefType: "incident", RefID: uint(in.ID),
			Extra: map[string]interface{}{
				"code": in.IncidentCode, "type": in.Type, "severity": nilIfEmpty(strings.ToLower(in.Severity)), "status": in.Status,
				"location_text": where, "reporter": uid(in.CreatorId), "assigned_to": uid(in.AssignedTo),
				"resolved_at": rfcPtr(in.TimeResolved), "media_count": mediaCount(in.MediaURLs),
			},
		})
	}
	return rows, nil
}

func nonEmpty(parts ...string) []string {
	var out []string
	for _, p := range parts {
		if strings.TrimSpace(p) != "" {
			out = append(out, strings.TrimSpace(p))
		}
	}
	return out
}

// ---------------------------------------------------------------- routine checks and requests

func scopeWords(scope string) string {
	switch scope {
	case rcModel.ScopePerson:
		return "one person"
	case rcModel.ScopeTeam:
		return "a team"
	case rcModel.ScopeEveryone:
		return "everyone"
	}
	return scope
}

func (b *builder) routineRows() ([]Row, error) {
	checks, err := repository.RoutineChecks(b.op.ID)
	if err != nil {
		return nil, err
	}
	reqs, err := repository.RoutineRequests(b.op.ID)
	if err != nil {
		return nil, err
	}
	reqIDs := make([]uint, 0, len(reqs))
	reqByID := map[uint]rcModel.Request{}
	for _, r := range reqs {
		reqIDs = append(reqIDs, r.ID)
		reqByID[r.ID] = r
	}
	targets, err := repository.RoutineTargets(reqIDs)
	if err != nil {
		return nil, err
	}
	byReq := map[uint][]rcModel.RequestTarget{}
	checkReq := map[uint]uint{} // check id -> the request it answered
	for _, t := range targets {
		byReq[t.RequestId] = append(byReq[t.RequestId], t)
		if t.CheckId != nil {
			checkReq[*t.CheckId] = t.RequestId
		}
	}

	rows := make([]Row, 0, len(checks)+len(reqs))
	for _, c := range checks {
		title := "Routine check: everything is fine"
		if c.Status == rcModel.StatusIssue {
			title = "Routine check: a problem was reported"
		}
		extra := map[string]interface{}{
			"kind": "check", "check_status": c.Status, "note": c.Notes, "asked_by": "", "asked_scope": "",
			"answered_at": nil, "request_id": nil,
		}
		people := []uint{c.UserId}
		if rid, ok := checkReq[c.ID]; ok {
			rq := reqByID[rid]
			extra["asked_by"] = uid(rq.RequesterId)
			extra["asked_scope"] = scopeWords(rq.Scope)
			extra["answered_at"] = rfc(c.CreatedAt)
			extra["request_id"] = rid
			people = append(people, rq.RequesterId)
		}
		rows = append(rows, Row{Cat: "routine_checks", Kind: "check", ID: fmt.Sprintf("routine_checks:check:%d", c.ID), At: c.CreatedAt,
			People: people, Title: title, Detail: c.Notes, Status: c.Status, RefType: "routine_check", RefID: c.ID, Extra: extra})
	}
	for _, r := range reqs {
		ts := byReq[r.ID]
		answered := 0
		var last *time.Time
		people := []uint{r.RequesterId}
		for _, t := range ts {
			people = append(people, t.UserId)
			if t.AnsweredAt != nil {
				answered++
				if last == nil || t.AnsweredAt.After(*last) {
					at := *t.AnsweredAt
					last = &at
				}
			}
		}
		status := "waiting"
		switch {
		case len(ts) > 0 && answered == len(ts):
			status = "answered"
		case answered > 0:
			status = "partly answered"
		}
		detail := strings.TrimSpace(r.Message)
		count := fmt.Sprintf("%d of %d answered", answered, len(ts))
		if detail != "" {
			detail += " - " + count
		} else {
			detail = count
		}
		rows = append(rows, Row{Cat: "routine_checks", Kind: "request", ID: fmt.Sprintf("routine_checks:request:%d", r.ID), At: r.CreatedAt,
			People: people, Title: "A routine check was asked for (" + scopeWords(r.Scope) + ")", Detail: detail, Status: status,
			RefType: "routine_request", RefID: r.ID,
			Extra: map[string]interface{}{
				"kind": "request", "check_status": nil, "note": r.Message, "asked_by": uid(r.RequesterId),
				"asked_scope": scopeWords(r.Scope), "answered_at": rfcPtr(last), "request_id": r.ID,
			}})
	}
	return rows, nil
}

// ---------------------------------------------------------------- attendance

// unlockWords is the "method" column. Since 2026-10-15 a check-in is location-only, so a blank method (every new
// check-in) reads "location"; older rows keep the fingerprint / PIN / no-lock word they were made with.
func unlockWords(m string) string {
	switch m {
	case "":
		return "location"
	case "biometric":
		return "fingerprint"
	case "pin":
		return "PIN"
	case "none":
		return "no phone lock"
	}
	return "not recorded"
}

func (b *builder) attendanceRows() ([]Row, error) {
	list, err := repository.Attendance(b.op.ID)
	if err != nil {
		return nil, err
	}
	rows := make([]Row, 0, len(list)*2)
	for _, a := range list {
		// check-in
		var within interface{}
		if a.InDistanceM != nil {
			within = !a.InOutsideVenue
		}
		var late interface{}
		if start := parseWAT(a.Day, b.op.StartTime, false); b.op.StartTime != "" && !start.IsZero() {
			if mins := int(a.CheckedInAt.Sub(start).Minutes()); mins > 15 { // the same 15 minutes of grace as the analytics page
				late = mins
			}
		}
		detail := venueWords(a.InDistanceM, a.InOutsideVenue, "checked in")
		if a.InAddress != "" {
			detail = joinSentences(detail, "Address: "+a.InAddress+".")
		}
		if a.MockLocation {
			detail = joinSentences(detail, "The phone reported a fake location.")
		}
		if late != nil {
			detail = joinSentences(detail, fmt.Sprintf("%d minutes after the start time.", late))
		}
		rows = append(rows, Row{Cat: "attendance", Kind: "check_in", ID: fmt.Sprintf("attendance:%d:in", a.ID), At: a.CheckedInAt,
			People: []uint{a.UserId}, Title: "Checked in", Detail: detail, RefType: "attendance", RefID: a.ID,
			Extra: map[string]interface{}{"event": "check_in", "method": unlockWords(a.UnlockMethod), "within_venue": within, "late_minutes": late}})
		if a.CheckedOutAt != nil {
			var wOut interface{}
			if a.OutDistanceM != nil {
				wOut = !a.OutOutsideVenue
			}
			d := venueWords(a.OutDistanceM, a.OutOutsideVenue, "checked out")
			if a.OutAddress != "" {
				d = joinSentences(d, "Address: "+a.OutAddress+".")
			}
			if a.HoursWorked > 0 {
				d = joinSentences(d, fmt.Sprintf("Worked %.1f hours.", a.HoursWorked))
			}
			rows = append(rows, Row{Cat: "attendance", Kind: "check_out", ID: fmt.Sprintf("attendance:%d:out", a.ID), At: *a.CheckedOutAt,
				People: []uint{a.UserId}, Title: "Checked out", Detail: d, RefType: "attendance", RefID: a.ID,
				Extra: map[string]interface{}{"event": "check_out", "method": unlockWords(a.UnlockMethod), "within_venue": wOut, "late_minutes": nil}})
		}
	}
	return rows, nil
}

func venueWords(dist *float64, outside bool, verb string) string {
	if dist == nil {
		return ""
	}
	if !outside {
		return "Inside the venue when " + verb + "."
	}
	return fmt.Sprintf("Outside the venue when %s (about %.0f metres away).", verb, *dist)
}

func joinSentences(a, b string) string {
	if a == "" {
		return b
	}
	return a + " " + b
}

// ---------------------------------------------------------------- GPS (trails)

// onDutySpan is the time one person was checked in on the operation.
type onDutySpan struct{ from, to time.Time }

// maxOpenCheckIn is how long a check-in with no check-out counts as "on duty" at most.
const maxOpenCheckIn = 14 * time.Hour

// spansByPerson works out when each person was on duty on this operation: from each check-in to its check-out; for a
// check-in that was never closed, to the end of the operation (never more than 14 hours, never after now).
func (b *builder) spansByPerson() (map[uint][]onDutySpan, error) {
	list, err := repository.Attendance(b.op.ID)
	if err != nil {
		return nil, err
	}
	out := map[uint][]onDutySpan{}
	for _, a := range list {
		end := a.CheckedInAt.Add(maxOpenCheckIn)
		if a.CheckedOutAt != nil {
			end = *a.CheckedOutAt
		} else if b.winEnd.After(a.CheckedInAt) && b.winEnd.Before(end) {
			end = b.winEnd
		}
		if end.After(b.now) {
			end = b.now
		}
		if end.Before(a.CheckedInAt) {
			end = a.CheckedInAt
		}
		out[a.UserId] = append(out[a.UserId], onDutySpan{from: a.CheckedInAt, to: end})
	}
	return out, nil
}

type rawPoint struct {
	lat, lng float64
	at       time.Time
}

// trails returns each person's remembered positions that fall inside their on-duty time on this operation, oldest
// first. from/to (when not zero) narrow it further. The map key is the person.
func (b *builder) trails(personID uint, from, to time.Time) (map[uint][]rawPoint, error) {
	spans, err := b.spansByPerson()
	if err != nil {
		return nil, err
	}
	var ids []uint
	minT, maxT := time.Time{}, time.Time{}
	for id, ss := range spans {
		if personID != 0 && id != personID {
			continue
		}
		ids = append(ids, id)
		for _, s := range ss {
			if minT.IsZero() || s.from.Before(minT) {
				minT = s.from
			}
			if s.to.After(maxT) {
				maxT = s.to
			}
		}
	}
	out := map[uint][]rawPoint{}
	if len(ids) == 0 {
		return out, nil
	}
	sort.Slice(ids, func(i, j int) bool { return ids[i] < ids[j] })
	// Location history is only kept for model.GPSRetentionDays days: older trails are simply gone.
	pts, err := repository.LocationPoints(ids, minT, maxT)
	if err != nil {
		return nil, err
	}
	for _, p := range pts {
		if !from.IsZero() && p.CreatedAt.Before(from) {
			continue
		}
		if !to.IsZero() && !p.CreatedAt.Before(to) {
			continue
		}
		in := false
		for _, s := range spans[p.UserId] {
			if !p.CreatedAt.Before(s.from) && !p.CreatedAt.After(s.to) {
				in = true
				break
			}
		}
		if in {
			out[p.UserId] = append(out[p.UserId], rawPoint{lat: p.Latitude, lng: p.Longitude, at: p.CreatedAt})
		}
	}
	return out, nil
}
