package repository

import (
	"fmt"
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

func UpdateUserRole(userID uint, roleIDs []uint, admin userModel.Users) error {
	db := database.GetDB()

	// Start transaction
	tx := db.Begin()
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	// Check if Gideon role is being assigned
	var gideonRole userModel.Roles
	if err := db.Where("name = ?", userModel.ROLE_GIDEON).First(&gideonRole).Error; err != nil {
		tx.Rollback()
		return exception.HandleDBError(err)
	}

	// Helper function to check if slice contains an item
	contains := func(slice []uint, item uint) bool {
		for _, s := range slice {
			if s == item {
				return true
			}
		}
		return false
	}

	// If Gideon role is being assigned to this user
	if contains(roleIDs, gideonRole.ID) {
		// Find current Gideon holder — locked within tx (not read via the
		// plain db handle) so two concurrent Gideon-role transfers can't both
		// read the same prior holder and both proceed independently,
		// leaving an inconsistent state or an incomplete transfer audit.
		var currentGideon userModel.UserRoles
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("role_id = ?", gideonRole.ID).First(&currentGideon).Error; err == nil {
			// If different user currently has Gideon role, remove it
			if currentGideon.UserId != userID {
				// Get previous Gideon user details for audit
				var prevGideon userModel.Users
				if err := db.First(&prevGideon, currentGideon.UserId).Error; err == nil {
					// Remove Gideon role from previous holder within transaction
					if err := tx.Where("user_id = ? AND role_id = ?", currentGideon.UserId, gideonRole.ID).Delete(&userModel.UserRoles{}).Error; err != nil {
						tx.Rollback()
						return exception.HandleDBError(err)
					}

					// Log the Gideon transfer within transaction
					audit := &userModel.Audit{
						Action:  "gideon_role_transferred",
						Details: fmt.Sprintf("Gideon role transferred from %s %s (ID: %d) to user ID: %d by %s %s (ID: %d)", prevGideon.Firstname, prevGideon.Lastname, prevGideon.ID, userID, admin.Firstname, admin.Lastname, admin.ID),
						User:    &prevGideon,
					}
					if err := tx.Save(&audit).Error; err != nil {
						log.Println("Error saving audit trail", err)
					}
				}
			}
		}
	}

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
