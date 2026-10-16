package usecase

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/csv"
	"errors"
	"fmt"
	"log"
	"math"
	"mime/multipart"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	bulkjobModel "github.com/ksf-service/pkg/bulkjob/model"
	bulkjobUsecase "github.com/ksf-service/pkg/bulkjob/usecase"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	presenceUsecase "github.com/ksf-service/pkg/presence/usecase"
	specialRolesUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	crypt "github.com/ksf-service/utils/encryption"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
	"github.com/ksf-service/utils/safego"
	"github.com/ksf-service/utils/session"
	"github.com/ksf-service/utils/token"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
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

// DisconnectChatSockets forcibly closes every live chat WebSocket connection
// belonging to a user. pkg/chat/usecase already imports this package, so this
// package can't import pkg/chat back without a cycle - cmd/intialize.go wires
// this to the real Hub.DisconnectUser at startup instead. Left nil (a no-op)
// only in tests that never set it.
var DisconnectChatSockets = func(userID uint, reason string) {}

// OnLocationUpdate is told about every location ping (cmd/intialize.go wires it to
// the attendance module's left-the-venue check; same import-cycle reason as above).
var OnLocationUpdate = func(userID uint, lat, lng float64) {}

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
// Team Lead may act on anyone who shares an (operation, role) group they
// currently lead (see IsUserMemberOfGroupsLedBy). The checks are independent
// — a caller only needs to satisfy one of them, not all, and none requires
// another role to also be held.
//
// C2c: the permanent Unit Head's equivalent, unit-scoped branch
// (IsUserMemberOfUnitsHeadedBy) was removed here — Team Lead's per-operation
// scoping already covers the same kind of case independently, so removing it
// changes nothing for anyone who only ever had it through Team Lead standing.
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
// used specifically by UpdateUser/DeleteUser: editing or deleting an account
// is deliberately NOT something a Team Lead's per-operation authority
// extends to — only Admin may do it (or the account's own owner, editing
// themselves). Gideon is an operation-only role and has no account authority.
//
// C2c: a permanent Unit Head used to have an independent branch here too
// (IsUserMemberOfUnitsHeadedBy) - removed along with the rest of the retired
// units system, with no Team Lead replacement, matching this function's own
// standing rule that per-operation authority was never meant to reach
// account edit/delete in the first place.
func AuthorizeAccountChange(actor userModel.Users, targetUserId uint) error {
	if CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil
	}
	if actor.ID == targetUserId {
		return nil
	}
	return fmt.Errorf("unauthorized: %w", ErrForbidden)
}

// VisibleUserIds returns the set of user IDs actor may see on a list-style
// endpoint (GetAllUsers, GetAllUsersLocations, GetUserCounts). Admin gets
// unrestricted=true (no ID filtering — sees everyone). Everyone else always
// sees themselves, plus members of any (operation, role) group they
// currently lead as Team Lead, plus — for a Gideon — the people rostered on
// the ACTIVE operations they command. The scoping mechanisms are independent
// and additive, so a caller with none of them still sees just themselves
// rather than erroring.
//
// C2c: the permanent Unit Head's equivalent, unit-scoped branch
// (GetUnitsHeadedByUser + unit membership lookup) was removed here — Team
// Lead's per-operation scoping already covers the same kind of case
// independently, so removing it changes nothing for anyone who only ever had
// it through Team Lead standing.
func VisibleUserIds(actor userModel.Users) (ids []uint, unrestricted bool, err error) {
	if CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil, true, nil
	}

	idSet := map[uint]bool{actor.ID: true}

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
		// G8: a bare "YYYY-MM-DD" date compares as that day's midnight
		// (00:00:00), so "to=2026-09-21" used to exclude every audit line
		// actually logged ON the 21st. If the caller sent only a date (no
		// time component), extend it to the last instant of that day.
		toBound := to
		if len(to) == len("2006-01-02") {
			toBound = to + " 23:59:59"
		}
		q = q.Where("created_at <= ?", toBound)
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
	// The "." separator between firstname and lastname always survives the
	// strip above, so a name with no real letters/digits in either part
	// (e.g. both are pure punctuation) used to leave base as a bare "." -
	// caught here now, found while testing: the emptiness check below only
	// ever matched a truly empty string, never this equally-invalid case.
	if !strings.ContainsAny(base, "abcdefghijklmnopqrstuvwxyz0123456789") {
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

// GenerateTempPassword makes a random temporary password (for the Admin Assistant's Add User, which
// shows it once instead of asking the Admin to invent one).
func GenerateTempPassword() (string, error) { return generateTempPassword() }

func RegisterUser(user userModel.Users, role []uint) (users userModel.Users, err error) {
	//hash the password
	// A leading/trailing space is easy to pick up from a phone keyboard's
	// autocorrect and invisible once typed - trim it here, once, at the one
	// place every account-creation path (Add User, CSV import, first admin)
	// funnels through, so a username can never be SAVED with hidden
	// whitespace baked in.
	user.UserName = strings.TrimSpace(user.UserName)
	// G8c: refuse a username/email that belonged to a recently (<90 days)
	// deleted account with a clear, specific message - before this, that
	// value's own Users row had already been renamed away (see
	// reserveUsernameAndEmailForDeletion), so the database's own unique
	// constraint no longer caught this at all, and a bulk import in
	// particular would only ever have failed later with a confusing,
	// unexplained duplicate-key error for a name collision the importer
	// couldn't see anywhere in their own data.
	if err := CheckUsernameEmailNotRecentlyDeleted(user.UserName, user.Email); err != nil {
		return userModel.Users{}, err
	}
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
	var seat seatChange
	txErr := db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Save(&user).Error; err != nil {
			log.Println("Error saving user:", err)
			return err
		}
		requestedNew := map[uint]bool{}
		for _, id := range role {
			requestedNew[id] = true
		}
		ch, gerr := guardSeatRoleChange(tx, map[uint]bool{}, requestedNew)
		seat = ch
		if gerr != nil {
			return gerr
		}
		if err := EnforceFinanceCap(tx, 0, role); err != nil {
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
	if errors.Is(txErr, ErrFinanceCap) {
		return userModel.Users{}, ErrFinanceCap
	}
	if errors.Is(txErr, ErrForbidden) {
		reportSeatRefusal(txErr, seat.Kind, userModel.Users{}, userModel.Users{UserName: user.UserName})
		return userModel.Users{}, txErr
	}
	if txErr != nil {
		return userModel.Users{}, exception.HandleDBError(txErr)
	}
	user.GetRoles()
	if seat.Bootstrap {
		userModel.SeatEvent(userModel.SeatEventBootstrap, userModel.Users{}, user, "the account was created with the Finance seat")
	}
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
	// Trim BEFORE the lockout check and the lookup below, so both use the
	// exact same normalized username - the lockout bucket already trimmed its
	// own key (normalizeLoginKey), but the actual credential lookup did not,
	// which meant a stray space could pass the lockout check as one account
	// while the real lookup treated it as a different, nonexistent one.
	user.UserName = strings.TrimSpace(user.UserName)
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
		// usernames straight from the login form. The role lookup below (run
		// on a zero-value user, which is safe — it's read-only and simply
		// returns empty) exists so this path costs the same number of DB
		// round trips as a real user's, closing the smaller timing gap that
		// extra query would otherwise reopen.
		var dummyUser userModel.Users
		dummyUser.GetRoles()
		crypt.CheckTextHash(user.Password, dummyPasswordHash)
		// Unknown usernames are counted too, so lock behaviour cannot be used to
		// tell which usernames exist.
		if lockErr := defaultLoginGuard.RecordFailure(user.UserName); lockErr != nil {
			return userModel.Users{}, "", lockErr
		}
		return userModel.Users{}, "", fmt.Errorf("invalid username or password")
	}
	users.GetRoles()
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

// AddOrUpdateAddress is hit by a routine GPS ping every 30 seconds from every
// signed-in phone - one of the highest-frequency writes in the whole app, so
// it deliberately does the least possible work per call (see E1's tracker
// entry for the same discipline applied to chat).
//
// Two things it used to do, and no longer does: (1) it re-saved the WHOLE
// user row (every column, including the base64 photo) via GORM's Save,
// TWICE per ping (once directly, once again as a side effect of the audit
// write's association save) to update three numbers - now it updates only
// current_locations' own row. (2) it inserted a brand-new current_locations
// row on every single ping, abandoning the previous one forever with no
// cleanup - now it reuses the same row, since "where you are right now" only
// ever needs to hold the one latest position (separate, unbounded location
// history for replay is still recorded below, unchanged).
//
// It also no longer writes an audit-log entry for this: an audit log is for
// things an Admin might need to review ("who reset this password", "who
// deleted this user"), not a routine telemetry event repeating every 30
// seconds for every person signed in - writing one here just buried the
// entries that actually matter under thousands of identical, meaningless
// "User updated their address" lines.
// movementThresholdMeters matches the phone's own existing rule for when a
// location change is "real" (see frontend's getDistance/50m check before it
// bothers re-fetching a street address) - reused here so a new
// location_histories replay row is only recorded on real movement, not on
// every fixed 30-second tick while someone stands still. E2b.
const movementThresholdMeters = 50.0

// haversineMeters returns the great-circle distance between two lat/lon
// points in meters.
func haversineMeters(lat1, lon1, lat2, lon2 float64) float64 {
	const earthRadiusMeters = 6371000.0
	toRad := func(deg float64) float64 { return deg * math.Pi / 180 }
	dLat := toRad(lat2 - lat1)
	dLon := toRad(lon2 - lon1)
	a := math.Sin(dLat/2)*math.Sin(dLat/2) +
		math.Cos(toRad(lat1))*math.Cos(toRad(lat2))*math.Sin(dLon/2)*math.Sin(dLon/2)
	c := 2 * math.Atan2(math.Sqrt(a), math.Sqrt(1-a))
	return earthRadiusMeters * c
}

func AddOrUpdateAddress(address userModel.CurrentLocation, user userModel.Users) (userModel.Users, error) {
	db := database.GetDB()

	// A location update means the phone just talked to us, even with the app closed.
	presenceUsecase.Touch(user.ID)

	// Captured BEFORE it's overwritten below, so the history-write decision
	// afterward can tell whether this ping represents real movement.
	previousLocation := user.CurrentLocation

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

	if user.CurrentLocationID != nil && *user.CurrentLocationID != 0 {
		if err := tx.Model(&userModel.CurrentLocation{}).Where("id = ?", *user.CurrentLocationID).
			Updates(map[string]interface{}{
				"longitude": address.Longitude,
				"latitude":  address.Latitude,
				"address":   address.Address,
			}).Error; err != nil {
			tx.Rollback()
			return user, exception.HandleDBError(err)
		}
		address.ID = *user.CurrentLocationID
	} else {
		// First-ever ping for this person: nothing existing to reuse yet.
		if err := tx.Create(&address).Error; err != nil {
			tx.Rollback()
			return user, exception.HandleDBError(err)
		}
		if err := tx.Model(&userModel.Users{}).Where("id = ?", user.ID).
			Update("current_location_id", address.ID).Error; err != nil {
			tx.Rollback()
			return user, exception.HandleDBError(err)
		}
	}

	if err := tx.Commit().Error; err != nil {
		return user, exception.HandleDBError(err)
	}

	user.CurrentLocation = &address
	user.CurrentLocationID = &address.ID

	// Best-effort and off the request path: a failure here never affects the ping.
	go func() {
		defer safego.Recover("users.onLocationUpdate")
		OnLocationUpdate(user.ID, address.Latitude, address.Longitude)
	}()

	// Only record a new history row when the person has actually moved a
	// meaningful distance since their last recorded position - not on every
	// fixed 30-second tick regardless of whether they moved at all. E2b: this
	// is what keeps location_histories from growing forever even for someone
	// standing still with the app open all day; a 90-day cleanup (see
	// cmd/scheduler.go's PruneOldLocationHistory) is the other half.
	moved := previousLocation == nil ||
		haversineMeters(previousLocation.Latitude, previousLocation.Longitude, address.Latitude, address.Longitude) > movementThresholdMeters
	if moved {
		// Best-effort: log this ping to history so it can be replayed later. Not
		// part of the transaction above — a failure here shouldn't roll back the
		// actual location update.
		db.Create(&userModel.LocationHistory{
			UserId:    user.ID,
			Longitude: address.Longitude,
			Latitude:  address.Latitude,
			Address:   address.Address,
		})
	}

	return user, nil
}

// PruneOldLocationHistory deletes location_histories rows older than
// retentionDays - the backstop half of E2b (the other half is the
// movement-gating in AddOrUpdateAddress above, which already stops most of
// the growth; this handles the rest, so even continuously-moving staff don't
// accumulate replay data forever). Returns how many rows were removed.
func PruneOldLocationHistory(retentionDays int) (int64, error) {
	if retentionDays <= 0 {
		return 0, fmt.Errorf("retentionDays must be positive")
	}
	cutoff := time.Now().AddDate(0, 0, -retentionDays)
	result := database.GetDB().Where("created_at < ?", cutoff).Delete(&userModel.LocationHistory{})
	if result.Error != nil {
		return 0, exception.HandleDBError(result.Error)
	}
	return result.RowsAffected, nil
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

	// Units/SubUnits/Roles (including roster-granted roles) are batch-loaded
	// for every user in a handful of fixed queries instead of the former
	// per-user loop (1 + 3N+ queries), which mattered here because this
	// endpoint is polled every 10 seconds by the Tracking screen.
	users = AttachUsersLocationDetails(users)

	return users, nil
}

// AttachUsersLocationDetails batch-loads effective Roles (permanent
// user_roles rows plus in-memory roster-granted roles — see Users.GetRoles /
// addRosterRoles) for every user in one pass, using the same batch-query
// shape as attachGideonNames / attachIncidentCounts (pkg/operations/usecase)
// and attachOrganizationIssuedCounts (pkg/workforce/usecase). Exported so any
// package with a user list to enrich can reuse it instead of writing its own
// per-user loop (see E3: pkg/admin/usecase's GetAllUsers/SearchUsers used to
// do exactly that).
//
// C2c: this used to also batch-load Units and SubUnits (hence the name,
// despite never actually touching location data) - removed along with the
// rest of the retired units system. Kept the name and signature so its 3
// existing callers didn't need to change.
func AttachUsersLocationDetails(users []userModel.Users) []userModel.Users {
	return AttachUserRoles(users)
}

// AttachUserRoles fills in Roles (permanent + roster-granted, exactly the
// same rule addRosterRoles/GetRoles uses for one user) for a whole slice of
// users in a handful of batched queries instead of calling GetRoles() once
// per user - the same pattern attachUsersLocationDetails already uses for
// units/sub-units, pulled out on its own so other packages (e.g. chat's
// conversation list, polled by every phone every 15s) can reuse just the
// roles part without also paying for units/sub-units they don't need.
func AttachUserRoles(users []userModel.Users) []userModel.Users {
	if len(users) == 0 {
		return users
	}
	db := database.GetDB()

	ids := make([]uint, len(users))
	for i, u := range users {
		ids[i] = u.ID
	}

	// Permanent roles (user_roles table).
	var userRoles []userModel.UserRoles
	if err := db.Preload(clause.Associations).Where("user_id IN ?", ids).Find(&userRoles).Error; err != nil {
		log.Println("AttachUserRoles: failed to batch-load roles:", err)
	}
	rolesByUser := make(map[uint][]userModel.UserRoles, len(users))
	for _, ur := range userRoles {
		rolesByUser[ur.UserId] = append(rolesByUser[ur.UserId], ur)
	}

	// Roster-granted roles: identical rule to addRosterRoles (a roster row
	// whose role is in RosterGrantedRoles counts as that role for as long as
	// its operation is still "active"), evaluated for every user in one query
	// instead of one query per user. Raw table names for the same reason
	// addRosterRoles uses them: pkg/special_roles imports this package.
	granted := make([]string, len(userModel.RosterGrantedRoles))
	for i, r := range userModel.RosterGrantedRoles {
		granted[i] = string(r)
	}
	var rosterRows []struct {
		UserId uint
		Role   string
	}
	if err := db.Table("special_role_assignments AS sra").
		Select("DISTINCT sra.user_id AS user_id, sra.role AS role").
		Joins("JOIN operations AS o ON o.id = sra.operation_id").
		Where("sra.user_id IN ? AND o.status = ? AND sra.role IN ?", ids, "active", granted).
		Scan(&rosterRows).Error; err != nil {
		log.Println("AttachUserRoles: could not read the roster:", err)
	}
	rosterRoleNamesByUser := make(map[uint][]string, len(users))
	roleNameSet := make(map[string]struct{})
	for _, r := range rosterRows {
		rosterRoleNamesByUser[r.UserId] = append(rosterRoleNamesByUser[r.UserId], r.Role)
		roleNameSet[r.Role] = struct{}{}
	}

	// Resolve every distinct roster role name to its Roles row once, instead
	// of once per (user, role) pair as the old per-user addRosterRoles did.
	roleByName := make(map[string]userModel.Roles, len(roleNameSet))
	if len(roleNameSet) > 0 {
		names := make([]string, 0, len(roleNameSet))
		for n := range roleNameSet {
			names = append(names, n)
		}
		var roleRows []userModel.Roles
		if err := db.Where("name IN ?", names).Find(&roleRows).Error; err != nil {
			log.Println("AttachUserRoles: failed to resolve roster role names:", err)
		}
		for _, r := range roleRows {
			roleByName[string(r.Name)] = r
		}
	}

	for i := range users {
		uid := users[i].ID
		users[i].Roles = rolesByUser[uid]

		held := make(map[userModel.Role]bool, len(users[i].Roles))
		for _, ur := range users[i].Roles {
			if ur.Role != nil {
				held[ur.Role.Name] = true
			}
		}
		for _, name := range rosterRoleNamesByUser[uid] {
			if held[userModel.Role(name)] {
				continue
			}
			role, ok := roleByName[name]
			if !ok {
				continue
			}
			roleCopy := role
			roleID := roleCopy.ID
			users[i].Roles = append(users[i].Roles, userModel.UserRoles{UserId: uid, RoleID: &roleID, Role: &roleCopy})
			held[userModel.Role(name)] = true
		}
	}

	return users
}

func InvalidateUserToken(token string) error {
	// Token is invalidated by removing from Redis in handler
	// This function can be extended for additional cleanup if needed
	return nil
}

// CallerHasRole reports whether caller currently holds the named role.
func CallerHasRole(caller userModel.Users, name userModel.Role) bool {
	// A person wearing a hat (the X-Acting-Role header, Assistant/Guide/Tutor only) has that one role.
	if caller.ActingRole != "" && name != caller.ActingRole {
		return false
	}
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
// an operation (special_role_assignments); Gideon is granted only as a side
// effect of operation command (syncGideonRoleGrant) and must never be
// settable here. This check applies unconditionally, including to an Admin
// caller — the route being Admin-only restricts WHO can call this, not WHICH
// roles are safe to hand out through a full-replace account-role editor, so
// the allow-list has to be enforced here regardless of caller.
func ValidatePrivilegedRoleGrant(caller userModel.Users, roleIDs []uint) error {
	var roles []userModel.Roles
	if err := database.GetDB().Where("id IN ?", roleIDs).Find(&roles).Error; err != nil {
		return exception.HandleDBError(err)
	}
	for _, r := range roles {
		if !userModel.IsAccountGrantableRole(r.Name) {
			return fmt.Errorf("the %q role can't be assigned here — operational roles are granted by rostering someone onto an operation, and gideon is granted automatically", r.Name)
		}
	}
	return nil
}

// UpdateUserRole edits only the account-level roles this editor manages
// (Admin and Monitoring/M&E). Any other role the user already holds — gideon
// (granted automatically), or a legacy operational role — is left exactly as
// it is, so the client can send the user's full role list without the editor
// stripping or rejecting the roles it can't manage. Asking for a non-managed
// role the user does NOT already hold is rejected.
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
	if err := db.Where("name IN ?", userModel.AccountGrantableRoles()).Find(&managedRoles).Error; err != nil {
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
			return fmt.Errorf("that role can't be assigned here — operational roles come from the operation roster, and gideon is granted automatically")
		}
	}

	// The last-Admin check and the actual role change happen in one
	// transaction, with a row lock taken on every currently active Admin
	// first (countOtherActiveAdminsLocked) - the same fix G8 already applied
	// to UpdateUser's status-change path. Before this, the count above ran as
	// a plain, unlocked read outside any transaction: two concurrent
	// requests, each demoting a DIFFERENT Admin's role, could each read
	// "someone else is still Admin" and both proceed, together leaving zero.
	// A second, concurrent attempt now has to wait for this one to commit or
	// roll back before it can take the same lock and read its own count.
	removesAdmin := heldSet[adminRoleID] && !requestedSet[adminRoleID]
	var seat seatChange
	err = db.Transaction(func(tx *gorm.DB) error {
		if removesAdmin {
			others, err := countOtherActiveAdminsLocked(tx, userID)
			if err != nil {
				return err
			}
			if others == 0 {
				return fmt.Errorf("can't remove the last Admin — make someone else an Admin first")
			}
		}
		// The protected Finance seat: the Admin cannot take it from a holder, give it without the holders' approval
		// (except the very first holder), or make one person both Admin and Finance.
		ch, gerr := guardSeatRoleChange(tx, heldSet, requestedSet)
		seat = ch
		if gerr != nil {
			return gerr
		}
		if err := EnforceFinanceCap(tx, userID, requested); err != nil {
			return err
		}
		return userrepo.UpdateManagedRoles(tx, userID, managedIDs, requested)
	})
	if err != nil {
		reportSeatRefusal(err, seat.Kind, admin, user)
		return err
	}
	if seat.Bootstrap {
		userModel.SeatEvent(userModel.SeatEventBootstrap, admin, user, "")
	}

	userrepo.UpdateAuditLogAbout(admin, user.ID, "update_roles",
		fmt.Sprintf("%s set the account roles (Admin, M&E, Transport) of %s to: %s", AuditPerson(admin), AuditPerson(user), roleNamesText(requested, managedRoles)))

	// Unlike a status change (UpdateUser), this doesn't end the user's
	// sessions - they keep working with the old role in memory unless told,
	// so (unlike suspend/deactivate) a notification can actually reach them.
	changed := false
	for _, id := range managedIDs {
		if heldSet[id] != requestedSet[id] {
			changed = true
			break
		}
	}
	if changed {
		title := "Your role has changed"
		body := fmt.Sprintf("%s set your account roles (Admin, M&E, Transport) to: %s.", AuditPerson(admin), roleNamesText(requested, managedRoles))
		if _, err := notificationsUsecase.CreateNotification(user.ID, notificationsModel.NotifOperationalUpdate, title, body, "user_role", &user.ID); err != nil {
			log.Printf("update user role: notifying user %d failed: %v", user.ID, err)
		}
	}

	return nil
}

// FinanceCapMessage is the plain sentence shown when a third person is given the Finance role.
const FinanceCapMessage = "Only two people can hold the Finance role. Take it from one of them first."

// MaxFinanceHolders is how many people may hold the Finance role at once (owner decision).
const MaxFinanceHolders = 2

// ErrFinanceCap is returned when the two-holder limit would be broken.
var ErrFinanceCap = errors.New(FinanceCapMessage)

// EnforceFinanceCap refuses to give the Finance role to a third active person. userID is the person receiving
// the roles (0 for a brand-new account); roleIDs are the roles they are about to hold. A person who already
// holds Finance is never refused (they are not a new holder). Run inside the caller's transaction: the current
// holders are row-locked so two simultaneous grants cannot both pass.
func EnforceFinanceCap(tx *gorm.DB, userID uint, roleIDs []uint) error {
	if len(roleIDs) == 0 {
		return nil
	}
	var fin userModel.Roles
	if err := tx.Where("name = ?", userModel.ROLE_FINANCE).First(&fin).Error; err != nil {
		return nil // the role is not set up yet, so nobody can be given it
	}
	wants := false
	for _, id := range roleIDs {
		if id == fin.ID {
			wants = true
		}
	}
	if !wants {
		return nil
	}
	// Two grants arriving at the same moment must take turns. The Finance role row is locked first (one lock that
	// every grant of this role waits on), and the holders are then read with a locking read, which sees what the
	// grant that went first has just saved. A plain read here would still show the old picture and let both pass.
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&userModel.Roles{}, fin.ID).Error; err != nil {
		return exception.HandleDBError(err)
	}
	var holderIDs []uint
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Table("user_roles").Where("role_id = ?", fin.ID).Pluck("user_id", &holderIDs).Error; err != nil {
		return exception.HandleDBError(err)
	}
	if len(holderIDs) == 0 {
		return nil
	}
	var active []userModel.Users
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
		Where("id IN ? AND deleted_at IS NULL AND (status = ? OR status = '' OR status IS NULL)", holderIDs, userModel.USER_STATUS_ACTIVE).
		Find(&active).Error; err != nil {
		return exception.HandleDBError(err)
	}
	count := 0
	for _, u := range active {
		if userID != 0 && u.ID == userID {
			return nil // already a holder
		}
		count++
	}
	if count >= MaxFinanceHolders {
		return ErrFinanceCap
	}
	return nil
}

// ReconcileFieldRoles deletes any permanent user_roles row for a role in
// RosterGrantedRoles (surveillance, access_control, traffic_unit,
// crowd_control, quick_response, and the 4 transport roles). By design none
// of these are ever supposed to be standing grants - a person holds one of
// them only for as long as a roster row ties them to a currently active
// operation (see Users.addRosterRoles, which computes that live, in memory,
// on every request and never writes to user_roles). Run at server start and
// every hour alongside ReconcileGideonRoles, so any leftover row - from
// data older than this rule, a direct import, or any other path that used
// to be able to write one - heals on its own instead of granting someone a
// field role forever. Admin and Monitoring/M&E are correctly permanent and
// are never touched here (see UpdateUserRole's managedRoles).
func ReconcileFieldRoles() (int64, error) {
	db := database.GetDB()

	// The four Transport roles are excluded: since the 2026-10-06 hybrid decision they
	// may be held permanently on the account (Admin grants them), so a standing row for
	// one of them is deliberate and must survive this clean-up.
	var cleanable []userModel.Role
	for _, r := range userModel.RosterGrantedRoles {
		if !userModel.IsTransportRole(r) {
			cleanable = append(cleanable, r)
		}
	}
	var roleIDs []uint
	if err := db.Model(&userModel.Roles{}).
		Where("name IN ?", cleanable).
		Pluck("id", &roleIDs).Error; err != nil {
		return 0, exception.HandleDBError(err)
	}
	if len(roleIDs) == 0 {
		return 0, nil
	}

	del := db.Where("role_id IN ?", roleIDs).Delete(&userModel.UserRoles{})
	if del.Error != nil {
		return 0, exception.HandleDBError(del.Error)
	}
	return del.RowsAffected, nil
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
	statusChanging := request.Status != "" && request.Status != user.Status
	if request.Status != "" {
		if err := authorizeStatusChange(admin, userID, user.Status, request.Status); err != nil {
			return userModel.Users{}, err
		}
		// Switching a Finance holder off (suspend or deactivate) would take the seat out of their hands.
		if statusChanging && request.Status != userModel.USER_STATUS_ACTIVE && holdsFinanceSeat(database.GetDB(), userID) {
			userModel.SeatEvent(userModel.SeatEventRefusedDisable, admin, user, "")
			return userModel.Users{}, ErrSeatProtected
		}
		user.Status = request.Status
	}

	// Update in database
	db := database.GetDB()
	if statusChanging {
		// G8: guardAdminLockout used to run as a plain, unlocked count
		// BEFORE this save - two concurrent requests deactivating two
		// different Admins could each see "someone else is still active"
		// and both go through, leaving zero active Admins with no way back
		// in. Now the count and the save happen inside one transaction,
		// against a count that takes a row lock on every currently active
		// Admin first - a second, concurrent attempt on a different Admin
		// can't read its own count until this transaction has committed (or
		// rolled back) the change that count depends on.
		targetIsAdmin := false
		if request.Status != userModel.USER_STATUS_ACTIVE {
			if err := user.GetRoles(); err != nil {
				return userModel.Users{}, err
			}
			targetIsAdmin = CallerHasRole(user, userModel.ROLE_ADMIN)
		}
		err := db.Transaction(func(tx *gorm.DB) error {
			lockedCount := func(excludeUserID uint) (int64, error) {
				return countOtherActiveAdminsLocked(tx, excludeUserID)
			}
			if err := guardAdminLockout(admin.ID, userID, targetIsAdmin, request.Status, lockedCount); err != nil {
				return err
			}
			return tx.Save(&user).Error
		})
		if err != nil {
			if errors.Is(err, ErrForbidden) {
				return userModel.Users{}, err
			}
			return userModel.Users{}, exception.HandleDBError(err)
		}
	} else if err := db.Save(&user).Error; err != nil {
		return userModel.Users{}, exception.HandleDBError(err)
	}

	// Suspending or deactivating takes effect NOW: end every session they have,
	// instead of waiting for their token to run out (up to 30 minutes).
	if !user.IsActive() {
		if err := token.InvalidateUserTokens(user.ID); err != nil {
			log.Println("UpdateUser: could not end the user's sessions:", err)
		}
		DisconnectChatSockets(user.ID, "account_deactivated")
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

// countOtherActiveAdminsLocked is countOtherActiveAdmins' race-safe sibling,
// used inside a transaction that goes on to change an Admin's status or
// delete their account. G8: the plain count above reads a snapshot with no
// lock at all, so two concurrent requests each targeting a DIFFERENT Admin
// could both read "at least one other active Admin" and both proceed,
// together leaving zero. This takes a row lock on every currently active
// Admin's own user row first (not just excludeUserID's) — a second,
// concurrent call from another transaction has to wait for this one to
// commit or roll back before it can take the same lock and read its own
// count, so the two can no longer both see a stale, too-generous number.
func countOtherActiveAdminsLocked(tx *gorm.DB, excludeUserID uint) (int64, error) {
	var adminUserIDs []uint
	if err := tx.Table("user_roles").
		Joins("JOIN roles ON roles.id = user_roles.role_id").
		Where("roles.name = ?", userModel.ROLE_ADMIN).
		Distinct().
		Pluck("user_roles.user_id", &adminUserIDs).Error; err != nil {
		return 0, exception.HandleDBError(err)
	}
	if len(adminUserIDs) == 0 {
		return 0, nil
	}
	var locked []userModel.Users
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
		Where("id IN ? AND deleted_at IS NULL AND (status = ? OR status = '' OR status IS NULL)", adminUserIDs, userModel.USER_STATUS_ACTIVE).
		Find(&locked).Error; err != nil {
		return 0, exception.HandleDBError(err)
	}
	var n int64
	for _, u := range locked {
		if u.ID != excludeUserID {
			n++
		}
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
	// G8: same race as UpdateUser's status change - the guard's count and
	// the actual delete now happen inside one transaction, against a count
	// that locks every currently active Admin's row first, so two
	// concurrent deletes targeting two different Admins can't both read
	// "someone else is still active" and both go through.
	db := database.GetDB()
	seatRefused := false
	err = db.Transaction(func(tx *gorm.DB) error {
		lockedCount := func(excludeUserID uint) (int64, error) {
			return countOtherActiveAdminsLocked(tx, excludeUserID)
		}
		if err := guardAccountDeletion(admin.ID, userID, CallerHasRole(user, userModel.ROLE_ADMIN), lockedCount); err != nil {
			return err
		}
		// A person who holds the protected Finance seat cannot be deleted by the Admin. After the seat is vacated
		// (stepped down, removed with the holders' approval, or by the owner) the account can be deleted as usual.
		if holdsFinanceSeat(tx, userID) {
			seatRefused = true
			return ErrSeatProtected
		}
		// G8c: reserve the real username/email (with today's date) and rename
		// this row's own copies away, so the unique constraint never blocks a
		// brand-new signup/import reusing the same value during the grace
		// period, and CheckUsernameEmailNotRecentlyDeleted below has a real
		// timestamp to measure the grace period from.
		if err := reserveUsernameAndEmailForDeletion(tx, user); err != nil {
			return err
		}
		return tx.Delete(&user).Error
	})
	if err != nil {
		if errors.Is(err, ErrForbidden) {
			if seatRefused {
				userModel.SeatEvent(userModel.SeatEventRefusedDelete, admin, user, "")
			}
			return err
		}
		return exception.HandleDBError(err)
	}

	// Log the deletion (after deleting: the guard above may have refused it)
	userrepo.UpdateAuditLogAbout(admin, user.ID, "delete_user", fmt.Sprintf("%s deleted the account of %s", AuditPerson(admin), AuditPerson(user)))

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

// deletedAccountGracePeriod (G8c, owner's decision) is how long a deleted
// account's username/email stays reserved (blocked from reuse) before it
// frees up automatically.
const deletedAccountGracePeriod = 90 * 24 * time.Hour

// reserveUsernameAndEmailForDeletion captures user's real username/email
// (with today's date) in a DeletedAccountReservation row, then renames THIS
// ROW's own UserName/Email columns to something unique-but-hidden — the
// deleted account's own history stays fully intact under its numeric id, but
// its username/email no longer occupy the real, clean value at the database
// level, so a brand-new signup or import reusing that value is never
// blocked by the unique constraint itself; CheckUsernameEmailNotRecentlyDeleted
// (below) is what actually enforces the 90-day grace period, with a clear
// message instead of a raw duplicate-key error.
func reserveUsernameAndEmailForDeletion(tx *gorm.DB, user userModel.Users) error {
	reservation := userModel.DeletedAccountReservation{
		UserName:         user.UserName,
		Email:            user.Email,
		AccountDeletedAt: time.Now(),
	}
	if err := tx.Create(&reservation).Error; err != nil {
		return exception.HandleDBError(err)
	}
	updates := map[string]interface{}{
		"user_name": fmt.Sprintf("_deleted_%d", user.ID),
	}
	if user.Email != nil {
		mangled := fmt.Sprintf("deleted+%d@deleted.invalid", user.ID)
		updates["email"] = mangled
	}
	if err := tx.Model(&userModel.Users{}).Where("id = ?", user.ID).Updates(updates).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// CheckUsernameEmailNotRecentlyDeleted refuses userName/email if either
// belonged to an account deleted less than deletedAccountGracePeriod ago —
// with a clear, specific message naming which one and when it frees up,
// instead of a raw duplicate-key error surfacing from the Users table's own
// unique constraint later (which reserveUsernameAndEmailForDeletion above has
// already renamed away, so that constraint would never catch this on its
// own). A reservation whose grace period has already passed is deleted here
// too, so it's never checked again and never needs a separate cleanup job.
func CheckUsernameEmailNotRecentlyDeleted(userName string, email *string) error {
	db := database.GetDB()
	q := db.Where("user_name = ?", userName)
	if email != nil && *email != "" {
		q = db.Where("user_name = ? OR email = ?", userName, *email)
	}
	var reservations []userModel.DeletedAccountReservation
	if err := q.Find(&reservations).Error; err != nil {
		return exception.HandleDBError(err)
	}
	cutoff := time.Now().Add(-deletedAccountGracePeriod)
	for _, r := range reservations {
		if r.AccountDeletedAt.After(cutoff) {
			which := "username"
			if email != nil && r.Email != nil && *email == *r.Email && r.UserName != userName {
				which = "email"
			}
			freeOn := r.AccountDeletedAt.Add(deletedAccountGracePeriod).Format("2006-01-02")
			return fmt.Errorf("this %s belonged to a recently deleted account and cannot be reused until %s", which, freeOn)
		}
		if err := db.Delete(&r).Error; err != nil {
			log.Println("CheckUsernameEmailNotRecentlyDeleted: could not clear a stale reservation:", err)
		}
	}
	return nil
}

func ChangePassword(userID uint, oldPassword, newPassword, currentToken string) error {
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
	if holdsFinanceSeat(database.GetDB(), user.ID) {
		userModel.SeatEvent(userModel.SeatEventPasswordChange, user, user, "")
	}

	// Every other password-affecting action (Admin reset, suspend/deactivate,
	// delete) ends the person's existing sessions immediately so a stolen
	// token/session stops working right away instead of riding out its TTL -
	// self-service change was the one path that skipped this, so someone who
	// noticed their account was compromised and changed their own password
	// couldn't actually lock the attacker's live session out by doing so.
	// Best-effort: the new password already works and the old one no longer
	// does; ending live sessions must not fail the change itself.
	//
	// The session making this request is kept: ending it too left a brand-new
	// account (forced to change its temporary password right after first
	// sign-in) holding a dead token, so the PIN and role screens that follow
	// hung forever. Every OTHER session still ends immediately.
	if err := token.InvalidateOtherUserTokens(user.ID, currentToken); err != nil {
		log.Println("ChangePassword: could not end the user's other sessions:", err)
	}
	DisconnectChatSockets(user.ID, "password_changed")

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
	if holdsFinanceSeat(database.GetDB(), user.ID) {
		userModel.SeatEvent(userModel.SeatEventPasswordReset, admin, user, "")
	}

	// Best-effort: the new password already works and the old one no longer
	// does; ending live sessions must not fail the reset itself.
	if err := token.InvalidateUserTokens(user.ID); err != nil {
		log.Println("AdminResetPassword: could not end the user's sessions:", err)
	}
	return temp, nil
}

// UpdateUserPhoto changes an existing user's own profile photo (Settings ->
// change photo). E4: this used to save whatever raw string the phone sent
// directly onto the user row - in practice a giant base64-encoded image, not
// a real link, the same class of problem RegisterUser already avoids for a
// brand-new account. That base64 blob then flowed straight into the Admin's
// Edit User "Photo URL" text box (the actual freeze risk U6 named), and was
// re-sent in full on every future save of that user row.
//
// Fixed the same way RegisterUser handles a new account's photo: upload the
// real bytes to S3 and store only the resulting link. Done SYNCHRONOUSLY
// here, unlike RegisterUser's fire-and-forget goroutine, because changing
// your OWN photo is the whole point of this request - the phone already
// shows a loading spinner and waits for a result, so the response should
// carry the real link, not an empty field that fills in later.
func UpdateUserPhoto(userID uint, photo string) (userModel.Users, error) {
	user, err := userrepo.GetUserById(userID)
	if err != nil {
		return userModel.Users{}, err
	}

	data, contentType, err := misc.ParseBase64Image(photo)
	if err != nil {
		return userModel.Users{}, fmt.Errorf("could not read the photo: %w", err)
	}
	link, err := misc.UploadItemToS3(data, contentType)
	if err != nil {
		return userModel.Users{}, fmt.Errorf("could not upload the photo: %w", err)
	}

	// A scoped, single-column update - not a full-row Save - so changing a
	// photo never risks re-writing every other field on the user row.
	if err := database.GetDB().Model(&userModel.Users{}).Where("id = ?", userID).
		Update("photo", link).Error; err != nil {
		return userModel.Users{}, exception.HandleDBError(err)
	}
	user.Photo = link

	userrepo.UpdateAuditLog(user, "update_photo", "User profile photo updated")

	return user, nil
}
