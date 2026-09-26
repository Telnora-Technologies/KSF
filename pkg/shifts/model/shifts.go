package model

import (
	"fmt"
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/dbmigrate"
)

type Shift struct {
	ID                  uint             `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt           time.Time        `bson:"created_at" json:"created_at"`
	UpdatedAt           time.Time        `bson:"updated_at" json:"updated_at"`
	Creator             *userModel.Users `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId           uint             `gorm:"not null" bson:"creator_id" json:"creator_id"`
	Name                string           `json:"name"`
	Unit                string           `json:"unit"`
	DutyLocation        string           `json:"duty_location"`
	Supervisor          *userModel.Users `gorm:"foreignKey:SupervisorId" json:"supervisor,omitempty"`
	SupervisorId        *uint            `json:"supervisor_id,omitempty"`
	StartTime           time.Time        `gorm:"not null" json:"start_time"`
	EndTime             time.Time        `gorm:"not null" json:"end_time"`
	AssignedPersonnel   *userModel.Users `gorm:"foreignKey:AssignedPersonnelId" json:"assigned_personnel,omitempty"`
	AssignedPersonnelId *uint            `json:"assigned_personnel_id,omitempty"`
	SpecialDutyTag      string           `json:"special_duty_tag"`
	// C6b: was a MySQL-only enum(...) column - switched to a plain varchar
	// so SQLite-backed tests can build this table too (this is the field the
	// tracker item was originally filed about).
	Status              string           `gorm:"type:varchar(20);default:'Upcoming'" json:"status"`
	CheckInTime         *time.Time       `json:"check_in_time,omitempty"`
	CheckOutTime        *time.Time       `json:"check_out_time,omitempty"`
	HoursWorked         float64          `json:"hours_worked"`
	IsLateCheckIn       bool             `gorm:"default:false" json:"is_late_check_in"`
	IsEarlyCheckOut     bool             `gorm:"default:false" json:"is_early_check_out"`
	// C8b: nullable - most shifts are general duty, not tied to any specific
	// operation, and must stay creatable without one. Only a shift someone
	// deliberately links to an operation (via the Operation picker on
	// creation) gets this set; that's what lets a real personnel/check-in
	// count finally be computed per operation.
	OperationId         *uint            `json:"operation_id,omitempty"`
}

const (
	ShiftStatusUpcoming      = "Upcoming"
	ShiftStatusActive        = "Active"
	ShiftStatusCompleted     = "Completed"
	ShiftStatusCancelled     = "Cancelled"
	ShiftStatusMissedCheckIn = "MissedCheckIn"
)

// CheckInGraceWindow is how much leeway personnel have before a check-in/check-out
// is flagged as late/early.
const CheckInGraceWindow = 10 * time.Minute

type BatchShiftRequest struct {
	PersonnelIds   []uint    `json:"personnel_ids"`
	StartTime      time.Time `json:"start_time"`
	EndTime        time.Time `json:"end_time"`
	SpecialDutyTag string    `json:"special_duty_tag"`
	// C8b: optional, same as Shift.OperationId - links every shift created
	// in this batch to one operation.
	OperationId    *uint     `json:"operation_id,omitempty"`
}

func (b *BatchShiftRequest) Validate() error {
	return validation.ValidateStruct(
		b,
		validation.Field(&b.PersonnelIds, validation.Required),
		validation.Field(&b.StartTime, validation.Required),
		validation.Field(&b.EndTime, validation.Required),
	)
}

func (s *Shift) ValidateCreate() error {
	if err := validation.ValidateStruct(
		s,
		validation.Field(&s.CreatorId, validation.Required),
		validation.Field(&s.StartTime, validation.Required),
		validation.Field(&s.EndTime, validation.Required),
	); err != nil {
		return err
	}
	if !s.EndTime.After(s.StartTime) {
		return fmt.Errorf("end_time must be after start_time")
	}
	return nil
}

func (s *Shift) ValidateModifyTime() error {
	if err := validation.ValidateStruct(
		s,
		validation.Field(&s.StartTime, validation.Required),
		validation.Field(&s.EndTime, validation.Required),
	); err != nil {
		return err
	}
	if !s.EndTime.After(s.StartTime) {
		return fmt.Errorf("end_time must be after start_time")
	}
	return nil
}

func Init() {
	dbmigrate.Check(database.GetDB().AutoMigrate(&Shift{}))
}
