package usecase

import (
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/special_roles/model"
	"github.com/ksf-service/utils/exception"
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
