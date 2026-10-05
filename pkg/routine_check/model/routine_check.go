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

// Who a request is aimed at.
const (
	ScopePerson   = "person"   // one named person
	ScopeTeam     = "team"     // a team lead's whole team
	ScopeEveryone = "everyone" // Gideon / Admin: everybody on the operation
)

// MaxRequestMessageLength keeps the optional note on a request short.
const MaxRequestMessageLength = 300

// Request is "please send a routine check now": asked by a team lead (their
// team), a Gideon (anyone on their operation) or an Admin (anyone). It stays
// open for each person until they send a routine check.
type Request struct {
	ID          uint      `json:"id,omitempty"`
	CreatedAt   time.Time `json:"created_at"`
	RequesterId uint      `gorm:"not null;index" json:"requester_id"`
	OperationId uint      `gorm:"not null;index" json:"operation_id"`
	Scope       string    `gorm:"type:varchar(10);not null" json:"scope"`
	// In what capacity they asked: admin, gideon or team_lead.
	RequesterRole string `gorm:"type:varchar(12);not null;default:''" json:"requester_role"`
	Message     string    `gorm:"type:varchar(300);not null;default:''" json:"message"`
}

func (Request) TableName() string { return "routine_check_requests" }

// RequestTarget is one person asked in a request, and (once they answer) which
// routine check answered it.
type RequestTarget struct {
	ID         uint       `json:"id,omitempty"`
	RequestId  uint       `gorm:"not null;uniqueIndex:idx_rc_target" json:"request_id"`
	UserId     uint       `gorm:"not null;uniqueIndex:idx_rc_target;index" json:"user_id"`
	AnsweredAt *time.Time `json:"answered_at,omitempty"`
	CheckId    *uint      `json:"check_id,omitempty"`
}

func (RequestTarget) TableName() string { return "routine_check_request_targets" }

// CreateRequestRequest is the body of asking for routine checks.
type CreateRequestRequest struct {
	OperationId uint   `json:"operation_id"`
	Scope       string `json:"scope"`
	UserId      uint   `json:"user_id"` // for scope "person"
	Message     string `json:"message"`
}

func (c *CreateRequestRequest) Validate() error {
	c.Scope = strings.ToLower(strings.TrimSpace(c.Scope))
	c.Message = strings.TrimSpace(c.Message)
	if c.OperationId == 0 {
		return fmt.Errorf("choose the operation")
	}
	switch c.Scope {
	case ScopePerson:
		if c.UserId == 0 {
			return fmt.Errorf("choose who to ask")
		}
	case ScopeTeam, ScopeEveryone:
	default:
		return fmt.Errorf("scope must be person, team or everyone")
	}
	if len([]rune(c.Message)) > MaxRequestMessageLength {
		return fmt.Errorf("the note is too long: keep it under %d characters", MaxRequestMessageLength)
	}
	return nil
}

// RequestTargetView is one asked person with their answer, if any.
type RequestTargetView struct {
	UserId     uint       `json:"user_id"`
	Name       string     `json:"name"`
	Role       string     `json:"role"`
	AnsweredAt *time.Time `json:"answered_at,omitempty"`
	CheckId    *uint      `json:"check_id,omitempty"`
	Status     string     `json:"status,omitempty"` // "ok" / "issue" of the answering check
	Notes      string     `json:"notes,omitempty"`
}

// RequestView is a request with who asked, which operation, and who has answered.
type RequestView struct {
	ID            uint                `json:"id"`
	CreatedAt     time.Time           `json:"created_at"`
	RequesterId   uint                `json:"requester_id"`
	RequesterName string              `json:"requester_name"`
	RequesterRole string              `json:"requester_role"` // admin, gideon or team_lead
	OperationId   uint                `json:"operation_id"`
	OperationName string              `json:"operation_name"`
	Scope         string              `json:"scope"`
	Message       string              `json:"message"`
	Targets       []RequestTargetView `json:"targets"`
	Answered      int                 `json:"answered"`
	// ForMe: the caller is one of the asked people; MyAnsweredAt is when they answered.
	ForMe        bool       `json:"for_me"`
	MyAnsweredAt *time.Time `json:"my_answered_at,omitempty"`
}

func Init() {
	dbmigrate.Check(database.GetDB().AutoMigrate(&RoutineCheck{}))
	dbmigrate.Check(database.GetDB().AutoMigrate(&Request{}))
	dbmigrate.Check(database.GetDB().AutoMigrate(&RequestTarget{}))
}
