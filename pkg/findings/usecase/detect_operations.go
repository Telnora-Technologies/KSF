package usecase

// Detectors about operations: nobody in command, nobody rostered, stuck in the wrong status.

import (
	"fmt"
	"sort"
	"time"

	opModel "github.com/ksf-service/pkg/operations/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	"gorm.io/gorm"
)

const (
	KindOpNoGideon   = "op_no_gideon"
	KindOpThinRoster = "op_thin_roster"
	KindOpStuck      = "op_stuck"
	// KindOpNoVenue: a running or scheduled operation with no venue pin. Members cannot check in to it
	// ("This operation has no venue set") until the Admin sets the venue.
	KindOpNoVenue = "operation_no_venue"
)

// opStart is the moment a scheduled operation starts: its date and start time in Nigerian time.
func opStart(op opModel.Operations) (time.Time, bool) {
	clock := op.StartTime
	if clock == "" {
		clock = "00:00"
	}
	t, err := time.ParseInLocation("2006-01-02 15:04", op.EventDate+" "+clock, WAT)
	return t, err == nil
}

// opEnd is when an operation is over, by the same rule the completion job uses: its real end time (UTC), or, with
// none recorded, the end of the one grace day after its event date (00:00 UTC two days after it).
func opEnd(op opModel.Operations) (time.Time, bool) {
	if op.EndTime != "" {
		endDate := op.EventDate
		if op.EndDate != nil && *op.EndDate != "" {
			endDate = *op.EndDate
		}
		if t, err := time.Parse("2006-01-02 15:04", endDate+" "+op.EndTime); err == nil {
			return t, true
		}
		return time.Time{}, false
	}
	d, err := time.Parse("2006-01-02", op.EventDate)
	if err != nil {
		return time.Time{}, false
	}
	return d.AddDate(0, 0, 2), true
}

// watchedOp is a running operation, or a scheduled one starting within a day.
type watchedOp struct {
	Op      opModel.Operations
	Start   time.Time
	Running bool
}

func (w watchedOp) when(now time.Time) string {
	if w.Running {
		return "is running now"
	}
	if w.Start.After(now) {
		return "starts in " + human(w.Start.Sub(now))
	}
	return "should have started " + human(now.Sub(w.Start)) + " ago"
}

// watchedOps: running operations, and scheduled ones that start within comingUp (24 h unless the Admin changed it).
func watchedOps(db *gorm.DB, now time.Time, comingUp time.Duration) ([]watchedOp, error) {
	var ops []opModel.Operations
	if err := db.Where("status IN ?", []string{opModel.OperationStatusScheduled, opModel.OperationStatusActive}).Find(&ops).Error; err != nil {
		return nil, err
	}
	out := []watchedOp{}
	for _, op := range ops {
		start, _ := opStart(op)
		if op.Status == opModel.OperationStatusActive {
			out = append(out, watchedOp{Op: op, Start: start, Running: true})
			continue
		}
		if ok := !start.IsZero(); ok && start.Sub(now) <= comingUp {
			out = append(out, watchedOp{Op: op, Start: start})
		}
	}
	return out, nil
}

// detectOpNoGideon: an operation running or starting within 24 hours with nobody in command.
func detectOpNoGideon(db *gorm.DB, now time.Time, cfg Settings) ([]Detected, error) {
	ws, err := watchedOps(db, now, cfg.Dur(KindOpNoGideon, "hours_ahead"))
	if err != nil {
		return nil, err
	}
	out := []Detected{}
	for _, w := range ws {
		if w.Op.GideonId != 0 {
			continue
		}
		sev := "warning"
		if w.Running {
			sev = "critical"
		}
		out = append(out, Detected{
			SubjectType: "operation", SubjectID: w.Op.ID, SubjectLabel: w.Op.Name, Severity: sev, OperationID: w.Op.ID,
			Title:      fmt.Sprintf("%s has no Gideon", w.Op.Name),
			Why:        fmt.Sprintf("%s %s and nobody is in command of it (no Gideon assigned).", w.Op.Name, w.when(now)),
			Suggestion: "Assign a Gideon to this operation.",
		})
	}
	return out, nil
}

// detectOpThinRoster: an operation running or starting within 24 hours with nobody on its roster.
func detectOpThinRoster(db *gorm.DB, now time.Time, cfg Settings) ([]Detected, error) {
	ws, err := watchedOps(db, now, cfg.Dur(KindOpThinRoster, "hours_ahead"))
	if err != nil || len(ws) == 0 {
		return []Detected{}, err
	}
	ids := make([]uint, 0, len(ws))
	for _, w := range ws {
		ids = append(ids, w.Op.ID)
	}
	var rows []struct {
		OperationID uint
		N           int
	}
	if err := db.Model(&srModel.SpecialRoleAssignment{}).Select("operation_id, COUNT(*) AS n").
		Where("operation_id IN ?", ids).Group("operation_id").Scan(&rows).Error; err != nil {
		return nil, err
	}
	have := map[uint]int{}
	for _, r := range rows {
		have[r.OperationID] = r.N
	}
	out := []Detected{}
	for _, w := range ws {
		if have[w.Op.ID] > 0 {
			continue
		}
		out = append(out, Detected{
			SubjectType: "operation", SubjectID: w.Op.ID, SubjectLabel: w.Op.Name, Severity: "critical", OperationID: w.Op.ID,
			Title:      fmt.Sprintf("%s has nobody on its roster", w.Op.Name),
			Why:        fmt.Sprintf("%s %s and 0 people are rostered for it.", w.Op.Name, w.when(now)),
			Suggestion: "Add the team (Access Control, Surveillance, Crowd Control, Quick Response and so on) to the roster.",
		})
	}
	return out, nil
}

// detectOpNoVenue: any running or scheduled operation without a venue pin. The finding clears by itself as soon as a
// pin is set (or the operation is over or cancelled).
func detectOpNoVenue(db *gorm.DB, now time.Time, cfg Settings) ([]Detected, error) {
	var ops []opModel.Operations
	if err := db.Where("status IN ? AND (venue_latitude IS NULL OR venue_longitude IS NULL)",
		[]string{opModel.OperationStatusScheduled, opModel.OperationStatusActive}).Find(&ops).Error; err != nil {
		return nil, err
	}
	out := []Detected{}
	for _, op := range ops {
		running := op.Status == opModel.OperationStatusActive
		sev, why := "warning", fmt.Sprintf("%s has no venue set, so the team will not be able to check in when it starts.", op.Name)
		if running {
			sev, why = "critical", fmt.Sprintf("%s is running but has no venue set, so nobody on it can check in or out.", op.Name)
		}
		out = append(out, Detected{
			SubjectType: "operation", SubjectID: op.ID, SubjectLabel: op.Name, Severity: sev, OperationID: op.ID,
			Title:      fmt.Sprintf("%s has no venue set", op.Name),
			Why:        why,
			Suggestion: "Open the operation and place the venue on the map. This warning goes away by itself once the venue is set.",
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].SubjectID < out[j].SubjectID })
	return out, nil
}

// detectOpStuck: an operation still `active` 12 hours after it should have ended, or still `scheduled` 30 minutes
// after it should have started (the jobs that move them along may not be running).
func detectOpStuck(db *gorm.DB, now time.Time, cfg Settings) ([]Detected, error) {
	stuckAfterEnd := cfg.Dur(KindOpStuck, "hours_after_end")
	stuckAfterBegin := cfg.Dur(KindOpStuck, "minutes_late_start")
	var ops []opModel.Operations
	if err := db.Where("status IN ?", []string{opModel.OperationStatusScheduled, opModel.OperationStatusActive}).Find(&ops).Error; err != nil {
		return nil, err
	}
	out := []Detected{}
	for _, op := range ops {
		switch op.Status {
		case opModel.OperationStatusActive:
			end, ok := opEnd(op)
			if !ok || now.Sub(end) <= stuckAfterEnd {
				continue
			}
			out = append(out, Detected{
				SubjectType: "operation", SubjectID: op.ID, SubjectLabel: op.Name, Severity: "warning", OperationID: op.ID,
				Title:      fmt.Sprintf("%s is still running long after its end", op.Name),
				Why:        fmt.Sprintf("%s should have ended %s ago but is still marked active.", op.Name, human(now.Sub(end))),
				Suggestion: "Check the end date and time, then complete or archive the operation if it is really over.",
			})
		case opModel.OperationStatusScheduled:
			start, ok := opStart(op)
			if !ok || now.Sub(start) <= stuckAfterBegin {
				continue
			}
			out = append(out, Detected{
				SubjectType: "operation", SubjectID: op.ID, SubjectLabel: op.Name, Severity: "warning", OperationID: op.ID,
				Title:      fmt.Sprintf("%s did not start on time", op.Name),
				Why:        fmt.Sprintf("%s should have started %s ago but is still only scheduled.", op.Name, human(now.Sub(start))),
				Suggestion: "Check the start date and time, or start the operation by hand.",
			})
		}
	}
	return out, nil
}
