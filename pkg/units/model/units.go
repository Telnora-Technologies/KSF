package model

import (
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"github.com/ksf-service/utils/dbmigrate"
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
	// UnitHead is populated manually (see GetAllUnits) purely for JSON
	// responses — `gorm:"-"` keeps GORM from treating it as a real relation.
	// It previously had a typo'd `gson:` tag instead of `gorm:`, which GORM
	// ignored and then auto-inferred a bogus FK from unit_head_id to a
	// phantom `unit_head_infos` table, breaking every unit-head assignment.
	UnitHead *UnitHeadInfo `gorm:"-" json:"unit_head,omitempty"`
	// UnitType ties a unit to the functional role its members/head are expected
	// to hold (e.g. "traffic_unit", "access_control"). Empty means a general
	// unit with no functional role requirement. Validated against the same
	// Role values used by pkg/users (see UnitTypes below), enforced in
	// AssignUnitHead/AttachUnitsToUser so "head of Traffic Unit" actually
	// means the person holds the traffic_unit role, not just a name match.
	UnitType  string `gorm:"default:null" bson:"unit_type" json:"unit_type"`
	UserCount int    `gorm:"-" json:"user_count"`
}

// UnitTypes lists the functional roles a unit can be tied to via UnitType.
// Deliberately excludes org-wide roles (gideon, admin, unit_head, team_member)
// since those aren't unit functions.
var UnitTypes = []string{
	"monitoring_evaluation",
	"surveillance",
	"access_control",
	"traffic_unit",
	"crowd_control",
	"quick_response",
	"transport_lead",
	"transport_dispatcher",
	"transport_coordinator",
}

func IsValidUnitType(unitType string) bool {
	if unitType == "" {
		return true
	}
	for _, t := range UnitTypes {
		if t == unitType {
			return true
		}
	}
	return false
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
	dbmigrate.Check(database.GetDB().AutoMigrate(&Units{}))
	dbmigrate.Check(database.GetDB().AutoMigrate(&SubUnits{}))
	dbmigrate.Check(database.GetDB().AutoMigrate(&UserUnits{}))
	dbmigrate.Check(database.GetDB().AutoMigrate(&UserSubUnits{}))
}
