package model

import (
	"time"

	"gorm.io/gorm"
)

// ParkingZoneType defines the main parking zone (Traffic or Access)
type ParkingZoneType string

const (
	TRAFFIC_ZONE ParkingZoneType = "TRAFFIC"
	ACCESS_ZONE  ParkingZoneType = "ACCESS"
)

// TrafficSubZone defines Traffic-specific sub-zones
type TrafficSubZone string

const (
	ZONE_A        TrafficSubZone = "A"
	ZONE_B        TrafficSubZone = "B"
	ZONE_C        TrafficSubZone = "C"
	ZONE_OVERFLOW TrafficSubZone = "OVERFLOW"
	ZONE_DROPOFF  TrafficSubZone = "DROP_OFF"
)

// AccessSubZone defines Access-specific sub-zones
type AccessSubZone string

const (
	ACCESS_VIP           AccessSubZone = "VIP"
	ACCESS_STAFF         AccessSubZone = "STAFF"
	ACCESS_MEDIA         AccessSubZone = "MEDIA"
	ACCESS_SPECIAL_GUEST AccessSubZone = "SPECIAL_GUEST"
	ACCESS_PERFORMER     AccessSubZone = "PERFORMER"
	ACCESS_ARTIST        AccessSubZone = "ARTIST"
)

// ParkingStatus defines the status of a parking record
type ParkingStatus string

const (
	STATUS_ARRIVED ParkingStatus = "ARRIVED"
	STATUS_PARKED  ParkingStatus = "PARKED"
	STATUS_EXITED  ParkingStatus = "EXITED"
)

// VehicleCategory defines the category of vehicle (optional)
type VehicleCategory string

const (
	CATEGORY_VIP       VehicleCategory = "VIP"
	CATEGORY_STAFF     VehicleCategory = "STAFF"
	CATEGORY_VISITOR   VehicleCategory = "VISITOR"
	CATEGORY_PERFORMER VehicleCategory = "PERFORMER"
	CATEGORY_ARTIST    VehicleCategory = "ARTIST"
	CATEGORY_MEDIA     VehicleCategory = "MEDIA"
	CATEGORY_GUEST     VehicleCategory = "SPECIAL_GUEST"
)

// ParkingRecord represents a single parking transaction
type ParkingRecord struct {
	ID          uint            `gorm:"primaryKey"`
	MainZone    ParkingZoneType `gorm:"index;type:varchar(20)"`
	SubZone     string          `gorm:"type:varchar(50)"` // Can be Traffic or Access sub-zone
	TimeIn      time.Time       `gorm:"index"`
	TimeOut     *time.Time
	Status      ParkingStatus    `gorm:"type:varchar(20)"`
	PlateNumber *string          `gorm:"index;type:varchar(20)"`
	Category    *VehicleCategory `gorm:"type:varchar(50)"`
	HandledBy   string           `gorm:"type:varchar(255)"` // Officer name/ID
	Notes       *string          `gorm:"type:text"`
	CreatedAt   time.Time        `gorm:"autoCreateTime"`
	UpdatedAt   time.Time        `gorm:"autoUpdateTime"`
	DeletedAt   gorm.DeletedAt   `gorm:"index"`
}

// TableName specifies the table name for ParkingRecord
func (ParkingRecord) TableName() string {
	return "parking_records"
}

// TrafficParking represents traffic officer's parking operations
type TrafficParking struct {
	ID          uint           `gorm:"primaryKey"`
	OfficerID   string         `gorm:"index;type:varchar(255)"` // Traffic Officer ID
	OfficerName string         `gorm:"type:varchar(255)"`
	RecordID    uint           `gorm:"foreignKey:RecordID;references:ID;onDelete:CASCADE"` // Link to ParkingRecord
	RecordID_FK uint           // Foreign key
	SubZone     TrafficSubZone `gorm:"type:varchar(50)"`
	CreatedAt   time.Time      `gorm:"autoCreateTime"`
	UpdatedAt   time.Time      `gorm:"autoUpdateTime"`
	DeletedAt   gorm.DeletedAt `gorm:"index"`
}

// TableName specifies the table name for TrafficParking
func (TrafficParking) TableName() string {
	return "traffic_parking"
}

// AccessParking represents access officer's parking operations
type AccessParking struct {
	ID          uint           `gorm:"primaryKey"`
	OfficerID   string         `gorm:"index;type:varchar(255)"` // Access Officer ID
	OfficerName string         `gorm:"type:varchar(255)"`
	RecordID    uint           `gorm:"foreignKey:RecordID;references:ID;onDelete:CASCADE"` // Link to ParkingRecord
	RecordID_FK uint           // Foreign key
	SubZone     AccessSubZone  `gorm:"type:varchar(50)"`
	CreatedAt   time.Time      `gorm:"autoCreateTime"`
	UpdatedAt   time.Time      `gorm:"autoUpdateTime"`
	DeletedAt   gorm.DeletedAt `gorm:"index"`
}

// TableName specifies the table name for AccessParking
func (AccessParking) TableName() string {
	return "access_parking"
}

// ParkingRequest DTO for creating a parking record
type ParkingRequest struct {
	MainZone    ParkingZoneType  `json:"main_zone" validate:"required,oneof=TRAFFIC ACCESS"`
	SubZone     string           `json:"sub_zone" validate:"required"`
	PlateNumber *string          `json:"plate_number"`
	Category    *VehicleCategory `json:"category"`
	HandledBy   string           `json:"handled_by"` // Auto-filled from logged-in officer, optional in request
	Notes       *string          `json:"notes"`
}

// ParkingResponse DTO for returning parking record
type ParkingResponse struct {
	ID          uint       `json:"id"`
	MainZone    string     `json:"main_zone"`
	SubZone     string     `json:"sub_zone"`
	TimeIn      time.Time  `json:"time_in"`
	TimeOut     *time.Time `json:"time_out,omitempty"`
	Status      string     `json:"status"`
	PlateNumber *string    `json:"plate_number,omitempty"`
	Category    *string    `json:"category,omitempty"`
	HandledBy   string     `json:"handled_by"`
	Notes       *string    `json:"notes,omitempty"`
	CreatedAt   time.Time  `json:"created_at"`
	UpdatedAt   time.Time  `json:"updated_at"`
}

// StatusUpdateRequest DTO for updating parking status
type StatusUpdateRequest struct {
	Status ParkingStatus `json:"status" validate:"required,oneof=ARRIVED PARKED EXITED"`
	Notes  *string       `json:"notes"`
}

// ParkingSummary DTO for parking statistics
type ParkingSummary struct {
	TotalRecords     int64            `json:"total_records"`
	TrafficZoneCount int64            `json:"traffic_zone_count"`
	AccessZoneCount  int64            `json:"access_zone_count"`
	CurrentlyParked  int64            `json:"currently_parked"`
	TrafficCounts    map[string]int64 `json:"traffic_counts"`
	AccessCounts     map[string]int64 `json:"access_counts"`
}
