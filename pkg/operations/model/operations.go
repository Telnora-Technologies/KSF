package model

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"github.com/ksf-service/utils/dbmigrate"
)

type OperationalZones struct {
	ID           uint             `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt    time.Time        `bson:"created_at" json:"created_at"`
	UpdatedAt    time.Time        `bson:"updated_at" json:"updated_at"`
	Name         string           `gorm:"not null;unique" bson:"name" json:"name"`
	Zone         string           `gorm:"not null;unique" bson:"zone" json:"zone"`
	Creator      *userModel.Users `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId    uint             `gorm:"not null" bson:"creator_id" json:"creator_id"`
	IsRestricted bool             `gorm:"default:false" json:"is_restricted"`
	Longitude    float64          `json:"longitude" bson:"longitude"`
	Latitude     float64          `json:"latitude" bson:"latitude"`
	Address      string           `json:"address" bson:"address"`
}

type AttachOperationalZoneRequest struct {
	UserId      uint `json:"user_id"`
	OperationId uint `json:"operation_id"`
}

type JSONB map[string]interface{}

func (j *JSONB) Scan(value interface{}) error {
	bytes, ok := value.([]byte)
	if !ok {
		return fmt.Errorf("type assertion to []byte failed")
	}
	return json.Unmarshal(bytes, &j)
}

func (j JSONB) Value() (driver.Value, error) {
	return json.Marshal(j)
}

type Operations struct {
	ID                uint              `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt         time.Time         `bson:"created_at" json:"created_at"`
	UpdatedAt         time.Time         `bson:"updated_at" json:"updated_at"`
	Name              string            `gorm:"not null;unique" bson:"name" json:"name"`
	Venue             string            `gorm:"not null" bson:"venue" json:"venue"`
	EventDate         string            `gorm:"not null" bson:"venue" json:"event_date"`
	Status            string            `gorm:"type:enum('active','completed','archived','cancelled');default:active" json:"status"`
	// OperationalZoneId is nullable: APK 1's UI does not expose Zones, so an
	// Operation must be able to exist without one. The Zone model, its CRUD
	// endpoints, and this column are all kept intact — only the requirement
	// that an operation have one was removed. Existing operations that
	// already have a zone are unaffected either way.
	OperationalZone   *OperationalZones `gorm:"foreignKey:OperationalZoneId" bson:"operational_zone" json:"operational_zone,omitempty"`
	OperationalZoneId *uint             `json:"operational_zone_id,omitempty"`
	Creator           *userModel.Users  `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId         uint              `gorm:"not null" bson:"creator_id" json:"creator_id"`
	// Gideon is intentionally not a GORM belongs-to association: GideonId is
	// 0 (not null) for every unassigned operation, and turning this into a
	// real foreign key would make AutoMigrate try to add a
	// gideon_id -> users(id) constraint that every zero-value row violates.
	// It's populated instead by a batch lookup (see usecase.attachGideonNames)
	// so callers still get a real name with a single extra query, no schema
	// change, and no per-operation user request.
	Gideon       *GideonSummary `gorm:"-" json:"gideon,omitempty"`
	GideonId     uint           `gorm:"omitempty" bson:"creator_id" json:"gideon_id,omitempty"`
	EventSummary JSONB          `gorm:"type:json" bson:"event_summary" json:"event_summary,omitempty"`
	// IncidentCount is populated the same way Gideon is — a single batch
	// query (see usecase.attachIncidentCounts), never a per-row query. Before
	// this, the frontend always read a JSON field named incidentCount that
	// never existed in this response at all and silently fell back to 0 for
	// every operation, on every screen and in the CSV export.
	IncidentCount int64 `gorm:"-" json:"incidentCount"`
}

// GideonSummary is the minimal, non-sensitive projection of a Gideon user
// shown on an Operation — just enough to render a real name, not the full
// Users record (avoids leaking contact info, rank, etc. via this endpoint).
type GideonSummary struct {
	ID        uint   `json:"id"`
	Firstname string `json:"firstname"`
	Lastname  string `json:"lastname"`
}

const (
	OperationStatusActive    = "active"
	OperationStatusCompleted = "completed"
	OperationStatusArchived  = "archived"
	OperationStatusCancelled = "cancelled"
)

func (u *Operations) Validate() error {
	return validation.ValidateStruct(
		u,
		validation.Field(&u.Name, validation.Required),
		validation.Field(&u.Venue, validation.Required),
		validation.Field(&u.EventDate, validation.Required),
		validation.Field(&u.Status, validation.In(
			OperationStatusActive, OperationStatusCompleted, OperationStatusArchived, OperationStatusCancelled,
		)),
	)
}

func (u *AttachOperationalZoneRequest) Validate() error {
	return validation.ValidateStruct(
		u,
		validation.Field(&u.OperationId, validation.Required),
		validation.Field(&u.UserId, validation.Required),
	)
}

func (u *OperationalZones) Validate() error {
	return validation.ValidateStruct(
		u,
		validation.Field(&u.Name, validation.Required),
		validation.Field(&u.Zone, validation.Required),
		validation.Field(&u.Address, validation.Required),
		validation.Field(&u.Longitude, validation.Required),
		validation.Field(&u.Latitude, validation.Required),
	)
}

func (u *Operations) BeforeCreate(tx *gorm.DB) (err error) {
	// A zone is optional now — only validate/attach one if the caller
	// actually supplied an id. Nothing here runs at all for a zone-less
	// operation, which is exactly what lets one be created without one.
	if u.OperationalZoneId == nil {
		return nil
	}
	var operations OperationalZones
	if err := database.GetDB().Clauses(clause.Locking{Strength: "UPDATE"}).First(&operations, *u.OperationalZoneId).Error; err != nil {
		return fmt.Errorf("invalid operational zone id")
	}
	u.OperationalZone = &operations
	return nil
}

// func (u *Operations) AfterFind(tx *gorm.DB) (err error) {
// 	fmt.Println("AfterFind triggered")
// 	if u.EventSummary != "" {
// 		var summary interface{}
// 		jsonSummary, _ := json.Marshal(u.EventSummary)
// 		json.Unmarshal(jsonSummary, &summary)
// 		log.Println(summary)
// 		// if err := json.Unmarshal([u.EventSummary, &summary); err != nil {
// 		// 	return fmt.Errorf("failed to unmarshal event summary: %v", err)
// 		// }
// 		u.EventSummary = summary
// 	}
// 	return
// }

func Init() {
	dbmigrate.Check(database.GetDB().AutoMigrate(&OperationalZones{}))
	dbmigrate.Check(database.GetDB().AutoMigrate(&Operations{}))
}
