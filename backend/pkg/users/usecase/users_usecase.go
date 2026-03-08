package usecase

import (
	"fmt"
	"log"
	"time"

	"github.com/ksf-service/config/database"
	unitModel "github.com/ksf-service/pkg/units/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	crypt "github.com/ksf-service/utils/encryption"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
)

// GetUserCounts returns total user count, by role, and by department
func GetUserCounts() (total int64, byRole map[string]int64, byDept map[string]int64, err error) {
	db := database.GetDB()
	byRole = make(map[string]int64)
	byDept = make(map[string]int64)
	// Total users
	if err := db.Model(&userModel.Users{}).Count(&total).Error; err != nil {
		return 0, nil, nil, err
	}
	// By role
	var roles []userModel.Roles
	if err := db.Find(&roles).Error; err != nil {
		return total, nil, nil, err
	}
	for _, role := range roles {
		var count int64
		db.Table("user_roles").Where("role_id = ?", role.ID).Count(&count)
		byRole[string(role.Name)] = count
	}
	// By department (if department info is in units or users)
	// This is a placeholder; actual implementation may depend on schema
	// Example: db.Table("users").Where("department_id = ?", deptID).Count(&count)
	// ...
	return total, byRole, byDept, nil
}

// GetUserActivityLogs returns audit logs, optionally filtered
func GetUserActivityLogs(userID *uint, action, from, to string) ([]userModel.Audit, error) {
	db := database.GetDB()
	var logs []userModel.Audit
	q := db.Preload("User")
	if userID != nil {
		q = q.Where("user_id = ?", *userID)
	}
	if action != "" {
		q = q.Where("action = ?", action)
	}
	// Optionally filter by date range
	if from != "" {
		q = q.Where("created_at >= ?", from)
	}
	if to != "" {
		q = q.Where("created_at <= ?", to)
	}
	if err := q.Order("created_at DESC").Find(&logs).Error; err != nil {
		return nil, err
	}
	return logs, nil
}

// Other existing functions remain unchanged

func GetAllRoles() ([]userModel.Roles, error) {
	var roles []userModel.Roles
	res := database.GetDB().Find(&roles)
	if res.Error != nil {
		return nil, exception.HandleDBError(res.Error)
	}
	return roles, nil
}

// UsersUseCase handles business logic
func RegisterUser(user userModel.Users, role []uint) (users userModel.Users, err error) {
	//hash the password
	var db = database.GetDB()
	password := crypt.HashText(user.Password)
	user.Password = password
	photo := user.Photo
	user.Photo = ""
	save := db.Save(&user)
	if save.Error != nil {
		log.Println("Error saving user:", save.Error)
		return userModel.Users{}, exception.HandleDBError(save.Error)
	}
	var userroles []userModel.UserRoles
	//save the roles
	for _, roleID := range role {
		item := userModel.UserRoles{
			UserId: user.ID,
			RoleID: &roleID,
		}
		//push to userroles
		userroles = append(userroles, item)
	}
	//insert the useroles
	save = db.Create(&userroles)
	if save.Error != nil {
		log.Println("Error saving user:", save.Error)
		return userModel.Users{}, exception.HandleDBError(save.Error)
	}
	user.GetRoles()
	log.Println("User saved successfully:", user.UserName)
	//perform upload to s3 in a goroutine
	go func() {
		data, contentType, err := misc.ParseBase64Image(photo)
		if err != nil {
			log.Println("Error parsing base64 image:", err)
		}
		link, err := misc.UploadItemToS3(data, contentType)
		if err != nil {
			log.Println("Error uploading image to S3:", err)
			return
		}
		log.Println("Image uploaded successfully:", link)

		user.Photo = link
		save := db.Save(&user)
		if save.Error != nil {
			log.Println("Error saving user:", save.Error)
			return
		}
	}()
	// you can use savedUser if needed
	return user, nil
}

func LoginUser(user userModel.Users) (userModel.Users, string, error) {
	//check if username is valid
	users, err := userrepo.GetUserByUsername(user.UserName)
	users.GetRoles()
	users.AttachUnit()
	users.AttachSubUnit()
	if err != nil {
		return userModel.Users{}, "", err
	}
	//hash and compare password
	compare := crypt.CheckTextHash(user.Password, users.Password)
	if !compare {
		userrepo.UpdateAuditLog(users, "failed_login", "User failed to login with invalid password")
		return userModel.Users{}, "", fmt.Errorf("invalid username or password")
	}
	// If login is successful, you can return a token or relevant value
	//generate jwt
	info := map[string]interface{}{
		"ID":       users.ID,
		"UserName": users.UserName,
	}
	//update last login
	now := time.Now()
	users.LastLogin = &now
	//update the audit log
	userrepo.UpdateAuditLog(users, "login", "User logged in")
	database.GetDB().Save(&users)
	jwt := crypt.JwtWithExpr(info, 30)
	return users, jwt, nil
}

func AddOrUpdateAddress(address userModel.CurrentLocation, user userModel.Users) (userModel.Users, error) {
	db := database.GetDB()

	// Start transaction
	tx := db.Begin()
	if tx.Error != nil {
		return user, exception.HandleDBError(tx.Error)
	}

	// Defer rollback in case of panic
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	// Update user with new location
	user.CurrentLocation = &address
	result := tx.Save(&user)
	if result.Error != nil {
		tx.Rollback()
		return user, exception.HandleDBError(result.Error)
	}

	// Update audit log
	if err := userrepo.UpdateAuditLogWithTx(tx, user, "update_address", "User updated their address"); err != nil {
		tx.Rollback()
		return user, err
	}

	// Commit transaction
	if err := tx.Commit().Error; err != nil {
		return user, exception.HandleDBError(err)
	}

	return user, nil
}

func LogoutUser(user userModel.Users) error {
	db := database.GetDB()
	now := time.Now()
	user.LastLogin = &now
	result := db.Save(&user)
	if result.Error != nil {
		return exception.HandleDBError(result.Error)
	}
	return nil
}

func UpdateUserLogoutAudit(user userModel.Users) {
	userrepo.UpdateAuditLog(user, "logout", "User logged out")
}

func GetAllUsersLocations() ([]userModel.Users, error) {
	var users []userModel.Users
	db := database.GetDB()

	result := db.Preload("CurrentLocation").Find(&users)
	if result.Error != nil {
		return nil, exception.HandleDBError(result.Error)
	}

	for i := range users {
		db.Preload("Unit").Where(&unitModel.UserUnits{UserId: users[i].ID}).Find(&users[i].Units)
		db.Preload("SubUnit").Where(&unitModel.UserSubUnits{UserId: users[i].ID}).Find(&users[i].SubUnits)
	}

	return users, nil
}

func InvalidateUserToken(token string) error {
	// Token is invalidated by removing from Redis in handler
	// This function can be extended for additional cleanup if needed
	return nil
}

func UpdateUserRole(userID uint, roleIDs []uint, admin userModel.Users) error {
	// Get user for audit log
	user, err := userrepo.GetUserById(userID)
	if err != nil {
		return err
	}

	// Update user roles with admin for Gideon transfer audit logging
	if err := userrepo.UpdateUserRole(userID, roleIDs, admin); err != nil {
		return err
	}

	// Update audit log
	userrepo.UpdateAuditLog(user, "update_roles", fmt.Sprintf("User roles updated to %v", roleIDs))

	return nil
}
