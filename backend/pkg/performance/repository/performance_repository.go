package repository

import (
	"fmt"
	"time"

	"github.com/ksf-service/config/database"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	performanceModel "github.com/ksf-service/pkg/performance/model"
	shiftsModel "github.com/ksf-service/pkg/shifts/model"
	unitModel "github.com/ksf-service/pkg/units/model"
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
	metrics.ShiftsWorked = len(shifts)

	// Calculate average response time from incidents
	avgResponseTime := calculateAverageResponseTime(incidentsReported)
	metrics.AverageResponseTime = avgResponseTime

	// Calculate attendance rate based on shifts
	attendanceRate := calculateAttendanceRate(shifts, startDate, endDate)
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

// GetUnitPerformanceReport retrieves performance data for all members of a unit
func GetUnitPerformanceReport(unitID uint, startDate, endDate time.Time) (*performanceModel.UnitPerformanceReport, error) {
	db := database.GetDB()

	// Get unit details
	var unit unitModel.Units
	if err := db.First(&unit, unitID).Error; err != nil {
		return nil, fmt.Errorf("unit not found: %w", err)
	}

	// Get all users in the unit
	var userUnits []unitModel.UserUnits
	if err := db.Preload(clause.Associations).Where("unit_id = ?", unitID).Find(&userUnits).Error; err != nil {
		return nil, fmt.Errorf("failed to fetch unit members: %w", err)
	}

	report := &performanceModel.UnitPerformanceReport{
		UnitID:     unitID,
		UnitName:   unit.Name,
		ReportedAt: time.Now(),
		Members:    []performanceModel.PerformanceMetrics{},
		Summary:    &performanceModel.PerformanceSummary{},
	}

	var totalScore float64
	var highestScore float64 = -1
	var lowestScore float64 = 101
	var highestPerformer, lowestPerformer string

	for _, userUnit := range userUnits {
		metrics, err := GetUnitMemberPerformance(userUnit.UserId, startDate, endDate)
		if err != nil {
			continue // Skip users with errors
		}

		report.Members = append(report.Members, *metrics)

		// Aggregate summary
		report.Summary.TotalTasksCompleted += metrics.TasksCompleted
		report.Summary.TotalTasksPending += metrics.TasksPending
		report.Summary.TotalIncidentsReported += metrics.IncidentsReported
		report.Summary.TotalIncidentsResolved += metrics.IncidentsResolved
		report.Summary.AverageAttendanceRate += metrics.AttendanceRate
		report.Summary.AverageResponseTime += metrics.AverageResponseTime

		totalScore += metrics.PerformanceScore

		// Track highest and lowest performers
		if metrics.PerformanceScore > highestScore {
			highestScore = metrics.PerformanceScore
			if metrics.User != nil {
				highestPerformer = metrics.User.Firstname + " " + metrics.User.Lastname
			}
		}
		if metrics.PerformanceScore < lowestScore {
			lowestScore = metrics.PerformanceScore
			if metrics.User != nil {
				lowestPerformer = metrics.User.Firstname + " " + metrics.User.Lastname
			}
		}
	}

	report.MemberCount = len(report.Members)

	// Calculate averages
	if report.MemberCount > 0 {
		report.AveragePerformanceScore = totalScore / float64(report.MemberCount)
		report.Summary.AverageAttendanceRate = report.Summary.AverageAttendanceRate / float64(report.MemberCount)
		report.Summary.AverageResponseTime = report.Summary.AverageResponseTime / float64(report.MemberCount)
	}

	report.Summary.HighestPerformer = highestPerformer
	report.Summary.LowestPerformer = lowestPerformer

	return report, nil
}

// GetAllUnitsPerformance retrieves performance reports for all units
func GetAllUnitsPerformance(startDate, endDate time.Time) ([]performanceModel.UnitPerformanceReport, error) {
	db := database.GetDB()

	var units []unitModel.Units
	if err := db.Find(&units).Error; err != nil {
		return nil, fmt.Errorf("failed to fetch units: %w", err)
	}

	var reports []performanceModel.UnitPerformanceReport
	for _, unit := range units {
		report, err := GetUnitPerformanceReport(unit.ID, startDate, endDate)
		if err != nil {
			continue // Skip units with errors
		}
		reports = append(reports, *report)
	}

	return reports, nil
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

func calculateAttendanceRate(shifts []shiftsModel.Shift, startDate, endDate time.Time) float64 {
	if len(shifts) == 0 {
		return 0
	}

	// Calculate expected shifts based on date range
	if startDate.IsZero() || endDate.IsZero() {
		return 0
	}

	daysDiff := int(endDate.Sub(startDate).Hours() / 24)
	if daysDiff == 0 {
		daysDiff = 1
	}

	// Assume 1 shift per day as baseline
	expectedShifts := daysDiff
	actualShifts := len(shifts)

	if actualShifts > expectedShifts {
		actualShifts = expectedShifts
	}

	return (float64(actualShifts) / float64(expectedShifts)) * 100
}

func calculatePerformanceScore(metrics *performanceModel.PerformanceMetrics) float64 {
	// Performance score calculation (0-100)
	// Weighted components:
	// - Incidents resolved: 30%
	// - Attendance rate: 30%
	// - Response time: 20% (lower is better)
	// - Tasks completed: 20%

	var score float64

	// Incidents resolved component (max 30 points)
	if metrics.IncidentsReported > 0 {
		resolvedRatio := float64(metrics.IncidentsResolved) / float64(metrics.IncidentsReported)
		score += resolvedRatio * 30
	}

	// Attendance rate component (max 30 points)
	score += (metrics.AttendanceRate / 100) * 30

	// Response time component (max 20 points) - lower is better
	// Assume 60 minutes is excellent (20 points), 240+ minutes is poor (0 points)
	if metrics.AverageResponseTime > 0 {
		if metrics.AverageResponseTime <= 60 {
			score += 20
		} else if metrics.AverageResponseTime >= 240 {
			score += 0
		} else {
			// Linear interpolation between 60 and 240 minutes
			responseScore := 20 * (1 - (metrics.AverageResponseTime-60)/(240-60))
			score += responseScore
		}
	} else {
		score += 20 // No incidents = perfect response time
	}

	// Tasks completed component (max 20 points)
	totalTasks := metrics.TasksCompleted + metrics.TasksPending + metrics.TasksOverdue
	if totalTasks > 0 {
		completionRatio := float64(metrics.TasksCompleted) / float64(totalTasks)
		score += completionRatio * 20
	}

	// Ensure score is within 0-100 range
	if score > 100 {
		score = 100
	}
	if score < 0 {
		score = 0
	}

	return score
}
