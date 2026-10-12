package usecase

// RemoveGideon takes the commander off a running or scheduled operation (the operation then has no Gideon until one is
// named). It is the counterpart of AttachOperationToUser, which could only replace a commander, never clear one.
// Nothing is deleted: the operation keeps all its records; the person only stops commanding it.

import (
	"errors"
	"fmt"
	"log"

	"github.com/ksf-service/config/database"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	"github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func actorIsAdmin(actor userModel.Users) bool {
	for _, ur := range actor.Roles {
		if ur.Role != nil && ur.Role.Name == userModel.ROLE_ADMIN {
			return true
		}
	}
	return false
}

// RemoveGideon clears the Gideon of operationId. Only an Admin may do it (checked here, because the route that calls
// the other operation functions is the only other protection). It returns the operation and the person who was relieved.
func RemoveGideon(operationId uint, actor userModel.Users) (model.Operations, userModel.Users, error) {
	if !actorIsAdmin(actor) {
		return model.Operations{}, userModel.Users{}, errors.New("only an Admin can remove a Gideon")
	}
	db := database.GetDB()
	var operation model.Operations
	var previous userModel.Users
	err := db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&operation, operationId).Error; err != nil {
			return exception.HandleDBError(err)
		}
		if operation.Status != model.OperationStatusActive && operation.Status != model.OperationStatusScheduled {
			return fmt.Errorf("this operation is not running or scheduled, so it has no commander to remove")
		}
		if operation.GideonId == 0 {
			return errors.New("this operation has no Gideon")
		}
		if err := tx.First(&previous, operation.GideonId).Error; err != nil {
			previous = userModel.Users{ID: operation.GideonId} // the account may be gone; still clear it
		}
		return exception.HandleDBError(tx.Model(&model.Operations{}).Where("id = ?", operation.ID).Update("gideon_id", 0).Error)
	})
	if err != nil {
		return model.Operations{}, userModel.Users{}, err
	}
	operation.GideonId = 0
	userrepo.UpdateAuditLog(actor, "operation", "admin removed the gideon ("+previous.Firstname+" "+previous.Lastname+") from operation: "+operation.Name)
	// They may command another running operation; the role only goes when they command none.
	syncGideonRoleRevoke(previous.ID)
	if previous.ID != 0 {
		title := "You no longer command an operation"
		body := fmt.Sprintf("%s %s relieved you of command of %s.", actor.Firstname, actor.Lastname, operation.Name)
		if _, nerr := notificationsUsecase.CreateNotification(previous.ID, notificationsModel.NotifNewAssignment, title, body, "operation", &operation.ID); nerr != nil {
			log.Printf("operation %d: notifying relieved gideon %d failed: %v", operation.ID, previous.ID, nerr)
		}
	}
	return operation, previous, nil
}
