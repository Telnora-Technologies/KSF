package model

import (
	"time"

	userModel "github.com/ksf-service/pkg/users/model"
)

// TransportOperationsLog represents an audit trail of all transport unit actions
type TransportOperationsLog struct {
	ID         uint             `json:"id" gorm:"primaryKey;autoIncrement"`
	CreatedAt  time.Time        `json:"created_at" gorm:"autoCreateTime"`
	UserID     uint             `json:"user_id" gorm:"not null;index"`
	User       *userModel.Users `gorm:"foreignKey:UserID" json:"user,omitempty"`
	Action     string           `json:"action" gorm:"not null"`      // create_route, assign_vehicle, update_status, etc.
	EntityType string           `json:"entity_type" gorm:"not null"` // route, vehicle, program, alert, etc.
	EntityID   uint             `json:"entity_id" gorm:"not null"`
	EntityName string           `json:"entity_name"` // name of the entity (e.g., route name)
	Details    string           `json:"details" gorm:"type:text"`
	IPAddress  string           `json:"ip_address"`
	UserAgent  string           `json:"user_agent"`
}

// LogActionRequest for logging actions
type LogActionRequest struct {
	UserID     uint   `json:"user_id"`
	Action     string `json:"action"`
	EntityType string `json:"entity_type"`
	EntityID   uint   `json:"entity_id"`
	EntityName string `json:"entity_name"`
	Details    string `json:"details"`
	IPAddress  string `json:"ip_address"`
	UserAgent  string `json:"user_agent"`
}

// OperationsLogView for displaying log entries
type OperationsLogView struct {
	ID         uint      `json:"id"`
	CreatedAt  time.Time `json:"created_at"`
	UserName   string    `json:"user_name"`
	Action     string    `json:"action"`
	EntityType string    `json:"entity_type"`
	EntityName string    `json:"entity_name"`
	Details    string    `json:"details"`
}
