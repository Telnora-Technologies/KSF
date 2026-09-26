package model

import (
	"time"

	userModel "github.com/ksf-service/pkg/users/model"
)

// ReturnTransport represents return transportation data and assignments
type ReturnTransport struct {
	ID                  uint              `json:"id" gorm:"primaryKey;autoIncrement"`
	CreatedAt           time.Time         `json:"created_at" gorm:"autoCreateTime"`
	UpdatedAt           time.Time         `json:"updated_at" gorm:"autoUpdateTime"`
	RouteID             uint              `json:"route_id" gorm:"not null;uniqueIndex"`
	Route               *TransportRoute   `gorm:"foreignKey:RouteID" json:"route,omitempty"`
	ProgramID           uint              `json:"program_id" gorm:"not null;index"`
	Program             *TransportProgram `gorm:"foreignKey:ProgramID" json:"program,omitempty"`
	ReturnExpectedCount int               `json:"return_expected_count" gorm:"default:0"`
	ExtraRidersCount    int               `json:"extra_riders_count" gorm:"default:0"`
	TotalReturnDemand   int               `json:"total_return_demand" gorm:"-"` // Calculated
	Notes               string            `json:"notes" gorm:"type:text"`
	SubmittedBy         uint              `json:"submitted_by"`
	SubmittedByUser     *userModel.Users  `gorm:"foreignKey:SubmittedBy" json:"submitted_by_user,omitempty"`
	SubmittedAt         *time.Time        `json:"submitted_at,omitempty"`
	IsActive            bool              `json:"is_active" gorm:"default:true"`
}

// ReturnVehicleAssignment represents vehicles assigned for return trips
type ReturnVehicleAssignment struct {
	ID                uint              `json:"id" gorm:"primaryKey;autoIncrement"`
	CreatedAt         time.Time         `json:"created_at" gorm:"autoCreateTime"`
	ReturnTransportID uint              `json:"return_transport_id" gorm:"not null;index"`
	ReturnTransport   *ReturnTransport  `gorm:"foreignKey:ReturnTransportID" json:"return_transport,omitempty"`
	VehicleID         uint              `json:"vehicle_id" gorm:"not null"`
	Vehicle           *TransportVehicle `gorm:"foreignKey:VehicleID" json:"vehicle,omitempty"`
	// C6b: was a MySQL-only enum(...) column - switched to a plain varchar
	// so SQLite-backed tests can build this table too.
	Status            string            `json:"status" gorm:"type:varchar(30);default:'assigned'"`
	AssignedBy        uint              `json:"assigned_by" gorm:"not null"`
	AssignedByUser    *userModel.Users  `gorm:"foreignKey:AssignedBy" json:"assigned_by_user,omitempty"`
	AssignedAt        time.Time         `json:"assigned_at" gorm:"autoCreateTime"`
	CompletedAt       *time.Time        `json:"completed_at,omitempty"`
}

// ReturnDataRequest for coordinators to submit return data
type ReturnDataRequest struct {
	RouteID             int    `json:"route_id"`
	ReturnExpectedCount int    `json:"return_expected_count"`
	ExtraRidersCount    int    `json:"extra_riders_count"`
	Notes               string `json:"notes"`
}

// AssignReturnVehicleRequest for assigning vehicles to return
type AssignReturnVehicleRequest struct {
	ReturnTransportID uint `json:"return_transport_id"`
	VehicleID         uint `json:"vehicle_id"`
}

// ReturnStatusView for displaying return status
type ReturnStatusView struct {
	RouteID             uint                `json:"route_id"`
	RouteName           string              `json:"route_name"`
	ReturnExpectedCount int                 `json:"return_expected_count"`
	ExtraRidersCount    int                 `json:"extra_riders_count"`
	TotalReturnDemand   int                 `json:"total_return_demand"`
	AvailableCapacity   int                 `json:"available_capacity"`
	CapacityGap         int                 `json:"capacity_gap"`
	SubmittedBy         string              `json:"submitted_by,omitempty"`
	SubmittedAt         *time.Time          `json:"submitted_at,omitempty"`
	AssignedVehicles    []ReturnVehicleView `json:"assigned_vehicles"`
}

// ReturnVehicleView for displaying return vehicle assignments
type ReturnVehicleView struct {
	ID          uint       `json:"id"`
	VehicleID   uint       `json:"vehicle_id"`
	PlateNumber string     `json:"plate_number"`
	VehicleType string     `json:"vehicle_type"`
	Capacity    int        `json:"capacity"`
	DriverName  string     `json:"driver_name"`
	Status      string     `json:"status"`
	AssignedAt  time.Time  `json:"assigned_at"`
	CompletedAt *time.Time `json:"completed_at,omitempty"`
}

// UpdateReturnVehicleStatusRequest for updating return vehicle status
type UpdateReturnVehicleStatusRequest struct {
	Status string `json:"status"` // return_loading, return_departed, return_completed
}
