package model

import (
	"time"

	userModel "github.com/ksf-service/pkg/users/model"
)

// TransportMessageType represents the type of communication
type TransportMessageType string

const (
	MESSAGE_TYPE_INFO   TransportMessageType = "info"
	MESSAGE_TYPE_URGENT TransportMessageType = "urgent"
	MESSAGE_TYPE_SYSTEM TransportMessageType = "system"
)

// TransportMessage represents a communication between transport personnel
type TransportMessage struct {
	ID        uint                 `json:"id" gorm:"primaryKey;autoIncrement"`
	CreatedAt time.Time            `json:"created_at" gorm:"autoCreateTime"`
	RouteID   uint                 `json:"route_id" gorm:"not null;index"`
	SenderID  uint                 `json:"sender_id" gorm:"not null;index"`
	Sender    *userModel.Users     `gorm:"foreignKey:SenderID" json:"sender,omitempty"`
	// C6b: was a MySQL-only enum(...) column - switched to a plain varchar
	// so SQLite-backed tests can build this table too.
	Type      TransportMessageType `json:"type" gorm:"type:varchar(20);default:'info'"`
	Content   string               `json:"content" gorm:"type:text;not null"`
	IsRead    bool                 `json:"is_read" gorm:"default:false"`
}

// TransportMessageRequest for sending messages
type TransportMessageRequest struct {
	RouteID uint   `json:"route_id"`
	Type    string `json:"type"`
	Content string `json:"content"`
}
