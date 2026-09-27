package repository

import (
	"fmt"
	"log"

	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/safego"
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
	// Id 0 is "no user", never "the first user": a struct condition with a zero
	// field is silently dropped by GORM, which used to make GetUserById(0)
	// return the first row in the table (in practice, an Admin).
	if id == 0 {
		return userModel.Users{}, exception.HandleDBError(gorm.ErrRecordNotFound)
	}
	var user userModel.Users
	res := database.GetDB().Preload(clause.Associations).Where("id = ?", id).First(&user)
	if res.Error != nil {
		return userModel.Users{}, exception.HandleDBError(res.Error)
	}
	return user, nil
}

// EnsureAccountActive refuses to give something (a roster place, a shift, an ID,
// a chat) to an account that is suspended or deactivated. The message is plain
// enough to show the person using the app.
func EnsureAccountActive(u userModel.Users) error {
	if u.IsActive() {
		return nil
	}
	return fmt.Errorf("%s is %s, so they can't be chosen for this. Reactivate the account first.", u.AuditName(), u.Status)
}

// RequireActiveAccount is EnsureAccountActive for a person known only by id.
func RequireActiveAccount(id uint) error {
	if id == 0 {
		return exception.HandleDBError(gorm.ErrRecordNotFound)
	}
	var u userModel.Users
	if err := database.GetDB().Select("id, firstname, lastname, user_name, status").Where("id = ?", id).First(&u).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return EnsureAccountActive(u)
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
	// A blank username is "no user", never "the first user" (same GORM
	// zero-value-condition trap as GetUserById).
	if username == "" {
		return userModel.Users{}, exception.HandleDBError(gorm.ErrRecordNotFound)
	}
	var user userModel.Users
	res := database.GetDB().Preload(clause.Associations).Where("user_name = ?", username).First(&user)
	if res.Error != nil {
		return userModel.Users{}, exception.HandleDBError(res.Error)
	}
	return user, nil
}

func UpdateAuditLog(user userModel.Users, action string, details string) {
	go func() {
		defer safego.Recover("repository.UpdateAuditLog")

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

// UpdateAuditLogAbout records something the actor did TO another person's
// account or record. The entry is filed under the actor (who did it), and
// targetUserID says who it was done to, so a person's history shows both what
// they did and what was done to them.
func UpdateAuditLogAbout(actor userModel.Users, targetUserID uint, action string, details string) {
	go func() {
		defer safego.Recover("repository.UpdateAuditLogAbout")

		audit := &userModel.Audit{
			Action:  action,
			Details: details,
			User:    &actor,
		}
		if targetUserID != 0 {
			id := targetUserID
			audit.TargetUserId = &id
		}
		if save := database.GetDB().Save(&audit); save.Error != nil {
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
//
// Takes the caller's own transaction (tx) rather than starting its own: its
// one real caller, UpdateUserRole, needs the last-Admin lockout check and
// this save to happen atomically, inside the same transaction and under the
// same row lock - see countOtherActiveAdminsLocked's own comment for why a
// separate transaction here would not actually close that race.
func UpdateManagedRoles(tx *gorm.DB, userID uint, managedRoleIDs []uint, roleIDs []uint) error {
	// Delete only the roles this editor manages — every other role the user
	// holds (gideon, unit_head, ...) is left untouched.
	if err := tx.Where("user_id = ? AND role_id IN ?", userID, managedRoleIDs).Delete(&userModel.UserRoles{}).Error; err != nil {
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
			return exception.HandleDBError(err)
		}
	}

	return nil
}
