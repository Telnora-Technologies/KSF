package usecase

import (
	"errors"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/special_roles/model"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
)

func CreateSpecialRoleAssignment(req model.CreateSpecialRoleAssignmentRequest, assignedById uint) (model.SpecialRoleAssignment, error) {
	db := database.GetDB()
	assignment := model.SpecialRoleAssignment{
		Role:         req.Role,
		UserID:       req.UserID,
		OperationID:  req.OperationID,
		AssignedByID: assignedById,
	}
	if err := db.Create(&assignment).Error; err != nil {
		return model.SpecialRoleAssignment{}, exception.HandleDBError(err)
	}
	db.Preload("User").Preload("Operation").Preload("AssignedBy").First(&assignment, assignment.ID)
	return assignment, nil
}

func ListSpecialRoleAssignments(operationId uint) ([]model.SpecialRoleAssignment, error) {
	db := database.GetDB()
	var assignments []model.SpecialRoleAssignment
	query := db.Preload("User").Preload("Operation").Preload("AssignedBy").Order("created_at DESC")
	if operationId > 0 {
		query = query.Where("operation_id = ?", operationId)
	}
	if err := query.Find(&assignments).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return assignments, nil
}

func DeleteSpecialRoleAssignment(id uint) error {
	db := database.GetDB()
	if err := db.Delete(&model.SpecialRoleAssignment{}, id).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// EnsureOperationRosterEntry records that a user contributed to an operation
// under a given role, if it isn't already on record — this is what lets the
// roster reflect everyone who actually showed up and worked an operation
// (via their reports auto-linking to it), not just people an Admin manually
// tagged with a specialist assignment. Silently idempotent: calling it again
// for the same user/role/operation is a no-op, and a lookup failure never
// blocks whatever triggered the roster entry (usually incident reporting).
func EnsureOperationRosterEntry(userId uint, role model.SpecialRole, operationId uint) {
	if userId == 0 || role == "" || operationId == 0 {
		return
	}
	db := database.GetDB()
	var existing model.SpecialRoleAssignment
	err := db.Where("user_id = ? AND operation_id = ? AND role = ?", userId, operationId, role).
		First(&existing).Error
	if err == nil {
		// Already on record — nothing to do.
		return
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		// A real DB error (not "no such row") — don't treat it as "not
		// found" and risk creating a duplicate; just skip this attempt.
		return
	}
	db.Create(&model.SpecialRoleAssignment{
		Role:         role,
		UserID:       userId,
		OperationID:  operationId,
		AssignedByID: userId,
	})
}
