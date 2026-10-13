package model

// The KSF tutor: step-by-step lessons that teach a person to use the real app screens. The app
// highlights a real button, shows a short instruction, waits for the person, then moves on. There is
// no pretend mode and no AI: lessons are written by us (catalog.go) and only progress is stored.

import (
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/utils/dbmigrate"
)

// Step kinds.
const (
	// KindTap: the person really taps the highlighted thing. Only for harmless things.
	KindTap = "tap"
	// KindScreen: arriving at Screen completes the step.
	KindScreen = "screen"
	// KindLook: the highlight is shown, the person reads and says "Got it".
	KindLook = "look"
	// KindUnderstand: explain-only. The person is never asked to press it (it sends or changes something).
	KindUnderstand = "understand"
)

// Progress statuses.
const (
	StatusNew        = "new"
	StatusInProgress = "in_progress"
	StatusDone       = "done"
)

// Limits.
const (
	MaxStepText = 220
	MaxHint     = 220
)

// Step is one instruction in a lesson.
type Step struct {
	ID     string
	Text   string
	Hint   string
	Target string
	Screen string
	Kind   string
}

// Question is one easy quiz question. A wrong answer is never a failure.
type Question struct {
	Text        string
	Choices     []string
	Correct     int
	Explanation string
}

// Lesson is one tutor lesson.
type Lesson struct {
	ID       string
	Title    string
	Category string
	Summary  string
	Minutes  int
	Audience []string
	LeadOnly bool
	Steps    []Step
	Quiz     []Question
}

// Progress is a person's place in one lesson.
type Progress struct {
	ID           uint       `gorm:"primaryKey" json:"id"`
	UserID       uint       `gorm:"not null;uniqueIndex:ux_tutor_user_lesson;index" json:"user_id"`
	LessonID     string     `gorm:"type:varchar(60);not null;uniqueIndex:ux_tutor_user_lesson" json:"lesson_id"`
	Status       string     `gorm:"type:varchar(12);not null;default:'in_progress'" json:"status"`
	StepIndex    int        `gorm:"not null;default:0" json:"step_index"`
	QuizAnswered int        `gorm:"not null;default:0" json:"quiz_answered"`
	QuizCorrect  int        `gorm:"not null;default:0" json:"quiz_correct"`
	StartedAt    time.Time  `json:"started_at"`
	FinishedAt   *time.Time `json:"finished_at,omitempty"`
	UpdatedAt    time.Time  `json:"updated_at"`
}

func (Progress) TableName() string { return "tutor_progress" }

// Profile is a person's tutor state: the lesson that is running and the first-day offer.
type Profile struct {
	ID                uint       `gorm:"primaryKey" json:"id"`
	UserID            uint       `gorm:"not null;uniqueIndex" json:"user_id"`
	ActiveLessonID    string     `gorm:"type:varchar(60);not null;default:''" json:"active_lesson_id"`
	FirstDayOfferedAt *time.Time `json:"first_day_offered_at,omitempty"`
	FirstDayDismissed bool       `gorm:"not null;default:false" json:"first_day_dismissed"`
	UpdatedAt         time.Time  `json:"updated_at"`
}

func (Profile) TableName() string { return "tutor_profile" }

func Init() {
	dbmigrate.Check(database.GetDB().AutoMigrate(&Progress{}, &Profile{}))
}
