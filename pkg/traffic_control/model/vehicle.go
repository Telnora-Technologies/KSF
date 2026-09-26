package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/dbmigrate"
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
	VehicleType string                `json:"vehicle_type,omitempty"`
	Make        string                `json:"make"`
	Model       string                `json:"model"`
	Color       string                `json:"color"`
	Owner       *userModel.OtherUsers `gorm:"foreignKey:OwnerId" json:"owner,omitempty"`
	OwnerId     *uint                 `json:"owner_id,omitempty"`
	// OwnerName/OwnerContact are computed from Owner, not stored — several
	// frontend screens (LiveVehicleEntryScreen, surveillance's
	// AccessControlScreen) read them flat on the vehicle rather than
	// nested under `owner`, and the API previously never populated them,
	// so every vehicle's owner name showed blank on those screens.
	OwnerName    string `gorm:"-" json:"owner_name,omitempty"`
	OwnerContact string `gorm:"-" json:"owner_contact,omitempty"`
	// C6b: was a MySQL-only enum(...) column - switched to a plain varchar
	// so SQLite-backed tests can build this table too.
	Status       string `gorm:"type:varchar(20);default:'pending'" json:"status"`
	Notes        string `gorm:"type:text" json:"notes,omitempty"`
}

// PopulateOwnerFields fills the computed OwnerName/OwnerContact fields from
// the preloaded Owner association, if present.
func (v *Vehicle) PopulateOwnerFields() {
	if v.Owner != nil {
		v.OwnerName = v.Owner.Name
		v.OwnerContact = v.Owner.Contact
	}
}

type VehicleRequest struct {
	PlateNumber string `json:"plate_number"`
	VehicleType string `json:"vehicle_type,omitempty"`
	Make        string `json:"make"`
	Model       string `json:"model"`
	Color       string `json:"color"`
	OwnerId     *uint  `json:"owner_id,omitempty"`
	// OwnerName/OwnerContact let a caller register a vehicle against an
	// owner by name/contact directly, without first creating an OtherUsers
	// record and looking up its ID — matching what the frontend's
	// CreateVehiclePayload actually sends. When OwnerId isn't given but
	// these are, the usecase finds-or-creates the OtherUsers record.
	OwnerName    string `json:"owner_name,omitempty"`
	OwnerContact string `json:"owner_contact,omitempty"`
	Notes        string `json:"notes,omitempty"`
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
	ExitTime     *time.Time `json:"exit_time,omitempty"`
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
	dbmigrate.Check(database.GetDB().AutoMigrate(&Vehicle{}))
	dbmigrate.Check(database.GetDB().AutoMigrate(&VehicleActivity{}))
}
