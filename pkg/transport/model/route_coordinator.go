package model

import (
	"time"

	userModel "github.com/ksf-service/pkg/users/model"
)

// RouteCoordinator represents the assignment of a coordinator to a route
type RouteCoordinator struct {
	ID             uint             `json:"id" gorm:"primaryKey;autoIncrement"`
	CreatedAt      time.Time        `json:"created_at" gorm:"autoCreateTime"`
	UpdatedAt      time.Time        `json:"updated_at" gorm:"autoUpdateTime"`
	RouteID        uint             `json:"route_id" gorm:"not null;uniqueIndex"`
	Route          *TransportRoute  `gorm:"foreignKey:RouteID" json:"route,omitempty"`
	CoordinatorID  uint             `json:"coordinator_id" gorm:"not null"`
	Coordinator    *userModel.Users `gorm:"foreignKey:CoordinatorID" json:"coordinator,omitempty"`
	AssignedBy     uint             `json:"assigned_by" gorm:"not null"`
	AssignedByUser *userModel.Users `gorm:"foreignKey:AssignedBy" json:"assigned_by_user,omitempty"`
	IsActive       bool             `json:"is_active" gorm:"default:true"`
	AssignedAt     time.Time        `json:"assigned_at" gorm:"autoCreateTime"`
}

// AssignCoordinatorRequest for assigning a coordinator to a route
type AssignCoordinatorRequest struct {
	RouteID       uint `json:"route_id"`
	CoordinatorID uint `json:"coordinator_id"`
}

// CoordinatorRouteView represents what a coordinator sees for their assigned route
type CoordinatorRouteView struct {
	RouteID             uint       `json:"route_id"`
	RouteName           string     `json:"route_name"`
	MeetingPointAddress string     `json:"meeting_point_address"`
	MeetingPointLat     float64    `json:"meeting_point_lat"`
	MeetingPointLng     float64    `json:"meeting_point_lng"`
	PickupTimeWindow    string     `json:"pickup_time_window"`
	ExpectedAttendance  int        `json:"expected_attendance"`
	ProgramName         string     `json:"program_name"`
	VenueName           string     `json:"venue_name"`
	VenueAddress        string     `json:"venue_address"`
	LastSubmittedCount  int        `json:"last_submitted_count"`
	LastSubmittedAt     *time.Time `json:"last_submitted_at"`
	ProgramStatus       string     `json:"program_status"`
	RouteStatus         string     `json:"route_status"`
}

// CoordinatorSubmissionRequest for coordinators to submit field data
type CoordinatorSubmissionRequest struct {
	ConfirmedLiveCount int    `json:"confirmed_live_count"`
	RouteStatus        string `json:"route_status,omitempty"`
	IssueFlags         string `json:"issue_flags,omitempty"`
	Notes              string `json:"notes,omitempty"`
	// PhotoBase64 is an optional photo attached to this field report, as a
	// base64 data URI ("data:image/jpeg;base64,...."). Uploaded to S3 and
	// stored as RouteDataLog.PhotoURL.
	PhotoBase64 string `json:"photo_base64,omitempty"`
	// Latitude/Longitude are the coordinator's device location at
	// submission time, sent only when "Include Location" is enabled
	// client-side.
	Latitude  *float64 `json:"latitude,omitempty"`
	Longitude *float64 `json:"longitude,omitempty"`
}

// CoordinatorReturnSubmissionRequest for coordinators to submit return data
type CoordinatorReturnSubmissionRequest struct {
	ReturnExpectedCount int    `json:"return_expected_count"`
	ExtraRidersCount    int    `json:"extra_riders_count"`
	Notes               string `json:"notes,omitempty"`
}
