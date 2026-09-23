package model

import (
	"time"

	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/dbmigrate"
)

// ActivityType represents the type of badge activity
type ActivityType string

const (
	ACTIVITY_TYPE_REPORTED_LOST ActivityType = "reported_lost"
	ACTIVITY_TYPE_REPRINTED     ActivityType = "reprinted"
	ACTIVITY_TYPE_BADGE_PRINTED ActivityType = "badge_printed"
)

// BadgeActivity represents an activity log for entry badges
type BadgeActivity struct {
	ID            uint             `json:"id,omitempty"`
	CreatedAt     time.Time        `json:"created_at"`
	UpdatedAt     time.Time        `json:"updated_at"`
	BadgeID       uint             `gorm:"not null;index" json:"badge_id"`
	Badge         *EntryBadge      `gorm:"foreignKey:BadgeID" json:"badge,omitempty"`
	ActivityType  ActivityType     `gorm:"not null" json:"activity_type"`
	PerformedBy   *userModel.Users `gorm:"foreignKey:PerformedById" json:"performed_by,omitempty"`
	PerformedById uint             `gorm:"not null" json:"performed_by_id"`
	Notes         string           `gorm:"type:text" json:"notes,omitempty"`
}

// BadgeActivityRequest for creating a badge activity
type BadgeActivityRequest struct {
	BadgeID      uint   `json:"badge_id"`
	ActivityType string `json:"activity_type"`
	Notes        string `json:"notes,omitempty"`
}

// Init migrates BadgeActivity table
func InitBadgeActivity() {
	dbmigrate.Check(database.GetDB().AutoMigrate(&BadgeActivity{}))
}
