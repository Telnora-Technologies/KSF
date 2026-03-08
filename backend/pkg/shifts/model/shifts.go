package model

import (
	"fmt"
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
)

type Shift struct {
	ID                  uint             `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt           time.Time        `bson:"created_at" json:"created_at"`
	UpdatedAt           time.Time        `bson:"updated_at" json:"updated_at"`
	Creator             *userModel.Users `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId           uint             `gorm:"not null" bson:"creator_id" json:"creator_id"`
	StartTime           time.Time        `gorm:"not null" json:"start_time"`
	EndTime             time.Time        `gorm:"not null" json:"end_time"`
	AssignedPersonnel   *userModel.Users `gorm:"foreignKey:AssignedPersonnelId" json:"assigned_personnel,omitempty"`
	AssignedPersonnelId *uint            `json:"assigned_personnel_id,omitempty"`
	SpecialDutyTag      string           `json:"special_duty_tag"`
}

func (s *Shift) ValidateCreate() error {
	if err := validation.ValidateStruct(
		s,
		validation.Field(&s.CreatorId, validation.Required),
		validation.Field(&s.StartTime, validation.Required),
		validation.Field(&s.EndTime, validation.Required),
	); err != nil {
		return err
	}
	if !s.EndTime.After(s.StartTime) {
		return fmt.Errorf("end_time must be after start_time")
	}
	return nil
}

func (s *Shift) ValidateModifyTime() error {
	if err := validation.ValidateStruct(
		s,
		validation.Field(&s.StartTime, validation.Required),
		validation.Field(&s.EndTime, validation.Required),
	); err != nil {
		return err
	}
	if !s.EndTime.After(s.StartTime) {
		return fmt.Errorf("end_time must be after start_time")
	}
	return nil
}

func Init() {
	database.GetDB().AutoMigrate(&Shift{})
}
