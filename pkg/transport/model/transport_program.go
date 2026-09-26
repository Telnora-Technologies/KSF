package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation/v4"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

// ProgramStatus represents the status of a transport program
type ProgramStatus string

const (
	PROGRAM_STATUS_PLANNED       ProgramStatus = "planned"
	PROGRAM_STATUS_PICKUP_ACTIVE ProgramStatus = "pickup_active"
	PROGRAM_STATUS_RETURN_ACTIVE ProgramStatus = "return_active"
	PROGRAM_STATUS_CLOSED        ProgramStatus = "closed"
)

// ShiftType represents the time-of-day for a transport program
type ShiftType string

const (
	SHIFT_TYPE_MORNING ShiftType = "morning"
	SHIFT_TYPE_MIDDAY  ShiftType = "midday"
	SHIFT_TYPE_CLOSING ShiftType = "closing"
	SHIFT_TYPE_SPECIAL ShiftType = "special"
)

// TransportProgram represents a transport program/event
type TransportProgram struct {
	ID           uint             `json:"id" gorm:"primaryKey;autoIncrement"`
	CreatedAt    time.Time        `json:"created_at" gorm:"autoCreateTime"`
	UpdatedAt    time.Time        `json:"updated_at" gorm:"autoUpdateTime"`
	Name         string           `json:"name" gorm:"not null"`
	VenueName    string           `json:"venue_name" gorm:"not null"`
	VenueAddress string           `json:"venue_address" gorm:"not null"`
	PickupWindow string           `json:"pickup_window" gorm:"not null"`
	ReturnWindow string           `json:"return_window" gorm:"not null"`
	// C6b: both were MySQL-only enum(...) columns - switched to a plain
	// varchar so SQLite-backed tests can build this table too.
	ShiftType    ShiftType        `json:"shift_type" gorm:"type:varchar(20);default:'morning'"`
	StartTime    *time.Time       `json:"start_time"`
	EndTime      *time.Time       `json:"end_time"`
	Notes        string           `json:"notes" gorm:"type:text"`
	Status       ProgramStatus    `json:"status" gorm:"type:varchar(20);default:'planned'"`
	Creator      *userModel.Users `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId    uint             `json:"creator_id" gorm:"not null"`
	ProgramDate  time.Time        `json:"program_date" gorm:"not null"`
	IsActive     bool             `json:"is_active" gorm:"default:true"`
	// OperationID ties this program to the operation it serves — every route,
	// vehicle assignment, alert and handover under it inherits that operation
	// through this one link. Required: a transport program with no operation
	// had no way to say who was actually eligible to run it (see
	// CreateProgram's authorization and the coordinator/conductor pickers).
	OperationID uint                        `json:"operation_id" gorm:"not null"`
	Operation   *operationsModel.Operations `gorm:"foreignKey:OperationID" json:"operation,omitempty"`
}

// TransportProgramRequest for creating/updating programs
type TransportProgramRequest struct {
	Name         string     `json:"name"`
	VenueName    string     `json:"venue_name"`
	VenueAddress string     `json:"venue_address"`
	PickupWindow string     `json:"pickup_window"`
	ReturnWindow string     `json:"return_window"`
	ShiftType    string     `json:"shift_type"`
	StartTime    *time.Time `json:"start_time"`
	EndTime      *time.Time `json:"end_time"`
	Notes        string     `json:"notes"`
	ProgramDate  time.Time  `json:"program_date"`
	OperationID  uint       `json:"operation_id"`
}

// UpdateProgramStatusRequest for updating program status
type UpdateProgramStatusRequest struct {
	Status ProgramStatus `json:"status"`
}

// ProgramOverviewMetrics for dashboard display
type ProgramOverviewMetrics struct {
	ProgramID                uint    `json:"program_id"`
	ProgramName              string  `json:"program_name"`
	Status                   string  `json:"status"`
	TotalRoutes              int64   `json:"total_routes"`
	TotalExpectedAttendance  int64   `json:"total_expected_attendance"`
	TotalConfirmedAttendance int64   `json:"total_confirmed_attendance"`
	TotalSeatsAssigned       int64   `json:"total_seats_assigned"`
	CoveragePercentage       float64 `json:"coverage_percentage"`
	ActiveVehicles           int64   `json:"active_vehicles"`
	RoutesRequiringAction    int64   `json:"routes_requiring_action"`
	OpenAlerts               int64   `json:"open_alerts"`
}

func (p TransportProgramRequest) Validate() error {
	return validation.ValidateStruct(&p,
		validation.Field(&p.Name, validation.Required.Error("program name is required")),
		validation.Field(&p.VenueName, validation.Required.Error("venue name is required")),
		validation.Field(&p.VenueAddress, validation.Required.Error("venue address is required")),
		validation.Field(&p.PickupWindow, validation.Required.Error("pickup window is required")),
		validation.Field(&p.ReturnWindow, validation.Required.Error("return window is required")),
		validation.Field(&p.ProgramDate, validation.Required.Error("program date is required")),
		validation.Field(&p.OperationID, validation.Required.Error("operation is required")),
	)
}

func (u UpdateProgramStatusRequest) Validate() error {
	return validation.ValidateStruct(&u,
		validation.Field(&u.Status,
			validation.Required.Error("status is required"),
			validation.In(
				PROGRAM_STATUS_PLANNED,
				PROGRAM_STATUS_PICKUP_ACTIVE,
				PROGRAM_STATUS_RETURN_ACTIVE,
				PROGRAM_STATUS_CLOSED,
			).Error("invalid program status"),
		),
	)
}
