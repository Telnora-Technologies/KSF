package model

import (
	"time"

	userModel "github.com/ksf-service/pkg/users/model"
)

// TransportVehicle represents a vehicle in the transport fleet
type TransportVehicle struct {
	ID              uint             `json:"id" gorm:"primaryKey;autoIncrement"`
	CreatedAt       time.Time        `json:"created_at" gorm:"autoCreateTime"`
	UpdatedAt       time.Time        `json:"updated_at" gorm:"autoUpdateTime"`
	PlateNumber     string           `json:"plate_number" gorm:"not null;unique"`
	VehicleType     string           `json:"vehicle_type" gorm:"not null"` // bus, van, car, etc.
	Make            string           `json:"make"`
	Model           string           `json:"model"`
	Year            int              `json:"year"`
	Color           string           `json:"color"`
	Capacity        int              `json:"capacity" gorm:"not null;default:0"`
	// Drivers are external people, not app users (see project-workforce-meaning) -
	// name/phone are plain fields, not a link to an account. DriverID/Driver are
	// kept only for the rare case a driver also happens to have an app account;
	// nothing requires it.
	DriverName      string           `json:"driver_name"`
	DriverPhone     string           `json:"driver_phone"`
	DriverID        *uint            `json:"driver_id,omitempty"`
	Driver          *userModel.Users `gorm:"foreignKey:DriverID" json:"driver,omitempty"`
	IsActive        bool             `json:"is_active" gorm:"default:true"`
	VehicleImageURL string           `json:"vehicle_image_url" gorm:"type:varchar(2048)"`
	Notes           string           `json:"notes" gorm:"type:text"`
	CreatedBy       uint             `json:"created_by" gorm:"not null"`
	CreatedByUser   *userModel.Users `gorm:"foreignKey:CreatedBy" json:"created_by_user,omitempty"`
}

// TransportVehicleRequest for creating/updating vehicles
type TransportVehicleRequest struct {
	PlateNumber string `json:"plate_number"`
	VehicleType string `json:"vehicle_type"`
	Make        string `json:"make"`
	Model       string `json:"model"`
	Year        int    `json:"year"`
	Color       string `json:"color"`
	Capacity    int    `json:"capacity"`
	DriverName  string `json:"driver_name"`
	DriverPhone string `json:"driver_phone"`
	DriverID    *uint  `json:"driver_id"`
	Notes       string `json:"notes"`
}

// VehicleListView for fleet display
type VehicleListView struct {
	ID              uint   `json:"id"`
	PlateNumber     string `json:"plate_number"`
	VehicleType     string `json:"vehicle_type"`
	Make            string `json:"make"`
	Model           string `json:"model"`
	Capacity        int    `json:"capacity"`
	DriverName      string `json:"driver_name"`
	IsActive        bool   `json:"is_active"`
	VehicleImageURL string `json:"vehicle_image_url"`
	CurrentStatus   string `json:"current_status"` // Assigned, Available, etc.
}

// VehicleHistoryView shows assignment history
type VehicleHistoryView struct {
	VehicleID   uint                       `json:"vehicle_id"`
	PlateNumber string                     `json:"plate_number"`
	Assignments []VehicleAssignmentHistory `json:"assignments"`
}

// VehicleAssignmentHistory represents a single assignment record
type VehicleAssignmentHistory struct {
	ID          uint       `json:"id"`
	RouteName   string     `json:"route_name"`
	ProgramName string     `json:"program_name"`
	ProgramDate time.Time  `json:"program_date"`
	AssignedAt  time.Time  `json:"assigned_at"`
	CompletedAt *time.Time `json:"completed_at,omitempty"`
	Status      string     `json:"status"`
}
