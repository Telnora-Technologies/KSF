package model

import (
	"fmt"
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/dbmigrate"
)

// VIPVehicle represents a VIP vehicle in the system
type VIPVehicle struct {
	ID        uint      `json:"id,omitempty"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`

	// Vehicle identification
	PlateNumber  string `gorm:"unique;not null" json:"plate_number"`
	VehicleType  string `gorm:"not null" json:"vehicle_type"` // Sedan, SUV, Van, Bus, Motorcycle, etc.
	VehicleMake  string `json:"vehicle_make,omitempty"`       // Toyota, Mercedes, BMW, etc.
	VehicleModel string `json:"vehicle_model,omitempty"`      // Camry, S-Class, X5, etc.
	VehicleColor string `json:"vehicle_color,omitempty"`      // Black, White, Silver, etc.
	VehicleYear  uint   `json:"vehicle_year,omitempty"`       // Year of manufacture

	// Owner information
	// VipMemberId links this vehicle to a real VIP directory entry, when the
	// vehicle was registered together with its owner through the merged
	// VIP form (Admin/Access Control only - Traffic Unit's own standalone
	// vehicle registration never sets this, by design: that path keeps its
	// existing, deliberately narrower access, no VIP-directory write needed).
	// Nullable so every pre-existing, unlinked vehicle stays exactly as-is.
	VipMemberId      *uint      `gorm:"index" json:"vip_member_id,omitempty"`
	VipMember        *VipMember `gorm:"foreignKey:VipMemberId" json:"vip_member,omitempty"`
	OwnerName        string `gorm:"not null" json:"owner_name"`
	OwnerPhone       string `json:"owner_phone,omitempty"`
	OwnerEmail       string `json:"owner_email,omitempty"`
	OwnerAddress     string `json:"owner_address,omitempty"`
	OwnerTitle       string `json:"owner_title,omitempty"`       // Pastor, Bishop, etc.
	OwnerAffiliation string `json:"owner_affiliation,omitempty"` // Department/Ministry affiliation

	// Driver information (if different from owner)
	DriverName  string `json:"driver_name,omitempty"`
	DriverPhone string `json:"driver_phone,omitempty"`

	// VIP classification
	VIPLevel    string `gorm:"default:'standard'" json:"vip_level"` // standard, priority, vvip
	AccessAreas string `json:"access_areas,omitempty"`              // Comma-separated allowed parking areas
	ParkingSlot string `json:"parking_slot,omitempty"`              // Reserved parking slot number
	IsMotorcade bool   `gorm:"default:false" json:"is_motorcade"`   // Part of a motorcade
	MotorcadeID string `json:"motorcade_id,omitempty"`              // Group ID for motorcade vehicles

	// Status tracking
	Status        string     `gorm:"default:'active'" json:"status"`      // active, inactive, blacklisted, expired
	IsOnPremises  bool       `gorm:"default:false" json:"is_on_premises"` // Currently on premises
	LastEntryTime *time.Time `json:"last_entry_time,omitempty"`           // Last entry timestamp
	LastExitTime  *time.Time `json:"last_exit_time,omitempty"`            // Last exit timestamp
	EntryGate     string     `json:"entry_gate,omitempty"`                // Last entry gate
	ExitGate      string     `json:"exit_gate,omitempty"`                 // Last exit gate
	ExpiresAt     *time.Time `json:"expires_at,omitempty"`                // Optional expiration date

	// Metadata
	Photo string `json:"photo,omitempty"` // Vehicle photo URL
	Notes string `gorm:"type:text" json:"notes,omitempty"`
	Tags  string `json:"tags,omitempty"` // Comma-separated tags for quick filtering

	// Audit fields
	RegisteredBy   *userModel.Users `gorm:"foreignKey:RegisteredById" json:"registered_by,omitempty"`
	RegisteredById uint             `gorm:"not null" json:"registered_by_id"`
	VehicleCode    string           `gorm:"unique" json:"vehicle_code,omitempty"` // Auto-generated unique code
}

// VIPVehicleRequest for creating/updating a VIP vehicle
type VIPVehicleRequest struct {
	VipMemberId      *uint      `json:"vip_member_id,omitempty"`
	PlateNumber      string     `json:"plate_number"`
	VehicleType      string     `json:"vehicle_type"`
	VehicleMake      string     `json:"vehicle_make,omitempty"`
	VehicleModel     string     `json:"vehicle_model,omitempty"`
	VehicleColor     string     `json:"vehicle_color,omitempty"`
	VehicleYear      uint       `json:"vehicle_year,omitempty"`
	OwnerName        string     `json:"owner_name"`
	OwnerPhone       string     `json:"owner_phone,omitempty"`
	OwnerEmail       string     `json:"owner_email,omitempty"`
	OwnerAddress     string     `json:"owner_address,omitempty"`
	OwnerTitle       string     `json:"owner_title,omitempty"`
	OwnerAffiliation string     `json:"owner_affiliation,omitempty"`
	DriverName       string     `json:"driver_name,omitempty"`
	DriverPhone      string     `json:"driver_phone,omitempty"`
	VIPLevel         string     `json:"vip_level,omitempty"`
	AccessAreas      string     `json:"access_areas,omitempty"`
	ParkingSlot      string     `json:"parking_slot,omitempty"`
	IsMotorcade      bool       `json:"is_motorcade,omitempty"`
	MotorcadeID      string     `json:"motorcade_id,omitempty"`
	ExpiresAt        *time.Time `json:"expires_at,omitempty"`
	Photo            string     `json:"photo,omitempty"`
	Notes            string     `json:"notes,omitempty"`
	Tags             string     `json:"tags,omitempty"`
}

func (v VIPVehicleRequest) Validate() error {
	return validation.ValidateStruct(&v,
		validation.Field(&v.PlateNumber, validation.Required, validation.Length(2, 20)),
		validation.Field(&v.VehicleType, validation.Required),
		validation.Field(&v.OwnerName, validation.Required, validation.Length(2, 100)),
	)
}

// VIPVehicleActivityType defines types of vehicle activities
type VIPVehicleActivityType string

const (
	VEHICLE_ACTIVITY_ENTRY      VIPVehicleActivityType = "entry"
	VEHICLE_ACTIVITY_EXIT       VIPVehicleActivityType = "exit"
	VEHICLE_ACTIVITY_REGISTERED VIPVehicleActivityType = "registered"
	VEHICLE_ACTIVITY_UPDATED    VIPVehicleActivityType = "updated"
	VEHICLE_ACTIVITY_BLOCKED    VIPVehicleActivityType = "blocked"
	VEHICLE_ACTIVITY_UNBLOCKED  VIPVehicleActivityType = "unblocked"
)

// VIPVehicleActivity tracks vehicle entry/exit activities
type VIPVehicleActivity struct {
	ID            uint                   `json:"id,omitempty"`
	CreatedAt     time.Time              `json:"created_at"`
	VehicleID     uint                   `gorm:"not null" json:"vehicle_id"`
	Vehicle       *VIPVehicle            `gorm:"foreignKey:VehicleID" json:"vehicle,omitempty"`
	ActivityType  VIPVehicleActivityType `gorm:"not null" json:"activity_type"`
	Gate          string                 `json:"gate,omitempty"` // Entry/exit gate
	PerformedBy   *userModel.Users       `gorm:"foreignKey:PerformedById" json:"performed_by,omitempty"`
	PerformedById uint                   `gorm:"not null" json:"performed_by_id"`
	Notes         string                 `gorm:"type:text" json:"notes,omitempty"`
	Location      string                 `json:"location,omitempty"` // GPS coordinates or area name
}

// MarkEntryRequest for marking vehicle entry
type MarkEntryRequest struct {
	Gate     string `json:"gate,omitempty"`
	Notes    string `json:"notes,omitempty"`
	Location string `json:"location,omitempty"`
}

// MarkExitRequest for marking vehicle exit
type MarkExitRequest struct {
	Gate     string `json:"gate,omitempty"`
	Notes    string `json:"notes,omitempty"`
	Location string `json:"location,omitempty"`
}

// GenerateVehicleCode generates a unique vehicle code
func (v *VIPVehicle) GenerateVehicleCode() {
	if v.ID > 0 {
		year, month, day := v.CreatedAt.Date()
		v.VehicleCode = fmt.Sprintf("VEH-%04d%02d%02d-%04d", year, month, day, v.ID%10000)
	}
}

// InitVIPVehicle migrates VIPVehicle and VIPVehicleActivity tables
func InitVIPVehicle() {
	// One table at a time: a list stops at the first failure and leaves the rest unbuilt.
	dbmigrate.Check(database.GetDB().AutoMigrate(&VIPVehicle{}))
	dbmigrate.Check(database.GetDB().AutoMigrate(&VIPVehicleActivity{}))
}
