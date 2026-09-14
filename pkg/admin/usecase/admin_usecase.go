package usecase

import (
	"log"
	"mime/multipart"
	"strconv"

	"github.com/ksf-service/config/database"
	unitsUsecase "github.com/ksf-service/pkg/units/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/misc"
	"gorm.io/gorm/clause"
)

// AdminUseCase handles business logic

// GetUser retrieves a single user by ID, scoped by AuthorizeActingOnUser so a
// Unit Head can only look up members of a unit they actually head (Admin and
// Gideon are unrestricted) — this endpoint previously had no scoping at all,
// letting any Unit Head read any user's full profile.
func GetUser(userID string, actor userModel.Users) (userModel.Users, error) {
	// Logic to retrieve user by ID
	id, err := strconv.ParseUint(userID, 10, 32)
	if err != nil {
		return userModel.Users{}, err
	}
	if err := userUsecase.AuthorizeActingOnUser(actor, uint(id)); err != nil {
		return userModel.Users{}, err
	}
	user, err := userrepo.GetUserById(uint(id))
	user.GetRoles()
	user.AttachUnit()
	user.AttachSubUnit()
	if err != nil {
		return userModel.Users{}, err
	}
	return user, nil
}

func GetAllUsers(user userModel.Users) ([]userModel.Users, error) {
	var users []userModel.Users
	// Logic to retrieve all users
	database.GetDB().Find(&users)

	// A Unit Head only sees members of the unit(s) they actually head —
	// Admin/Gideon still see everyone. Without this, any Unit Head could
	// list every user in the system via this same endpoint.
	if !userUsecase.CallerHasRole(user, userModel.ROLE_ADMIN) && !userUsecase.CallerHasRole(user, userModel.ROLE_GIDEON) {
		var scoped []userModel.Users
		for _, u := range users {
			if u.ID == user.ID {
				scoped = append(scoped, u)
				continue
			}
			if inScope, _ := unitsUsecase.IsUserMemberOfUnitsHeadedBy(user.ID, u.ID); inScope {
				scoped = append(scoped, u)
			}
		}
		users = scoped
	}

	for i := range users {
		users[i].GetRoles()
		users[i].AttachSubUnit()
		users[i].AttachUnit()
	}
	userrepo.UpdateAuditLog(user, "view", "viewed all users")
	return users, nil
}

func CreateOtherUser(otherUser userModel.OtherUsers, user userModel.Users) (person userModel.OtherUsers, err error) {
	db := database.GetDB()
	otherUser.Creator = &user
	photo := otherUser.Photo
	otherUser.Photo = ""
	save := db.Save(&otherUser)
	if photo != "" {
		go func() {
			data, contentType, err := misc.ParseBase64Image(otherUser.Photo)
			if err != nil {
				log.Println("Error parsing base64 image:", err)
			}
			link, err := misc.UploadItemToS3(data, contentType)
			if err != nil {
				log.Println("Error uploading image to S3:", err)
				return
			}
			log.Println("Image uploaded successfully:", link)

			otherUser.Photo = link
			save := db.Save(&otherUser)
			if save.Error != nil {
				log.Println("Error saving user:", save.Error)
				return
			}
		}()
	}
	if save.Error != nil {
		return userModel.OtherUsers{}, save.Error
	}
	userrepo.UpdateAuditLog(user, "create", "created other user category with ID "+strconv.Itoa(int(otherUser.ID)))
	return otherUser, nil
}

func EditOtherUser(otherUser userModel.OtherUsers, user_id uint) (userModel.OtherUsers, error) {
	db := database.GetDB()
	log.Println("Updating user with ID:", otherUser)
	save := db.Save(&otherUser)
	if save.Error != nil {
		return userModel.OtherUsers{}, save.Error
	}
	return otherUser, nil
}

func GetAllOtherUsers(query string, lim int) (map[string]interface{}, error) {
	var otherUsers []userModel.OtherUsers
	var count int64
	limit := lim
	offset, _ := strconv.Atoi(query)
	offset = offset * limit

	// Logic to retrieve all users
	if query == "" {
		database.GetDB().Preload(clause.Associations).Order("created_at DESC").Limit(limit).Offset(0).Find(&otherUsers).Count(&count)
	} else {
		database.GetDB().Preload(clause.Associations).Order("created_at DESC").Where("tag = ?", query).Limit(limit).Offset(offset).Find(&otherUsers).Count(&count)
	}
	result := map[string]interface{}{
		"total": count,
		"users": otherUsers,
	}
	return result, nil
}

func AdminUploadUsersFromCSV(file multipart.File, user userModel.Users) ([]userModel.OtherUsers, error) {
	db := database.GetDB()
	otherUsers, err := misc.ReadCSVFile(file, user)
	//save the array to db
	db.Save(&otherUsers)
	if err != nil {
		return otherUsers, err
	}
	userrepo.UpdateAuditLog(user, "upload", "uploaded "+strconv.Itoa(len(otherUsers))+" users from CSV")
	return otherUsers, nil
}

func AdminGetAuditLogsForUser(userID uint) ([]userModel.Audit, error) {
	var audits []userModel.Audit
	db := database.GetDB()
	db.Where("user_id = ?", userID).Order("created_at DESC").Find(&audits)
	return audits, nil
}

type Analytics struct {
	TotalUsers      int64            `json:"total_users"`
	TotalOtherUsers int64            `json:"total_other_users"`
	TotalAudits     int64            `json:"total_audits"`
	AuditsLast7Days int64            `json:"audits_last_7_days"`
	UsersByRole     map[string]int64 `json:"users_by_role"`
}

func GetAnalytics() (Analytics, error) {
	db := database.GetDB()
	var totalUsers int64
	var totalOther int64
	var totalAudits int64
	var audits7 int64

	if err := db.Model(&userModel.Users{}).Count(&totalUsers).Error; err != nil {
		return Analytics{}, err
	}
	if err := db.Model(&userModel.OtherUsers{}).Count(&totalOther).Error; err != nil {
		return Analytics{}, err
	}
	if err := db.Model(&userModel.Audit{}).Count(&totalAudits).Error; err != nil {
		return Analytics{}, err
	}
	if err := db.Model(&userModel.Audit{}).Where("created_at >= NOW() - INTERVAL '7 days'").Count(&audits7).Error; err != nil {
		return Analytics{}, err
	}

	type RoleCount struct {
		Name string
		Cnt  int64
	}
	var rows []RoleCount
	// join user_roles with roles to get counts per role name
	db.Table("user_roles ur").Select("r.name as name, COUNT(*) as cnt").
		Joins("LEFT JOIN roles r ON r.id = ur.role_id").
		Group("r.name").Scan(&rows)
	byRole := map[string]int64{}
	for _, r := range rows {
		byRole[r.Name] = r.Cnt
	}

	return Analytics{
		TotalUsers:      totalUsers,
		TotalOtherUsers: totalOther,
		TotalAudits:     totalAudits,
		AuditsLast7Days: audits7,
		UsersByRole:     byRole,
	}, nil
}
