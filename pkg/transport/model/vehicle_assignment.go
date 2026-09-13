package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation/v4"
	userModel "github.com/ksf-service/pkg/users/model"
)

// VehicleAssignmentStatus represents the status of a vehicle assignment
type VehicleAssignmentStatus string

const (
	VEHICLE_STATUS_ASSIGNED         VehicleAssignmentStatus = "assigned"
	VEHICLE_STATUS_DISPATCHED       VehicleAssignmentStatus = "dispatched"
	VEHICLE_STATUS_ARRIVED_PICKUP   VehicleAssignmentStatus = "arrived_pickup"
	VEHICLE_STATUS_LOADING          VehicleAssignmentStatus = "loading"
	VEHICLE_STATUS_DEPARTED_PICKUP  VehicleAssignmentStatus = "departed_pickup"
	VEHICLE_STATUS_ARRIVED_VENUE    VehicleAssignmentStatus = "arrived_venue"
	VEHICLE_STATUS_RETURN_LOADING   VehicleAssignmentStatus = "return_loading"
	VEHICLE_STATUS_RETURN_DEPARTED  VehicleAssignmentStatus = "return_departed"
	VEHICLE_STATUS_RETURN_COMPLETED VehicleAssignmentStatus = "return_completed"
)

// VehicleAssignment represents a vehicle assigned to a route
type VehicleAssignment struct {
	ID             uint                    `json:"id" gorm:"primaryKey;autoIncrement"`
	CreatedAt      time.Time               `json:"created_at" gorm:"autoCreateTime"`
	UpdatedAt      time.Time               `json:"updated_at" gorm:"autoUpdateTime"`
	RouteID        uint                    `json:"route_id" gorm:"not null;index"`
	Route          *TransportRoute         `gorm:"foreignKey:RouteID" json:"route,omitempty"`
	VehicleID      uint                    `json:"vehicle_id" gorm:"not null;index"`
	Vehicle        *TransportVehicle       `gorm:"foreignKey:VehicleID" json:"vehicle,omitempty"`
	Status         VehicleAssignmentStatus `json:"status" gorm:"type:enum('assigned','dispatched','arrived_pickup','loading','departed_pickup','arrived_venue','return_loading','return_departed','return_completed');default:'assigned'"`
	AssignedBy     uint                    `json:"assigned_by" gorm:"not null"`
	AssignedByUser *userModel.Users        `gorm:"foreignKey:AssignedBy" json:"assigned_by_user,omitempty"`
	AssignedAt     time.Time               `json:"assigned_at" gorm:"autoCreateTime"`
	IsReturnTrip   bool                    `json:"is_return_trip" gorm:"default:false"`
	Notes          string                  `json:"notes"`
	// ConductorID is the Transport Conductor assigned to ride this specific
	// vehicle for this route — distinct from the vehicle's permanent
	// DriverID. They report headcount and movement status back to the
	// route's Coordinator.
	ConductorID *uint            `json:"conductor_id,omitempty"`
	Conductor   *userModel.Users `gorm:"foreignKey:ConductorID" json:"conductor,omitempty"`
	// Headcount is a single reported number, updated each time the
	// conductor reports — not tracked separately per pickup/arrival.
	Headcount *int `json:"headcount,omitempty"`
}

// VehicleAssignmentRequest for assigning vehicles
type VehicleAssignmentRequest struct {
	RouteID      uint   `json:"route_id"`
	VehicleID    uint   `json:"vehicle_id"`
	IsReturnTrip bool   `json:"is_return_trip"`
	Notes        string `json:"notes"`
}

// UpdateVehicleStatusRequest for updating vehicle movement status
type UpdateVehicleStatusRequest struct {
	Status string `json:"status"`
	Notes  string `json:"notes,omitempty"`
}

// ConductorReportRequest is what a Conductor submits against their vehicle
// assignment — a movement status plus a single current headcount number.
type ConductorReportRequest struct {
	Status    string `json:"status"`
	Headcount *int   `json:"headcount,omitempty"`
	Notes     string `json:"notes,omitempty"`
}

// AssignConductorRequest assigns a Conductor to a specific vehicle
// assignment within a route — done by the route's Coordinator.
type AssignConductorRequest struct {
	ConductorID uint `json:"conductor_id"`
}

// VehicleStatusLog tracks all status changes
type VehicleStatusLog struct {
	ID            uint                    `json:"id" gorm:"primaryKey;autoIncrement"`
	CreatedAt     time.Time               `json:"created_at" gorm:"autoCreateTime"`
	AssignmentID  uint                    `json:"assignment_id" gorm:"not null;index"`
	Assignment    *VehicleAssignment      `gorm:"foreignKey:AssignmentID" json:"assignment,omitempty"`
	OldStatus     VehicleAssignmentStatus `json:"old_status"`
	NewStatus     VehicleAssignmentStatus `json:"new_status"`
	ChangedBy     uint                    `json:"changed_by" gorm:"not null"`
	ChangedByUser *userModel.Users        `gorm:"foreignKey:ChangedBy" json:"changed_by_user,omitempty"`
	Notes         string                  `json:"notes"`
}

func (v VehicleAssignmentRequest) Validate() error {
	return validation.ValidateStruct(&v,
		validation.Field(&v.RouteID, validation.Required.Error("route ID is required")),
		validation.Field(&v.VehicleID, validation.Required.Error("vehicle ID is required")),
	)
}

func (u UpdateVehicleStatusRequest) Validate() error {
	return validation.ValidateStruct(&u,
		validation.Field(&u.Status,
			validation.Required.Error("status is required"),
			validation.In(
				string(VEHICLE_STATUS_ASSIGNED),
				string(VEHICLE_STATUS_DISPATCHED),
				string(VEHICLE_STATUS_ARRIVED_PICKUP),
				string(VEHICLE_STATUS_LOADING),
				string(VEHICLE_STATUS_DEPARTED_PICKUP),
				string(VEHICLE_STATUS_ARRIVED_VENUE),
				string(VEHICLE_STATUS_RETURN_LOADING),
				string(VEHICLE_STATUS_RETURN_DEPARTED),
				string(VEHICLE_STATUS_RETURN_COMPLETED),
			).Error("invalid vehicle status"),
		),
	)
}

func (c ConductorReportRequest) Validate() error {
	return validation.ValidateStruct(&c,
		validation.Field(&c.Status,
			validation.Required.Error("status is required"),
			validation.In(
				string(VEHICLE_STATUS_DISPATCHED),
				string(VEHICLE_STATUS_ARRIVED_PICKUP),
				string(VEHICLE_STATUS_LOADING),
				string(VEHICLE_STATUS_DEPARTED_PICKUP),
				string(VEHICLE_STATUS_ARRIVED_VENUE),
				string(VEHICLE_STATUS_RETURN_LOADING),
				string(VEHICLE_STATUS_RETURN_DEPARTED),
				string(VEHICLE_STATUS_RETURN_COMPLETED),
			).Error("invalid vehicle status"),
		),
	)
}

func (a AssignConductorRequest) Validate() error {
	return validation.ValidateStruct(&a,
		validation.Field(&a.ConductorID, validation.Required.Error("conductor ID is required")),
	)
}
