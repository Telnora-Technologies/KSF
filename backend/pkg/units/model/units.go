package model

import (
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type status string

const (
	STATUS_ACTIVE   status = "active"
	STATUS_INACTIVE status = "inactive"
)

// UnitHeadInfo represents minimal user info for unit head to avoid circular imports
type UnitHeadInfo struct {
	ID        uint   `json:"id"`
	Firstname string `json:"firstname"`
	Lastname  string `json:"lastname"`
	Photo     string `json:"photo"`
}

type Units struct {
	ID          uint          `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt   time.Time     `bson:"created_at" json:"created_at"`
	UpdatedAt   time.Time     `bson:"updated_at" json:"updated_at"`
	Name        string        `gorm:"not null;unique" bson:"name" json:"name"`
	Description string        `gorm:"not null" bson:"description" json:"description"`
	CreatedBy   uint          `gorm:"not null" bson:"created_by" json:"created_by"`
	Status      string        `gorm:"not null; default:'active'" `
	UnitHeadId  *uint         `gorm:"default:null" bson:"unit_head_id" json:"unit_head_id,omitempty"`
	UnitHead    *UnitHeadInfo `gson:"foreignKey:UnitHeadId;references:ID" json:"unit_head,omitempty"`
	UserCount   int           `gorm:"-" json:"user_count"`
}

type SubUnits struct {
	ID          uint      `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt   time.Time `bson:"created_at" json:"created_at"`
	UpdatedAt   time.Time `bson:"updated_at" json:"updated_at"`
	Name        string    `gorm:"not null;unique" bson:"name" json:"name"`
	Description string    `gorm:"not null" bson:"description" json:"description"`
	UnitID      uint      `gorm:"not null" bson:"unit_id" json:"unit_id"`
	Unit        *Units    `gorm:"foreignKey:UnitID" json:"unit,omitempty"`
	CreatedBy   uint      `gorm:"not null" bson:"created_by" json:"created_by"`
	Status      string    `gorm:"not null; default:'active'" `
	UserCount   int       `gorm:"-" json:"user_count"`
}

type UserUnits struct {
	ID        uint      `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt time.Time `bson:"created_at" json:"created_at"`
	UpdatedAt time.Time `bson:"updated_at" json:"updated_at"`
	UserId    uint      `gorm:"not null"`
	UnitID    uint      `gorm:"not null" bson:"unit_id" json:"unit_id"`
	Unit      *Units    `gorm:"foreignKey:UnitID" json:"unit,omitempty"`
}

type UserSubUnits struct {
	ID        uint      `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt time.Time `bson:"created_at" json:"created_at"`
	UpdatedAt time.Time `bson:"updated_at" json:"updated_at"`
	UserId    uint      `gorm:"not null"`
	SubUnitID uint      `gorm:"not null" bson:"unit_id" json:"sub_unit_id"`
	SubUnit   *SubUnits `gorm:"foreignKey:SubUnitID" json:"sub_unit,omitempty"`
}

type AttachUnitsRequest struct {
	UserId uint   `json:"user_id"`
	Units  []uint `json:"units"`
}

type AssignUnitHeadRequest struct {
	UnitId uint `json:"unit_id"`
	UserId uint `json:"user_id"`
}

func (u *SubUnits) BeforeCreate(tx *gorm.DB) (err error) {
	//check that the unit id exists before creating the subunit
	var unit Units
	if err := database.GetDB().Clauses(clause.Locking{Strength: "UPDATE"}).First(&unit, u.UnitID).Error; err != nil {
		return exception.HandleDBError(err)
	}
	u.Unit = &unit
	return nil
}

func (u *UserUnits) BeforeCreate(tx *gorm.DB) (err error) {
	//check that the unit id exists before creating the userunit
	var unit Units
	if err := database.GetDB().Clauses(clause.Locking{Strength: "UPDATE"}).First(&unit, u.UnitID).Error; err != nil {
		return exception.HandleDBError(err)
	}
	u.Unit = &unit
	return nil
}

func (u *UserSubUnits) BeforeCreate(tx *gorm.DB) (err error) {
	//check that the sub unit id exists before creating the usersubunit
	var subunit SubUnits
	if err := database.GetDB().Clauses(clause.Locking{Strength: "UPDATE"}).First(&subunit, u.SubUnitID).Error; err != nil {
		return exception.HandleDBError(err)
	}
	u.SubUnit = &subunit
	return nil
}

func Init() {
	database.GetDB().AutoMigrate(&Units{})
	database.GetDB().AutoMigrate(&SubUnits{})
	database.GetDB().AutoMigrate(&UserUnits{})
	database.GetDB().AutoMigrate(&UserSubUnits{})
}
