package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
)

type Workforce struct {
	ID                uint             `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt         time.Time        `bson:"created_at" json:"created_at"`
	UpdatedAt         time.Time        `bson:"updated_at" json:"updated_at"`
	Creator           *userModel.Users `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId         uint             `gorm:"not null" bson:"creator_id" json:"creator_id"`
	Label             string           `gorm:"unique; not null" bson:"label" json:"label"`
	User              *userModel.Users `gorm:"foreignKey:UserId" json:"user,omitempty"`
	UserId            uint             `gorm:"not null" bson:"user_id" json:"user_id"`
	Department        *Departments     `gorm:"foreignKey:DepartmentId" json:"department,omitempty"`
	DepartmentId      uint             `gorm:"not null" bson:"department_id" json:"department_id"`
	WorkForceRegion   *WorkForceRegion `gorm:"foreignKey:WorkforceRegionId" json:",omitempty"`
	WorkforceRegionId uint             `gorm:"not null" bson:"workforce_region_id" json:"workforce_region_id"`
	IsActive          bool             `gorm:"default:true" bson:"is_active" json:"is_active"`
}

type Departments struct {
	ID         uint             `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt  time.Time        `bson:"created_at" json:"created_at"`
	UpdatedAt  time.Time        `bson:"updated_at" json:"updated_at"`
	Creator    *userModel.Users `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId  uint             `gorm:"not null" bson:"creator_id" json:"creator_id"`
	Name       string           `gorm:"not null" bson:"name" json:"name"`
	Expression string           `gorm:"unique; not null" bson:"expression" json:"expression"`
	RegionId   uint             `gorm:"not null" bson:"region_id" json:"region_id"`
	Region     *WorkForceRegion `gorm:"foreignKey:RegionId" json:"region,omitempty"`
}

type WorkForceRegion struct {
	ID         uint             `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt  time.Time        `bson:"created_at" json:"created_at"`
	UpdatedAt  time.Time        `bson:"updated_at" json:"updated_at"`
	Creator    *userModel.Users `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId  uint             `gorm:"not null" bson:"creator_id" json:"creator_id"`
	Name       string           `gorm:"unique; not null" bson:"name" json:"name"`
	Expression string           `gorm:"unique; not null" bson:"expression" json:"expression"`
}

func Init() {
	database.GetDB().AutoMigrate(&Workforce{}, &Departments{}, &WorkForceRegion{})
}

func (u Workforce) ValidateCreateWorkforce() error {
	return validation.ValidateStruct(&u,
		validation.Field(&u.UserId, validation.Required),
		validation.Field(&u.DepartmentId, validation.Required),
		validation.Field(&u.WorkforceRegionId, validation.Required),
	)
}

func (d Departments) ValidateCreateDepartment() error {
	return validation.ValidateStruct(&d,
		validation.Field(&d.Name, validation.Required),
		validation.Field(&d.Expression, validation.Required),
		validation.Field(&d.RegionId, validation.Required),
	)
}

func (r WorkForceRegion) ValidateCreateRegion() error {
	return validation.ValidateStruct(&r,
		validation.Field(&r.Name, validation.Required),
		validation.Field(&r.Expression, validation.Required),
	)
}
