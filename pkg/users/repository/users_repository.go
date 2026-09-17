package repository

import (
	"log"

	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// UsersRepository handles database operations
func SaveOrUpdateUser(user *userModel.Users) (*userModel.Users, error) {
	save := database.GetDB().Save(&user)
	if save.Error != nil {
		return nil, exception.HandleDBError(save.Error)
	}
	return user, nil
}

func GetUserById(id uint) (userModel.Users, error) {
	var user userModel.Users
	res := database.GetDB().Preload(clause.Associations).Where(&userModel.Users{ID: id}).First(&user)
	if res.Error != nil {
		return userModel.Users{}, exception.HandleDBError(res.Error)
	}
	return user, nil
}

// GetUsersByIds batch-fetches users for a set of ids in a single query, so
// callers resolving a name for each row in a list (e.g. Operations by
// GideonId) don't issue one lookup per row.
func GetUsersByIds(ids []uint) ([]userModel.Users, error) {
	var users []userModel.Users
	if len(ids) == 0 {
		return users, nil
	}
	if err := database.GetDB().Where("id IN ?", ids).Find(&users).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return users, nil
}

func GetUserByUsername(username string) (userModel.Users, error) {
	var user userModel.Users
	res := database.GetDB().Preload(clause.Associations).Where(&userModel.Users{UserName: username}).First(&user)
	if res.Error != nil {
		return userModel.Users{}, exception.HandleDBError(res.Error)
	}
	return user, nil
}

func UpdateAuditLog(user userModel.Users, action string, details string) {
	go func() {
		audit := &userModel.Audit{
			Action:  action,
			Details: details,
			User:    &user,
		}
		save := database.GetDB().Save(&audit)
		if save.Error != nil {
			log.Println("Error saving audit trail", save.Error)
		}
	}()
}

func UpdateAuditLogWithTx(tx *gorm.DB, user userModel.Users, action string, details string) error {
	audit := &userModel.Audit{
		Action:  action,
		Details: details,
		User:    &user,
	}
	save := tx.Save(&audit)
	if save.Error != nil {
		log.Println("Error saving audit trail", save.Error)
		return exception.HandleDBError(save.Error)
	}
	return nil
}

// UpdateUserRole replaces userID's full set of roles with roleIDs. Used to
// be given the plain role picker's Gideon checkbox as an input and, on
// seeing it, would forcibly evict the role from whoever else held it —
// hand-rolling a "there is exactly one Gideon system-wide" invariant. That
// stopped being true once Gideon became per-operation (multiple people can
// each command their own different active operation at once), and the
// generic role picker no longer offers Gideon as a selectable role at all —
// it's granted and revoked automatically by AttachOperationToUser /
// syncGideonRoleGrant / syncGideonRoleRevoke as a side effect of commanding
// an operation. This function no longer does anything Gideon-specific; it's
// a plain "replace this user's roles" operation.
func UpdateUserRole(userID uint, roleIDs []uint, admin userModel.Users) error {
	db := database.GetDB()

	// Start transaction
	tx := db.Begin()
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	// Delete existing user roles
	if err := tx.Where(&userModel.UserRoles{UserId: userID}).Delete(&userModel.UserRoles{}).Error; err != nil {
		tx.Rollback()
		return exception.HandleDBError(err)
	}

	// Add new roles
	for _, roleID := range roleIDs {
		userRole := &userModel.UserRoles{
			UserId: userID,
			RoleID: &roleID,
		}
		if err := tx.Create(userRole).Error; err != nil {
			tx.Rollback()
			return exception.HandleDBError(err)
		}
	}

	// Commit transaction
	if err := tx.Commit().Error; err != nil {
		return exception.HandleDBError(err)
	}

	return nil
}
