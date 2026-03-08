package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
)

// GeoPoint represents a coordinate pair
type GeoPoint struct {
	Longitude float64 `json:"longitude"`
	Latitude  float64 `json:"latitude"`
}

// ParkingZone represents a controlled parking area
type ParkingZone struct {
	ID        uint             `json:"id,omitempty"`
	CreatedAt time.Time        `json:"created_at"`
	UpdatedAt time.Time        `json:"updated_at"`
	Name      string           `gorm:"not null;unique" json:"name"`
	Address   string           `gorm:"not null" json:"address"`
	Location  GeoPoint         `gorm:"embedded" json:"location"`
	Creator   *userModel.Users `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId uint             `gorm:"not null" json:"creator_id"`
	Capacity  int              `gorm:"default:0" json:"capacity"`
	Occupied  int              `gorm:"default:0" json:"occupied"`
	IsOpen    bool             `gorm:"default:true" json:"is_open"`
}

// ParkingZoneRequest is the create payload
type ParkingZoneRequest struct {
	Name     string   `json:"name"`
	Address  string   `json:"address"`
	Location GeoPoint `json:"location"`
	Capacity int      `json:"capacity"`
}

func (p ParkingZoneRequest) Validate() error {
	return validation.ValidateStruct(&p,
		validation.Field(&p.Name, validation.Required),
		validation.Field(&p.Address, validation.Required),
		validation.Field(&p.Capacity, validation.Min(0)),
	)
}

// ParkingZoneAssignment links a Vehicle to a ParkingZone with times
type ParkingZoneAssignment struct {
	ID        uint         `json:"id,omitempty"`
	CreatedAt time.Time    `json:"created_at"`
	UpdatedAt time.Time    `json:"updated_at"`
	Zone      *ParkingZone `gorm:"foreignKey:ZoneID" json:"zone,omitempty"`
	ZoneID    uint         `gorm:"index" json:"zone_id"`
	Vehicle   *Vehicle     `gorm:"foreignKey:VehicleID" json:"vehicle,omitempty"`
	VehicleID uint         `gorm:"index" json:"vehicle_id"`
	EntryTime time.Time    `json:"entry_time"`
	ExitTime  *time.Time   `json:"exit_time,omitempty"`
}

// NumberPlateHistoryResponse wraps a vehicle, its owner, and their parking history
type NumberPlateHistoryResponse struct {
	Vehicle Vehicle                 `json:"vehicle"`
	Owner   userModel.OtherUsers    `json:"owner"`
	History []ParkingZoneAssignment `json:"history"`
}

// CreateAssignmentRequest payload for creating an assignment (entry)
type CreateAssignmentRequest struct {
	ZoneID    uint       `json:"zone_id"`
	VehicleID uint       `json:"vehicle_id"`
	EntryTime *time.Time `json:"entry_time,omitempty"`
}

func (r CreateAssignmentRequest) Validate() error {
	return validation.ValidateStruct(&r,
		validation.Field(&r.ZoneID, validation.Required),
		validation.Field(&r.VehicleID, validation.Required),
	)
}

// ExitAssignmentRequest payload for marking exit time
type ExitAssignmentRequest struct {
	ExitTime *time.Time `json:"exit_time,omitempty"`
}

// Init migrates ParkingZone related tables
func Init() {
	db := database.GetDB()
	db.AutoMigrate(&ParkingZone{})
	db.AutoMigrate(&ParkingZoneAssignment{})
}
