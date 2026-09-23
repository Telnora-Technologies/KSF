package model

import (
	"time"

	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/dbmigrate"
)

// PassActivityType represents the type of VIP pass activity
type PassActivityType string

const (
	PASS_ACTIVITY_TYPE_REPORTED_LOST PassActivityType = "reported_lost"
	PASS_ACTIVITY_TYPE_REPRINTED     PassActivityType = "reprinted"
	PASS_ACTIVITY_TYPE_PASS_PRINTED  PassActivityType = "pass_printed"
)

// VIPPassActivity represents an activity log for VIP passes
type VIPPassActivity struct {
	ID            uint             `json:"id,omitempty"`
	CreatedAt     time.Time        `json:"created_at"`
	UpdatedAt     time.Time        `json:"updated_at"`
	PassID        uint             `gorm:"not null;index" json:"pass_id"`
	Pass          *VIPPass         `gorm:"foreignKey:PassID" json:"pass,omitempty"`
	ActivityType  PassActivityType `gorm:"not null" json:"activity_type"`
	PerformedBy   *userModel.Users `gorm:"foreignKey:PerformedById" json:"performed_by,omitempty"`
	PerformedById uint             `gorm:"not null" json:"performed_by_id"`
	Notes         string           `gorm:"type:text" json:"notes,omitempty"`
}

// VIPPassActivityRequest for creating a VIP pass activity
type VIPPassActivityRequest struct {
	PassID       uint   `json:"pass_id"`
	ActivityType string `json:"activity_type"`
	Notes        string `json:"notes,omitempty"`
}

// InitVIPPassActivity migrates VIPPassActivity table
func InitVIPPassActivity() {
	dbmigrate.Check(database.GetDB().AutoMigrate(&VIPPassActivity{}))
}
