package model

import (
	"fmt"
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

var validConditionTypes = map[ConditionType]bool{
	CONDITION_BLACKLIST_MATCH:    true,
	CONDITION_GPS_ANOMALY:        true,
	CONDITION_INCIDENT_FREQUENCY: true,
	CONDITION_MISSED_CHECKIN:     true,
}

func IsValidConditionType(c ConditionType) bool {
	return validConditionTypes[c]
}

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
	// SubjectRef names what the alert was about (e.g. the GPS ping pair or the
	// blacklisted person) so the same thing is not reported twice. Nullable: older
	// rows have none.
	SubjectRef *string `gorm:"type:varchar(120)" json:"-"`
}

type CreateTriggerRequest struct {
	Name             string        `json:"name"`
	ConditionType    ConditionType `json:"condition_type"`
	ThresholdValue   string        `json:"threshold_value"`
	EscalationTarget string        `json:"escalation_target"`
	IsActive         *bool         `json:"is_active,omitempty"`
}

// Validate rejects an unrecognized ConditionType. Without this, ProcessRules'
// switch on ConditionType silently no-ops on any value it doesn't recognize
// — a typo'd condition type used to save successfully as an apparently-live
// trigger that would then never fire on anything, with no error anywhere.
func (r CreateTriggerRequest) Validate() error {
	if r.Name == "" {
		return fmt.Errorf("name is required")
	}
	if !IsValidConditionType(r.ConditionType) {
		return fmt.Errorf("condition_type must be one of: blacklist_match, gps_anomaly, incident_frequency, missed_checkin")
	}
	return nil
}
