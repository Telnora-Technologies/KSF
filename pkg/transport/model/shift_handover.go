package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation/v4"
	userModel "github.com/ksf-service/pkg/users/model"
)

// ShiftHandoverStatus tracks whether the incoming person has seen a handover.
type ShiftHandoverStatus string

const (
	SHIFT_HANDOVER_PENDING      ShiftHandoverStatus = "pending"
	SHIFT_HANDOVER_ACKNOWLEDGED ShiftHandoverStatus = "acknowledged"
)

// ShiftHandover is a note an outgoing shift leaves for whoever is taking
// over next — what's still in trouble, what needs watching, anything the
// incoming person shouldn't have to rediscover on their own.
type ShiftHandover struct {
	ID                 uint                `json:"id" gorm:"primaryKey;autoIncrement"`
	CreatedAt          time.Time           `json:"created_at" gorm:"autoCreateTime"`
	UpdatedAt          time.Time           `json:"updated_at" gorm:"autoUpdateTime"`
	ProgramID          uint                `json:"program_id" gorm:"not null;index"`
	Program            *TransportProgram   `gorm:"foreignKey:ProgramID" json:"program,omitempty"`
	OutgoingShiftID    uint                `json:"outgoing_shift_id" gorm:"not null;index"`
	OutgoingShift      *TransportShift     `gorm:"foreignKey:OutgoingShiftID" json:"outgoing_shift,omitempty"`
	ToUserID           uint                `json:"to_user_id" gorm:"not null;index"`
	ToUser             *userModel.Users    `gorm:"foreignKey:ToUserID" json:"to_user,omitempty"`
	Notes              string              `json:"notes" gorm:"type:text;not null"`
	// C6b: was a MySQL-only enum(...) column - switched to a plain varchar
	// so SQLite-backed tests can build this table too.
	Status             ShiftHandoverStatus `json:"status" gorm:"type:varchar(20);default:'pending'"`
	CreatedBy          uint                `json:"created_by" gorm:"not null"`
	CreatedByUser      *userModel.Users    `gorm:"foreignKey:CreatedBy" json:"created_by_user,omitempty"`
	AcknowledgedAt     *time.Time          `json:"acknowledged_at,omitempty"`
	AcknowledgedBy     *uint               `json:"acknowledged_by,omitempty"`
	AcknowledgedByUser *userModel.Users    `gorm:"foreignKey:AcknowledgedBy" json:"acknowledged_by_user,omitempty"`
}

// CreateShiftHandoverRequest for leaving a handover note
type CreateShiftHandoverRequest struct {
	ToUserID uint   `json:"to_user_id"`
	Notes    string `json:"notes"`
}

func (c CreateShiftHandoverRequest) Validate() error {
	return validation.ValidateStruct(&c,
		validation.Field(&c.ToUserID, validation.Required.Error("the incoming person is required")),
		validation.Field(&c.Notes, validation.Required.Error("handover notes are required")),
	)
}
