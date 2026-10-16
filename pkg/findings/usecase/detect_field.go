package usecase

// Detectors about people in the field: old check-ins, incidents nobody picked up, refused check-ins, unanswered
// routine checks.

import (
	"fmt"
	"sort"
	"strings"
	"time"

	attModel "github.com/ksf-service/pkg/attendance/model"
	incModel "github.com/ksf-service/pkg/incident/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	"gorm.io/gorm"
)

const (
	KindOpenCheckinOld     = "open_checkin_old"
	KindIncidentUnassigned = "incident_unassigned"
	KindIncidentStale      = "incident_stale"
	KindCheckinRefusals    = "checkin_refusals"
	KindRoutineUnanswered  = "routine_unanswered"

	// refusalWindow is how far back refused check-ins are counted (fixed; the counts that matter can be changed).
	refusalWindow = 24 * time.Hour
)

// detectOpenCheckinOld: people still checked in (never checked out) on an operation that is over, or checked in
// for more than 24 hours. One finding per operation, with the number of people.
func detectOpenCheckinOld(db *gorm.DB, now time.Time, cfg Settings) ([]Detected, error) {
	checkinTooOld := cfg.Dur(KindOpenCheckinOld, "hours")
	var rows []attModel.Attendance
	if err := db.Where("checked_out_at IS NULL").Find(&rows).Error; err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return []Detected{}, nil
	}
	var ops []opModel.Operations
	if err := db.Select("id, name, status").Find(&ops).Error; err != nil {
		return nil, err
	}
	opByID := map[uint]opModel.Operations{}
	for _, o := range ops {
		opByID[o.ID] = o
	}
	type grp struct {
		n, overOp int
		oldest    time.Time
	}
	groups := map[uint]*grp{}
	for _, a := range rows {
		o, known := opByID[a.OperationId]
		over := known && (o.Status == opModel.OperationStatusCompleted || o.Status == opModel.OperationStatusArchived || o.Status == opModel.OperationStatusCancelled)
		old := now.Sub(a.CheckedInAt) > checkinTooOld
		if !over && !old {
			continue
		}
		g := groups[a.OperationId]
		if g == nil {
			g = &grp{oldest: a.CheckedInAt}
			groups[a.OperationId] = g
		}
		g.n++
		if over {
			g.overOp++
		}
		if a.CheckedInAt.Before(g.oldest) {
			g.oldest = a.CheckedInAt
		}
	}
	out := []Detected{}
	for opID, g := range groups {
		name := "No operation"
		if o, ok := opByID[opID]; ok {
			name = o.Name
		}
		why := fmt.Sprintf("%s still checked in on %s; the oldest has been checked in for %s.", plural(g.n, "person is", "people are"), name, human(now.Sub(g.oldest)))
		if g.overOp > 0 {
			why += fmt.Sprintf(" %d of them are on an operation that is already over.", g.overOp)
		}
		out = append(out, Detected{
			SubjectType: "operation", SubjectID: opID, SubjectLabel: name, Severity: "warning", OperationID: opID,
			Title:      fmt.Sprintf("%s: %s never checked out", name, plural(g.n, "person", "people")),
			Why:        why,
			Suggestion: "Ask them to check out, or check them out from the attendance list.",
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].SubjectID < out[j].SubjectID })
	return out, nil
}

// watchedSeverity: serious (critical, or the older "high") and moderate incidents that are not archived. Minor
// incidents are never watched.
func watchedSeverity(db *gorm.DB) *gorm.DB {
	return db.Where("LOWER(severity) IN ?", []string{"high", "critical", "moderate"}).Where("archived = ?", false)
}

func isModerate(i incModel.Incident) bool {
	return strings.EqualFold(strings.TrimSpace(i.Severity), "moderate")
}

func incidentLabel(i incModel.Incident) string {
	if i.IncidentCode != "" {
		return trim(i.IncidentCode+" "+i.Title, 200)
	}
	return trim(i.Title, 200)
}

func opIDOf(i incModel.Incident) uint {
	if i.OperationId != nil {
		return *i.OperationId
	}
	return 0
}

// detectIncidentUnassigned: a serious incident still Open with nobody assigned for over 15 minutes. A moderate
// incident is judged against the same limits multiplied by moderate_factor and is never raised above a warning.
func detectIncidentUnassigned(db *gorm.DB, now time.Time, cfg Settings) ([]Detected, error) {
	incidentUnassignedAt := cfg.Dur(KindIncidentUnassigned, "minutes_warning")
	incidentUnassignedCr := cfg.Dur(KindIncidentUnassigned, "minutes_critical")
	factor := cfg.Num(KindIncidentUnassigned, "moderate_factor")
	var rows []incModel.Incident
	if err := watchedSeverity(db).Where("status = ? AND assigned_to = 0", "Open").Find(&rows).Error; err != nil {
		return nil, err
	}
	out := []Detected{}
	for _, i := range rows {
		age := now.Sub(i.CreatedAt)
		warnAt, critAt, mod := incidentUnassignedAt, incidentUnassignedCr, isModerate(i)
		if mod {
			warnAt, critAt = time.Duration(float64(warnAt)*factor), time.Duration(float64(critAt)*factor)
		}
		if age <= warnAt {
			continue
		}
		sev := "warning"
		if age > critAt && !mod {
			sev = "critical"
		}
		out = append(out, Detected{
			SubjectType: "incident", SubjectID: uint(i.ID), SubjectLabel: incidentLabel(i), Severity: sev, OperationID: opIDOf(i),
			Title:      fmt.Sprintf("Incident %s has nobody assigned", i.IncidentCode),
			Why:        fmt.Sprintf("%s incident \"%s\" was reported %s ago and is still Open with nobody assigned.", i.Severity, trim(i.Title, 80), human(age)),
			Suggestion: "Assign a responder to the incident.",
		})
	}
	return out, nil
}

// detectIncidentStale: a serious incident In Progress with no update for over 6 hours (a moderate one: that many
// hours times moderate_factor).
func detectIncidentStale(db *gorm.DB, now time.Time, cfg Settings) ([]Detected, error) {
	incidentStaleAfter := cfg.Dur(KindIncidentStale, "hours")
	factor := cfg.Num(KindIncidentStale, "moderate_factor")
	var rows []incModel.Incident
	if err := watchedSeverity(db).Where("status = ?", "In Progress").Find(&rows).Error; err != nil {
		return nil, err
	}
	out := []Detected{}
	for _, i := range rows {
		quiet := now.Sub(i.UpdatedAt)
		limit := incidentStaleAfter
		if isModerate(i) {
			limit = time.Duration(float64(limit) * factor)
		}
		if quiet <= limit {
			continue
		}
		out = append(out, Detected{
			SubjectType: "incident", SubjectID: uint(i.ID), SubjectLabel: incidentLabel(i), Severity: "warning", OperationID: opIDOf(i),
			Title:      fmt.Sprintf("Incident %s has had no update", i.IncidentCode),
			Why:        fmt.Sprintf("%s incident \"%s\" is In Progress but nothing has been updated for %s.", i.Severity, trim(i.Title, 80), human(quiet)),
			Suggestion: "Ask the responder for an update, or resolve the incident if it is finished.",
		})
	}
	return out, nil
}

// detectCheckinRefusals: the same person refused 3 or more times in 24 hours for being outside the venue, for a
// GPS signal too weak to trust, for a fake location, or for trying a different phone than the one registered
// (6 or more is critical). Rows left by the retired fingerprint rule (not_verified) and the "operation has no
// venue" refusals (that is the operation's problem, not the person's) are not counted.
func detectCheckinRefusals(db *gorm.DB, now time.Time, cfg Settings) ([]Detected, error) {
	refusalWarn := cfg.Int(KindCheckinRefusals, "warn_count")
	refusalCritical := cfg.Int(KindCheckinRefusals, "critical_count")
	var rows []attModel.CheckAttempt
	if err := db.Where("reason IN ? AND created_at >= ?", []string{attModel.ReasonOutside, attModel.ReasonWeakSignal, attModel.ReasonMockLocation, attModel.ReasonWrongPhone}, now.Add(-refusalWindow).UTC()).
		Find(&rows).Error; err != nil {
		return nil, err
	}
	type grp struct {
		outside, weak, mock, phone int
		last                       time.Time
		op                         uint
	}
	by := map[uint]*grp{}
	for _, a := range rows {
		if now.Sub(a.CreatedAt) > refusalWindow {
			continue
		}
		g := by[a.UserId]
		if g == nil {
			g = &grp{}
			by[a.UserId] = g
		}
		switch a.Reason {
		case attModel.ReasonOutside:
			g.outside++
		case attModel.ReasonWeakSignal:
			g.weak++
		case attModel.ReasonWrongPhone:
			g.phone++
		default:
			g.mock++
		}
		if a.CreatedAt.After(g.last) {
			g.last, g.op = a.CreatedAt, a.OperationId
		}
	}
	out := []Detected{}
	for uid, g := range by {
		n := g.outside + g.weak + g.mock + g.phone
		if n < refusalWarn {
			continue
		}
		sev := "warning"
		if n >= refusalCritical {
			sev = "critical"
		}
		name := personLabel(db, uid)
		parts := []string{}
		if g.outside > 0 {
			parts = append(parts, fmt.Sprintf("%d outside the venue", g.outside))
		}
		if g.weak > 0 {
			parts = append(parts, fmt.Sprintf("%d with a weak GPS signal", g.weak))
		}
		if g.mock > 0 {
			parts = append(parts, fmt.Sprintf("%d with a fake location", g.mock))
		}
		if g.phone > 0 {
			parts = append(parts, fmt.Sprintf("%d tried a different phone", g.phone))
		}
		out = append(out, Detected{
			SubjectType: "user", SubjectID: uid, SubjectLabel: name, Severity: sev, OperationID: g.op,
			Title:      fmt.Sprintf("%s was refused %d times at check-in", name, n),
			Why:        fmt.Sprintf("%s had %d refused check-in attempts in the last 24 hours: %s.", name, n, strings.Join(parts, ", ")),
			Suggestion: "Speak to them, and look at their refused attempts before deciding whether this is a problem.",
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].SubjectID < out[j].SubjectID })
	return out, nil
}

// detectRoutineUnanswered: a routine-check request on a running operation that some people still have not answered
// after 6 hours. One finding per request, with the count.
func detectRoutineUnanswered(db *gorm.DB, now time.Time, cfg Settings) ([]Detected, error) {
	routineUnansweredAt := cfg.Dur(KindRoutineUnanswered, "hours")
	var ops []opModel.Operations
	if err := db.Select("id, name").Where("status = ?", opModel.OperationStatusActive).Find(&ops).Error; err != nil {
		return nil, err
	}
	if len(ops) == 0 {
		return []Detected{}, nil
	}
	names := map[uint]string{}
	ids := []uint{}
	for _, o := range ops {
		names[o.ID] = o.Name
		ids = append(ids, o.ID)
	}
	var reqs []rcModel.Request
	if err := db.Where("operation_id IN ?", ids).Find(&reqs).Error; err != nil {
		return nil, err
	}
	old := []rcModel.Request{}
	reqIDs := []uint{}
	for _, r := range reqs {
		if now.Sub(r.CreatedAt) > routineUnansweredAt {
			old = append(old, r)
			reqIDs = append(reqIDs, r.ID)
		}
	}
	if len(old) == 0 {
		return []Detected{}, nil
	}
	var counts []struct {
		RequestID uint
		N         int
	}
	if err := db.Model(&rcModel.RequestTarget{}).Select("request_id, COUNT(*) AS n").
		Where("request_id IN ? AND answered_at IS NULL", reqIDs).Group("request_id").Scan(&counts).Error; err != nil {
		return nil, err
	}
	waiting := map[uint]int{}
	for _, c := range counts {
		waiting[c.RequestID] = c.N
	}
	out := []Detected{}
	for _, r := range old {
		n := waiting[r.ID]
		if n == 0 {
			continue
		}
		opName := names[r.OperationId]
		out = append(out, Detected{
			SubjectType: "routine_request", SubjectID: r.ID, SubjectLabel: trim(opName+": routine check request", 200), Severity: "warning", OperationID: r.OperationId,
			Title:      fmt.Sprintf("%s: %s not answered a routine check", opName, plural(n, "person has", "people have")),
			Why:        fmt.Sprintf("A routine check was asked for on %s %s ago and %s still not sent one.", opName, human(now.Sub(r.CreatedAt)), plural(n, "person has", "people have")),
			Suggestion: "Ask the team lead or Gideon to chase them.",
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].SubjectID < out[j].SubjectID })
	return out, nil
}
