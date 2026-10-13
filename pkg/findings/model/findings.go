package model

// Findings: problems the system notices on its own (an operation about to start with nobody in command, an
// incident nobody picked up, equipment overdue...) and tells the Admin about ONCE, with a status. Rule-based, no AI.
// A finding is never deleted: it is open, acknowledged by the Admin, or resolved (by itself when the cause goes
// away, or by the Admin).

import (
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/utils/dbmigrate"
)

const (
	SevInfo     = "info"
	SevWarning  = "warning"
	SevCritical = "critical"

	StatusOpen         = "open"
	StatusAcknowledged = "acknowledged"
	StatusResolved     = "resolved"
)

// Finding is one noticed condition. The same condition is one row for ever (DedupeKey), however often it is
// seen again: it is reopened, never duplicated.
type Finding struct {
	ID        uint      `json:"id"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
	// DedupeKey is "<kind>:<subject_type>:<subject_id>".
	DedupeKey    string    `gorm:"size:191;uniqueIndex;not null" json:"dedupe_key"`
	Kind         string    `gorm:"size:60;index;not null" json:"kind"`
	SubjectType  string    `gorm:"size:30;not null" json:"subject_type"`
	SubjectID    uint      `gorm:"not null;default:0" json:"subject_id"`
	SubjectLabel string    `gorm:"size:200" json:"subject_label"`
	Severity     string    `gorm:"size:10;index;not null" json:"severity"`
	Title        string    `gorm:"size:200;not null" json:"title"`
	Why          string    `gorm:"type:text" json:"why"`
	Suggestion   string    `gorm:"type:text" json:"suggestion"`
	Status       string    `gorm:"size:14;index;not null;default:'open'" json:"status"`
	FirstSeen    time.Time `json:"first_seen"`
	LastSeen     time.Time `json:"last_seen"`
	// OpenedAt is when the CURRENT episode began (first seen, or the last time it came back after being resolved).
	OpenedAt   time.Time  `json:"opened_at"`
	ResolvedAt *time.Time `json:"resolved_at,omitempty"`
	// Occurrences counts how many times it opened (1 + the number of times it came back).
	Occurrences      uint       `gorm:"not null;default:1" json:"occurrences"`
	AcknowledgedByID *uint      `json:"acknowledged_by_id,omitempty"`
	AcknowledgedAt   *time.Time `json:"acknowledged_at,omitempty"`
	Note             string     `gorm:"type:text" json:"note,omitempty"`
	NotifiedAt       *time.Time `json:"notified_at,omitempty"`
	EscalatedAt      *time.Time `json:"escalated_at,omitempty"`
	OperationID      *uint      `gorm:"index" json:"operation_id,omitempty"`
}

func (Finding) TableName() string { return "findings" }

// JobRun is the heartbeat of one background job (or one detector), so a job that stopped can be noticed.
type JobRun struct {
	ID                   uint       `json:"id"`
	Name                 string     `gorm:"size:60;uniqueIndex;not null" json:"name"`
	ExpectedEverySeconds uint       `gorm:"not null;default:0" json:"expected_every_seconds"`
	LastStartedAt        *time.Time `json:"last_started_at,omitempty"`
	LastFinishedAt       *time.Time `json:"last_finished_at,omitempty"`
	LastOK               bool       `gorm:"not null" json:"last_ok"`
	LastError            string     `gorm:"type:text" json:"last_error,omitempty"`
	// FailStreak is how many runs in a row failed (0 after a good run).
	FailStreak uint `gorm:"not null;default:0" json:"fail_streak"`
	Runs       uint `gorm:"not null;default:0" json:"runs"`
}

func (JobRun) TableName() string { return "job_runs" }

// FindingSetting is one switch or limit of the problem checks, as simple key/value text. Keys:
// "check.<kind>.enabled" = "1"/"0", "check.<kind>.<param>" = a number, "digest.enabled" = "1"/"0", "digest.hour" = "7".
// Only values that differ from the default are stored; no row means "the default".
type FindingSetting struct {
	ID          uint      `json:"id"`
	Key         string    `gorm:"size:100;uniqueIndex;not null" json:"key"`
	Value       string    `gorm:"size:100;not null" json:"value"`
	UpdatedByID *uint     `json:"updated_by_id,omitempty"`
	UpdatedAt   time.Time `json:"updated_at"`
}

func (FindingSetting) TableName() string { return "finding_settings" }

// FindingDigestLog has one row per day (Nigerian date, YYYY-MM-DD) on which the morning summary was sent. The row
// is inserted FIRST and only the caller that inserted it sends, so it can never go out twice.
type FindingDigestLog struct {
	ID        uint      `json:"id"`
	Day       string    `gorm:"size:10;uniqueIndex;not null" json:"day"`
	CreatedAt time.Time `json:"created_at"`
}

func (FindingDigestLog) TableName() string { return "finding_digest_log" }

// Init creates the tables (new and additive, safe to repeat).
func Init() {
	db := database.GetDB()
	dbmigrate.Check(db.AutoMigrate(&Finding{}, &JobRun{}, &FindingSetting{}, &FindingDigestLog{}))
}
