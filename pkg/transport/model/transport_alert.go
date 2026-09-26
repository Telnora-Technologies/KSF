package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation/v4"
	userModel "github.com/ksf-service/pkg/users/model"
)

// AlertSeverity represents the severity level of an alert
type AlertSeverity string

const (
	ALERT_SEVERITY_LOW      AlertSeverity = "low"
	ALERT_SEVERITY_MEDIUM   AlertSeverity = "medium"
	ALERT_SEVERITY_HIGH     AlertSeverity = "high"
	ALERT_SEVERITY_CRITICAL AlertSeverity = "critical"
)

// AlertType represents the type of alert
type AlertType string

const (
	ALERT_TYPE_CAPACITY_SHORTAGE    AlertType = "capacity_shortage"
	ALERT_TYPE_COORDINATOR_INACTIVE AlertType = "coordinator_inactive"
	ALERT_TYPE_VEHICLE_DELAY        AlertType = "vehicle_delay"
	ALERT_TYPE_ROUTE_ISSUE          AlertType = "route_issue"
	ALERT_TYPE_BREAKDOWN            AlertType = "breakdown"
)

// AlertStatus tracks an alert's real lifecycle stage — previously the only
// persisted state was the IsResolved boolean, so "in progress" and
// "escalated" had nowhere to actually live and were faked client-side.
type AlertStatus string

const (
	ALERT_STATUS_OPEN        AlertStatus = "open"
	ALERT_STATUS_IN_PROGRESS AlertStatus = "in_progress"
	ALERT_STATUS_ESCALATED   AlertStatus = "escalated"
	ALERT_STATUS_RESOLVED    AlertStatus = "resolved"
)

// TransportAlert represents system-generated alerts
type TransportAlert struct {
	ID               uint              `json:"id" gorm:"primaryKey;autoIncrement"`
	CreatedAt        time.Time         `json:"created_at" gorm:"autoCreateTime"`
	UpdatedAt        time.Time         `json:"updated_at" gorm:"autoUpdateTime"`
	// C6b: both were MySQL-only enum(...) columns - switched to a plain
	// varchar so SQLite-backed tests can build this table too.
	Type             AlertType         `json:"type" gorm:"type:varchar(30);not null"`
	Severity         AlertSeverity     `json:"severity" gorm:"type:varchar(20);not null"`
	Title            string            `json:"title" gorm:"not null"`
	Description      string            `json:"description" gorm:"type:text"`
	RouteID          *uint             `json:"route_id,omitempty"`
	Route            *TransportRoute   `gorm:"foreignKey:RouteID" json:"route,omitempty"`
	VehicleID        *uint             `json:"vehicle_id,omitempty"`
	Vehicle          *TransportVehicle `gorm:"foreignKey:VehicleID" json:"vehicle,omitempty"`
	ProgramID        uint              `json:"program_id" gorm:"not null;index"`
	Program          *TransportProgram `gorm:"foreignKey:ProgramID" json:"program,omitempty"`
	// C6b: see the identical Type/Severity fields' comment above.
	Status           AlertStatus       `json:"status" gorm:"type:varchar(20);default:'open'"`
	InProgressAt     *time.Time        `json:"in_progress_at,omitempty"`
	InProgressBy     *uint             `json:"in_progress_by,omitempty"`
	InProgressByUser *userModel.Users  `gorm:"foreignKey:InProgressBy" json:"in_progress_by_user,omitempty"`
	EscalatedAt      *time.Time        `json:"escalated_at,omitempty"`
	EscalatedBy      *uint             `json:"escalated_by,omitempty"`
	EscalatedByUser  *userModel.Users  `gorm:"foreignKey:EscalatedBy" json:"escalated_by_user,omitempty"`
	IsResolved       bool              `json:"is_resolved" gorm:"default:false"`
	ResolvedAt       *time.Time        `json:"resolved_at,omitempty"`
	ResolvedBy       *uint             `json:"resolved_by,omitempty"`
	ResolvedByUser   *userModel.Users  `gorm:"foreignKey:ResolvedBy" json:"resolved_by_user,omitempty"`
	ResolutionNotes  string            `json:"resolution_notes"`
}

// CreateAlertRequest for creating alerts
type CreateAlertRequest struct {
	Type        AlertType     `json:"type"`
	Severity    AlertSeverity `json:"severity"`
	Title       string        `json:"title"`
	Description string        `json:"description"`
	RouteID     *uint         `json:"route_id,omitempty"`
	VehicleID   *uint         `json:"vehicle_id,omitempty"`
	ProgramID   uint          `json:"program_id"`
}

// ResolveAlertRequest for resolving alerts
type ResolveAlertRequest struct {
	ResolutionNotes string `json:"resolution_notes"`
}

// AlertListView for displaying alerts
type AlertListView struct {
	ID             uint       `json:"id"`
	Type           string     `json:"type"`
	Severity       string     `json:"severity"`
	Title          string     `json:"title"`
	Description    string     `json:"description"`
	RouteName      string     `json:"route_name,omitempty"`
	VehiclePlate   string     `json:"vehicle_plate,omitempty"`
	ProgramName    string     `json:"program_name"`
	IsResolved     bool       `json:"is_resolved"`
	CreatedAt      time.Time  `json:"created_at"`
	ResolvedAt     *time.Time `json:"resolved_at,omitempty"`
	ResolvedByName string     `json:"resolved_by_name,omitempty"`
}

func (c CreateAlertRequest) Validate() error {
	return validation.ValidateStruct(&c,
		validation.Field(&c.Type,
			validation.Required.Error("alert type is required"),
			validation.In(
				ALERT_TYPE_CAPACITY_SHORTAGE,
				ALERT_TYPE_COORDINATOR_INACTIVE,
				ALERT_TYPE_VEHICLE_DELAY,
				ALERT_TYPE_ROUTE_ISSUE,
				ALERT_TYPE_BREAKDOWN,
			).Error("invalid alert type"),
		),
		validation.Field(&c.Severity,
			validation.Required.Error("severity is required"),
			validation.In(
				ALERT_SEVERITY_LOW,
				ALERT_SEVERITY_MEDIUM,
				ALERT_SEVERITY_HIGH,
				ALERT_SEVERITY_CRITICAL,
			).Error("invalid severity level"),
		),
		validation.Field(&c.Title, validation.Required.Error("title is required")),
		validation.Field(&c.ProgramID, validation.Required.Error("program ID is required")),
	)
}

func (r ResolveAlertRequest) Validate() error {
	return validation.ValidateStruct(&r,
		validation.Field(&r.ResolutionNotes, validation.Required.Error("resolution notes are required")),
	)
}
