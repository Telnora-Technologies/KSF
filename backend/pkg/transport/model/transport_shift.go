package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation/v4"
	userModel "github.com/ksf-service/pkg/users/model"
)

// TransportShift represents a duty assignment for transport staff
type TransportShift struct {
	ID            uint              `json:"id" gorm:"primaryKey;autoIncrement"`
	CreatedAt     time.Time         `json:"created_at" gorm:"autoCreateTime"`
	UpdatedAt     time.Time         `json:"updated_at" gorm:"autoUpdateTime"`
	UserID        uint              `json:"user_id" gorm:"not null;index"`
	User          *userModel.Users  `gorm:"foreignKey:UserID" json:"user,omitempty"`
	ProgramID     uint              `json:"program_id" gorm:"not null;index"`
	Program       *TransportProgram `gorm:"foreignKey:ProgramID" json:"program,omitempty"`
	StartTime     time.Time         `json:"start_time" gorm:"not null"`
	EndTime       time.Time         `json:"end_time" gorm:"not null"`
	ShiftType     string            `json:"shift_type" gorm:"not null"` // pickup, return, full
	Notes         string            `json:"notes" gorm:"type:text"`
	CheckInTime   *time.Time        `json:"check_in_time,omitempty"`
	CheckOutTime  *time.Time        `json:"check_out_time,omitempty"`
	CreatedBy     uint              `json:"created_by" gorm:"not null"`
	CreatedByUser *userModel.Users  `gorm:"foreignKey:CreatedBy" json:"created_by_user,omitempty"`
	IsActive      bool              `json:"is_active" gorm:"default:true"`
}

// TransportShiftRequest for creating shifts
type TransportShiftRequest struct {
	UserID    uint      `json:"user_id"`
	ProgramID uint      `json:"program_id"`
	StartTime time.Time `json:"start_time"`
	EndTime   time.Time `json:"end_time"`
	ShiftType string    `json:"shift_type"`
	Notes     string    `json:"notes"`
}

// UpdateShiftRequest for updating shifts
type UpdateShiftRequest struct {
	StartTime *time.Time `json:"start_time,omitempty"`
	EndTime   *time.Time `json:"end_time,omitempty"`
	ShiftType string     `json:"shift_type,omitempty"`
	Notes     string     `json:"notes,omitempty"`
	IsActive  *bool      `json:"is_active,omitempty"`
}

// CheckInOutRequest for check-in/check-out
type CheckInOutRequest struct {
	Action string `json:"action"` // check_in or check_out
}

// ShiftListView for displaying shifts
type ShiftListView struct {
	ID           uint       `json:"id"`
	UserName     string     `json:"user_name"`
	ProgramName  string     `json:"program_name"`
	StartTime    time.Time  `json:"start_time"`
	EndTime      time.Time  `json:"end_time"`
	ShiftType    string     `json:"shift_type"`
	Notes        string     `json:"notes"`
	CheckInTime  *time.Time `json:"check_in_time,omitempty"`
	CheckOutTime *time.Time `json:"check_out_time,omitempty"`
	IsActive     bool       `json:"is_active"`
}

func (t TransportShiftRequest) Validate() error {
	return validation.ValidateStruct(&t,
		validation.Field(&t.UserID, validation.Required.Error("user ID is required")),
		validation.Field(&t.ProgramID, validation.Required.Error("program ID is required")),
		validation.Field(&t.StartTime, validation.Required.Error("start time is required")),
		validation.Field(&t.EndTime, validation.Required.Error("end time is required")),
		validation.Field(&t.ShiftType,
			validation.Required.Error("shift type is required"),
			validation.In("pickup", "return", "full").Error("shift type must be pickup, return, or full"),
		),
	)
}

func (t UpdateShiftRequest) Validate() error {
	return validation.ValidateStruct(&t)
}

func (c CheckInOutRequest) Validate() error {
	return validation.ValidateStruct(&c,
		validation.Field(&c.Action,
			validation.Required.Error("action is required"),
			validation.In("check_in", "check_out").Error("action must be check_in or check_out"),
		),
	)
}
