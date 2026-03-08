package model

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"math"
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
)

// GeofenceType defines the type of geofence
type GeofenceType string

const (
	GEOFENCE_TYPE_CIRCLE  GeofenceType = "circle"
	GEOFENCE_TYPE_POLYGON GeofenceType = "polygon"
)

// GeofenceStatus defines the status of a geofence
type GeofenceStatus string

const (
	GEOFENCE_STATUS_ACTIVE   GeofenceStatus = "active"
	GEOFENCE_STATUS_INACTIVE GeofenceStatus = "inactive"
)

// GeoPoint represents a geographic coordinate
type GeoPoint struct {
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
}

// GeoPolygon is a custom type for storing polygon coordinates
type GeoPolygon []GeoPoint

// Scan implements the sql.Scanner interface
func (g *GeoPolygon) Scan(value interface{}) error {
	bytes, ok := value.([]byte)
	if !ok {
		return fmt.Errorf("type assertion to []byte failed")
	}
	return json.Unmarshal(bytes, &g)
}

// Value implements the driver.Valuer interface
func (g GeoPolygon) Value() (driver.Value, error) {
	return json.Marshal(g)
}

// GeofenceZone represents a geofenced area
type GeofenceZone struct {
	ID          uint             `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt   time.Time        `bson:"created_at" json:"created_at"`
	UpdatedAt   time.Time        `bson:"updated_at" json:"updated_at"`
	Name        string           `gorm:"not null;unique" bson:"name" json:"name"`
	Description string           `gorm:"not null" bson:"description" json:"description"`
	Type        GeofenceType     `gorm:"not null" bson:"type" json:"type"`
	Status      GeofenceStatus   `gorm:"not null;default:'active'" bson:"status" json:"status"`
	Creator     *userModel.Users `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId   uint             `gorm:"not null" bson:"creator_id" json:"creator_id"`

	// For Circle type
	CenterLatitude  *float64 `gorm:"default:null" json:"center_latitude,omitempty" bson:"center_latitude,omitempty"`
	CenterLongitude *float64 `gorm:"default:null" json:"center_longitude,omitempty" bson:"center_longitude,omitempty"`
	Radius          *float64 `gorm:"default:null" json:"radius,omitempty" bson:"radius,omitempty"` // in meters

	// For Polygon type
	Polygon GeoPolygon `gorm:"type:json" json:"polygon,omitempty" bson:"polygon,omitempty"`

	// Additional metadata
	Color           string `json:"color" bson:"color"` // Hex color for map visualization
	IsRestricted    bool   `gorm:"default:false" json:"is_restricted" bson:"is_restricted"`
	AlertOnEntry    bool   `gorm:"default:false" json:"alert_on_entry" bson:"alert_on_entry"`
	AlertOnExit     bool   `gorm:"default:false" json:"alert_on_exit" bson:"alert_on_exit"`
	NotificationMsg string `gorm:"type:text" json:"notification_msg,omitempty" bson:"notification_msg,omitempty"`
}

// GeofenceAlert represents an alert triggered when someone enters/exits a geofence
type GeofenceAlert struct {
	ID             uint             `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt      time.Time        `bson:"created_at" json:"created_at"`
	UpdatedAt      time.Time        `bson:"updated_at" json:"updated_at"`
	GeofenceId     uint             `gorm:"not null" bson:"geofence_id" json:"geofence_id"`
	Geofence       *GeofenceZone    `gorm:"foreignKey:GeofenceId" json:"geofence,omitempty"`
	UserId         uint             `gorm:"not null" bson:"user_id" json:"user_id"`
	User           *userModel.Users `gorm:"foreignKey:UserId" json:"user,omitempty"`
	EventType      string           `gorm:"not null" bson:"event_type" json:"event_type"` // "entry" or "exit"
	Latitude       float64          `gorm:"not null" json:"latitude" bson:"latitude"`
	Longitude      float64          `gorm:"not null" json:"longitude" bson:"longitude"`
	IsAcknowledged bool             `gorm:"default:false" json:"is_acknowledged" bson:"is_acknowledged"`
}

// UserGeofenceStatus tracks which users are currently inside which geofences
type UserGeofenceStatus struct {
	ID         uint             `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt  time.Time        `bson:"created_at" json:"created_at"`
	UpdatedAt  time.Time        `bson:"updated_at" json:"updated_at"`
	UserId     uint             `gorm:"not null;uniqueIndex:idx_user_geofence" bson:"user_id" json:"user_id"`
	User       *userModel.Users `gorm:"foreignKey:UserId" json:"user,omitempty"`
	GeofenceId uint             `gorm:"not null;uniqueIndex:idx_user_geofence" bson:"geofence_id" json:"geofence_id"`
	Geofence   *GeofenceZone    `gorm:"foreignKey:GeofenceId" json:"geofence,omitempty"`
	IsInside   bool             `gorm:"default:false" json:"is_inside" bson:"is_inside"`
	EntryTime  *time.Time       `json:"entry_time,omitempty" bson:"entry_time,omitempty"`
	ExitTime   *time.Time       `json:"exit_time,omitempty" bson:"exit_time,omitempty"`
}

// Request/Response structs

type CreateGeofenceRequest struct {
	Name            string       `json:"name"`
	Description     string       `json:"description"`
	Type            GeofenceType `json:"type"`
	CenterLatitude  *float64     `json:"center_latitude,omitempty"`
	CenterLongitude *float64     `json:"center_longitude,omitempty"`
	Radius          *float64     `json:"radius,omitempty"`
	Polygon         []GeoPoint   `json:"polygon,omitempty"`
	Color           string       `json:"color"`
	IsRestricted    bool         `json:"is_restricted"`
	AlertOnEntry    bool         `json:"alert_on_entry"`
	AlertOnExit     bool         `json:"alert_on_exit"`
	NotificationMsg string       `json:"notification_msg,omitempty"`
}

type UpdateGeofenceRequest struct {
	Name            string         `json:"name,omitempty"`
	Description     string         `json:"description,omitempty"`
	Type            GeofenceType   `json:"type,omitempty"`
	Status          GeofenceStatus `json:"status,omitempty"`
	CenterLatitude  *float64       `json:"center_latitude,omitempty"`
	CenterLongitude *float64       `json:"center_longitude,omitempty"`
	Radius          *float64       `json:"radius,omitempty"`
	Polygon         []GeoPoint     `json:"polygon,omitempty"`
	Color           string         `json:"color,omitempty"`
	IsRestricted    *bool          `json:"is_restricted,omitempty"`
	AlertOnEntry    *bool          `json:"alert_on_entry,omitempty"`
	AlertOnExit     *bool          `json:"alert_on_exit,omitempty"`
	NotificationMsg string         `json:"notification_msg,omitempty"`
}

type CheckGeofenceRequest struct {
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
	UserId    uint    `json:"user_id"`
}

// Validation methods

func (req *CreateGeofenceRequest) Validate() error {
	return validation.ValidateStruct(
		req,
		validation.Field(&req.Name, validation.Required),
		validation.Field(&req.Description, validation.Required),
		validation.Field(&req.Type, validation.Required, validation.In(GEOFENCE_TYPE_CIRCLE, GEOFENCE_TYPE_POLYGON)),
	)
}

func (req *UpdateGeofenceRequest) Validate() error {
	return validation.ValidateStruct(
		req,
		validation.Field(&req.Type, validation.In(GEOFENCE_TYPE_CIRCLE, GEOFENCE_TYPE_POLYGON)),
		validation.Field(&req.Status, validation.In(GEOFENCE_STATUS_ACTIVE, GEOFENCE_STATUS_INACTIVE)),
	)
}

func (req *CheckGeofenceRequest) Validate() error {
	return validation.ValidateStruct(
		req,
		validation.Field(&req.Latitude, validation.Required),
		validation.Field(&req.Longitude, validation.Required),
		validation.Field(&req.UserId, validation.Required),
	)
}

// Geofencing utility functions

// IsPointInCircle checks if a point is within a circular geofence
func (g *GeofenceZone) IsPointInCircle(lat, lon float64) bool {
	if g.Type != GEOFENCE_TYPE_CIRCLE || g.CenterLatitude == nil || g.CenterLongitude == nil || g.Radius == nil {
		return false
	}

	distance := haversineDistance(*g.CenterLatitude, *g.CenterLongitude, lat, lon)
	return distance <= *g.Radius
}

// IsPointInPolygon checks if a point is within a polygon geofence using ray casting algorithm
func (g *GeofenceZone) IsPointInPolygon(lat, lon float64) bool {
	if g.Type != GEOFENCE_TYPE_POLYGON || len(g.Polygon) < 3 {
		return false
	}

	inside := false
	n := len(g.Polygon)

	for i, j := 0, n-1; i < n; j, i = i, i+1 {
		xi, yi := g.Polygon[i].Longitude, g.Polygon[i].Latitude
		xj, yj := g.Polygon[j].Longitude, g.Polygon[j].Latitude

		intersect := ((yi > lat) != (yj > lat)) &&
			(lon < (xj-xi)*(lat-yi)/(yj-yi)+xi)

		if intersect {
			inside = !inside
		}
	}

	return inside
}

// IsPointInside checks if a point is within this geofence (works for both circle and polygon)
func (g *GeofenceZone) IsPointInside(lat, lon float64) bool {
	if g.Status != GEOFENCE_STATUS_ACTIVE {
		return false
	}

	switch g.Type {
	case GEOFENCE_TYPE_CIRCLE:
		return g.IsPointInCircle(lat, lon)
	case GEOFENCE_TYPE_POLYGON:
		return g.IsPointInPolygon(lat, lon)
	default:
		return false
	}
}

// haversineDistance calculates the distance between two points on Earth in meters
func haversineDistance(lat1, lon1, lat2, lon2 float64) float64 {
	const earthRadiusMeters = 6371000.0

	lat1Rad := lat1 * math.Pi / 180
	lat2Rad := lat2 * math.Pi / 180
	deltaLat := (lat2 - lat1) * math.Pi / 180
	deltaLon := (lon2 - lon1) * math.Pi / 180

	a := math.Sin(deltaLat/2)*math.Sin(deltaLat/2) +
		math.Cos(lat1Rad)*math.Cos(lat2Rad)*
			math.Sin(deltaLon/2)*math.Sin(deltaLon/2)

	c := 2 * math.Atan2(math.Sqrt(a), math.Sqrt(1-a))

	return earthRadiusMeters * c
}

// Init initializes the geofencing tables
func Init() {
	database.GetDB().AutoMigrate(&GeofenceZone{})
	database.GetDB().AutoMigrate(&GeofenceAlert{})
	database.GetDB().AutoMigrate(&UserGeofenceStatus{})
}
