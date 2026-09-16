package usecase

import (
	"errors"
	"fmt"
	"log"

	"github.com/go-sql-driver/mysql"
	"github.com/ksf-service/config/database"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	"github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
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
	// The uniqueIndex on (user_id, operation_id, role) is the actual guard —
	// it rejects a duplicate no matter how the request arrived (double-tap,
	// retry, two concurrent callers), not just this one code path's own
	// check. HandleDBError turns MySQL 1062 into a clean, specific message
	// instead of a raw SQL error leaking to the client.
	if err := db.Create(&assignment).Error; err != nil {
		if isDuplicateKeyError(err) {
			return model.SpecialRoleAssignment{}, fmt.Errorf("this user is already assigned this role for this operation")
		}
		return model.SpecialRoleAssignment{}, exception.HandleDBError(err)
	}
	db.Preload("User").Preload("Operation").Preload("AssignedBy").First(&assignment, assignment.ID)
	return assignment, nil
}

// isDuplicateKeyError reports whether err is a MySQL unique-constraint
// violation (1062) — used to give the (user_id, operation_id, role) conflict
// a specific message rather than the generic "duplicate entry" one
// exception.HandleDBError would otherwise return.
func isDuplicateKeyError(err error) bool {
	var mysqlErr *mysql.MySQLError
	return errors.As(err, &mysqlErr) && mysqlErr.Number == 1062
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

// DeleteSpecialRoleAssignment only allows Admin, or the Gideon actually
// assigned to the roster entry's own operation, to remove it. Previously any
// caller who could reach this route (Admin or *any* Gideon, system-wide) could
// delete any roster row by ID — a Gideon commanding operation A could delete
// a roster entry belonging to operation B, which they have no relationship to.
func DeleteSpecialRoleAssignment(id uint, actor userModel.Users) error {
	db := database.GetDB()
	var assignment model.SpecialRoleAssignment
	if err := db.First(&assignment, id).Error; err != nil {
		return exception.HandleDBError(err)
	}
	if err := authorizeRosterOperationAccess(assignment.OperationID, actor); err != nil {
		return err
	}
	if err := db.Delete(&model.SpecialRoleAssignment{}, id).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// authorizeRosterOperationAccess mirrors operations' own
// authorizeOperationAccess rule (unexported there): only Admin, or the Gideon
// actually assigned to this specific operation, may act on its roster. An
// operation with no Gideon assigned yet (GideonId == 0) is Admin-only, not
// "any Gideon" — same reasoning as the operations package's own check.
func authorizeRosterOperationAccess(operationId uint, actor userModel.Users) error {
	if userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil
	}
	var operation operationsModel.Operations
	if err := database.GetDB().First(&operation, operationId).Error; err != nil {
		return exception.HandleDBError(err)
	}
	if operation.GideonId == 0 || operation.GideonId != actor.ID {
		return fmt.Errorf("only the Gideon assigned to this operation (or an admin) can manage its roster")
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
//
// The First-then-Create below is a plain check-then-write with no lock
// between the two steps, so two calls racing for the same user/operation/role
// (e.g. two incident reports landing at nearly the same instant) can both
// pass the "not found yet" check before either Create finishes. That used to
// mean a genuine duplicate row, silently, since nothing else was in place to
// catch it. The uniqueIndex on (user_id, operation_id, role) is what actually
// closes the race now: whichever Create wins, the loser's insert fails with
// MySQL 1062, which is treated the same as "already on record" — this
// function's whole contract is silent idempotency, so a duplicate-key error
// here is expected outcome, not a failure to surface.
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
	if err := db.Create(&model.SpecialRoleAssignment{
		Role:         role,
		UserID:       userId,
		OperationID:  operationId,
		AssignedByID: userId,
	}).Error; err != nil && !isDuplicateKeyError(err) {
		log.Println("EnsureOperationRosterEntry: failed to record roster entry:", err)
	}
}
