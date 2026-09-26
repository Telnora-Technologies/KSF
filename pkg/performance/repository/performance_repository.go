package repository

import (
	"fmt"
	"time"

	"github.com/ksf-service/config/database"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	performanceModel "github.com/ksf-service/pkg/performance/model"
	shiftsModel "github.com/ksf-service/pkg/shifts/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// GetUnitMemberPerformance retrieves performance metrics for a specific unit member
func GetUnitMemberPerformance(userID uint, startDate, endDate time.Time) (*performanceModel.PerformanceMetrics, error) {
	user, err := userrepo.GetUserById(userID)
	if err != nil {
		return nil, fmt.Errorf("user not found: %w", err)
	}

	metrics := &performanceModel.PerformanceMetrics{
		UserID:     userID,
		User:       &user,
		ReportedAt: time.Now(),
		Status:     "active",
	}

	// Get incidents reported by user
	incidentsReported, err := getIncidentsReportedByUser(userID, startDate, endDate)
	if err != nil {
		return nil, err
	}
	metrics.IncidentsReported = len(incidentsReported)

	// Count resolved incidents
	resolvedCount := 0
	openCount := 0
	for _, incident := range incidentsReported {
		if incident.Status == "Resolved" || incident.Status == "Closed" {
			resolvedCount++
		} else if incident.Status == "Open" || incident.Status == "In Progress" {
			openCount++
		}
	}
	metrics.IncidentsResolved = resolvedCount
	metrics.IncidentsOpen = openCount

	// Get shifts assigned to user
	shifts, err := getShiftsByUser(userID, startDate, endDate)
	if err != nil {
		return nil, err
	}
	// Only count shifts that are actually due — getShiftsByUser applies no
	// date filter at all when the caller passes zero dates (which the
	// Analytics/Compliance screens do), so without this a shift scheduled
	// for next week would already show CheckInTime == nil and get counted
	// as "missed" before it was ever due. "Due" uses the same
	// shiftsModel.CheckInGraceWindow the Rule Engine's evaluateMissedCheckIn
	// waits out before flagging a no-show, so the two don't disagree about
	// whether a shift is missed yet in the few minutes right after it starts.
	// Cancelled shifts are dropped too, for the same reason evaluateMissedCheckIn
	// excludes them: a shift called off before it happened doesn't count
	// against the person.
	now := time.Now()
	dueShifts := make([]shiftsModel.Shift, 0, len(shifts))
	shiftsWorked := 0
	for _, s := range shifts {
		if s.StartTime.Add(shiftsModel.CheckInGraceWindow).After(now) || s.Status == shiftsModel.ShiftStatusCancelled {
			continue
		}
		dueShifts = append(dueShifts, s)
		// ShiftsWorked/ShiftsMissed are based on whether the person actually
		// checked in (Shift.CheckInTime), not just whether a shift was assigned
		// to them — "worked" previously meant "assigned," so someone who never
		// checked in for any shift still scored 100% here.
		if s.CheckInTime != nil {
			shiftsWorked++
		}
	}
	metrics.ShiftsWorked = shiftsWorked
	metrics.ShiftsMissed = len(dueShifts) - shiftsWorked

	// Calculate average response time from incidents
	avgResponseTime := calculateAverageResponseTime(incidentsReported)
	metrics.AverageResponseTime = avgResponseTime

	// Calculate attendance rate based on actual check-ins, not just how many
	// shifts were assigned (see calculateAttendanceRate).
	attendanceRate := calculateAttendanceRate(shiftsWorked, len(dueShifts))
	metrics.AttendanceRate = attendanceRate

	// Set last activity
	if len(incidentsReported) > 0 {
		lastIncident := incidentsReported[len(incidentsReported)-1]
		metrics.LastActivityAt = &lastIncident.UpdatedAt
	}

	// Calculate performance score (0-100)
	metrics.PerformanceScore = calculatePerformanceScore(metrics)

	return metrics, nil
}

// Helper functions

func getIncidentsReportedByUser(userID uint, startDate, endDate time.Time) ([]incidentModel.Incident, error) {
	db := database.GetDB()
	var incidents []incidentModel.Incident

	query := db.Preload(clause.Associations).Where("creator_id = ?", userID)

	if !startDate.IsZero() && !endDate.IsZero() {
		query = query.Where("created_at BETWEEN ? AND ?", startDate, endDate)
	}

	if err := query.Find(&incidents).Error; err != nil {
		if err == gorm.ErrRecordNotFound {
			return []incidentModel.Incident{}, nil
		}
		return nil, err
	}

	return incidents, nil
}

func getShiftsByUser(userID uint, startDate, endDate time.Time) ([]shiftsModel.Shift, error) {
	db := database.GetDB()
	var shifts []shiftsModel.Shift

	query := db.Preload(clause.Associations).Where("assigned_personnel_id = ?", userID)

	if !startDate.IsZero() && !endDate.IsZero() {
		query = query.Where("start_time >= ? AND end_time <= ?", startDate, endDate)
	}

	if err := query.Find(&shifts).Error; err != nil {
		if err == gorm.ErrRecordNotFound {
			return []shiftsModel.Shift{}, nil
		}
		return nil, err
	}

	return shifts, nil
}

func calculateAverageResponseTime(incidents []incidentModel.Incident) float64 {
	if len(incidents) == 0 {
		return 0
	}

	var totalMinutes float64
	var resolvedCount int

	for _, incident := range incidents {
		if incident.TimeResolved != nil && !incident.CreatedAt.IsZero() {
			duration := incident.TimeResolved.Sub(incident.CreatedAt)
			totalMinutes += duration.Minutes()
			resolvedCount++
		}
	}

	if resolvedCount == 0 {
		return 0
	}

	return totalMinutes / float64(resolvedCount)
}

// calculateAttendanceRate measures real check-in compliance: what fraction
// of assigned shifts the person actually checked into (Shift.CheckInTime
// set), not merely how many shifts were assigned to them versus a guessed
// "1 shift per day" expectation — that older calculation couldn't tell
// "assigned but never checked in" from "assigned and attended," so someone
// who skipped every shift still showed 100% attendance.
func calculateAttendanceRate(checkedIn, totalDue int) float64 {
	if totalDue == 0 {
		return 0
	}
	return (float64(checkedIn) / float64(totalDue)) * 100
}

func calculatePerformanceScore(metrics *performanceModel.PerformanceMetrics) float64 {
	// Performance score calculation (0-100)
	// Weighted components:
	// - Incidents resolved: 30%
	// - Attendance rate: 30%
	// - Response time: 20% (lower is better)
	// - Tasks completed: 20% — only counted when task data actually exists.
	//   No task-tracking feature exists anywhere in this codebase yet, so
	//   TasksCompleted/Pending/Overdue are always 0 in practice; scoring
	//   that as 0/20 silently capped every real score at 80/100 regardless
	//   of actual performance. Excluding an absent component from the
	//   denominator (instead of assuming its whole weight, or scoring it as
	//   0) keeps the score honest about what was actually measured.

	var earned, available float64

	// Incidents resolved component (max 30 points)
	if metrics.IncidentsReported > 0 {
		resolvedRatio := float64(metrics.IncidentsResolved) / float64(metrics.IncidentsReported)
		earned += resolvedRatio * 30
		available += 30
	}

	// Attendance rate component (max 30 points) — always measured
	earned += (metrics.AttendanceRate / 100) * 30
	available += 30

	// Response time component (max 20 points) - lower is better
	// Assume 60 minutes is excellent (20 points), 240+ minutes is poor (0 points)
	if metrics.AverageResponseTime > 0 {
		if metrics.AverageResponseTime <= 60 {
			earned += 20
		} else if metrics.AverageResponseTime >= 240 {
			earned += 0
		} else {
			// Linear interpolation between 60 and 240 minutes
			earned += 20 * (1 - (metrics.AverageResponseTime-60)/(240-60))
		}
	} else {
		earned += 20 // No incidents = perfect response time
	}
	available += 20

	// Tasks completed component (max 20 points) — only when there's data
	totalTasks := metrics.TasksCompleted + metrics.TasksPending + metrics.TasksOverdue
	if totalTasks > 0 {
		completionRatio := float64(metrics.TasksCompleted) / float64(totalTasks)
		earned += completionRatio * 20
		available += 20
	}

	if available == 0 {
		return 0
	}
	score := (earned / available) * 100

	// Ensure score is within 0-100 range
	if score > 100 {
		score = 100
	}
	if score < 0 {
		score = 0
	}

	return score
}

// GetOrgComplianceStats (C2b): three plain counting queries across every
// currently active operation - the same pattern already used for a single
// operation's personnel/incident counts (operations_usecase.go's
// attachPersonnelAndCheckinCounts/attachIncidentCounts), just widened from
// "operations IN (these ids)" to "operations WHERE status = active".
func GetOrgComplianceStats() (rosterCount, presentCount, incidentCount, resolvedIncidentCount, operationCount int64, err error) {
	db := database.GetDB()

	if err = db.Model(&operationsModel.Operations{}).
		Where("status = ?", operationsModel.OperationStatusActive).
		Count(&operationCount).Error; err != nil {
		return
	}
	if operationCount == 0 {
		return
	}

	if err = db.Table("special_role_assignments").
		Joins("JOIN operations ON operations.id = special_role_assignments.operation_id AND operations.status = ?", operationsModel.OperationStatusActive).
		Distinct("special_role_assignments.user_id").
		Count(&rosterCount).Error; err != nil {
		return
	}

	if err = db.Table("shifts").
		Joins("JOIN operations ON operations.id = shifts.operation_id AND operations.status = ?", operationsModel.OperationStatusActive).
		Where("shifts.check_in_time IS NOT NULL").
		Distinct("shifts.assigned_personnel_id").
		Count(&presentCount).Error; err != nil {
		return
	}

	if err = db.Table("incidents").
		Joins("JOIN operations ON operations.id = incidents.operation_id AND operations.status = ?", operationsModel.OperationStatusActive).
		Count(&incidentCount).Error; err != nil {
		return
	}

	if err = db.Table("incidents").
		Joins("JOIN operations ON operations.id = incidents.operation_id AND operations.status = ?", operationsModel.OperationStatusActive).
		Where("incidents.status IN ?", []string{"Resolved", "Closed"}).
		Count(&resolvedIncidentCount).Error; err != nil {
		return
	}

	return
}
