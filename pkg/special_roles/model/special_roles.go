package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

type SpecialRole string

// SpecialRoleAssignment puts a user on an operation's roster in one of the
// main roles (userModel.RosterGrantedRoles). While the operation is active the
// user holds that role (see Users.addRosterRoles). Older rows may still carry
// a retired specialist tag (qrf, medical, k9, ...); those grant nothing.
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

// validRoleOptions is what Admin may put on a roster: only the main roles
// (userModel.RosterGrantedRoles). The old specialist tags (qrf, medical, k9,
// ...) can no longer be added — rows that already exist are left alone so
// Admin can still see and delete them, but they grant nothing.
func validRoleOptions() []interface{} {
	options := make([]interface{}, len(userModel.RosterGrantedRoles))
	for i, r := range userModel.RosterGrantedRoles {
		options[i] = SpecialRole(r)
	}
	return options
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
