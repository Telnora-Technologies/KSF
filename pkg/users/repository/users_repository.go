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

// UpdateManagedRoles replaces only the roles in managedRoleIDs (Admin and
// Monitoring/M&E) with roleIDs, leaving every other role the user holds
// alone. Gideon and Unit Head are granted and revoked automatically as side
// effects of commanding an operation / heading a unit, so a role edit must
// never strip them.
func UpdateManagedRoles(userID uint, managedRoleIDs []uint, roleIDs []uint) error {
	db := database.GetDB()

	// Start transaction
	tx := db.Begin()
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	// Delete only the roles this editor manages — every other role the user
	// holds (gideon, unit_head, ...) is left untouched.
	if err := tx.Where("user_id = ? AND role_id IN ?", userID, managedRoleIDs).Delete(&userModel.UserRoles{}).Error; err != nil {
		tx.Rollback()
		return exception.HandleDBError(err)
	}

	// Add new roles
	for _, roleID := range roleIDs {
		roleID := roleID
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
