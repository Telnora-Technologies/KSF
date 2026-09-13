package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

type SpecialRole string

const (
	SPECIAL_ROLE_QRF        SpecialRole = "qrf"
	SPECIAL_ROLE_MEDICAL    SpecialRole = "medical"
	SPECIAL_ROLE_K9         SpecialRole = "k9"
	SPECIAL_ROLE_VIP_DETAIL SpecialRole = "vip_detail"
	SPECIAL_ROLE_INTEL      SpecialRole = "intel"
	SPECIAL_ROLE_CROWD      SpecialRole = "crowd"
	SPECIAL_ROLE_COMMS      SpecialRole = "comms"
	SPECIAL_ROLE_LOGISTICS  SpecialRole = "logistics"
)

// SpecialRoleAssignment assigns a user to a specialist role (QRF, Medical, K9, etc.) for an operation
type SpecialRoleAssignment struct {
	ID           uint                        `gorm:"primaryKey" json:"id"`
	CreatedAt    time.Time                   `json:"created_at"`
	UpdatedAt    time.Time                   `json:"updated_at"`
	Role         SpecialRole                 `gorm:"not null" json:"role"`
	UserID       uint                        `gorm:"not null" json:"user_id"`
	User         *userModel.Users            `gorm:"foreignKey:UserID" json:"user,omitempty"`
	OperationID  uint                        `gorm:"not null" json:"operation_id"`
	Operation    *operationsModel.Operations `gorm:"foreignKey:OperationID" json:"operation,omitempty"`
	AssignedByID uint                        `gorm:"not null" json:"assigned_by_id"`
	AssignedBy   *userModel.Users            `gorm:"foreignKey:AssignedByID" json:"assigned_by,omitempty"`
}

type CreateSpecialRoleAssignmentRequest struct {
	Role        SpecialRole `json:"role"`
	UserID      uint        `json:"user_id"`
	OperationID uint        `json:"operation_id"`
}

// standardRoleOptions lets a roster entry also record someone's actual
// operational role (e.g. "crowd_control"), not just the ad-hoc specialist
// tags above — this is what makes this table double as "who served in this
// operation, and as what" rather than only tracking QRF/Medical/K9-style
// one-off specialist assignments.
var standardRoleOptions = []interface{}{
	SpecialRole(userModel.ROLE_GIDEON),
	SpecialRole(userModel.ROLE_UNIT_HEAD),
	SpecialRole(userModel.ROLE_MONITORING),
	SpecialRole(userModel.ROLE_SURVEILLANCE),
	SpecialRole(userModel.ROLE_ACCESS_CONTROL),
	SpecialRole(userModel.ROLE_TRAFFIC_UNIT),
	SpecialRole(userModel.ROLE_CROWD_CONTROL),
	SpecialRole(userModel.ROLE_QUICK_RESPONSE),
	SpecialRole(userModel.ROLE_TRANSPORT_LEAD),
	SpecialRole(userModel.ROLE_TRANSPORT_DISPATCHER),
	SpecialRole(userModel.ROLE_TRANSPORT_COORDINATOR),
	SpecialRole(userModel.ROLE_TRANSPORT_CONDUCTOR),
}

func validRoleOptions() []interface{} {
	options := []interface{}{
		SPECIAL_ROLE_QRF,
		SPECIAL_ROLE_MEDICAL,
		SPECIAL_ROLE_K9,
		SPECIAL_ROLE_VIP_DETAIL,
		SPECIAL_ROLE_INTEL,
		SPECIAL_ROLE_CROWD,
		SPECIAL_ROLE_COMMS,
		SPECIAL_ROLE_LOGISTICS,
	}
	return append(options, standardRoleOptions...)
}

func (r CreateSpecialRoleAssignmentRequest) Validate() error {
	return validation.ValidateStruct(&r,
		validation.Field(&r.Role,
			validation.Required,
			validation.In(validRoleOptions()...),
		),
		validation.Field(&r.UserID, validation.Required),
		validation.Field(&r.OperationID, validation.Required),
	)
}
