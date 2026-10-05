package model

import (
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/utils/dbmigrate"
)

const (
	StatusOK    = "ok"
	StatusIssue = "issue"

	MaxNotesLength = 2000
)

// RoutineCheck is a short "here is what is going on" report any person on an
// operation can send at any time: a status (all OK, or an issue) and notes.
// The time is the moment it was sent. An "issue" alerts the operation's Gideon.
// OperationId is 0 when the sender is on no running operation (Admin, M&E).
type RoutineCheck struct {
	ID          uint      `json:"id,omitempty"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
	UserId      uint      `gorm:"not null;index" json:"user_id"`
	OperationId uint      `gorm:"not null;default:0;index" json:"operation_id"`
	Day         string    `gorm:"type:varchar(10);not null;index" json:"day"`
	Status      string    `gorm:"type:varchar(10);not null" json:"status"`
	Notes       string    `gorm:"type:text;not null" json:"notes"`
}

// View is a RoutineCheck with the names the screens show.
type View struct {
	RoutineCheck
	Firstname     string `json:"firstname"`
	Lastname      string `json:"lastname"`
	OperationName string `json:"operation_name"`
	// Alerted: an issue check that was passed on to the operation's Gideon.
	// Only filled in on the answer to sending a check.
	Alerted bool `gorm:"-" json:"alerted"`
}

type CreateRequest struct {
	OperationId uint   `json:"operation_id"`
	Status      string `json:"status"`
	Notes       string `json:"notes"`
}

// Validate: a status and some notes are the whole point of a check.
func (c *CreateRequest) Validate() error {
	c.Status = strings.ToLower(strings.TrimSpace(c.Status))
	c.Notes = strings.TrimSpace(c.Notes)
	if c.Status != StatusOK && c.Status != StatusIssue {
		return fmt.Errorf("status must be \"ok\" or \"issue\"")
	}
	if c.Notes == "" {
		return fmt.Errorf("write a short note about what is going on")
	}
	if len([]rune(c.Notes)) > MaxNotesLength {
		return fmt.Errorf("notes are too long: keep them under %d characters", MaxNotesLength)
	}
	return nil
}

func Init() {
	dbmigrate.Check(database.GetDB().AutoMigrate(&RoutineCheck{}))
}
