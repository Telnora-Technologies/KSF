package model

import (
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/utils/dbmigrate"
)

type NotificationType string

// Scoped exactly to the event types named in the Koinonia Security Hub
// requirements/gap-resolution documents — no extra notification types.
const (
	NotifNewReport         NotificationType = "new_report"
	NotifNewAssignment     NotificationType = "new_assignment"
	NotifShiftReminder     NotificationType = "shift_reminder"
	NotifBroadcast         NotificationType = "broadcast"
	NotifOperationalUpdate NotificationType = "operational_update"
	NotifMessage           NotificationType = "message"
)

type Notification struct {
	ID            uint             `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt     time.Time        `bson:"created_at" json:"created_at"`
	UpdatedAt     time.Time        `bson:"updated_at" json:"updated_at"`
	UserId        uint             `gorm:"not null;index" bson:"user_id" json:"user_id"`
	// C6b: was a MySQL-only enum(...) column - switched to a plain varchar
	// so SQLite-backed tests can build this table too.
	Type          NotificationType `gorm:"type:varchar(30);not null" json:"type"`
	Title         string           `gorm:"not null" json:"title"`
	Body          string           `gorm:"type:text" json:"body"`
	ReferenceType string           `json:"reference_type,omitempty"`
	ReferenceId   *uint            `json:"reference_id,omitempty"`
	IsRead        bool             `gorm:"default:false;index" json:"is_read"`
	// DismissedAt: the person cleared this notification from THEIR OWN list.
	// Each person has their own row per notification, so clearing hides only
	// their copy - nothing is deleted (they can restore it from the Cleared view),
	// and nobody else's list changes. Only a read notification can be cleared.
	DismissedAt *time.Time `gorm:"index" json:"dismissed_at,omitempty"`
}

type PushToken struct {
	ID        uint      `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt time.Time `bson:"created_at" json:"created_at"`
	UpdatedAt time.Time `bson:"updated_at" json:"updated_at"`
	UserId    uint      `gorm:"not null;index" json:"user_id"`
	Token     string    `gorm:"not null;unique" json:"token"`
	// C6b: see the identical comment on Notification.Type above.
	Platform  string    `gorm:"type:varchar(10);not null" json:"platform"`
}

func Init() {
	db := database.GetDB()
	dbmigrate.Check(db.AutoMigrate(&Notification{}))
	dbmigrate.Check(db.AutoMigrate(&PushToken{}))
}
