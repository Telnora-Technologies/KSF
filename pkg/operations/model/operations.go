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
	OperationalZone   *OperationalZones `gorm:"foreignKey:OperationalZoneId" bson:"operational_zone" json:"operational_zone"`
	OperationalZoneId uint              `gorm:"not null" json:"operational_zone_id"`
	Creator           *userModel.Users  `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId         uint              `gorm:"not null" bson:"creator_id" json:"creator_id"`
	//Gideon            *userModel.Users  `gorm:"foreignKey:GideonId" json:"gideon,omitempty"`
	GideonId     uint  `gorm:"omitempty" bson:"creator_id" json:"gideon_id,omitempty"`
	EventSummary JSONB `gorm:"type:json" bson:"event_summary" json:"event_summary,omitempty"`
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
		validation.Field(&u.OperationalZoneId, validation.Required),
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
	//check that the unit id exists before creating the subunit
	var operations OperationalZones
	if err := database.GetDB().Clauses(clause.Locking{Strength: "UPDATE"}).First(&operations, u.OperationalZoneId).Error; err != nil {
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
	database.GetDB().AutoMigrate(&OperationalZones{})
	database.GetDB().AutoMigrate(&Operations{})
}
