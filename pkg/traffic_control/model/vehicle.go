package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
)

// VehicleStatus is the clearance state of a registered vehicle at entry
// checkpoints — set by whoever logs/reviews the vehicle (Access Control,
// Traffic Unit, QRF), not a fixed/derived value.
const (
	VehicleStatusPending = "pending"
	VehicleStatusCleared = "cleared"
	VehicleStatusBlocked = "blocked"
)

var ValidVehicleStatuses = []string{VehicleStatusPending, VehicleStatusCleared, VehicleStatusBlocked}

func IsValidVehicleStatus(status string) bool {
	for _, s := range ValidVehicleStatuses {
		if s == status {
			return true
		}
	}
	return false
}

// Vehicle represents a vehicle registered in the system
type Vehicle struct {
	ID          uint                  `json:"id,omitempty"`
	CreatedAt   time.Time             `json:"created_at"`
	UpdatedAt   time.Time             `json:"updated_at"`
	PlateNumber string                `gorm:"not null;unique" json:"plate_number"`
	Make        string                `json:"make"`
	Model       string                `json:"model"`
	Color       string                `json:"color"`
	Owner       *userModel.OtherUsers `gorm:"foreignKey:OwnerId" json:"owner,omitempty"`
	OwnerId     *uint                 `json:"owner_id,omitempty"`
	Status      string                `gorm:"type:enum('pending','cleared','blocked');default:'pending'" json:"status"`
}

type VehicleRequest struct {
	PlateNumber string `json:"plate_number"`
	Make        string `json:"make"`
	Model       string `json:"model"`
	Color       string `json:"color"`
	OwnerId     *uint  `json:"owner_id,omitempty"`
}

func (v VehicleRequest) Validate() error {
	return validation.ValidateStruct(&v,
		validation.Field(&v.PlateNumber, validation.Required),
	)
}

// VehicleActivity represents a vehicle entry or exit record
type VehicleActivity struct {
	ID           uint       `json:"id,omitempty"`
	CreatedAt    time.Time  `json:"created_at"`
	UpdatedAt    time.Time  `json:"updated_at"`
	Vehicle      *Vehicle   `gorm:"foreignKey:VehicleID" json:"vehicle,omitempty"`
	VehicleID    uint       `gorm:"not null;index" json:"vehicle_id"`
	ActivityType string     `gorm:"not null" json:"activity_type"` // "entry" or "exit"
	EntryTime    time.Time  `gorm:"not null" json:"entry_time"`
	ExitTime     *time.Time `json:"exit_time,omitempty"`
	Location     string     `json:"location,omitempty"` // Optional location/checkpoint name
	Notes        string     `gorm:"type:text" json:"notes,omitempty"`
}

// VehicleActivityRequest for creating a new activity
type VehicleActivityRequest struct {
	VehicleID    uint       `json:"vehicle_id"`
	ActivityType string     `json:"activity_type"` // "entry" or "exit"
	EntryTime    *time.Time `json:"entry_time,omitempty"`
	Location     string     `json:"location,omitempty"`
	Notes        string     `json:"notes,omitempty"`
}

// VehicleActivityStatistics contains aggregated stats for a vehicle
type VehicleActivityStatistics struct {
	VehicleID       uint       `json:"vehicle_id"`
	PlateNumber     string     `json:"plate_number"`
	TotalEntries    int64      `json:"total_entries"`
	TotalExits      int64      `json:"total_exits"`
	CurrentlyInside bool       `json:"currently_inside"` // true if last activity was entry without exit
	LastEntryTime   *time.Time `json:"last_entry_time,omitempty"`
	LastExitTime    *time.Time `json:"last_exit_time,omitempty"`
}

func (v VehicleActivityRequest) Validate() error {
	return validation.ValidateStruct(&v,
		validation.Field(&v.VehicleID, validation.Required),
		validation.Field(&v.ActivityType,
			validation.Required,
			validation.In("entry", "exit"),
		),
	)
}

func InitVehicle() {
	database.GetDB().AutoMigrate(&Vehicle{})
	database.GetDB().AutoMigrate(&VehicleActivity{})
}
