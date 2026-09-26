package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation/v4"
	userModel "github.com/ksf-service/pkg/users/model"
)

// VehicleRequestStatus tracks whether a Coordinator's request for vehicles
// has been fulfilled by the Dispatcher yet.
type VehicleRequestStatus string

const (
	VEHICLE_REQUEST_PENDING   VehicleRequestStatus = "pending"
	VEHICLE_REQUEST_FULFILLED VehicleRequestStatus = "fulfilled"
	VEHICLE_REQUEST_CANCELLED VehicleRequestStatus = "cancelled"
)

// VehicleRequest is a Coordinator asking the Dispatcher for a number of
// vehicles for their route — the Dispatcher fulfills it by creating
// VehicleAssignment rows against this request.
type VehicleRequest struct {
	ID              uint                 `json:"id" gorm:"primaryKey;autoIncrement"`
	CreatedAt       time.Time            `json:"created_at" gorm:"autoCreateTime"`
	UpdatedAt       time.Time            `json:"updated_at" gorm:"autoUpdateTime"`
	RouteID         uint                 `json:"route_id" gorm:"not null;index"`
	Route           *TransportRoute      `gorm:"foreignKey:RouteID" json:"route,omitempty"`
	CoordinatorID   uint                 `json:"coordinator_id" gorm:"not null"`
	Coordinator     *userModel.Users     `gorm:"foreignKey:CoordinatorID" json:"coordinator,omitempty"`
	RequestedCount  int                  `json:"requested_count" gorm:"not null"`
	FulfilledCount  int                  `json:"fulfilled_count" gorm:"default:0"`
	// C6b: was a MySQL-only enum(...) column - switched to a plain varchar
	// so SQLite-backed tests can build this table too.
	Status          VehicleRequestStatus `json:"status" gorm:"type:varchar(20);default:'pending'"`
	Notes           string               `json:"notes"`
	FulfilledBy     *uint                `json:"fulfilled_by,omitempty"`
	FulfilledByUser *userModel.Users     `gorm:"foreignKey:FulfilledBy" json:"fulfilled_by_user,omitempty"`
	FulfilledAt     *time.Time           `json:"fulfilled_at,omitempty"`
}

// CreateVehicleRequestRequest is what a Coordinator submits.
type CreateVehicleRequestRequest struct {
	RouteID        uint   `json:"route_id"`
	RequestedCount int    `json:"requested_count"`
	Notes          string `json:"notes,omitempty"`
}

func (c CreateVehicleRequestRequest) Validate() error {
	return validation.ValidateStruct(&c,
		validation.Field(&c.RouteID, validation.Required.Error("route ID is required")),
		validation.Field(&c.RequestedCount, validation.Required.Error("requested count is required"), validation.Min(1)),
	)
}

// FulfillVehicleRequestRequest is what a Dispatcher submits to fulfill a
// request — the specific vehicle IDs being sent to that route.
type FulfillVehicleRequestRequest struct {
	VehicleIDs []uint `json:"vehicle_ids"`
}

func (f FulfillVehicleRequestRequest) Validate() error {
	return validation.ValidateStruct(&f,
		validation.Field(&f.VehicleIDs, validation.Required.Error("at least one vehicle ID is required")),
	)
}
