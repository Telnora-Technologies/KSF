package model

import (
	"time"

	userModel "github.com/ksf-service/pkg/users/model"
)

type ConditionType string

const (
	CONDITION_BLACKLIST_MATCH    ConditionType = "blacklist_match"
	CONDITION_GPS_ANOMALY        ConditionType = "gps_anomaly"
	CONDITION_INCIDENT_FREQUENCY ConditionType = "incident_frequency"
	CONDITION_MISSED_CHECKIN     ConditionType = "missed_checkin"
)

type Trigger struct {
	ID               uint             `gorm:"primaryKey" json:"id"`
	CreatedAt        time.Time        `json:"created_at"`
	UpdatedAt        time.Time        `json:"updated_at"`
	Name             string           `gorm:"not null" json:"name"`
	ConditionType    ConditionType    `gorm:"not null" json:"condition_type"`
	ThresholdValue   string           `json:"threshold_value"`   // e.g., "5" (minutes) or "3" (incidents)
	EscalationTarget string           `json:"escalation_target"` // QRF, Gideon, Admin
	IsActive         bool             `gorm:"default:true" json:"is_active"`
	CreatorID        uint             `json:"creator_id"`
	Creator          *userModel.Users `gorm:"foreignKey:CreatorID" json:"creator,omitempty"`
}

type TriggerLog struct {
	ID                uint      `gorm:"primaryKey" json:"id"`
	CreatedAt         time.Time `json:"created_at"`
	TriggerID         uint      `json:"trigger_id"`
	Trigger           *Trigger  `gorm:"foreignKey:TriggerID" json:"trigger,omitempty"`
	RelatedIncidentID *uint     `json:"related_incident_id,omitempty"`
	RelatedUserID     *uint     `json:"related_user_id,omitempty"`
	Details           string    `gorm:"type:text" json:"details"`
}

type CreateTriggerRequest struct {
	Name             string        `json:"name"`
	ConditionType    ConditionType `json:"condition_type"`
	ThresholdValue   string        `json:"threshold_value"`
	EscalationTarget string        `json:"escalation_target"`
	IsActive         *bool         `json:"is_active,omitempty"`
}
