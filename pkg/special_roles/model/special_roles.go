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

// SpecialRoleAssignment assigns a user to a specialist role (QRF, Medical, K9, etc.) for an operation.
// The (user_id, operation_id, role) unique index is the real duplicate guard —
// the same person can't be recorded twice for the same role on the same
// operation, but can hold different roles on one operation or the same role
// across different operations. Deliberately has no timing/status check on
// Operation: pre-assigning personnel to a future operation is intentional
// and allowed, not a bug to fix.
type SpecialRoleAssignment struct {
	ID           uint                        `gorm:"primaryKey" json:"id"`
	CreatedAt    time.Time                   `json:"created_at"`
	UpdatedAt    time.Time                   `json:"updated_at"`
	// SpecialRole is a defined Go type (not a plain string), so GORM doesn't
	// apply its usual default varchar(255) mapping and instead generates a
	// TEXT column — which MySQL refuses to use in a key/index without an
	// explicit prefix length. size:50 gives it a real, indexable column type.
	Role         SpecialRole                 `gorm:"not null;size:50;uniqueIndex:idx_user_op_role" json:"role"`
	UserID       uint                        `gorm:"not null;uniqueIndex:idx_user_op_role" json:"user_id"`
	User         *userModel.Users            `gorm:"foreignKey:UserID" json:"user,omitempty"`
	OperationID  uint                        `gorm:"not null;uniqueIndex:idx_user_op_role" json:"operation_id"`
	Operation    *operationsModel.Operations `gorm:"foreignKey:OperationID" json:"operation,omitempty"`
	AssignedByID uint                        `gorm:"not null" json:"assigned_by_id"`
	AssignedBy   *userModel.Users            `gorm:"foreignKey:AssignedByID" json:"assigned_by,omitempty"`
	// IsLead marks this person as the team lead for this specific role, on
	// this specific operation — e.g. the Access Control lead for Operation 1
	// can be a different person from the Access Control lead for Operation 2,
	// and neither is the same thing as the permanent, operation-independent
	// Unit Head. At most one row can be the lead per (operation_id, role) —
	// enforced in SetRosterLead, not by a DB constraint (MySQL has no
	// partial/conditional unique index), the same way AssignUnitHead
	// auto-replaces the prior holder instead of relying on a constraint.
	IsLead bool `gorm:"not null;default:false" json:"is_lead"`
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
// one-off specialist assignments. Built from userModel.OperationalRoles (the
// single canonical list) rather than retyped here, so this can't drift out
// of sync with the role set incident_usecase.go's roster-recording logic uses.
func standardRoleOptions() []interface{} {
	options := make([]interface{}, len(userModel.OperationalRoles))
	for i, r := range userModel.OperationalRoles {
		options[i] = SpecialRole(r)
	}
	return options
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
	return append(options, standardRoleOptions()...)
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
