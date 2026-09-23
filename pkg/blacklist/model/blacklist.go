package model

import (
	"errors"
	"time"

	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/dbmigrate"
)

type BlacklistEntry struct {
	ID               uint                  `json:"id,omitempty"`
	CreatedAt        time.Time             `json:"created_at"`
	UpdatedAt        time.Time             `json:"updated_at"`
	Name             string                `json:"name"`
	Identification   string                `json:"identification"`
	Contact          string                `json:"contact"`
	User             *userModel.Users      `gorm:"foreignKey:UserId" json:"user,omitempty"`
	UserId           *uint                 `json:"user_id,omitempty"`
	OtherUser        *userModel.OtherUsers `gorm:"foreignKey:OtherUserId" json:"other_user,omitempty"`
	OtherUserId      *uint                 `json:"other_user_id,omitempty"`
	BlacklistType    string                `gorm:"not null" json:"blacklist_type"` // person, vehicle, company
	Reason           string                `json:"reason"`
	ThreatLevel      string                `gorm:"default:'Low'" json:"threat_level"` // Low, Medium, High, Critical
	Notes            string                `gorm:"type:text" json:"notes"`
	Evidence         string                `json:"evidence"`                         // URL/Path to evidence
	IncidentImages   string                `gorm:"type:text" json:"incident_images"` // JSON array of image URLs/base64
	IncidentVideo    string                `gorm:"type:text" json:"incident_video"`  // Video URL/base64
	IncidentDate     string                `json:"incident_date"`                    // Date of incident
	IncidentLocation string                `json:"incident_location"`                // Location description
	IsActive         bool                  `gorm:"default:true" json:"is_active"`
	Creator          *userModel.Users      `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId        uint                  `json:"creator_id"`
}

type CreateBlacklistRequest struct {
	Name             string `json:"name"`
	Identification   string `json:"identification"`
	Contact          string `json:"contact"`
	UserId           *uint  `json:"user_id,omitempty"`
	OtherUserId      *uint  `json:"other_user_id,omitempty"`
	BlacklistType    string `json:"blacklist_type"`
	Reason           string `json:"reason"`
	ThreatLevel      string `json:"threat_level"`
	Notes            string `json:"notes"`
	Evidence         string `json:"evidence"`
	IncidentImages   string `json:"incident_images"`
	IncidentVideo    string `json:"incident_video"`
	IncidentDate     string `json:"incident_date"`
	IncidentLocation string `json:"incident_location"`
	IsActive         *bool  `json:"is_active,omitempty"`
}

func (r CreateBlacklistRequest) Validate() error {
	if r.Name == "" {
		return errors.New("name is required")
	}
	if r.Reason == "" {
		return errors.New("reason is required")
	}
	if r.BlacklistType == "" {
		return errors.New("blacklist_type is required")
	}
	return nil
}

func Init() {
	dbmigrate.Check(database.GetDB().AutoMigrate(&BlacklistEntry{}))
}
