package model

import (
	"fmt"
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/dbmigrate"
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
	// IsFull: the officers on the zone said it is full. Other zones keep taking cars; the
	// alert tells people which zones still have room. FullNote is what the officer wrote,
	// RouteTo the zone ids they chose to send cars to (empty = every other zone with room).
	IsFull   bool       `gorm:"default:false" json:"is_full"`
	FullNote string     `gorm:"type:text" json:"full_note,omitempty"`
	FullAt   *time.Time `json:"full_at,omitempty"`
	RouteTo  string     `gorm:"type:varchar(255)" json:"-"`
	// RouteToZones is worked out when the zone is read (not stored): the zones cars can go to.
	RouteToZones []ZoneRoute `gorm:"-" json:"route_to_zones,omitempty"`
	// OverBy is worked out when the zone is read (not stored): how many cars are parked beyond
	// the capacity the Traffic Team Lead set. Officers may record a count above capacity.
	OverBy int `gorm:"-" json:"over_by,omitempty"`
}

// ZoneRoute is one zone cars can be sent to, with how many spaces it has left (-1 = no limit set).
type ZoneRoute struct {
	ID         uint   `json:"id"`
	Name       string `json:"name"`
	SpacesLeft int    `json:"spaces_left"`
}

// ParkingZoneLog is one entry in a zone`s history: a count update, a "full" or a reopen -
// the record of how the zone filled up during an operation.
type ParkingZoneLog struct {
	ID        uint             `json:"id"`
	CreatedAt time.Time        `json:"created_at"`
	ZoneID    uint             `gorm:"index" json:"zone_id"`
	Event     string           `gorm:"type:varchar(20)" json:"event"` // count | full | reopen
	Count     int              `json:"count"`
	Capacity  int              `json:"capacity"`
	Note      string           `gorm:"type:text" json:"note,omitempty"`
	ByUserID  uint             `gorm:"index" json:"by_user_id"`
	ByUser    *userModel.Users `gorm:"foreignKey:ByUserID" json:"by_user,omitempty"`
}

// ZoneCountRequest: the officers say how many cars are parked in the zone right now.
type ZoneCountRequest struct {
	Count int    `json:"count"`
	Note  string `json:"note"`
}

func (z ZoneCountRequest) Validate() error {
	return validation.ValidateStruct(&z,
		validation.Field(&z.Count, validation.Min(0)),
		validation.Field(&z.Note, validation.Length(0, 500)),
	)
}

// ZoneFullRequest marks a zone full. RouteTo optionally names the zones to send cars to.
type ZoneFullRequest struct {
	Note    string `json:"note"`
	RouteTo []uint `json:"route_to"`
}

func (z ZoneFullRequest) Validate() error {
	return validation.ValidateStruct(&z, validation.Field(&z.Note, validation.Length(0, 500)))
}

// ZoneReopenRequest reopens a full zone.
type ZoneReopenRequest struct {
	Note string `json:"note"`
	// Count (optional) is how many cars are parked now, so a zone is never reopened while it
	// still sits at capacity.
	Count *int `json:"count,omitempty"`
}

func (z ZoneReopenRequest) Validate() error {
	if z.Count != nil && *z.Count < 0 {
		return fmt.Errorf("the count cannot be negative")
	}
	return validation.ValidateStruct(&z, validation.Field(&z.Note, validation.Length(0, 500)))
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

// ZoneOfficerAssignment rosters a Traffic Unit officer onto a parking zone
// for their shift â€” assigned by their team lead, not tied to shift check-in
// itself (owner decision: a standing assignment the lead sets independently).
// An officer covers one zone at a time; assigning them to a new one replaces
// this row rather than stacking (see AssignOfficerToZone).
type ZoneOfficerAssignment struct {
	ID             uint             `json:"id,omitempty"`
	CreatedAt      time.Time        `json:"created_at"`
	UpdatedAt      time.Time        `json:"updated_at"`
	Zone           *ParkingZone     `gorm:"foreignKey:ZoneID" json:"zone,omitempty"`
	ZoneID         uint             `gorm:"index" json:"zone_id"`
	Officer        *userModel.Users `gorm:"foreignKey:OfficerID" json:"officer,omitempty"`
	OfficerID      uint             `gorm:"index" json:"officer_id"`
	AssignedBy     uint             `json:"assigned_by"`
	AssignedByUser *userModel.Users `gorm:"foreignKey:AssignedBy" json:"assigned_by_user,omitempty"`
	IsActive       bool             `gorm:"default:true" json:"is_active"`
	AssignedAt     time.Time        `json:"assigned_at"`
}

// AssignZoneOfficerRequest rosters an officer onto a zone.
type AssignZoneOfficerRequest struct {
	OfficerID uint `json:"officer_id"`
}

func (a AssignZoneOfficerRequest) Validate() error {
	return validation.ValidateStruct(&a,
		validation.Field(&a.OfficerID, validation.Required),
	)
}

// NumberPlateHistoryResponse wraps a vehicle, its owner, and their parking history
type NumberPlateHistoryResponse struct {
	Vehicle Vehicle                 `json:"vehicle"`
	Owner   userModel.OtherUsers    `json:"owner"`
	History []ParkingZoneAssignment `json:"history"`
}

// PlateCheckVehicleInfo/PlateCheckOwnerInfo/PlateCheckResponse mirror the
// frontend's PlateCheckResponse type exactly (frontend/src/types/index.ts) â€”
// a checkpoint-style "can this plate through" answer, not the full
// vehicle+owner+history record NumberPlateHistoryResponse returns.
type PlateCheckVehicleInfo struct {
	ID           uint   `json:"id"`
	PlateNumber  string `json:"plate_number"`
	Make         string `json:"make"`
	Model        string `json:"model"`
	Color        string `json:"color"`
	OwnerName    string `json:"owner_name,omitempty"`
	OwnerContact string `json:"owner_contact,omitempty"`
}

type PlateCheckOwnerInfo struct {
	ID      uint   `json:"id"`
	Name    string `json:"name"`
	Contact string `json:"contact"`
	Photo   string `json:"photo,omitempty"`
	Tag     string `json:"tag"`
}

type PlateCheckResponse struct {
	Authorized      bool                   `json:"authorized"`
	IsRegistered    bool                   `json:"is_registered"`
	IsBlacklisted   bool                   `json:"is_blacklisted"`
	BlacklistReason string                 `json:"blacklist_reason,omitempty"`
	Vehicle         *PlateCheckVehicleInfo `json:"vehicle,omitempty"`
	Owner           *PlateCheckOwnerInfo   `json:"owner,omitempty"`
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
	dbmigrate.Check(db.AutoMigrate(&ParkingZone{}))
	dbmigrate.Check(db.AutoMigrate(&ParkingZoneAssignment{}))
	dbmigrate.Check(db.AutoMigrate(&ZoneOfficerAssignment{}))
	dbmigrate.Check(db.AutoMigrate(&ParkingZoneLog{}))
}

