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
	inventoryUsecase "github.com/ksf-service/pkg/inventory/usecase"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	"github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
	"gorm.io/gorm"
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

// A17b: the audit line used to credit zone.Creator (whoever first made this
// zone) instead of actor (whoever is actually flipping the restriction right
// now) — misattributing every change to the original creator forever. Same
// fix applied to UpdateOperationZone, DeleteOperationZone, UpdateOperation,
// DeleteOperation, ArchiveOperation and AttachOperationToUser below.
func RestricUnrestrictZone(zoneId uint, restrict bool, actor userModel.Users) (zones model.OperationalZones, error error) {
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
	userrepo.UpdateAuditLog(actor, "operation_zone", "admin changed restriction status of operational zone: "+zone.Name)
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

func UpdateOperationZone(zoneId uint, updates model.OperationalZones, actor userModel.Users) (model.OperationalZones, error) {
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

	userrepo.UpdateAuditLog(actor, "operation_zone", "admin updated operational zone: "+zone.Name)
	return zone, nil
}

func DeleteOperationZone(zoneId uint, actor userModel.Users) error {
	db := database.GetDB()
	var zone model.OperationalZones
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

	userrepo.UpdateAuditLog(actor, "operation_zone", "admin deleted operational zone: "+zone.Name)
	return nil
}

func CreateOperations(operation model.Operations) (model.Operations, error) {
	db := database.GetDB()
	// A start that is still in the future (date + start time, Nigerian time) makes the
	// operation `scheduled`: it starts by itself at that time. Anything else starts now.
	if operation.Status == "" {
		operation.Status = model.OperationStatusActive
		if startsLater(operation, time.Now()) {
			operation.Status = model.OperationStatusScheduled
		}
	}
	// Past-date rejection only ever applies at creation — see
	// ValidateEventDateNotPast's own comment for why editing an existing
	// (e.g. already-completed/archived) operation must never be blocked by
	// its own already-past date.
	if err := model.ValidateEventDateNotPast(operation.EventDate); err != nil {
		return model.Operations{}, err
	}
	// A pin without a radius gets the default; "clear" has nothing to clear here.
	if operation.VenueLatitude != nil && operation.VenueRadiusM == nil {
		r := model.DefaultVenueRadiusM
		operation.VenueRadiusM = &r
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
func AttachOperationToUser(userId uint, operationId uint, actor userModel.Users) (model.Operations, error) {
	db := database.GetDB()

	us, err := userrepo.GetUserById(userId)
	if err != nil {
		return model.Operations{}, err
	}
	if err := userrepo.EnsureAccountActive(us); err != nil {
		return model.Operations{}, err
	}

	// G8: the read-check-write below used to run with no transaction and no
	// locking at all, which allowed two real races: (a) two different
	// people being assigned Gideon of the SAME operation at once - both
	// read GideonId=0, both passed, and BOTH ended up granted the
	// permanent gideon role even though only one could actually end up as
	// the operation's own commander; (b) the SAME person being assigned
	// Gideon of two DIFFERENT operations at once - both alreadyCommanding
	// checks ran before either write landed, so the "one operation at a
	// time" rule below never saw the other assignment. Locking the target
	// person's own row (closes race b - a concurrent attempt on them can't
	// proceed until this one commits) and the operation's own row (closes
	// race a) for the whole check+write closes both.
	var operation model.Operations
	var previousGideonId uint
	err = db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&userModel.Users{}, userId).Error; err != nil {
			return exception.HandleDBError(err)
		}
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Preload(clause.Associations).First(&operation, operationId).Error; err != nil {
			return exception.HandleDBError(err)
		}

		// A Gideon commands ONE running operation. Naming one for an operation that
		// is not running would hand them a permanent Gideon role nothing ever takes
		// back (the end-of-operation job only revokes when an operation ends).
		var alreadyCommanding []model.Operations
		if err := tx.Where("gideon_id = ? AND status = ? AND id <> ?", userId, model.OperationStatusActive, operationId).
			Find(&alreadyCommanding).Error; err != nil {
			return exception.HandleDBError(err)
		}
		// A scheduled operation of theirs only clashes when the two run on overlapping days.
		var scheduledOthers []model.Operations
		if err := tx.Where("gideon_id = ? AND status = ? AND id <> ?", userId, model.OperationStatusScheduled, operationId).
			Find(&scheduledOthers).Error; err != nil {
			return exception.HandleDBError(err)
		}
		for _, other := range scheduledOthers {
			if operationDaysOverlap(operation, other) {
				alreadyCommanding = append(alreadyCommanding, other)
			}
		}
		if err := validateGideonAssignment(operation, alreadyCommanding); err != nil {
			return err
		}

		previousGideonId = operation.GideonId
		operation.GideonId = us.ID
		if err := tx.Save(&operation).Error; err != nil {
			return exception.HandleDBError(err)
		}
		return nil
	})
	if err != nil {
		return model.Operations{}, err
	}
	userrepo.UpdateAuditLog(actor, "operation", "admin assigned operation: "+operation.Name+" to gideon: "+us.Firstname+" "+us.Lastname)

	// A Gideon of a scheduled operation gets the Gideon powers when it starts, not now.
	if operation.Status == model.OperationStatusActive {
		syncGideonRoleGrant(us.ID)
	}
	// If this operation is being handed to someone new, the previous holder
	// may no longer command anything at all — only revoke if that's true;
	// they could still be commanding a different active operation.
	if previousGideonId != 0 && previousGideonId != us.ID {
		syncGideonRoleRevoke(previousGideonId)
	}
	title := "You've been assigned command"
	body := fmt.Sprintf("%s %s assigned you as Gideon commander of %s.", actor.Firstname, actor.Lastname, operation.Name)
	if _, err := notificationsUsecase.CreateNotification(us.ID, notificationsModel.NotifNewAssignment, title, body, "operation", &operation.ID); err != nil {
		log.Printf("operation %d: notifying new gideon %d failed: %v", operation.ID, us.ID, err)
	}
	return operation, nil
}

// validateGideonAssignment applies the rules for naming someone the commander
// of op: the operation must be running, and the person must not already command
// a DIFFERENT running operation (alreadyCommanding lists those).
func validateGideonAssignment(op model.Operations, alreadyCommanding []model.Operations) error {
	if op.Status != model.OperationStatusActive && op.Status != model.OperationStatusScheduled {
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
	return attachPersonnelAndCheckinCounts(attachIncidentCounts(attachGideonNames(operations))), nil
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

// attachPersonnelAndCheckinCounts (C8b) resolves each operation's real
// personnel count (distinct people shifted on it) and check-in count (shifts
// on it that were actually checked in) with one batch query — same pattern,
// and same raw-table-name reasoning, as attachIncidentCounts above. Raw SQL
// (not GORM's Distinct/Count helpers) so both aggregates come back in a
// single query per list, not two.
func attachPersonnelAndCheckinCounts(operations []model.Operations) []model.Operations {
	ids := make([]uint, 0, len(operations))
	for _, op := range operations {
		ids = append(ids, op.ID)
	}
	if len(ids) == 0 {
		return operations
	}

	var rows []struct {
		OperationId uint
		Personnel   int64
		Checkins    int64
	}
	if err := database.GetDB().Table("shifts").
		Select("operation_id, COUNT(DISTINCT assigned_personnel_id) as personnel, COUNT(check_in_time) as checkins").
		Where("operation_id IN ?", ids).
		Group("operation_id").
		Scan(&rows).Error; err != nil {
		log.Println("attachPersonnelAndCheckinCounts: failed to count shifts:", err)
		return operations
	}

	byId := make(map[uint]struct{ Personnel, Checkins int64 }, len(rows))
	for _, r := range rows {
		byId[r.OperationId] = struct{ Personnel, Checkins int64 }{r.Personnel, r.Checkins}
	}

	for i := range operations {
		counts := byId[operations[i].ID]
		operations[i].PersonnelCount = counts.Personnel
		operations[i].CheckinCount = counts.Checkins
	}
	return operations
}

func UpdateOperation(operationId uint, updates model.Operations, actor userModel.Users) (model.Operations, error) {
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

	// A scheduled operation whose start was moved gets its "starts soon" reminder again.
	if operation.Status == model.OperationStatusScheduled &&
		(operation.EventDate != updates.EventDate || operation.StartTime != updates.StartTime) {
		operation.StartReminderSent = false
	}

	operation.Name = updates.Name
	operation.Venue = updates.Venue
	operation.EventDate = updates.EventDate
	// C14a: unlike OperationalZoneId/Status below, these are always
	// overwritten from what the caller sent — same as Name/Venue/EventDate
	// above. The Edit screen always resends its own current values (start
	// time, end time, and end date or its absence), so there's no "field
	// omitted, leave untouched" case to protect here, and this is exactly
	// how a multi-day toggle gets turned back off (EndDate sent back as
	// nil/empty).
	operation.StartTime = updates.StartTime
	operation.EndTime = updates.EndTime
	operation.EndDate = updates.EndDate
	// Venue pin: unlike the fields above, an edit that omits it leaves it alone
	// (an older app that does not know about the pin must never wipe it), so
	// removing one takes the explicit clear flag.
	if updates.ClearVenueLocation {
		operation.VenueLatitude, operation.VenueLongitude, operation.VenueRadiusM = nil, nil, nil
	} else {
		if updates.VenueLatitude != nil && updates.VenueLongitude != nil {
			operation.VenueLatitude, operation.VenueLongitude = updates.VenueLatitude, updates.VenueLongitude
		}
		if updates.VenueRadiusM != nil {
			operation.VenueRadiusM = updates.VenueRadiusM
		}
		if operation.VenueLatitude != nil && operation.VenueRadiusM == nil {
			r := model.DefaultVenueRadiusM
			operation.VenueRadiusM = &r
		}
	}
	if err := model.ValidateEndNotBeforeStart(operation.EventDate, operation.StartTime, operation.EndDate, operation.EndTime); err != nil {
		return model.Operations{}, err
	}
	// Status is only applied when the caller actually supplied a non-empty
	// value — same "don't clobber on omission" pattern as OperationalZoneId
	// above. An update that omits status must leave it unchanged, not reset
	// it to whatever the zero value implies; the handler used to default an
	// omitted status to "active", silently un-archiving/un-cancelling/
	// un-completing any operation edited without an explicit status.
	if updates.Status != "" {
		operation.Status = updates.Status
	}

	if err := db.Save(&operation).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(actor, "operation", "admin updated operation: "+operation.Name)
	// A direct edit can also be how an operation gets ended (e.g. setting
	// status to cancelled) — not just the dedicated Archive action — so the
	// same "no longer commanding this one" check has to run here too.
	if wasActive && operation.Status != model.OperationStatusActive {
		archiveChatConversationsForOperation(operation.ID)
		if operation.GideonId != 0 {
			syncGideonRoleRevoke(operation.GideonId)
		}
	}
	return operation, nil
}

func DeleteOperation(operationId uint, actor userModel.Users) error {
	db := database.GetDB()
	var operation model.Operations
	if err := db.Preload(clause.Associations).First(&operation, operationId).Error; err != nil {
		return exception.HandleDBError(err)
	}

	if err := db.Delete(&operation).Error; err != nil {
		return exception.HandleDBError(err)
	}

	userrepo.UpdateAuditLog(actor, "operation", "admin deleted operation: "+operation.Name)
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
	return attachPersonnelAndCheckinCounts(attachIncidentCounts(operations)), nil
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
	if isOperationExpired(operations, time.Now()) {
		log.Println("Event date is already expired", operations.EventDate)
		return model.Operations{}, fmt.Errorf("event date is already expired")
	}
	// Opening the details is not audited (it was noise in the log).
	return operations, nil
}

// rosterUserIds returns the distinct user ids currently on operationId's
// roster (special_role_assignments), excluding already-notified excludeId
// (typically the Gideon, notified separately with their own wording). Raw
// table name, not the special_roles model package, to avoid an import cycle
// (see attachIncidentCounts above for the same constraint).
func rosterUserIds(operationId uint, excludeId uint) []uint {
	var ids []uint
	if err := database.GetDB().Table("special_role_assignments").
		Where("operation_id = ? AND user_id <> ?", operationId, excludeId).
		Distinct().Pluck("user_id", &ids).Error; err != nil {
		log.Println("rosterUserIds: lookup failed:", err)
		return nil
	}
	return ids
}

// archiveChatConversationsForOperation (E5b) marks every chat conversation
// linked to operationId as archived, once that operation has ended — never
// deletes a message, just hides the conversation from the normal chat list
// (see chat usecase.GetConversations). Raw table name, not the chat model
// package, to avoid an import cycle (pkg/chat already imports
// pkg/operations/model the other way) — same constraint rosterUserIds above
// already works around. Best effort: a failure here is logged and never
// blocks the operation status change itself.
func archiveChatConversationsForOperation(operationId uint) {
	if err := database.GetDB().Table("chat_conversations").
		Where("operation_id = ? AND is_archived = ?", operationId, false).
		Update("is_archived", true).Error; err != nil {
		log.Println("archiveChatConversationsForOperation: failed to archive:", err)
	}
}

func ArchiveOperation(operationId uint, actor userModel.Users) (model.Operations, error) {
	db := database.GetDB()
	var operation model.Operations
	if err := db.Preload(clause.Associations).First(&operation, operationId).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	operation.Status = model.OperationStatusArchived
	if err := db.Save(&operation).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(actor, "operation", "admin archived operation: "+operation.Name)
	archiveChatConversationsForOperation(operation.ID)
	opId := operation.ID
	// G10: this used to tell only the Gideon - nobody else rostered on the
	// operation found out it was archived except by opening the app and
	// checking.
	for _, uid := range rosterUserIds(operation.ID, operation.GideonId) {
		notificationsUsecase.CreateNotification(uid, notificationsModel.NotifOperationalUpdate,
			"Operation archived", "Operation \""+operation.Name+"\" has been archived", "operation", &opId)
	}
	if operation.GideonId != 0 {
		notificationsUsecase.CreateNotification(operation.GideonId, notificationsModel.NotifOperationalUpdate,
			"Operation archived", "Operation \""+operation.Name+"\" has been archived", "operation", &opId)
		syncGideonRoleRevoke(operation.GideonId)
	}
	return operation, nil
}

// CancelOperation mirrors ArchiveOperation's shape exactly, moving an
// operation to the terminal `cancelled` status instead of `archived`. A
// cancelled operation's Gideon presumably shouldn't keep operation-scoped
// authority either, so the same syncGideonRoleRevoke call ArchiveOperation
// already makes fires here too — same reasoning, no new logic invented.
func CancelOperation(operationId uint, actor userModel.Users) (model.Operations, error) {
	db := database.GetDB()
	var operation model.Operations
	if err := db.Preload(clause.Associations).First(&operation, operationId).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	operation.Status = model.OperationStatusCancelled
	if err := db.Save(&operation).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(actor, "operation", "admin cancelled operation: "+operation.Name)
	archiveChatConversationsForOperation(operation.ID)
	opId := operation.ID
	// G10: same fix as ArchiveOperation - the roster now hears about a
	// cancellation too, not just the Gideon.
	for _, uid := range rosterUserIds(operation.ID, operation.GideonId) {
		notificationsUsecase.CreateNotification(uid, notificationsModel.NotifOperationalUpdate,
			"Operation cancelled", "Operation \""+operation.Name+"\" has been cancelled", "operation", &opId)
	}
	if operation.GideonId != 0 {
		notificationsUsecase.CreateNotification(operation.GideonId, notificationsModel.NotifOperationalUpdate,
			"Operation cancelled", "Operation \""+operation.Name+"\" has been cancelled", "operation", &opId)
		syncGideonRoleRevoke(operation.GideonId)
	}
	return operation, nil
}

// EndOperationNow (C14a) mirrors ArchiveOperation's shape, moving a running
// operation straight to `completed` on Admin's say-so instead of waiting for
// its real end time (or the legacy grace-day rule) to pass on its own —
// the same natural end CompleteExpiredOperations gives an operation whose
// time has actually run out, just triggered by a person instead of the
// clock. Only a still-`active` operation can be ended this way; an already
// archived/cancelled/completed one has nothing left to end.
func EndOperationNow(operationId uint, actor userModel.Users) (model.Operations, error) {
	db := database.GetDB()
	var operation model.Operations
	if err := db.Preload(clause.Associations).First(&operation, operationId).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	if operation.Status != model.OperationStatusActive {
		return model.Operations{}, fmt.Errorf("this operation is not active, so there is nothing to end")
	}
	operation.Status = model.OperationStatusCompleted
	if err := db.Save(&operation).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(actor, "operation", "admin ended operation now: "+operation.Name)
	archiveChatConversationsForOperation(operation.ID)
	opId := operation.ID
	for _, uid := range rosterUserIds(operation.ID, operation.GideonId) {
		notificationsUsecase.CreateNotification(uid, notificationsModel.NotifOperationalUpdate,
			"Operation ended", "Operation \""+operation.Name+"\" has been ended", "operation", &opId)
	}
	if operation.GideonId != 0 {
		notificationsUsecase.CreateNotification(operation.GideonId, notificationsModel.NotifOperationalUpdate,
			"Operation ended", "Operation \""+operation.Name+"\" has been ended", "operation", &opId)
		syncGideonRoleRevoke(operation.GideonId)
	}
	// the Guardian is told what equipment is still out
	inventoryUsecase.OperationEnded(operation.ID)
	return operation, nil
}

// ReactivateOperation moves an operation FROM `archived` or `cancelled` back
// TO `active` — the reverse of what ArchiveOperation/CancelOperation do,
// including granting the Gideon role back (syncGideonRoleGrant) if the
// operation has a commander, mirroring the revoke those two functions make.
// Reactivating a `completed` operation is refused: a naturally-completed
// operation coming back needs a real decision, out of scope here (C14).
func ReactivateOperation(operationId uint, actor userModel.Users) (model.Operations, error) {
	db := database.GetDB()
	var operation model.Operations
	if err := db.Preload(clause.Associations).First(&operation, operationId).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	if operation.Status != model.OperationStatusArchived && operation.Status != model.OperationStatusCancelled {
		what := "is already active"
		if operation.Status == model.OperationStatusCompleted {
			what = "has already completed naturally and cannot be reactivated this way"
		}
		return model.Operations{}, fmt.Errorf("this operation %s. Only an archived or cancelled operation can be reactivated", what)
	}
	// Brought back before its start time: it goes back to waiting for it.
	operation.Status = model.OperationStatusActive
	if startsLater(operation, time.Now()) {
		operation.Status = model.OperationStatusScheduled
		operation.StartReminderSent = false
	}
	if err := db.Save(&operation).Error; err != nil {
		return model.Operations{}, exception.HandleDBError(err)
	}
	userrepo.UpdateAuditLog(actor, "operation", "admin reactivated operation: "+operation.Name)
	if operation.Status == model.OperationStatusScheduled {
		return operation, nil
	}
	if operation.GideonId != 0 {
		opId := operation.ID
		notificationsUsecase.CreateNotification(operation.GideonId, notificationsModel.NotifOperationalUpdate,
			"Operation reactivated", "Operation \""+operation.Name+"\" is active again", "operation", &opId)
		syncGideonRoleGrant(operation.GideonId)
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

// operationEndMoment returns op's real end instant (its end date, or its
// start date if no end date was set, combined with its end time — both
// interpreted in UTC, same convention as EventDate elsewhere in this
// package) and true, or a zero time and false if op has no end time
// recorded at all (every operation created before C14a, until edited).
func operationEndMoment(op model.Operations) (time.Time, bool) {
	if op.EndTime == "" {
		return time.Time{}, false
	}
	endDateStr := op.EventDate
	if op.EndDate != nil && *op.EndDate != "" {
		endDateStr = *op.EndDate
	}
	end, err := time.Parse("2006-01-02 15:04", endDateStr+" "+op.EndTime)
	if err != nil {
		return time.Time{}, false
	}
	return end, true
}

// isOperationExpired reports whether op is over at time now. An operation
// with a real end time recorded (C14a) is over the instant that end moment
// passes. An operation with no end time recorded yet — every operation
// created before this fix, until someone edits it — falls back to the
// original one-day-grace rule (operationGraceDays) based on EventDate alone,
// so nothing already relying on that grace period changes underneath it.
func isOperationExpired(op model.Operations, now time.Time) bool {
	if end, ok := operationEndMoment(op); ok {
		return !now.UTC().Before(end)
	}
	return op.EventDate < operationExpiryCutoff(now)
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
//
// C14a: a real end time can now end an operation the SAME day it starts (an
// evening event, say), so the old SQL filter (event_date strictly before
// yesterday) would miss it. The SQL filter below is deliberately loose — it
// pulls in every candidate that could possibly be over, including some
// still-active ones happening today — and isOperationExpired (the same
// per-row rule used everywhere else) makes the precise call afterward.
func CompleteExpiredOperations() ([]model.Operations, error) {
	db := database.GetDB()
	now := time.Now()
	today := now.UTC().Format("2006-01-02")

	var candidates []model.Operations
	if err := db.Preload(clause.Associations).
		Where("status = ? AND (event_date <= ? OR (end_date IS NOT NULL AND end_date <= ?))",
			model.OperationStatusActive, today, today).
		Find(&candidates).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	operations := make([]model.Operations, 0, len(candidates))
	for _, op := range candidates {
		if isOperationExpired(op, now) {
			operations = append(operations, op)
		}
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
		archiveChatConversationsForOperation(operation.ID)
		// the Guardian is told what equipment is still out
		inventoryUsecase.OperationEnded(operation.ID)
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
	// A "from" after "to" is a well-formed but unsatisfiable range - GORM
	// would just silently return zero rows for it, which looks identical to
	// "nothing matches your filters" rather than "you picked the dates
	// backwards". Refuse it plainly instead.
	if from != nil && to != nil && from.After(*to) {
		return nil, 0, fmt.Errorf("the from date must not be after the to date")
	}

	db := database.GetDB().Model(&model.Operations{})

	// G10: a % or _ typed into the search box used to be read as a real
	// wildcard instead of a literal character - escaping it here matches
	// what the searcher actually typed.
	if name != "" {
		db = db.Where("name LIKE ? ESCAPE '\\\\'", "%"+misc.EscapeLikeWildcards(name)+"%")
	}
	if venue != "" {
		db = db.Where("venue LIKE ? ESCAPE '\\\\'", "%"+misc.EscapeLikeWildcards(venue)+"%")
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
	return attachPersonnelAndCheckinCounts(attachIncidentCounts(attachGideonNames(operations))), total, nil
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
	incidents, err := incidentUsecase.GetIncidentsByOperation(operationId, unitFilter, typeFilter, sortBy)
	if err != nil || !actor.IsMonitoringOnly() {
		return incidents, err
	}
	// An M&E-only account gets no transport data anywhere (owner decision).
	kept := incidents[:0]
	for _, inc := range incidents {
		if !incidentUsecase.HideFromMonitoringOnly(inc, actor) {
			kept = append(kept, inc)
		}
	}
	return kept, nil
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
	//
	// EventSummary is one shared JSONB column also written by
	// AddOperationSummary (Admin/Unit Head/Monitoring's Event Summary form).
	// Both writers used to replace the whole column, so whichever saved last
	// silently destroyed the other's data. Fixed by namespacing: this
	// function only ever sets its own "gideon_report" sub-key, after reading
	// the column's current contents, so any other top-level key already
	// there (the other writer's "stats" section, or old pre-fix flat data)
	// is preserved untouched.
	merged := model.JSONB{}
	for k, v := range operation.EventSummary {
		merged[k] = v
	}
	merged["gideon_report"] = map[string]interface{}{
		"narrative":       narrative,
		"incident_count":  len(incidents),
		"severity_counts": severityCounts,
		"status_counts":   statusCounts,
		"submitted_by":    fmt.Sprintf("%s %s", gideon.Firstname, gideon.Lastname),
		"submitted_at":    time.Now().Format(time.RFC3339),
	}
	operation.EventSummary = merged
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
	// EventSummary is one shared JSONB column also written by
	// SendOperationReport (Gideon's closing report). Both writers used to
	// replace the whole column, so whichever saved last silently destroyed
	// the other's data. Fixed by namespacing: this function only ever sets
	// its own "stats" sub-key, after reading the column's current contents,
	// so any other top-level key already there (Gideon's "gideon_report"
	// section, or old pre-fix flat data) is preserved untouched.
	merged := model.JSONB{}
	for k, v := range operation.EventSummary {
		merged[k] = v
	}
	merged["stats"] = summary
	operation.EventSummary = merged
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
