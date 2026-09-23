package usecase

import (
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	broadcastModel "github.com/ksf-service/pkg/Broadcast/model"
	broadcastUsecase "github.com/ksf-service/pkg/Broadcast/usecase"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	incidentUsecase "github.com/ksf-service/pkg/incident/usecase"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	"github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm/clause"
)

// OperationsUseCase handles business logic
func CreatOperationZone(zone model.OperationalZones) (zones model.OperationalZones, error error) {
	db := database.GetDB()
	err := db.Save(&zone).Error
	if err != nil {
		return model.OperationalZones{}, exception.HandleDBError(err)
	}
	if zone.Creator != nil {
		userrepo.UpdateAuditLog(*zone.Creator, "operation_zone", "admin created a new operational zone: "+zone.Name)
	}
	return zone, nil
}

func RestricUnrestrictZone(zoneId uint, restrict bool) (zones model.OperationalZones, error error) {
	db := database.GetDB()
	var zone model.OperationalZones
	if err := db.Preload(clause.Associations).First(&zone, zoneId).Error; err != nil {
		return model.OperationalZones{}, exception.HandleDBError(err)
	}
	zone.IsRestricted = restrict
	err := db.Save(&zone).Error
	if err != nil {
		return model.OperationalZones{}, exception.HandleDBError(err)
	}
	log.Println("zone creator", zone.Creator)
	// zone.Creator can be nil even after Preload if the creating user's
	// account has since been soft-deleted (Preload excludes soft-deleted
	// rows by default) — same class of panic already fixed for
	// DeleteOperation/DeleteOperationZone, guarded here too.
	if zone.Creator != nil {
		userrepo.UpdateAuditLog(*zone.Creator, "operation_zone", "admin changed restriction status of operational zone: "+zone.Name)
	}
	return zone, nil
}

func GetAllZones() ([]model.OperationalZones, error) {
	db := database.GetDB()
	var zones []model.OperationalZones
	err := db.Preload(clause.Associations).Find(&zones).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}

	return zones, nil
}

func UpdateOperationZone(zoneId uint, updates model.OperationalZones) (model.OperationalZones, error) {
	db := database.GetDB()
	var zone model.OperationalZones
	if err := db.Preload(clause.Associations).First(&zone, zoneId).Error; err != nil {
		return model.OperationalZones{}, exception.HandleDBError(err)
	}

	zone.Name = updates.Name
	zone.Zone = updates.Zone
	zone.Address = updates.Address
	zone.Latitude = updates.Latitude
	zone.Longitude = updates.Longitude

	if err := db.Save(&zone).Error; err != nil {
		return model.OperationalZones{}, exception.HandleDBError(err)
	}

	if zone.Creator != nil {
		userrepo.UpdateAuditLog(*zone.Creator, "operation_zone", "admin updated operational zone: "+zone.Name)
	}
	return zone, nil
}

func DeleteOperationZone(zoneId uint) error {
	db := database.GetDB()
	var zone model.OperationalZones
	// Preload needed so zone.Creator is populated for the audit log call
	// below — First alone leaves belongs-to associations nil, which
	// previously caused a nil-pointer panic on *zone.Creator right after
	// the row was already deleted.
	if err := db.Preload(clause.Associations).First(&zone, zoneId).Error; err != nil {
		return exception.HandleDBError(err)
	}

	var count int64
	if err := db.Model(&model.Operations{}).Where("operational_zone_id = ?", zoneId).Count(&count).Error; err != nil {
		return exception.HandleDBError(err)
	}
	if count > 0 {
		return fmt.Errorf("zone is assigned to %d operation(s)", count)
	}

	if err := db.Delete(&zone).Error; err != nil {
		return exception.HandleDBError(err)
	}

	if zone.Creator != nil {
		userrepo.UpdateAuditLog(*zone.Creator, "operation_zone", "admin deleted operational zone: "+zone.Name)
	}
	return nil
}

func CreateOperations(operation model.Operations) (model.Operations, error) {
	db := database.GetDB()
	if operation.Status == "" {
		operation.Status = "active"
	}
	err := db.Save(&operation).Error
	if err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	if operation.Creator != nil {
		userrepo.UpdateAuditLog(*operation.Creator, "operation", "admin created a new operation: "+operation.Name)
	}
	return operation, nil
}

// create attach to user, get all zones and edit
//
// Assigning someone to command an operation no longer requires them to
// already hold the permanent "gideon" role — Admin used to have to grant
// that separately first, which stopped working entirely once the generic
// role editor stopped offering it (Gideon is meant to be tied to actually
// commanding an operation, not a label Admin ticks by hand). Now: any user
// can be picked, and syncGideonRoleGrant/syncGideonRoleRevoke below manage
// the "gideon" label as a side effect of this assignment, so every existing
// piece of code that still reads that label (route access, notification
// targeting, report categorization) keeps working unchanged.
func AttachOperationToUser(userId uint, operationId uint) (model.Operations, error) {
	db := database.GetDB()
	var operation model.Operations
	if err := db.Preload(clause.Associations).First(&operation, operationId).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}

	us, err := userrepo.GetUserById(userId)
	if err != nil {
		return model.Operations{}, err
	}
	if err := userrepo.EnsureAccountActive(us); err != nil {
		return model.Operations{}, err
	}

	// A Gideon commands ONE running operation. Naming one for an operation that
	// is not running would hand them a permanent Gideon role nothing ever takes
	// back (the end-of-operation job only revokes when an operation ends).
	var alreadyCommanding []model.Operations
	if err := db.Where("gideon_id = ? AND status = ? AND id <> ?", userId, model.OperationStatusActive, operationId).
		Find(&alreadyCommanding).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	if err := validateGideonAssignment(operation, alreadyCommanding); err != nil {
		return model.Operations{}, err
	}

	previousGideonId := operation.GideonId
	operation.GideonId = us.ID
	if err := db.Save(&operation).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	if operation.Creator != nil {
		userrepo.UpdateAuditLog(*operation.Creator, "operation", "admin assigned operation: "+operation.Name+" to gideon: "+us.Firstname+" "+us.Lastname)
	}

	syncGideonRoleGrant(us.ID)
	// If this operation is being handed to someone new, the previous holder
	// may no longer command anything at all — only revoke if that's true;
	// they could still be commanding a different active operation.
	if previousGideonId != 0 && previousGideonId != us.ID {
		syncGideonRoleRevoke(previousGideonId)
	}
	//send email to gideon and in app notification
	return operation, nil
}

// validateGideonAssignment applies the rules for naming someone the commander
// of op: the operation must be running, and the person must not already command
// a DIFFERENT running operation (alreadyCommanding lists those).
func validateGideonAssignment(op model.Operations, alreadyCommanding []model.Operations) error {
	if op.Status != model.OperationStatusActive {
		what := "is not running"
		switch op.Status {
		case model.OperationStatusCompleted:
			what = "has ended"
		case model.OperationStatusArchived:
			what = "is archived"
		case model.OperationStatusCancelled:
			what = "was cancelled"
		}
		return fmt.Errorf("this operation %s. Choose a running operation to assign a Gideon to", what)
	}
	for _, other := range alreadyCommanding {
		if other.ID != op.ID {
			return fmt.Errorf("this person already commands %q. A Gideon can command one operation at a time", other.Name)
		}
	}
	return nil
}

// GideonReconcileResult says what ReconcileGideonRoles changed.
type GideonReconcileResult struct {
	GhostsCleared int64 // running operations whose commander's account no longer exists
	Revoked       int64 // Gideon roles taken from people who command no running operation
	Granted       int   // commanders of running operations who were missing the role
}

// ReconcileGideonRoles makes the "gideon" role match reality: whoever commands
// a RUNNING operation has it, everyone else does not. It also clears a
// commander whose account was deleted (a "ghost"). Run at server start and every
// hour, so strays left by old data, failed revokes or deletions heal on their
// own — the role editor cannot remove a Gideon by hand (Gideon is automatic).
func ReconcileGideonRoles() (GideonReconcileResult, error) {
	db := database.GetDB()
	var res GideonReconcileResult

	ghost := db.Model(&model.Operations{}).
		Where("status = ? AND gideon_id <> 0 AND gideon_id NOT IN (SELECT id FROM users WHERE deleted_at IS NULL)", model.OperationStatusActive).
		Update("gideon_id", 0)
	if ghost.Error != nil {
		return res, exception.HandleDBError(ghost.Error)
	}
	res.GhostsCleared = ghost.RowsAffected

	var commanders []uint
	if err := db.Model(&model.Operations{}).
		Where("status = ? AND gideon_id <> 0", model.OperationStatusActive).
		Distinct().Pluck("gideon_id", &commanders).Error; err != nil {
		return res, exception.HandleDBError(err)
	}

	var gideonRole userModel.Roles
	if err := db.Where("name = ?", userModel.ROLE_GIDEON).First(&gideonRole).Error; err != nil {
		return res, exception.HandleDBError(err)
	}

	revoke := db.Where("role_id = ?", gideonRole.ID)
	if len(commanders) > 0 {
		revoke = revoke.Where("user_id NOT IN ?", commanders)
	}
	del := revoke.Delete(&userModel.UserRoles{})
	if del.Error != nil {
		return res, exception.HandleDBError(del.Error)
	}
	res.Revoked = del.RowsAffected

	for _, id := range commanders {
		var have int64
		if err := db.Model(&userModel.UserRoles{}).Where("user_id = ? AND role_id = ?", id, gideonRole.ID).Count(&have).Error; err != nil {
			return res, exception.HandleDBError(err)
		}
		if have == 0 {
			syncGideonRoleGrant(id)
			res.Granted++
		}
	}
	return res, nil
}

// syncGideonRoleGrant gives userId the permanent "gideon" role if they don't
// already have it — a side effect of being assigned to command an
// operation, not something Admin grants separately anymore.
func syncGideonRoleGrant(userId uint) {
	db := database.GetDB()
	var gideonRole userModel.Roles
	if err := db.Where("name = ?", userModel.ROLE_GIDEON).First(&gideonRole).Error; err != nil {
		log.Println("syncGideonRoleGrant: gideon role lookup failed:", err)
		return
	}
	var existing userModel.UserRoles
	if err := db.Where("user_id = ? AND role_id = ?", userId, gideonRole.ID).First(&existing).Error; err == nil {
		return
	}
	if err := db.Create(&userModel.UserRoles{UserId: userId, RoleID: &gideonRole.ID}).Error; err != nil {
		log.Println("syncGideonRoleGrant: failed to grant gideon role to user", userId, ":", err)
	}
}

// syncGideonRoleRevoke takes the "gideon" role back off userId once they no
// longer command any ACTIVE operation. Multiple operations can each have
// their own Gideon running at once, so this only revokes once every one of
// them has ended — finishing one operation must not cut off someone still
// actively commanding a different one.
func syncGideonRoleRevoke(userId uint) {
	if userId == 0 {
		return
	}
	db := database.GetDB()
	var stillCommanding int64
	if err := db.Model(&model.Operations{}).
		Where("gideon_id = ? AND status = ?", userId, model.OperationStatusActive).
		Count(&stillCommanding).Error; err != nil {
		log.Println("syncGideonRoleRevoke: lookup failed:", err)
		return
	}
	if stillCommanding > 0 {
		return
	}
	var gideonRole userModel.Roles
	if err := db.Where("name = ?", userModel.ROLE_GIDEON).First(&gideonRole).Error; err != nil {
		return
	}
	if err := db.Where("user_id = ? AND role_id = ?", userId, gideonRole.ID).Delete(&userModel.UserRoles{}).Error; err != nil {
		log.Println("syncGideonRoleRevoke: failed to revoke gideon role from user", userId, ":", err)
	}
}

func GetAllOperations() ([]model.Operations, error) {
	db := database.GetDB()
	var operations []model.Operations
	err := db.Preload(clause.Associations).Find(&operations).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return attachIncidentCounts(attachGideonNames(operations)), nil
}

// attachGideonNames resolves each operation's GideonId to a real display
// name with one batch query (WHERE id IN (...)), not a query per operation.
func attachGideonNames(operations []model.Operations) []model.Operations {
	idSet := make(map[uint]struct{})
	for _, op := range operations {
		if op.GideonId != 0 {
			idSet[op.GideonId] = struct{}{}
		}
	}
	if len(idSet) == 0 {
		return operations
	}

	ids := make([]uint, 0, len(idSet))
	for id := range idSet {
		ids = append(ids, id)
	}

	users, err := userrepo.GetUsersByIds(ids)
	if err != nil {
		log.Println("attachGideonNames: failed to resolve gideon users:", err)
		return operations
	}

	byId := make(map[uint]userModel.Users, len(users))
	for _, u := range users {
		byId[u.ID] = u
	}

	for i := range operations {
		if operations[i].GideonId == 0 {
			continue
		}
		if u, ok := byId[operations[i].GideonId]; ok {
			operations[i].Gideon = &model.GideonSummary{ID: u.ID, Firstname: u.Firstname, Lastname: u.Lastname}
		}
	}
	return operations
}

// attachIncidentCounts resolves each operation's real incident count with one
// batch query (GROUP BY operation_id), not a query per operation — same
// pattern as attachGideonNames. Raw table name (not the incident model
// package) to avoid an import cycle, the same reason special_roles reads
// other packages' tables directly elsewhere in this codebase.
func attachIncidentCounts(operations []model.Operations) []model.Operations {
	ids := make([]uint, 0, len(operations))
	for _, op := range operations {
		ids = append(ids, op.ID)
	}
	if len(ids) == 0 {
		return operations
	}

	var rows []struct {
		OperationId uint
		Count       int64
	}
	if err := database.GetDB().Table("incidents").
		Select("operation_id, COUNT(*) as count").
		Where("operation_id IN ?", ids).
		Group("operation_id").
		Scan(&rows).Error; err != nil {
		log.Println("attachIncidentCounts: failed to count incidents:", err)
		return operations
	}

	byId := make(map[uint]int64, len(rows))
	for _, r := range rows {
		byId[r.OperationId] = r.Count
	}

	for i := range operations {
		operations[i].IncidentCount = byId[operations[i].ID]
	}
	return operations
}

func UpdateOperation(operationId uint, updates model.Operations) (model.Operations, error) {
	db := database.GetDB()
	var operation model.Operations
	if err := db.Preload(clause.Associations).First(&operation, operationId).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}

	// Zone is optional (APK 1's UI doesn't expose it) — only touch the
	// operation's zone if this update actually supplied one. An update
	// that omits it leaves whatever zone (or lack of one) the operation
	// already had untouched, rather than forcing every edit to re-pick or
	// clear a zone.
	if updates.OperationalZoneId != nil {
		var zone model.OperationalZones
		if err := db.First(&zone, *updates.OperationalZoneId).Error; err != nil {
			return model.Operations{}, fmt.Errorf("invalid operational zone id")
		}
		operation.OperationalZoneId = updates.OperationalZoneId
		operation.OperationalZone = &zone
	}

	wasActive := operation.Status == model.OperationStatusActive

	operation.Name = updates.Name
	operation.Venue = updates.Venue
	operation.EventDate = updates.EventDate
	operation.Status = updates.Status

	if err := db.Save(&operation).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	if operation.Creator != nil {
		userrepo.UpdateAuditLog(*operation.Creator, "operation", "admin updated operation: "+operation.Name)
	}
	// A direct edit can also be how an operation gets ended (e.g. setting
	// status to cancelled) — not just the dedicated Archive action — so the
	// same "no longer commanding this one" check has to run here too.
	if wasActive && operation.Status != model.OperationStatusActive && operation.GideonId != 0 {
		syncGideonRoleRevoke(operation.GideonId)
	}
	return operation, nil
}

func DeleteOperation(operationId uint) error {
	db := database.GetDB()
	var operation model.Operations
	// Preload needed so operation.Creator is populated for the audit log
	// call below — see the identical fix in DeleteOperationZone.
	if err := db.Preload(clause.Associations).First(&operation, operationId).Error; err != nil {
		return exception.HandleDBError(err)
	}

	if err := db.Delete(&operation).Error; err != nil {
		return exception.HandleDBError(err)
	}

	if operation.Creator != nil {
		userrepo.UpdateAuditLog(*operation.Creator, "operation", "admin deleted operation: "+operation.Name)
	}
	if operation.GideonId != 0 {
		syncGideonRoleRevoke(operation.GideonId)
	}
	return nil
}

func GetAllOperationsByGideon(gideonId uint) ([]model.Operations, error) {
	db := database.GetDB()
	var operations []model.Operations
	err := db.Where("gideon_id = ?", gideonId).Preload(clause.Associations).Find(&operations).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return attachIncidentCounts(operations), nil
}

func GetAllOperationsByGideonById(gideonId uint, operationId uint, actor userModel.Users) (model.Operations, error) {
	db := database.GetDB()
	// Only the ID is preset: presetting GideonId made the caller look like the
	// operation's commander even when the row belonged to someone else (or
	// did not exist), and nothing ever compared the two.
	var operations = model.Operations{ID: operationId}
	err := db.Preload(clause.Associations).Find(&operations).Error
	if err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	if authErr := authorizeOperationAccess(operations, actor); authErr != nil {
		return model.Operations{}, authErr
	}
	//check the event data if its not passed the current date
	// EventDate is stored as a bare "YYYY-MM-DD" string (see SearchOperations'
	// identical layout) — the previous timestamp-with-milliseconds layout
	// here never matched real data, so this parse failed for every
	// operation and every detail view was rejected as "already expired".
	layout := "2006-01-02"

	parsedTime, err := time.Parse(layout, operations.EventDate)
	if err != nil {
		log.Println("Error parsing date:", err)
		return model.Operations{}, exception.HandleDBError(err)
	}

	// Same rule as the hourly job that ends operations (isOperationExpired), so
	// the Gideon can still open their operation — and file the closing report —
	// for the extra day after the event.
	_ = parsedTime // the parse above only validates the "YYYY-MM-DD" layout
	if isOperationExpired(operations.EventDate, time.Now()) {
		log.Println("Event date is already expired", operations.EventDate)
		return model.Operations{}, fmt.Errorf("event date is already expired")
	}
	// Opening the details is not audited (it was noise in the log).
	return operations, nil
}

func ArchiveOperation(operationId uint) (model.Operations, error) {
	db := database.GetDB()
	var operation model.Operations
	if err := db.Preload(clause.Associations).First(&operation, operationId).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	operation.Status = model.OperationStatusArchived
	if err := db.Save(&operation).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	if operation.Creator != nil {
		userrepo.UpdateAuditLog(*operation.Creator, "operation", "admin archived operation: "+operation.Name)
	}
	if operation.GideonId != 0 {
		opId := operation.ID
		notificationsUsecase.CreateNotification(operation.GideonId, notificationsModel.NotifOperationalUpdate,
			"Operation archived", "Operation \""+operation.Name+"\" has been archived", "operation", &opId)
		syncGideonRoleRevoke(operation.GideonId)
	}
	return operation, nil
}

// operationGraceDays is how many whole days an operation stays running AFTER its
// event date. An operation has a date but no clock times, so it used to end at
// 00:00 UTC on the day after — 01:00 in Nigeria, 03:00 in East Africa — cutting
// an evening event short and removing the Gideon (and every roster role) before
// the Gideon could file the closing Operation Report. One extra day means late
// finishes and time zones never end an event early, and leaves the next day for
// the closing report. (Real start/end times and multi-day events are item C14a.)
const operationGraceDays = 1

// operationExpiryCutoff returns the "YYYY-MM-DD" date before which an
// operation's event date counts as over: an operation on date D is running
// through all of D+1 (UTC) and ends at 00:00 UTC on D+2.
func operationExpiryCutoff(now time.Time) string {
	return now.UTC().AddDate(0, 0, -operationGraceDays).Format("2006-01-02")
}

// isOperationExpired reports whether an operation with this event date
// ("YYYY-MM-DD") is over at time now. Plain string comparison is correct for
// that layout (it sorts chronologically).
func isOperationExpired(eventDate string, now time.Time) bool {
	return eventDate < operationExpiryCutoff(now)
}

// CompleteExpiredOperations transitions every still-`active` operation whose
// EventDate has fully passed to `completed`. Nothing previously moved an
// operation out of `active` on its own — Admin had to remember to Archive it
// manually, and `completed`/`cancelled` had no code path setting them at all.
// Runs periodically from the in-process scheduler (cmd/scheduler.go), the
// same ticker pattern already used for shift reminders — no separate cron
// infrastructure exists in this codebase.
//
// EventDate is a bare "YYYY-MM-DD" string (see SearchOperations' identical
// handling), so a plain string comparison against today's date is safe and
// avoids the timestamp-format mismatch that broke a similar comparison in
// GetAllOperationsByGideonById. "Passed" means strictly before today — an
// operation happening today is still active, matching the boundary already
// used for the "is this operation expired" check on the Gideon detail view.
// Only `active` operations are touched: an operation already `archived` or
// `cancelled` must not be silently overwritten back to `completed`.
func CompleteExpiredOperations() ([]model.Operations, error) {
	db := database.GetDB()
	cutoff := operationExpiryCutoff(time.Now())

	var operations []model.Operations
	if err := db.Preload(clause.Associations).
		Where("status = ? AND event_date < ?", model.OperationStatusActive, cutoff).
		Find(&operations).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	if len(operations) == 0 {
		return nil, nil
	}

	ids := make([]uint, len(operations))
	for i, op := range operations {
		ids[i] = op.ID
	}
	if err := db.Model(&model.Operations{}).
		Where("id IN ?", ids).
		Update("status", model.OperationStatusCompleted).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	for _, operation := range operations {
		if operation.Creator != nil {
			userrepo.UpdateAuditLog(*operation.Creator, "operation",
				"system marked operation completed (event date passed): "+operation.Name)
		}
		if operation.GideonId != 0 {
			opId := operation.ID
			notificationsUsecase.CreateNotification(operation.GideonId, notificationsModel.NotifOperationalUpdate,
				"Operation completed", "Operation \""+operation.Name+"\" has been marked completed — its event date has passed.", "operation", &opId)
			syncGideonRoleRevoke(operation.GideonId)
		}
	}
	return operations, nil
}

// SearchOperations filters operations by any combination of name, venue, status,
// event-date range, and operational zone — only applied filters are used —
// then returns the requested page plus the total count of matching rows.
func SearchOperations(name, venue, status string, from, to *time.Time, zoneId *uint, page, limit int) ([]model.Operations, int64, error) {
	if page <= 0 {
		page = 1
	}
	if limit <= 0 || limit > 100 {
		limit = 25
	}

	db := database.GetDB().Model(&model.Operations{})

	if name != "" {
		db = db.Where("name LIKE ?", "%"+name+"%")
	}
	if venue != "" {
		db = db.Where("venue LIKE ?", "%"+venue+"%")
	}
	if status != "" {
		db = db.Where("status = ?", status)
	}
	if zoneId != nil {
		db = db.Where("operational_zone_id = ?", *zoneId)
	}
	// event_date is stored as a bare "YYYY-MM-DD" string (see model.Operations),
	// not a timestamp. Comparing it against a formatted "YYYY-MM-DD" string is
	// a correct, collation-safe range check because that format sorts
	// lexicographically identically to chronological order, and both sides
	// are now the same length, so an exact boundary match (e.g. event_date
	// equals `from`) compares equal instead of being treated as "less than" a
	// longer, time-suffixed string. This matches the existing data model with
	// no migration: only the comparison value's formatting changed.
	if from != nil {
		db = db.Where("event_date >= ?", from.Format("2006-01-02"))
	}
	if to != nil {
		db = db.Where("event_date <= ?", to.Format("2006-01-02"))
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, exception.HandleDBError(err)
	}

	var operations []model.Operations
	err := db.Preload(clause.Associations).Order("created_at DESC").
		Limit(limit).Offset((page - 1) * limit).Find(&operations).Error
	if err != nil {
		return nil, 0, exception.HandleDBError(err)
	}
	return attachIncidentCounts(attachGideonNames(operations)), total, nil
}

// authorizeOperationAccess enforces that only the Gideon assigned to an
// operation, or Admin, may act on it. Both call sites previously wrote this
// as "operation.GideonId != 0 && operation.GideonId != actor.ID && !isAdmin"
// — when an operation has no Gideon assigned yet (GideonId == 0, the state
// every operation starts in), that whole condition is false and the check
// is skipped entirely, letting any caller (any Unit Head reachable by this
// route's role gate) act on it during that unassigned window. An operation
// having no assigned Gideon must mean Admin-only, not "anyone."
func authorizeOperationAccess(operation model.Operations, actor userModel.Users) error {
	if userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil
	}
	// Monitoring/M&E assesses operations org-wide, not one Gideon's own — the
	// same unrestricted-by-operation access it already has for incidents,
	// risk-patterns and exports.
	if userUsecase.CallerHasRole(actor, userModel.ROLE_MONITORING) {
		return nil
	}
	if operation.GideonId == 0 || operation.GideonId != actor.ID {
		return fmt.Errorf("only the Gideon assigned to this operation (or an admin) can access it")
	}
	return nil
}

// GetOperationIncidents returns every incident report filed during an
// operation. Every sibling action on a specific operation (adding a
// summary, sending its report) is scoped to the assigned Gideon or Admin —
// this read had no such check at all, so any Gideon or Unit Head reachable
// by this route's role gate could read another Gideon's operation's
// incident reports (suspect names, vehicle plates, severities,
// descriptions) with no relationship to that operation whatsoever.
func GetOperationIncidents(operationId uint, unitFilter, typeFilter, sortBy string, actor userModel.Users) ([]incidentModel.Incident, error) {
	db := database.GetDB()
	var operation model.Operations
	if err := db.First(&operation, operationId).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	if err := authorizeOperationAccess(operation, actor); err != nil {
		return nil, err
	}
	return incidentUsecase.GetIncidentsByOperation(operationId, unitFilter, typeFilter, sortBy)
}

// SendOperationReport compiles everything on record for an operation — its
// details, every incident logged against it (grouped by severity/status),
// and Gideon's own narrative — into one report, saves it onto the operation's
// EventSummary, and broadcasts it to Admin (and Gideon, so other Gideons see
// it too), scoped via role_name so it doesn't go system-wide.
func SendOperationReport(operationId uint, narrative string, gideon userModel.Users) (model.Operations, error) {
	db := database.GetDB()
	var operation model.Operations
	if err := db.Preload(clause.Associations).First(&operation, operationId).Error; err != nil {
		return model.Operations{}, fmt.Errorf("operation not found")
	}

	if err := authorizeOperationAccess(operation, gideon); err != nil {
		return model.Operations{}, err
	}

	incidents, err := incidentUsecase.GetIncidentsByOperation(operationId, "", "", "desc")
	if err != nil {
		return model.Operations{}, err
	}

	severityCounts := map[string]int{}
	statusCounts := map[string]int{}
	for _, inc := range incidents {
		severityCounts[inc.Severity]++
		statusCounts[inc.Status]++
	}

	var lines []string
	lines = append(lines, fmt.Sprintf("OPERATION REPORT: %s", operation.Name))
	lines = append(lines, fmt.Sprintf("Venue: %s | Date: %s | Status: %s", operation.Venue, operation.EventDate, operation.Status))
	if operation.OperationalZone != nil {
		lines = append(lines, fmt.Sprintf("Zone: %s (%s)", operation.OperationalZone.Name, operation.OperationalZone.Address))
	}
	lines = append(lines, fmt.Sprintf("Submitted by: %s %s", gideon.Firstname, gideon.Lastname))
	lines = append(lines, "")
	lines = append(lines, fmt.Sprintf("INCIDENTS: %d total", len(incidents)))
	for severity, count := range severityCounts {
		lines = append(lines, fmt.Sprintf("  - %s: %d", severity, count))
	}
	for status, count := range statusCounts {
		lines = append(lines, fmt.Sprintf("  - %s: %d", status, count))
	}
	if len(incidents) > 0 {
		lines = append(lines, "")
		lines = append(lines, "INCIDENT LOG:")
		for _, inc := range incidents {
			lines = append(lines, fmt.Sprintf("  [%s/%s] %s: %s", inc.Severity, inc.Status, inc.Type, inc.Description))
		}
	}
	lines = append(lines, "")
	lines = append(lines, "GIDEON'S SUMMARY:")
	lines = append(lines, narrative)
	reportText := strings.Join(lines, "\n")

	// Persist it on the operation record so it's visible in the Operation
	// Reports view (event-summary + incidents), same storage AddOperationSummary uses.
	operation.EventSummary = model.JSONB{
		"narrative":       narrative,
		"incident_count":  len(incidents),
		"severity_counts": severityCounts,
		"status_counts":   statusCounts,
		"submitted_by":    fmt.Sprintf("%s %s", gideon.Firstname, gideon.Lastname),
		"submitted_at":    time.Now().Format(time.RFC3339),
	}
	if err := db.Save(&operation).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}

	userrepo.UpdateAuditLog(gideon, "operation", "gideon sent operation report: "+operation.Name)

	// The report goes to Admin only. It used to also go to every Gideon,
	// which handed each Gideon the full incident log of other operations.
	adminRole := string(userModel.ROLE_ADMIN)
	broadcast := broadcastModel.Broadcast{
		Title:   "Operation Report: " + operation.Name,
		Message: reportText,
		Type:    "text",
		Targets: []broadcastModel.BroadcastTarget{
			{RoleName: &adminRole},
		},
	}
	if _, err := broadcastUsecase.BroadCastMessage(broadcast, gideon); err != nil {
		return model.Operations{}, err
	}

	return operation, nil
}

func AddOperationSummary(operationId uint, summary map[string]interface{}, user userModel.Users) (model.Operations, error) {
	db := database.GetDB()
	var operation model.Operations
	if err := db.Preload(clause.Associations).First(&operation, operationId).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	if err := authorizeOperationAccess(operation, user); err != nil {
		return model.Operations{}, err
	}
	operation.EventSummary = summary
	if err := db.Save(&operation).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(user, "operation", "admin added summary to operation: "+operation.Name)

	if operation.GideonId != 0 && operation.GideonId != user.ID {
		opId := operation.ID
		notificationsUsecase.CreateNotification(operation.GideonId, notificationsModel.NotifOperationalUpdate,
			"Operation summary updated", "A summary was added to operation \""+operation.Name+"\"", "operation", &opId)
	}

	return operation, nil
}
