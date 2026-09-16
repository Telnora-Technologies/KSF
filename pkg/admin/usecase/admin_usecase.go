package usecase

import (
	"log"
	"mime/multipart"
	"strconv"

	"github.com/ksf-service/config/database"
	unitModel "github.com/ksf-service/pkg/units/model"
	unitsUsecase "github.com/ksf-service/pkg/units/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// AdminUseCase handles business logic

// GetUser retrieves a single user by ID, scoped by AuthorizeActingOnUser so a
// Unit Head can only look up members of a unit they actually head (Admin and
// Gideon are unrestricted) — this endpoint previously had no scoping at all,
// letting any Unit Head read any user's full profile. Takes id as a uint
// (parsing is the handler's job) so a malformed ID never gets confused with
// an authorization failure by the caller.
func GetUser(id uint, actor userModel.Users) (userModel.Users, error) {
	if err := userUsecase.AuthorizeActingOnUser(actor, id); err != nil {
		return userModel.Users{}, err
	}
	user, err := userrepo.GetUserById(id)
	if err != nil {
		return userModel.Users{}, err
	}
	user.GetRoles()
	user.AttachUnit()
	user.AttachSubUnit()
	return user, nil
}

func GetAllUsers(user userModel.Users) ([]userModel.Users, error) {
	db := database.GetDB()
	var users []userModel.Users

	// A Unit Head only sees members of the unit(s) they actually head —
	// Admin/Gideon still see everyone. Without this, any Unit Head could
	// list every user in the system via this same endpoint. Scoped in SQL
	// (one query for the headed unit IDs, one for the members) rather than
	// fetching every user and filtering in a per-row loop, which cost one
	// extra DB round-trip per user in the whole system.
	if userUsecase.CallerHasRole(user, userModel.ROLE_ADMIN) || userUsecase.CallerHasRole(user, userModel.ROLE_GIDEON) {
		if err := db.Find(&users).Error; err != nil {
			return nil, err
		}
	} else {
		headedUnits, err := unitsUsecase.GetUnitsHeadedByUser(user.ID)
		if err != nil {
			return nil, err
		}
		unitIds := make([]uint, len(headedUnits))
		for i, u := range headedUnits {
			unitIds[i] = u.ID
		}
		query := db.Where("id = ?", user.ID)
		if len(unitIds) > 0 {
			memberIds := db.Model(&unitModel.UserUnits{}).Select("user_id").Where("unit_id IN ?", unitIds)
			query = db.Where("id = ? OR id IN (?)", user.ID, memberIds)
		}
		if err := query.Find(&users).Error; err != nil {
			return nil, err
		}
	}

	for i := range users {
		users[i].GetRoles()
		users[i].AttachSubUnit()
		users[i].AttachUnit()
	}
	userrepo.UpdateAuditLog(user, "view", "viewed all users")
	return users, nil
}

// SearchUsers is the paginated counterpart to GetAllUsers, added so the admin
// Users list can stop downloading every user just to search/page through
// them client-side. GetAllUsers itself is left untouched (unpaginated, flat
// array) since numerous other screens — role assignment, Gideon assignment,
// unit pickers, etc. — depend on its existing response shape to populate
// small in-memory pickers; adding params to it would have forced every one
// of those callers to change in lockstep. This reuses the exact same
// Unit-Head-vs-Admin/Gideon scoping rule as GetAllUsers, just with a search
// filter and Count+Limit+Offset added on top of the same base query.
func SearchUsers(user userModel.Users, page, limit int, search string) ([]userModel.Users, int64, error) {
	db := database.GetDB()
	var users []userModel.Users

	if page <= 0 {
		page = 1
	}
	if limit <= 0 || limit > 100 {
		limit = 25
	}

	var query *gorm.DB
	if userUsecase.CallerHasRole(user, userModel.ROLE_ADMIN) || userUsecase.CallerHasRole(user, userModel.ROLE_GIDEON) {
		query = db.Model(&userModel.Users{})
	} else {
		headedUnits, err := unitsUsecase.GetUnitsHeadedByUser(user.ID)
		if err != nil {
			return nil, 0, err
		}
		unitIds := make([]uint, len(headedUnits))
		for i, u := range headedUnits {
			unitIds[i] = u.ID
		}
		query = db.Model(&userModel.Users{}).Where("id = ?", user.ID)
		if len(unitIds) > 0 {
			memberIds := db.Model(&unitModel.UserUnits{}).Select("user_id").Where("unit_id IN ?", unitIds)
			query = db.Model(&userModel.Users{}).Where("id = ? OR id IN (?)", user.ID, memberIds)
		}
	}

	if search != "" {
		like := "%" + search + "%"
		query = query.Where("firstname LIKE ? OR lastname LIKE ? OR user_name LIKE ?", like, like, like)
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	if err := query.Order("created_at DESC").Limit(limit).Offset((page - 1) * limit).Find(&users).Error; err != nil {
		return nil, 0, err
	}

	for i := range users {
		users[i].GetRoles()
		users[i].AttachSubUnit()
		users[i].AttachUnit()
	}
	return users, total, nil
}

func CreateOtherUser(otherUser userModel.OtherUsers, user userModel.Users) (person userModel.OtherUsers, err error) {
	db := database.GetDB()
	otherUser.Creator = &user
	photo := otherUser.Photo
	otherUser.Photo = ""
	save := db.Save(&otherUser)
	if photo != "" {
		// Was reading otherUser.Photo here — the struct field cleared to ""
		// two lines above — instead of the captured photo variable, so
		// ParseBase64Image always got an empty string and the upload
		// silently never ran. Also now closes over just the ID instead of
		// the shared otherUser struct (mirrors AttachMediaToIncident's
		// fix): fetches its own local copy before saving, so it can't race
		// the caller reading/returning the same struct concurrently.
		otherUserID := otherUser.ID
		go func() {
			data, contentType, err := misc.ParseBase64Image(photo)
			if err != nil {
				log.Println("Error parsing base64 image:", err)
				return
			}
			link, err := misc.UploadItemToS3(data, contentType)
			if err != nil {
				log.Println("Error uploading image to S3:", err)
				return
			}
			log.Println("Image uploaded successfully:", link)

			var dbUser userModel.OtherUsers
			if err := db.First(&dbUser, otherUserID).Error; err != nil {
				log.Println("Error loading other-user before saving photo:", err)
				return
			}
			dbUser.Photo = link
			if err := db.Save(&dbUser).Error; err != nil {
				log.Println("Error saving user:", err)
			}
		}()
	}
	if save.Error != nil {
		return userModel.OtherUsers{}, save.Error
	}
	userrepo.UpdateAuditLog(user, "create", "created other user category with ID "+strconv.Itoa(int(otherUser.ID)))
	return otherUser, nil
}

func EditOtherUser(otherUser userModel.OtherUsers, user_id uint, editor userModel.Users) (userModel.OtherUsers, error) {
	db := database.GetDB()
	log.Println("Updating user with ID:", otherUser)
	save := db.Save(&otherUser)
	if save.Error != nil {
		return userModel.OtherUsers{}, save.Error
	}
	// Unlike every other admin mutation here, this path never recorded who
	// made the change — edits to a security-relevant personnel record
	// (identity, contact, plate number) left no trace in the audit log.
	userrepo.UpdateAuditLog(editor, "edit_other_user", "edited other user record with ID "+strconv.Itoa(int(user_id)))
	return otherUser, nil
}

func GetAllOtherUsers(tag string, page int, limit int) (map[string]interface{}, error) {
	var otherUsers []userModel.OtherUsers
	var count int64
	offset := page * limit

	db := database.GetDB()
	query := db.Model(&userModel.OtherUsers{})
	if tag != "" {
		query = query.Where("tag = ?", tag)
	}
	// Count on its own query, before Limit/Offset are applied — chaining
	// Count() after Find() with Limit/Offset already applied is a known GORM
	// pitfall that returns the size of the paged result set (e.g. capped at
	// `limit`) rather than the true total matching the filter.
	if err := query.Count(&count).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	if err := query.Preload(clause.Associations).Order("created_at DESC").Limit(limit).Offset(offset).Find(&otherUsers).Error; err != nil {
		return nil, exception.HandleDBError(err)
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
	if err != nil {
		return otherUsers, err
	}
	// The save's own error used to be discarded, so a failed batch insert
	// (e.g. a duplicate unique field on one row) still returned success —
	// the admin saw "users created" while zero rows actually landed.
	if err := db.Save(&otherUsers).Error; err != nil {
		return nil, exception.HandleDBError(err)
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

// AdminGetAllAuditLogs returns a paginated, system-wide activity feed —
// AdminGetAuditLogsForUser only supported looking up one user's history at a
// time, with no way to browse everyone's recent activity.
func AdminGetAllAuditLogs(page, limit int, action string) ([]userModel.Audit, int64, error) {
	db := database.GetDB()
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	if page <= 0 {
		page = 1
	}
	query := db.Model(&userModel.Audit{})
	if action != "" {
		query = query.Where("action = ?", action)
	}
	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}
	var audits []userModel.Audit
	if err := query.Preload("User").Order("created_at DESC").
		Limit(limit).Offset((page - 1) * limit).Find(&audits).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}
	return audits, total, nil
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
	if err := db.Model(&userModel.Audit{}).Where("created_at >= NOW() - INTERVAL 7 DAY").Count(&audits7).Error; err != nil {
		return Analytics{}, err
	}

	type RoleCount struct {
		Name string
		Cnt  int64
	}
	var rows []RoleCount
	// join user_roles with roles to get counts per role name
	if err := db.Table("user_roles ur").Select("r.name as name, COUNT(*) as cnt").
		Joins("LEFT JOIN roles r ON r.id = ur.role_id").
		Group("r.name").Scan(&rows).Error; err != nil {
		return Analytics{}, err
	}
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
