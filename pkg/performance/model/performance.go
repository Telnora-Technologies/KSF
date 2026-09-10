package model

import (
	"time"

	userModel "github.com/ksf-service/pkg/users/model"
)

// PerformanceMetrics aggregates all performance data for a unit member
type PerformanceMetrics struct {
	ID                  uint             `json:"id"`
	User                *userModel.Users `json:"user,omitempty"`
	UserID              uint             `json:"user_id"`
	TasksCompleted      int              `json:"tasks_completed"`
	TasksPending        int              `json:"tasks_pending"`
	TasksOverdue        int              `json:"tasks_overdue"`
	IncidentsReported   int              `json:"incidents_reported"`
	IncidentsResolved   int              `json:"incidents_resolved"`
	IncidentsOpen       int              `json:"incidents_open"`
	AttendanceRate      float64          `json:"attendance_rate"` // percentage
	ShiftsWorked        int              `json:"shifts_worked"`
	ShiftsMissed        int              `json:"shifts_missed"`
	AverageResponseTime float64          `json:"average_response_time"` // in minutes
	LastActivityAt      *time.Time       `json:"last_activity_at"`
	PerformanceScore    float64          `json:"performance_score"` // 0-100
	Status              string           `json:"status"`            // active, inactive, on_leave
	ReportedAt          time.Time        `json:"reported_at"`
}

// UnitPerformanceReport contains performance data for all members of a unit
type UnitPerformanceReport struct {
	ID                      uint                 `json:"id"`
	UnitID                  uint                 `json:"unit_id"`
	UnitName                string               `json:"unit_name"`
	ReportedAt              time.Time            `json:"reported_at"`
	MemberCount             int                  `json:"member_count"`
	AveragePerformanceScore float64              `json:"average_performance_score"`
	Members                 []PerformanceMetrics `json:"members"`
	Summary                 *PerformanceSummary  `json:"summary"`
}

// PerformanceSummary contains aggregate statistics
type PerformanceSummary struct {
	TotalTasksCompleted    int     `json:"total_tasks_completed"`
	TotalTasksPending      int     `json:"total_tasks_pending"`
	TotalIncidentsReported int     `json:"total_incidents_reported"`
	TotalIncidentsResolved int     `json:"total_incidents_resolved"`
	AverageAttendanceRate  float64 `json:"average_attendance_rate"`
	AverageResponseTime    float64 `json:"average_response_time"`
	HighestPerformer       string  `json:"highest_performer"`
	LowestPerformer        string  `json:"lowest_performer"`
}

// PerformanceFilter for querying performance data
type PerformanceFilter struct {
	UnitID     uint      `json:"unit_id"`
	UserID     uint      `json:"user_id"`
	StartDate  time.Time `json:"start_date"`
	EndDate    time.Time `json:"end_date"`
	SortBy     string    `json:"sort_by"`    // performance_score, tasks_completed, attendance_rate
	SortOrder  string    `json:"sort_order"` // asc, desc
	PageSize   int       `json:"page_size"`
	PageNumber int       `json:"page_number"`
}
