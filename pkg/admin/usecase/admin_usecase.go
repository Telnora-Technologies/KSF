package usecase

import (
	"fmt"
	"log"
	"mime/multipart"
	"strconv"

	"github.com/ksf-service/config/database"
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
	return user, nil
}

// GetAllUsers scopes via userUsecase.VisibleUserIds: Admin/Gideon see
// everyone; anyone else sees themselves plus members of any unit they
// permanently head plus members of any (operation, role) group they
// currently lead as Team Lead. Without this, any Unit Head could list every
// user in the system via this same endpoint.
func GetAllUsers(user userModel.Users) ([]userModel.Users, error) {
	db := database.GetDB()
	var users []userModel.Users

	scopedUserIds, unrestricted, err := userUsecase.VisibleUserIds(user)
	if err != nil {
		return nil, err
	}
	query := db.Model(&userModel.Users{})
	if !unrestricted {
		query = query.Where("id IN ?", scopedUserIds)
	}
	if err := query.Find(&users).Error; err != nil {
		return nil, err
	}

	// E3: batch-loaded in a handful of fixed queries instead of the former
	// per-user loop (GetRoles/AttachUnit/AttachSubUnit, each its own query,
	// once per user) - this endpoint is hit on every open of the Users list
	// and several other screens' pickers (Roles, Special Roles, Add
	// Workforce, Wizard), so the old per-user cost was paid constantly.
	users = userUsecase.AttachUsersLocationDetails(users)
	// Opening the list is not written to the audit log: it used to add a row on every
	// open, which buried the real actions and inflated the dashboard's activity count.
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

	scopedUserIds, unrestricted, err := userUsecase.VisibleUserIds(user)
	if err != nil {
		return nil, 0, err
	}
	query := db.Model(&userModel.Users{})
	if !unrestricted {
		query = query.Where("id IN ?", scopedUserIds)
	}

	if search != "" {
		// G10: a % or _ typed into the search box used to be read as a real
		// wildcard instead of a literal character.
		like := "%" + misc.EscapeLikeWildcards(search) + "%"
		// G10b: each field was only ever checked separately, so a full name
		// typed together ("John Smith") matched nothing even though the
		// person exists - firstname is "John", lastname is "Smith", and
		// neither one alone contains "John Smith". Added as an extra OR
		// branch, not a replacement, so single-word searches keep matching
		// exactly as before.
		query = query.Where(
			"firstname LIKE ? ESCAPE '\\\\' OR lastname LIKE ? ESCAPE '\\\\' OR user_name LIKE ? ESCAPE '\\\\' OR CONCAT(firstname, ' ', lastname) LIKE ? ESCAPE '\\\\'",
			like, like, like, like,
		)
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	if err := query.Order("created_at DESC").Limit(limit).Offset((page - 1) * limit).Find(&users).Error; err != nil {
		return nil, 0, err
	}

	// E3: same batching as GetAllUsers above, applied to this paginated page
	// of users instead of a per-user loop.
	users = userUsecase.AttachUsersLocationDetails(users)
	return users, total, nil
}

func CreateOtherUser(otherUser userModel.OtherUsers, user userModel.Users) (person userModel.OtherUsers, err error) {
	db := database.GetDB()
	otherUser.Creator = &user
	// A7c: the photo used to upload in a background goroutine, only ever
	// logged on failure - the caller always got back "created" even when the
	// photo never made it to S3, leaving the record with no photo and nobody
	// ever told. Uploading here, before the save, means a failure is a real
	// error the caller sees immediately.
	photo := otherUser.Photo
	if photo != "" {
		data, contentType, err := misc.ParseBase64Image(photo)
		if err != nil {
			return userModel.OtherUsers{}, fmt.Errorf("could not read the photo: %w", err)
		}
		link, err := misc.UploadItemToS3(data, contentType)
		if err != nil {
			return userModel.OtherUsers{}, fmt.Errorf("photo could not be attached: %w", err)
		}
		otherUser.Photo = link
	}
	if err := db.Save(&otherUser).Error; err != nil {
		return userModel.OtherUsers{}, err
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

// GetAllOtherUsers lists OtherUsers rows, optionally filtered by tag and/or a
// free-text search matched against name, identity and contact (a `name LIKE
// ?`-style filter, mirroring SearchUsers/SearchWorkforce elsewhere) — added so
// callers (e.g. the blacklist add screen) can type-ahead search existing
// outsiders instead of only filtering by tag.
func GetAllOtherUsers(tag string, search string, page int, limit int) (map[string]interface{}, error) {
	var otherUsers []userModel.OtherUsers
	var count int64
	offset := page * limit

	db := database.GetDB()
	query := db.Model(&userModel.OtherUsers{})
	if tag != "" {
		query = query.Where("tag = ?", tag)
	}
	if search != "" {
		like := "%" + misc.EscapeLikeWildcards(search) + "%"
		query = query.Where("name LIKE ? ESCAPE '\\\\' OR identity LIKE ? ESCAPE '\\\\' OR contact LIKE ? ESCAPE '\\\\'", like, like, like)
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

// withPeople loads who did each entry and who it was done to, INCLUDING accounts
// that have since been deleted (an entry about a deleted account must still name
// them).
func withPeople(db *gorm.DB) *gorm.DB {
	unscoped := func(tx *gorm.DB) *gorm.DB { return tx.Unscoped() }
	return db.Preload("User", unscoped).Preload("TargetUser", unscoped)
}
// realActivity keeps out the old "someone opened a list" rows. Older versions of the
// server wrote one on every list open; they are hidden here (not deleted) so the
// log and the dashboard's activity count show only things that were done.
func realActivity(db *gorm.DB) *gorm.DB {
	// "secretariat" is the Secretary's own trail (letters, roll calls, meetings). The Admin never reads it.
	return db.Where("action <> ? AND action <> ? AND details NOT LIKE ? AND details NOT LIKE ?",
		"view", "secretariat", "user viewed all broadcast messages%", "gideon viewed operation details:%")
}

// AdminGetAuditLogsForUser returns what a person did AND what was done to them,
// newest first, each entry with the actor and (when there is one) the person it
// concerned.
func AdminGetAuditLogsForUser(userID uint) ([]userModel.Audit, error) {
	var audits []userModel.Audit
	db := database.GetDB()
	realActivity(db.Where("user_id = ? OR target_user_id = ?", userID, userID)).
		Scopes(withPeople).Order("created_at DESC").Find(&audits)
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
	query := realActivity(db.Model(&userModel.Audit{}))
	if action != "" {
		query = query.Where("action = ?", action)
	}
	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}
	var audits []userModel.Audit
	if err := query.Scopes(withPeople).Order("created_at DESC").
		Limit(limit).Offset((page - 1) * limit).Find(&audits).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}
	return audits, total, nil
}

// AdminCountAuditFailures returns the real, system-wide count of failed/
// locked/refused audit entries matching the same action filter
// AdminGetAllAuditLogs uses (empty action = all). A17c: the Audit Logs
// screen's "Failures" stat card used to count only the current page of
// loaded rows instead of this - a real total across every page. The
// "failed|locked|refused" match must stay in sync with the frontend's own
// isAuditFailure (frontend/src/features/admin/auditLabels.ts).
func AdminCountAuditFailures(action string) (int64, error) {
	db := database.GetDB()
	query := realActivity(db.Model(&userModel.Audit{}))
	if action != "" {
		query = query.Where("action = ?", action)
	}
	query = query.Where("action REGEXP ?", "failed|locked|refused")
	var count int64
	if err := query.Count(&count).Error; err != nil {
		return 0, exception.HandleDBError(err)
	}
	return count, nil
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
	if err := realActivity(db.Model(&userModel.Audit{})).Count(&totalAudits).Error; err != nil {
		return Analytics{}, err
	}
	if err := realActivity(db.Model(&userModel.Audit{})).Where("created_at >= NOW() - INTERVAL 7 DAY").Count(&audits7).Error; err != nil {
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
