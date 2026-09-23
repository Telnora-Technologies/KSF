package usecase

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/csv"
	"errors"
	"fmt"
	"log"
	"mime/multipart"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	bulkjobModel "github.com/ksf-service/pkg/bulkjob/model"
	bulkjobUsecase "github.com/ksf-service/pkg/bulkjob/usecase"
	specialRolesUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	unitModel "github.com/ksf-service/pkg/units/model"
	unitsUsecase "github.com/ksf-service/pkg/units/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	crypt "github.com/ksf-service/utils/encryption"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
	"github.com/ksf-service/utils/safego"
	"github.com/ksf-service/utils/session"
	"github.com/ksf-service/utils/token"
	"gorm.io/gorm"
)

// ErrForbidden marks an authorization failure specifically (as opposed to a
// bad-input or not-found error) so callers can map it to 403 without having
// to treat every error from an authorization-checking function as 403 — that
// blanket mapping was itself a bug (see AdminGetUser).
var ErrForbidden = errors.New("forbidden")

// forbiddenError is an authorization refusal with a plain message for the
// person using the app. errors.Is(err, ErrForbidden) is true for it, so callers
// still map it to 403, but its text is just the message (no ": forbidden" tail).
type forbiddenError struct{ msg string }

func (e forbiddenError) Error() string        { return e.msg }
func (e forbiddenError) Is(target error) bool { return target == ErrForbidden }

func forbidden(msg string) error { return forbiddenError{msg: msg} }

// Forbidden lets other packages return the same clean refusal (plain message,
// still recognised as ErrForbidden so it maps to 403).
func Forbidden(msg string) error { return forbidden(msg) }

// Lookups that hit the database in production; package variables so the
// authorization rules that depend on them can be unit-tested with stubs.
var (
	// gideonRosterLookup returns the ids of the people rostered on the ACTIVE
	// operations gideonId commands. A Gideon is an operation-only role: this
	// roster is the only set of other people they may see or act on.
	gideonRosterLookup = func(gideonId uint) ([]uint, error) {
		var opIds []uint
		if err := database.GetDB().Table("operations").
			Where("gideon_id = ? AND status = ?", gideonId, "active").
			Pluck("id", &opIds).Error; err != nil {
			return nil, exception.HandleDBError(err)
		}
		return specialRolesUsecase.GetUserIdsOnOperations(opIds)
	}
	groupLeadLookup = specialRolesUsecase.IsUserMemberOfGroupsLedBy
)

// gideonRosterContains reports whether actor is a Gideon and targetUserId is
// on the roster of an ACTIVE operation they command.
func gideonRosterContains(actor userModel.Users, targetUserId uint) (bool, error) {
	if !CallerHasRole(actor, userModel.ROLE_GIDEON) {
		return false, nil
	}
	ids, err := gideonRosterLookup(actor.ID)
	if err != nil {
		return false, err
	}
	for _, id := range ids {
		if id == targetUserId {
			return true, nil
		}
	}
	return false, nil
}

// AuthorizeActingOnUser reports whether actor is allowed to view/modify
// targetUserId's account. Admin acts system-wide. A Gideon is operation-only:
// they may act on people rostered on an ACTIVE operation they command. A
// Unit Head is scoped to members of the unit(s) they actually head —
// permanent, applies regardless of any operation. A Team Lead gets the same
// kind of scoping, but per-operation instead of permanent: they may act on
// anyone who shares an (operation, role) group they currently lead (see
// IsUserMemberOfGroupsLedBy). The checks are independent — a caller only
// needs to satisfy one of them, not all, and none requires another role to
// also be held.
func AuthorizeActingOnUser(actor userModel.Users, targetUserId uint) error {
	if CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil
	}
	if actor.ID == targetUserId {
		return nil
	}
	onRoster, rErr := gideonRosterContains(actor, targetUserId)
	if rErr != nil {
		return rErr
	}
	if onRoster {
		return nil
	}
	if CallerHasRole(actor, userModel.ROLE_UNIT_HEAD) {
		inScope, err := unitsUsecase.IsUserMemberOfUnitsHeadedBy(actor.ID, targetUserId)
		if err != nil {
			return err
		}
		if inScope {
			return nil
		}
	}
	isLead, err := groupLeadLookup(actor.ID, targetUserId)
	if err != nil {
		return err
	}
	if isLead {
		return nil
	}
	return fmt.Errorf("unauthorized: %w", ErrForbidden)
}

// AuthorizeAccountChange is the narrower sibling of AuthorizeActingOnUser,
// used specifically by UpdateUser/DeleteUser: editing or deleting an
// account is deliberately NOT something a Team Lead's per-operation
// authority extends to — only Admin or a permanent Unit Head may do it (or
// the account's own owner, editing themselves). Gideon is an operation-only
// role and has no account authority.
func AuthorizeAccountChange(actor userModel.Users, targetUserId uint) error {
	if CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil
	}
	if actor.ID == targetUserId {
		return nil
	}
	if CallerHasRole(actor, userModel.ROLE_UNIT_HEAD) {
		inScope, err := unitsUsecase.IsUserMemberOfUnitsHeadedBy(actor.ID, targetUserId)
		if err != nil {
			return err
		}
		if inScope {
			return nil
		}
	}
	return fmt.Errorf("unauthorized: %w", ErrForbidden)
}

// VisibleUserIds returns the set of user IDs actor may see on a list-style
// endpoint (GetAllUsers, GetAllUsersLocations, GetUserCounts). Admin gets
// unrestricted=true (no ID filtering — sees everyone). Everyone else always
// sees themselves, plus members of any unit they permanently head, plus
// members of any (operation, role) group they currently lead as Team Lead,
// plus — for a Gideon — the people rostered on the ACTIVE operations they
// command. The scoping mechanisms are independent and additive, so a caller
// with none of them still sees just themselves rather than erroring.
func VisibleUserIds(actor userModel.Users) (ids []uint, unrestricted bool, err error) {
	if CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil, true, nil
	}

	idSet := map[uint]bool{actor.ID: true}

	headedUnits, hErr := unitsUsecase.GetUnitsHeadedByUser(actor.ID)
	if hErr != nil {
		return nil, false, hErr
	}
	if len(headedUnits) > 0 {
		unitIds := make([]uint, len(headedUnits))
		for i, u := range headedUnits {
			unitIds[i] = u.ID
		}
		var memberIds []uint
		if err := database.GetDB().Model(&unitModel.UserUnits{}).
			Where("unit_id IN ?", unitIds).
			Pluck("user_id", &memberIds).Error; err != nil {
			return nil, false, err
		}
		for _, id := range memberIds {
			idSet[id] = true
		}
	}

	ledIds, lErr := specialRolesUsecase.GetUserIdsLedBy(actor.ID)
	if lErr != nil {
		return nil, false, lErr
	}
	for _, id := range ledIds {
		idSet[id] = true
	}

	if CallerHasRole(actor, userModel.ROLE_GIDEON) {
		rosterIds, gErr := gideonRosterLookup(actor.ID)
		if gErr != nil {
			return nil, false, gErr
		}
		for _, id := range rosterIds {
			idSet[id] = true
		}
	}

	ids = make([]uint, 0, len(idSet))
	for id := range idSet {
		ids = append(ids, id)
	}
	return ids, false, nil
}

// GetUserCounts returns total user count, by role, and by department, scoped
// the same way GetAllUsers/GetAllUsersLocations are: Admin sees the
// org-wide totals; anyone else sees counts for VisibleUserIds (their own
// unit's members if they head one, their own team's members if they
// currently lead an operation's role, or just themselves otherwise). This
// route is reachable by AuthMiddlewareAdminOrGideonOrUnitHead today (role
// membership, not which role), so without this a Unit Head got the whole
// organization's headcount — now also loosened to plain AuthMiddleware
// elsewhere so a Team Lead can reach it, safely, because of this scoping.
func GetUserCounts(actor userModel.Users) (total int64, byRole map[string]int64, byDept map[string]int64, err error) {
	db := database.GetDB()
	byRole = make(map[string]int64)
	byDept = make(map[string]int64)

	scopedUserIds, unrestricted, vErr := VisibleUserIds(actor)
	if vErr != nil {
		return 0, nil, nil, vErr
	}

	// Total users
	totalQuery := db.Model(&userModel.Users{})
	if !unrestricted {
		totalQuery = totalQuery.Where("id IN ?", scopedUserIds)
	}
	if err := totalQuery.Count(&total).Error; err != nil {
		return 0, nil, nil, err
	}
	// By role
	var roles []userModel.Roles
	if err := db.Find(&roles).Error; err != nil {
		return total, nil, nil, err
	}
	for _, role := range roles {
		var count int64
		roleQuery := db.Table("user_roles").Where("role_id = ?", role.ID)
		if !unrestricted {
			roleQuery = roleQuery.Where("user_id IN ?", scopedUserIds)
		}
		roleQuery.Count(&count)
		byRole[string(role.Name)] = count
	}
	// By department (if department info is in units or users)
	// This is a placeholder; actual implementation may depend on schema
	// Example: db.Table("users").Where("department_id = ?", deptID).Count(&count)
	// ...
	return total, byRole, byDept, nil
}

// GetUserActivityLogs returns audit logs, optionally filtered. The route is
// reachable by Admin, Gideon, or Unit Head alike (AuthMiddlewareAdminOrGideonOrUnitHead
// only checks role membership, not which role) — without this, a Unit Head
// could read any user's audit history, not just members of a unit they head.
func GetUserActivityLogs(userID *uint, action, from, to string, actor userModel.Users) ([]userModel.Audit, error) {
	if userID != nil {
		if err := AuthorizeActingOnUser(actor, *userID); err != nil {
			return nil, err
		}
	} else if !CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil, fmt.Errorf("a specific user_id is required: %w", ErrForbidden)
	}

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
	db := database.GetDB()
	var roles []userModel.Roles
	res := db.Find(&roles)
	if res.Error != nil {
		return nil, exception.HandleDBError(res.Error)
	}

	// Role heads were retired (Team Lead on the operation roster replaced them), so
	// the list no longer says who was once the head of a role: no name, no photo,
	// no id.
	stripRoleHeads(roles)

	return roles, nil
}

// stripRoleHeads removes every trace of a role's former head from the list.
func stripRoleHeads(roles []userModel.Roles) {
	for i := range roles {
		roles[i].HeadUserId = nil
		roles[i].Head = nil
	}
}

// AssignRoleHead is retired. Operational roles are per-operation (roster)
// now, so nobody permanently holds them and the old "must already hold the
// role to be its head" rule could never be met. Team Lead on the operation
// roster is the per-operation "head of this role" instead.
func AssignRoleHead(roleId uint, userId uint, admin userModel.Users) (userModel.Roles, error) {
	return userModel.Roles{}, fmt.Errorf("assigning role heads is disabled — use Team Lead on the operation roster")
}

// RemoveRoleHead clears the head of a functional role.
func RemoveRoleHead(roleId uint, admin userModel.Users) (userModel.Roles, error) {
	db := database.GetDB()

	var role userModel.Roles
	if err := db.First(&role, roleId).Error; err != nil {
		return userModel.Roles{}, fmt.Errorf("role not found")
	}

	if role.HeadUserId == nil {
		return userModel.Roles{}, fmt.Errorf("role does not have a head")
	}

	oldHeadId := *role.HeadUserId
	// Same scoping as AssignRoleHead — a Unit Head may only remove a role
	// headship from someone in a unit they actually head.
	if err := AuthorizeActingOnUser(admin, oldHeadId); err != nil {
		return userModel.Roles{}, err
	}
	role.HeadUserId = nil
	if err := db.Save(&role).Error; err != nil {
		return userModel.Roles{}, exception.HandleDBError(err)
	}

	userrepo.UpdateAuditLog(admin, "remove_role_head",
		fmt.Sprintf("Admin user removed user ID %d as head of role: %s (ID: %d)", oldHeadId, role.Name, roleId))

	return role, nil
}

// UsersUseCase handles business logic
// BulkImportRowResult reports the outcome of one CSV row during a bulk user
// import — a bad row (unknown role, duplicate data, etc.) doesn't abort the
// whole batch, so the caller needs a per-row result to show what succeeded.
type BulkImportRowResult struct {
	Row          int    `json:"row"`
	Firstname    string `json:"firstname"`
	Lastname     string `json:"lastname"`
	Success      bool   `json:"success"`
	Error        string `json:"error,omitempty"`
	Warning      string `json:"warning,omitempty"`
	UserId       uint   `json:"user_id,omitempty"`
	UserName     string `json:"user_name,omitempty"`
	TempPassword string `json:"temp_password,omitempty"`
}

// bulkImportRequiredColumns are the CSV columns BulkCreateUsersFromCSV needs
// to create an account; "email" and "role" are read if present but
// optional. A blank role creates a roleless account, exactly like Add User —
// operational roles come from the operation roster, and only Admin or
// Monitoring/M&E can be set here.
var bulkImportRequiredColumns = []string{"firstname", "lastname", "phone"}

// BulkCreateUsersFromCSV reads and validates the CSV synchronously (cheap —
// it's just parsing text), creates a bulkjob record, then hands the actual
// row-by-row account creation off to a goroutine so the HTTP request can
// return immediately with a job id instead of blocking until every row
// (each of which hashes a password and writes to the DB) is done. The
// caller polls GetBulkImportJob for progress and the final per-row results.
func BulkCreateUsersFromCSV(file multipart.File, admin userModel.Users) (bulkjobModel.BulkImportJob, error) {
	defer file.Close()
	reader := csv.NewReader(file)
	// Rows shorter/longer than the header aren't fatal — get() below
	// safely returns "" for a missing column — so don't let the reader
	// reject the whole file over one ragged row the way it would with the
	// default strict FieldsPerRecord enforcement.
	reader.FieldsPerRecord = -1
	headers, err := reader.Read()
	if err != nil {
		return bulkjobModel.BulkImportJob{}, fmt.Errorf("failed to read CSV headers: %w", err)
	}
	colIndex := map[string]int{}
	for i, h := range headers {
		// Excel's "CSV UTF-8" puts an invisible byte-order mark in front of
		// the first header, which TrimSpace doesn't remove.
		h = strings.TrimPrefix(h, "\xef\xbb\xbf")
		colIndex[strings.ToLower(strings.TrimSpace(h))] = i
	}
	for _, col := range bulkImportRequiredColumns {
		if _, ok := colIndex[col]; !ok {
			return bulkjobModel.BulkImportJob{}, fmt.Errorf("missing required CSV column: %s", col)
		}
	}

	records, err := reader.ReadAll()
	if err != nil {
		return bulkjobModel.BulkImportJob{}, fmt.Errorf("failed to read CSV rows: %w", err)
	}

	job, err := bulkjobUsecase.CreateJob("user_register", admin.ID, len(records))
	if err != nil {
		return bulkjobModel.BulkImportJob{}, err
	}

	go runBulkUserImport(job.ID, colIndex, records, admin)

	return job, nil
}

// runBulkUserImport is BulkCreateUsersFromCSV's original per-row loop,
// unchanged in behavior, just run off the request goroutine against the
// records already parsed by the caller.
func runBulkUserImport(jobId uint, colIndex map[string]int, records [][]string, admin userModel.Users) {
	defer bulkjobUsecase.RecoverJob(jobId)
	db := database.GetDB()
	var results []BulkImportRowResult
	rowNum := 1 // header is row 1
	for _, record := range records {
		rowNum++
		bulkjobUsecase.UpdateProgress(jobId, rowNum-2) // rows finished so far
		get := func(col string) string {
			if i, ok := colIndex[col]; ok && i < len(record) {
				return strings.TrimSpace(record[i])
			}
			return ""
		}
		firstname, lastname := get("firstname"), get("lastname")
		email, phone := get("email"), get("phone")
		roleName := get("role")

		result := BulkImportRowResult{Row: rowNum, Firstname: firstname, Lastname: lastname}
		if firstname == "" || lastname == "" || phone == "" {
			result.Error = "firstname, lastname, and phone are required"
			results = append(results, result)
			continue
		}

		roleIDs := []uint{}
		if roleName != "" {
			var role userModel.Roles
			if err := db.Where("LOWER(name) = LOWER(?)", roleName).First(&role).Error; err != nil {
				result.Error = fmt.Sprintf("unknown role: %q", roleName)
				results = append(results, result)
				continue
			}
			// Same rule AdminCreateUser enforces — a bulk import shouldn't be a
			// side door for handing out anything but Admin / Monitoring-M&E.
			if err := ValidatePrivilegedRoleGrant(admin, []uint{role.ID}); err != nil {
				result.Error = err.Error()
				results = append(results, result)
				continue
			}
			roleIDs = append(roleIDs, role.ID)
		}

		tempPassword, err := generateTempPassword()
		if err != nil {
			result.Error = "failed to generate a temporary password"
			results = append(results, result)
			continue
		}

		newUser := userModel.Users{
			Firstname: firstname,
			Lastname:  lastname,
			UserName:  generateUniqueUsername(db, firstname, lastname),
			Password:  tempPassword,
			Contact:   phone,
			// A temporary password: the person must choose their own at first sign-in.
			MustChangePassword: true,
		}
		if email != "" {
			newUser.Email = &email
		}

		created, err := RegisterUser(newUser, roleIDs)
		if err != nil {
			result.Error = fmt.Sprintf("failed to create user: %v", err)
			results = append(results, result)
			continue
		}

		result.Success = true
		result.UserId = created.ID
		result.UserName = created.UserName
		result.TempPassword = tempPassword

		results = append(results, result)
	}

	userrepo.UpdateAuditLog(admin, "bulk_import", fmt.Sprintf("Admin bulk-imported %d user row(s) from CSV", len(results)))
	successCount := 0
	for _, r := range results {
		if r.Success {
			successCount++
		}
	}
	bulkjobUsecase.CompleteJob(jobId, successCount, len(results)-successCount, results)
}

// generateUniqueUsername derives a login username from a name (firstname.lastname,
// lowercased, non-alphanumeric characters stripped), appending a numeric
// suffix if that name is already taken.
func generateUniqueUsername(db *gorm.DB, firstname, lastname string) string {
	base := strings.ToLower(firstname + "." + lastname)
	base = strings.Map(func(r rune) rune {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '.' {
			return r
		}
		return -1
	}, base)
	if base == "" {
		base = "user"
	}
	candidate := base
	for suffix := 2; ; suffix++ {
		var count int64
		db.Model(&userModel.Users{}).Where("user_name = ?", candidate).Count(&count)
		if count == 0 {
			return candidate
		}
		candidate = fmt.Sprintf("%s%d", base, suffix)
	}
}

// generateTempPassword returns a random URL-safe string suitable as a
// one-time password for a bulk-imported account.
func generateTempPassword() (string, error) {
	b := make([]byte, 9)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

func RegisterUser(user userModel.Users, role []uint) (users userModel.Users, err error) {
	//hash the password
	var db = database.GetDB()
	// Same rule as Add User / Change Password, and never store a password that
	// could not be locked properly (an empty lock would end that account).
	if err := userModel.CheckNewPassword(user.Password, user.UserName); err != nil {
		return userModel.Users{}, err
	}
	password, hashErr := crypt.HashPassword(user.Password)
	if hashErr != nil {
		return userModel.Users{}, fmt.Errorf("could not secure the password: %w", hashErr)
	}
	user.Password = password
	photo := user.Photo
	user.Photo = ""
	// The user row and its user_roles rows must land together: without this
	// transaction, a failure creating the roles (e.g. a bad role ID) left a
	// real, loginable, roleless account committed from the user-row insert
	// alone, while the caller was told the whole operation failed.
	txErr := db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Save(&user).Error; err != nil {
			log.Println("Error saving user:", err)
			return err
		}
		var userroles []userModel.UserRoles
		for _, roleID := range role {
			item := userModel.UserRoles{
				UserId: user.ID,
				RoleID: &roleID,
			}
			userroles = append(userroles, item)
		}
		if len(userroles) == 0 {
			return nil
		}
		if err := tx.Create(&userroles).Error; err != nil {
			log.Println("Error saving user roles:", err)
			return err
		}
		return nil
	})
	if txErr != nil {
		return userModel.Users{}, exception.HandleDBError(txErr)
	}
	user.GetRoles()
	log.Println("User saved successfully:", user.UserName)
	// Upload to S3 in a goroutine. Two fixes: (1) the parse-error branch
	// logged and fell through instead of returning, so a malformed photo
	// still reached UploadItemToS3 with zero-value data/contentType,
	// uploading garbage instead of failing cleanly; (2) the goroutine
	// mutated the shared user struct (user.Photo = link; db.Save(&user))
	// while this function returned that same user immediately after
	// spawning it — a data race, and the returned response never actually
	// carried the photo either way. Now closes over just the ID and
	// operates on its own freshly-fetched copy.
	userID := user.ID
	go func() {
		defer safego.Recover("usecase.RegisterUser")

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

		var dbUser userModel.Users
		if err := db.First(&dbUser, userID).Error; err != nil {
			log.Println("Error loading user before saving photo:", err)
			return
		}
		dbUser.Photo = link
		if err := db.Save(&dbUser).Error; err != nil {
			log.Println("Error saving user:", err)
		}
	}()
	return user, nil
}

// dummyPasswordHash is compared against on a "user not found" login attempt
// so that path costs roughly the same bcrypt work as a real password check —
// otherwise a missing-username response returns measurably faster than a
// wrong-password one, which is itself a timing side-channel for username
// enumeration on top of the error-message one.
var dummyPasswordHash = crypt.HashText("not-a-real-password-timing-placeholder")

func LoginUser(user userModel.Users) (userModel.Users, string, error) {
	// Refuse a locked username BEFORE any lookup or password hashing: it costs
	// nothing, and a guessing attack gets no answer at all while locked.
	if err := defaultLoginGuard.Check(user.UserName); err != nil {
		return userModel.Users{}, "", err
	}
	//check if username is valid
	users, err := userrepo.GetUserByUsername(user.UserName)
	if err != nil {
		// Same generic message and a dummy hash comparison as a wrong
		// password, below — a distinct "user not found" message (or a
		// suspiciously fast response) lets an attacker enumerate valid
		// usernames straight from the login form. The role/unit/sub-unit
		// lookups below (run on a zero-value user, which is safe — they're
		// read-only and simply return empty) exist so this path costs the
		// same number of DB round trips as a real user's, closing the
		// smaller timing gap those extra queries would otherwise reopen.
		var dummyUser userModel.Users
		dummyUser.GetRoles()
		dummyUser.AttachUnit()
		dummyUser.AttachSubUnit()
		crypt.CheckTextHash(user.Password, dummyPasswordHash)
		// Unknown usernames are counted too, so lock behaviour cannot be used to
		// tell which usernames exist.
		if lockErr := defaultLoginGuard.RecordFailure(user.UserName); lockErr != nil {
			return userModel.Users{}, "", lockErr
		}
		return userModel.Users{}, "", fmt.Errorf("invalid username or password")
	}
	users.GetRoles()
	users.AttachUnit()
	users.AttachSubUnit()
	//hash and compare password
	compare := crypt.CheckTextHash(user.Password, users.Password)
	if !compare {
		userrepo.UpdateAuditLog(users, "failed_login", "User failed to login with invalid password")
		if lockErr := defaultLoginGuard.RecordFailure(user.UserName); lockErr != nil {
			userrepo.UpdateAuditLog(users, "login_locked", fmt.Sprintf("Sign-in locked for %d minutes after %d wrong passwords", int(loginLockDuration/time.Minute), maxFailedLogins))
			return userModel.Users{}, "", lockErr
		}
		return userModel.Users{}, "", fmt.Errorf("invalid username or password")
	}
	// Right password: forget earlier wrong guesses.
	defaultLoginGuard.Clear(user.UserName)
	// Checked only AFTER the password is right, so someone guessing usernames
	// cannot learn which accounts exist or are suspended.
	if !users.IsActive() {
		userrepo.UpdateAuditLog(users, "login_refused", fmt.Sprintf("Login refused: account is %s", users.Status))
		return userModel.Users{}, "", fmt.Errorf("this account is %s. Contact your administrator", users.Status)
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
	// A pass that remembers when the person really signed in (see utils/session): while
	// the app is in use it is renewed, up to the session limit from this moment.
	jwt := crypt.JwtSession(info, now, now, now.Add(session.Lifetime))
	return users, jwt, nil
}

// NewLocationFromRequest builds a fresh location record from only what the phone
// reports (where the person is). The request body is decoded straight into the
// database model, so without this a caller could send another location record's
// `id` and overwrite it — rewriting where someone else was.
func NewLocationFromRequest(in userModel.CurrentLocation) userModel.CurrentLocation {
	return userModel.CurrentLocation{
		Longitude: in.Longitude,
		Latitude:  in.Latitude,
		Address:   in.Address,
	}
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

	// Best-effort: log this ping to history so it can be replayed later. Not
	// part of the transaction above — a failure here shouldn't roll back the
	// actual location update.
	db.Create(&userModel.LocationHistory{
		UserId:    user.ID,
		Longitude: address.Longitude,
		Latitude:  address.Latitude,
		Address:   address.Address,
	})

	return user, nil
}

// GetUserLocationHistory returns a user's most recent location pings,
// newest first, for replaying their movement on the GPS Tracking History screen.
// Same scoping gap as GetUserActivityLogs: this sits behind
// AuthMiddlewareAdminOrGideonOrUnitHead, so a Unit Head must be additionally
// restricted to users in units they actually head — otherwise they could pull
// anyone's location history, not just their own unit's.
func GetUserLocationHistory(userId uint, limit int, actor userModel.Users) ([]userModel.LocationHistory, error) {
	if err := AuthorizeActingOnUser(actor, userId); err != nil {
		return nil, err
	}
	if limit <= 0 || limit > 500 {
		limit = 200
	}
	db := database.GetDB()
	var history []userModel.LocationHistory
	if err := db.Where("user_id = ?", userId).Order("created_at desc").Limit(limit).Find(&history).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return history, nil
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

// GetAllUsersLocations returns every user's current location, scoped via
// VisibleUserIds: Admin sees everyone, a Gideon sees the people rostered on
// their active operations, everyone else sees only themselves plus their
// unit's members (if they head one) and their team's members (if they
// currently lead an operation's role). Without this, this
// endpoint (reachable by AuthMiddlewareAdminOrGideonOrUnitHead, which only
// checks role membership, not which role) let any Unit Head see every
// user's live location system-wide.
func GetAllUsersLocations(actor userModel.Users) ([]userModel.Users, error) {
	var users []userModel.Users
	db := database.GetDB()

	// Suspended and deactivated accounts are not tracked on the live map.
	query := db.Scopes(userModel.ActiveAccounts).Preload("CurrentLocation")
	scopedUserIds, unrestricted, err := VisibleUserIds(actor)
	if err != nil {
		return nil, err
	}
	if !unrestricted {
		query = query.Where("id IN ?", scopedUserIds)
	}

	result := query.Find(&users)
	if result.Error != nil {
		return nil, exception.HandleDBError(result.Error)
	}

	for i := range users {
		db.Preload("Unit").Where("user_id = ?", users[i].ID).Find(&users[i].Units)
		db.Preload("SubUnit").Where("user_id = ?", users[i].ID).Find(&users[i].SubUnits)
		// Roles is gorm:"-" (not a real column) and was never populated here,
		// so every user on the live tracking map showed up client-side as a
		// hardcoded "team_member" regardless of their actual role.
		users[i].GetRoles()
	}

	return users, nil
}

func InvalidateUserToken(token string) error {
	// Token is invalidated by removing from Redis in handler
	// This function can be extended for additional cleanup if needed
	return nil
}

// CallerHasRole reports whether caller currently holds the named role —
// used to gate which roles a caller may grant, since the route itself
// (AuthMiddlewareAdminOrGideonOrUnitHead) only checks membership in the
// {admin, gideon, unit_head} set, not which of those three is calling.
func CallerHasRole(caller userModel.Users, name userModel.Role) bool {
	for _, ur := range caller.Roles {
		if ur.Role != nil && ur.Role.Name == name {
			return true
		}
	}
	return false
}

// ValidatePrivilegedRoleGrant rejects granting any role through this
// account-level path other than Admin or Monitoring/M&E. Every operational
// role (access_control, surveillance, crowd_control, quick_response,
// traffic_unit, transport, etc.) is granted only by rostering someone onto
// an operation (special_role_assignments); Gideon and Unit Head are granted
// only as side effects of operation command / unit-head assignment
// (syncGideonRoleGrant, AssignUnitHead) and must never be settable here.
// This check applies unconditionally, including to an Admin caller — the
// route being Admin-only restricts WHO can call this, not WHICH roles are
// safe to hand out through a full-replace account-role editor, so the
// allow-list has to be enforced here regardless of caller.
func ValidatePrivilegedRoleGrant(caller userModel.Users, roleIDs []uint) error {
	var roles []userModel.Roles
	if err := database.GetDB().Where("id IN ?", roleIDs).Find(&roles).Error; err != nil {
		return exception.HandleDBError(err)
	}
	for _, r := range roles {
		if r.Name != userModel.ROLE_ADMIN && r.Name != userModel.ROLE_MONITORING {
			return fmt.Errorf("the %q role can't be assigned here — operational roles are granted by rostering someone onto an operation, and gideon/unit_head are granted automatically", r.Name)
		}
	}
	return nil
}

// UpdateUserRole edits only the account-level roles this editor manages
// (Admin and Monitoring/M&E). Any other role the user already holds — gideon
// and unit_head (granted automatically), or a legacy operational role — is
// left exactly as it is, so the client can send the user's full role list
// without the editor stripping or rejecting the roles it can't manage.
// Asking for a non-managed role the user does NOT already hold is rejected.
// The route is Admin-only (see adminOnlyRoute in users_router.go).
func UpdateUserRole(userID uint, roleIDs []uint, admin userModel.Users) error {
	if err := AuthorizeActingOnUser(admin, userID); err != nil {
		return err
	}

	// Get user for audit log
	user, err := userrepo.GetUserById(userID)
	if err != nil {
		return err
	}

	db := database.GetDB()
	var managedRoles []userModel.Roles
	if err := db.Where("name IN ?", []userModel.Role{userModel.ROLE_ADMIN, userModel.ROLE_MONITORING}).Find(&managedRoles).Error; err != nil {
		return exception.HandleDBError(err)
	}
	managedIDs := make([]uint, 0, len(managedRoles))
	managedSet := map[uint]bool{}
	var adminRoleID uint
	for _, r := range managedRoles {
		managedIDs = append(managedIDs, r.ID)
		managedSet[r.ID] = true
		if r.Name == userModel.ROLE_ADMIN {
			adminRoleID = r.ID
		}
	}

	// Roles the user effectively holds right now — permanent rows plus any
	// they hold through an active roster assignment. The client sends the
	// user's whole list back, so those must count as "already held" (and are
	// left alone), not be rejected as if Admin were trying to grant them.
	if err := user.GetRoles(); err != nil {
		return err
	}
	heldSet := map[uint]bool{}
	for _, ur := range user.Roles {
		if ur.RoleID != nil {
			heldSet[*ur.RoleID] = true
		}
	}

	requested := []uint{}
	requestedSet := map[uint]bool{}
	for _, id := range roleIDs {
		if managedSet[id] {
			requested = append(requested, id)
			requestedSet[id] = true
			continue
		}
		if !heldSet[id] {
			return fmt.Errorf("that role can't be assigned here — operational roles come from the operation roster, and gideon/unit_head are granted automatically")
		}
	}

	if heldSet[adminRoleID] && !requestedSet[adminRoleID] {
		var otherAdmins int64
		db.Model(&userModel.UserRoles{}).
			Joins("JOIN users ON users.id = user_roles.user_id AND users.deleted_at IS NULL").
			Where("user_roles.role_id = ? AND user_roles.user_id <> ?", adminRoleID, userID).
			Count(&otherAdmins)
		if otherAdmins == 0 {
			return fmt.Errorf("can't remove the last Admin — make someone else an Admin first")
		}
	}

	if err := userrepo.UpdateManagedRoles(userID, managedIDs, requested); err != nil {
		return err
	}

	userrepo.UpdateAuditLogAbout(admin, user.ID, "update_roles",
		fmt.Sprintf("%s set the Admin/M&E role of %s to: %s", AuditPerson(admin), AuditPerson(user), roleNamesText(requested, managedRoles)))

	return nil
}

// authorizeIdentityChange keeps the official record of who someone is (first
// name, last name, rank) in Admin's hands. These appear in incident reports,
// rosters and exports, so nobody but an Admin may change them, not even on their
// own account. Sending the value the account already has is harmless. Contact,
// email and photo are not covered: those stay the person's own to keep current.
func authorizeIdentityChange(actor userModel.Users, current userModel.Users, request userModel.UserRequest) error {
	if CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil
	}
	changesName := (request.Firstname != "" && request.Firstname != current.Firstname) ||
		(request.Lastname != "" && request.Lastname != current.Lastname)
	changesRank := request.Rank != "" && request.Rank != current.Rank
	if changesName || changesRank {
		return forbidden("Name and rank can only be changed by an Admin.")
	}
	return nil
}

// UpdateUser deliberately uses AuthorizeAccountChange, not
// AuthorizeActingOnUser — a Team Lead's per-operation authority doesn't
// extend to editing a group member's account.
func UpdateUser(userID uint, request userModel.UserRequest, admin userModel.Users) (userModel.Users, error) {
	if err := AuthorizeAccountChange(admin, userID); err != nil {
		return userModel.Users{}, err
	}

	// Get user for update
	user, err := userrepo.GetUserById(userID)
	if err != nil {
		return userModel.Users{}, err
	}
	before := user // for the audit line: what actually changed

	if err := authorizeIdentityChange(admin, user, request); err != nil {
		return userModel.Users{}, err
	}

	// Update fields if provided
	if request.Firstname != "" {
		user.Firstname = request.Firstname
	}
	if request.Lastname != "" {
		user.Lastname = request.Lastname
	}
	if request.Contact != "" {
		user.Contact = request.Contact
	}
	if request.Photo != "" {
		user.Photo = request.Photo
	}
	if request.Email != "" {
		user.Email = &request.Email
	}
	if request.Rank != "" {
		user.Rank = request.Rank
	}
	if request.Status != "" {
		if err := authorizeStatusChange(admin, userID, user.Status, request.Status); err != nil {
			return userModel.Users{}, err
		}
		if request.Status != user.Status {
			// Only needed when the account is being switched off.
			targetIsAdmin := false
			if request.Status != userModel.USER_STATUS_ACTIVE {
				if err := user.GetRoles(); err != nil {
					return userModel.Users{}, err
				}
				targetIsAdmin = CallerHasRole(user, userModel.ROLE_ADMIN)
			}
			if err := guardAdminLockout(admin.ID, userID, targetIsAdmin, request.Status, countOtherActiveAdmins); err != nil {
				return userModel.Users{}, err
			}
		}
		user.Status = request.Status
	}

	// Update in database
	db := database.GetDB()
	if err := db.Save(&user).Error; err != nil {
		return userModel.Users{}, exception.HandleDBError(err)
	}

	// Suspending or deactivating takes effect NOW: end every session they have,
	// instead of waiting for their token to run out (up to 30 minutes).
	if !user.IsActive() {
		if err := token.InvalidateUserTokens(user.ID); err != nil {
			log.Println("UpdateUser: could not end the user's sessions:", err)
		}
	}

	// Update audit log
	userrepo.UpdateAuditLogAbout(admin, user.ID, "update_profile", profileUpdateText(admin, user, profileChanges(before, user)))

	return user, nil
}

// guardAdminLockout stops an Admin locking themselves, or the whole
// organisation, out. Switching an account off (suspended / inactive) is refused
// when it is your own account, or when the target is the last active Admin.
// otherActiveAdmins is a parameter so the rule can be tested without a database.
func guardAdminLockout(actorID, targetID uint, targetIsAdmin bool, requestedStatus string, otherActiveAdmins func(excludeUserID uint) (int64, error)) error {
	if requestedStatus == "" || requestedStatus == userModel.USER_STATUS_ACTIVE {
		return nil
	}
	if actorID == targetID {
		return forbidden("you cannot suspend or deactivate your own account")
	}
	if targetIsAdmin {
		others, err := otherActiveAdmins(targetID)
		if err != nil {
			return err
		}
		if others == 0 {
			return forbidden("you cannot suspend or deactivate the last active Admin — make someone else an Admin first")
		}
	}
	return nil
}

// guardAccountDeletion stops an account being deleted in a way that locks
// someone, or the whole organisation, out: nobody may delete their own account,
// and the last active Admin can never be deleted (by anyone). otherActiveAdmins
// is a parameter so the rule can be tested without a database.
func guardAccountDeletion(actorID, targetID uint, targetIsAdmin bool, otherActiveAdmins func(excludeUserID uint) (int64, error)) error {
	if actorID == targetID {
		return forbidden("you cannot delete your own account")
	}
	if targetIsAdmin {
		others, err := otherActiveAdmins(targetID)
		if err != nil {
			return err
		}
		if others == 0 {
			return forbidden("you cannot delete the last active Admin — make someone else an Admin first")
		}
	}
	return nil
}

// countOtherActiveAdmins counts Admins, other than excludeUserID, who are not
// deleted and whose account is active (a blank status counts as active).
func countOtherActiveAdmins(excludeUserID uint) (int64, error) {
	var n int64
	err := database.GetDB().Table("user_roles").
		Joins("JOIN users ON users.id = user_roles.user_id AND users.deleted_at IS NULL AND (users.status = ? OR users.status = '' OR users.status IS NULL)", userModel.USER_STATUS_ACTIVE).
		Joins("JOIN roles ON roles.id = user_roles.role_id").
		Where("roles.name = ? AND user_roles.user_id <> ?", userModel.ROLE_ADMIN, excludeUserID).
		Count(&n).Error
	if err != nil {
		return 0, exception.HandleDBError(err)
	}
	return n, nil
}

// authorizeStatusChange stops anyone below Admin from changing their OWN
// account status. AuthorizeAccountChange lets every user edit their own
// profile, so without this a suspended or deactivated user could simply set
// themselves back to active. Changing someone else's status is still decided
// by AuthorizeAccountChange (Admin, or a Unit Head over their unit).
func authorizeStatusChange(actor userModel.Users, targetUserId uint, currentStatus, requestedStatus string) error {
	if requestedStatus == "" || requestedStatus == currentStatus {
		return nil
	}
	if actor.ID != targetUserId {
		return nil
	}
	if CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil
	}
	return fmt.Errorf("you cannot change your own account status: %w", ErrForbidden)
}

// DeleteUser deliberately uses AuthorizeAccountChange, not
// AuthorizeActingOnUser — a Team Lead's per-operation authority doesn't
// extend to deleting a group member's account.
func DeleteUser(userID uint, admin userModel.Users) error {
	if err := AuthorizeAccountChange(admin, userID); err != nil {
		return err
	}

	// Get user for audit log
	user, err := userrepo.GetUserById(userID)
	if err != nil {
		return err
	}

	// Never lock someone, or the whole organisation, out: no self-delete, and
	// the last active Admin cannot be deleted by anyone.
	if err := user.GetRoles(); err != nil {
		return err
	}
	if err := guardAccountDeletion(admin.ID, userID, CallerHasRole(user, userModel.ROLE_ADMIN), countOtherActiveAdmins); err != nil {
		return err
	}

	// Log the deletion (before deleting)
	userrepo.UpdateAuditLogAbout(admin, user.ID, "delete_user", fmt.Sprintf("%s deleted the account of %s", AuditPerson(admin), AuditPerson(user)))

	// Delete user from database (soft delete via gorm.DeletedAt)
	db := database.GetDB()
	if err := db.Delete(&user).Error; err != nil {
		return exception.HandleDBError(err)
	}

	// The deleted person is signed out now, not when their token runs out.
	if err := token.InvalidateUserTokens(user.ID); err != nil {
		log.Println("DeleteUser: could not end the user's sessions:", err)
	}

	// If they commanded a running operation, that operation must not keep
	// listing a deleted account as its commander.
	releaseCommandOnDelete(admin, user)

	return nil
}

// releaseCommandOnDelete stops a deleted person commanding anything: every
// RUNNING operation they were Gideon of goes back to "no Gideon" (finished
// operations keep their history), the Gideon role is taken back, and each
// change is written to the audit log. Best effort: a failure is logged and never
// undoes the deletion. (Raw table names: pkg/operations imports this package's
// model, so importing its usecase here would loop.)
func releaseCommandOnDelete(actor userModel.Users, deleted userModel.Users) {
	db := database.GetDB()
	var ops []struct {
		ID   uint
		Name string
	}
	if err := db.Table("operations").Select("id, name").
		Where("gideon_id = ? AND status = ?", deleted.ID, "active").Scan(&ops).Error; err != nil {
		log.Println("releaseCommandOnDelete: could not list the operations:", err)
		return
	}
	if len(ops) > 0 {
		if err := db.Table("operations").
			Where("gideon_id = ? AND status = ?", deleted.ID, "active").
			Update("gideon_id", 0).Error; err != nil {
			log.Println("releaseCommandOnDelete: could not clear the commander:", err)
			return
		}
		for _, op := range ops {
			userrepo.UpdateAuditLogAbout(actor, deleted.ID, "gideon_removed",
				fmt.Sprintf("%s is no longer Gideon of operation %q: their account was deleted by %s", AuditPerson(deleted), op.Name, AuditPerson(actor)))
		}
	}
	if err := db.Exec("DELETE FROM user_roles WHERE user_id = ? AND role_id IN (SELECT id FROM roles WHERE name = ?)",
		deleted.ID, userModel.ROLE_GIDEON).Error; err != nil {
		log.Println("releaseCommandOnDelete: could not take back the Gideon role:", err)
	}
}

func ChangePassword(userID uint, oldPassword, newPassword string) error {
	user, err := userrepo.GetUserById(userID)
	if err != nil {
		return err
	}

	if !crypt.CheckTextHash(oldPassword, user.Password) {
		return fmt.Errorf("current password is incorrect")
	}
	// After an Admin reset the "current" password is the temporary one; keeping
	// it would defeat the point of forcing a change.
	if oldPassword == newPassword {
		return fmt.Errorf("the new password must be different from the current one")
	}

	if err := userModel.CheckNewPassword(newPassword, user.UserName); err != nil {
		return err
	}
	hashed, hashErr := crypt.HashPassword(newPassword)
	if hashErr != nil {
		return fmt.Errorf("could not secure the new password: %w", hashErr)
	}
	user.Password = hashed
	user.MustChangePassword = false

	db := database.GetDB()
	if err := db.Save(&user).Error; err != nil {
		return exception.HandleDBError(err)
	}

	userrepo.UpdateAuditLog(user, "change_password", "User changed their password")

	return nil
}

// authorizeAdminPasswordReset decides who may reset whose password. Only Admin
// can — a Gideon is operations-only and has no account powers, and a Team Lead
// never does. Admins change their own password through Change Password, so a
// "reset" of yourself is refused (it would also sign you out).
func authorizeAdminPasswordReset(actor userModel.Users, targetUserID uint) error {
	if !CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return fmt.Errorf("only an Admin can reset a password: %w", ErrForbidden)
	}
	if actor.ID == targetUserID {
		return fmt.Errorf("use Change Password to change your own password")
	}
	return nil
}

// AdminResetPassword replaces a user's password with a random temporary one and
// returns it — the only time it is ever shown. The account is flagged so the
// person must choose their own password at next sign-in, and every session
// they have is ended. The reset is written to the audit log.
func AdminResetPassword(userID uint, admin userModel.Users) (string, error) {
	if err := authorizeAdminPasswordReset(admin, userID); err != nil {
		return "", err
	}

	user, err := userrepo.GetUserById(userID)
	if err != nil {
		return "", err
	}

	temp, err := generateTempPassword()
	if err != nil {
		return "", fmt.Errorf("could not generate a temporary password")
	}

	hashedTemp, hashErr := crypt.HashPassword(temp)
	if hashErr != nil {
		return "", fmt.Errorf("could not secure the temporary password")
	}
	user.Password = hashedTemp
	user.MustChangePassword = true
	if err := database.GetDB().Save(&user).Error; err != nil {
		return "", exception.HandleDBError(err)
	}

	userrepo.UpdateAuditLogAbout(admin, user.ID, "reset_password",
		fmt.Sprintf("%s reset the password of %s; a new password must be chosen at next sign-in", AuditPerson(admin), AuditPerson(user)))

	// Best-effort: the new password already works and the old one no longer
	// does; ending live sessions must not fail the reset itself.
	if err := token.InvalidateUserTokens(user.ID); err != nil {
		log.Println("AdminResetPassword: could not end the user's sessions:", err)
	}
	return temp, nil
}

func UpdateUserPhoto(userID uint, photoURL string) (userModel.Users, error) {
	// Get user
	user, err := userrepo.GetUserById(userID)
	if err != nil {
		return userModel.Users{}, err
	}

	// Update photo
	user.Photo = photoURL

	// Update in database
	db := database.GetDB()
	if err := db.Save(&user).Error; err != nil {
		return userModel.Users{}, exception.HandleDBError(err)
	}

	// Update audit log
	userrepo.UpdateAuditLog(user, "update_photo", "User profile photo updated")

	return user, nil
}
