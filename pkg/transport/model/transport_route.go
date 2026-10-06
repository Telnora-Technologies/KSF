package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation/v4"
	userModel "github.com/ksf-service/pkg/users/model"
)

// RouteStatus represents the operational status of a route
type RouteStatus string

const (
	ROUTE_STATUS_PLANNED     RouteStatus = "planned"
	ROUTE_STATUS_ACTIVE      RouteStatus = "active"
	ROUTE_STATUS_PICKUP_DONE RouteStatus = "pickup_done"
	ROUTE_STATUS_RETURN      RouteStatus = "return"
	ROUTE_STATUS_COMPLETED   RouteStatus = "completed"
	ROUTE_STATUS_PAUSED      RouteStatus = "paused"
)

// TransportRoute represents a transport pickup route
type TransportRoute struct {
	ID                  uint              `json:"id" gorm:"primaryKey;autoIncrement"`
	CreatedAt           time.Time         `json:"created_at" gorm:"autoCreateTime"`
	UpdatedAt           time.Time         `json:"updated_at" gorm:"autoUpdateTime"`
	Name                string            `json:"name" gorm:"not null"`
	ProgramID           uint              `json:"program_id" gorm:"not null;index"`
	Program             *TransportProgram `gorm:"foreignKey:ProgramID" json:"program,omitempty"`
	MeetingPointAddress string            `json:"meeting_point_address" gorm:"not null"`
	MeetingPointLat     float64           `json:"meeting_point_lat"`
	MeetingPointLng     float64           `json:"meeting_point_lng"`
	PickupTimeWindow    string            `json:"pickup_time_window" gorm:"not null"`
	ExpectedAttendance  int               `json:"expected_attendance" gorm:"not null;default:0"`
	EstimatedArrival    string            `json:"estimated_arrival"`
	Notes               string            `json:"notes" gorm:"type:text"`
	// C6b: was a MySQL-only enum(...) column - switched to a plain varchar
	// so SQLite-backed tests can build this table too.
	Status              RouteStatus       `json:"status" gorm:"type:varchar(20);default:'planned'"`
	Creator             *userModel.Users  `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId           uint              `json:"creator_id" gorm:"not null"`
	LastUpdateTime      *time.Time        `json:"last_update_time"`
	CapacityGap         int               `json:"capacity_gap" gorm:"-"` // Calculated field
	RiskLevel           string            `json:"risk_level" gorm:"-"`   // Calculated field
	// Real numbers behind CapacityGap (seats minus confirmed): the sum of the
	// assigned vehicles' capacity, and the latest confirmed head count.
	TotalSeats          int               `json:"total_seats" gorm:"-"`
	ConfirmedCount      int               `json:"confirmed_count" gorm:"-"`
	// PausedFromStatus remembers which status to restore on resume — pausing
	// doesn't lose the route's place in its pickup/return journey.
	// C6b: see the identical Status field's comment above.
	PausedFromStatus *RouteStatus `json:"paused_from_status,omitempty" gorm:"type:varchar(20)"`
	PauseReason      string       `json:"pause_reason,omitempty"`
}

// PauseRouteRequest for pausing an in-progress route
type PauseRouteRequest struct {
	Reason string `json:"reason"`
}

// TransportRouteRequest for creating routes
type TransportRouteRequest struct {
	Name                string  `json:"name"`
	ProgramID           uint    `json:"program_id"`
	MeetingPointAddress string  `json:"meeting_point_address"`
	MeetingPointLat     float64 `json:"meeting_point_lat"`
	MeetingPointLng     float64 `json:"meeting_point_lng"`
	PickupTimeWindow    string  `json:"pickup_time_window"`
	ExpectedAttendance  int     `json:"expected_attendance"`
	EstimatedArrival    string  `json:"estimated_arrival"`
	Notes               string  `json:"notes"`
}

// UpdateRouteStatusRequest for updating route status
type UpdateRouteStatusRequest struct {
	Status string `json:"status"`
}

// RouteListView for displaying routes in tables
type RouteListView struct {
	ID                  uint       `json:"id"`
	Name                string     `json:"name"`
	MeetingPoint        string     `json:"meeting_point"`
	ExpectedCount       int        `json:"expected_count"`
	ConfirmedCount      int        `json:"confirmed_count"`
	SeatsAssigned       int        `json:"seats_assigned"`
	CapacityGap         int        `json:"capacity_gap"`
	Status              string     `json:"status"`
	AssignedCoordinator string     `json:"assigned_coordinator"`
	LastUpdate          *time.Time `json:"last_update"`
	RiskIndicator       string     `json:"risk_indicator"`
}

// RouteDetailView for detailed route view
type RouteDetailView struct {
	Route                 TransportRoute             `json:"route"`
	Coordinator           *userModel.Users           `json:"coordinator,omitempty"`
	Vehicles              []VehicleAssignmentView    `json:"vehicles"`
	LatestConfirmedCount  int                        `json:"latest_confirmed_count"`
	CurrentCapacityGap    int                        `json:"current_capacity_gap"`
	LatestCoordinatorData *CoordinatorSubmissionData `json:"latest_coordinator_data,omitempty"`
	DataLogEntries        []RouteDataLog             `json:"data_log_entries"`
	Messages              []TransportMessage         `json:"messages"`
}

// VehicleAssignmentView for displaying assigned vehicles
type VehicleAssignmentView struct {
	ID              uint   `json:"id"`
	VehicleID       uint   `json:"vehicle_id"`
	VehicleType     string `json:"vehicle_type"`
	Capacity        int    `json:"capacity"`
	DriverName      string `json:"driver_name"`
	PlateNumber     string `json:"plate_number"`
	VehicleImageURL string `json:"vehicle_image_url"`
	CurrentStatus   string `json:"current_status"`
}

func (r TransportRouteRequest) Validate() error {
	return validation.ValidateStruct(&r,
		validation.Field(&r.Name, validation.Required.Error("route name is required")),
		validation.Field(&r.ProgramID, validation.Required.Error("program ID is required")),
		validation.Field(&r.MeetingPointAddress, validation.Required.Error("meeting point address is required")),
		validation.Field(&r.PickupTimeWindow, validation.Required.Error("pickup time window is required")),
		validation.Field(&r.ExpectedAttendance, validation.Required.Error("expected attendance is required")),
	)
}

func (u UpdateRouteStatusRequest) Validate() error {
	return validation.ValidateStruct(&u,
		validation.Field(&u.Status,
			validation.Required.Error("status is required"),
			validation.In(
				string(ROUTE_STATUS_PLANNED),
				string(ROUTE_STATUS_ACTIVE),
				string(ROUTE_STATUS_PICKUP_DONE),
				string(ROUTE_STATUS_RETURN),
				string(ROUTE_STATUS_COMPLETED),
			).Error("invalid route status"),
		),
	)
}

func (p PauseRouteRequest) Validate() error {
	return validation.ValidateStruct(&p,
		validation.Field(&p.Reason, validation.Required.Error("a reason is required to pause a route")),
	)
}
