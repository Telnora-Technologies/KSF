package usecase

import (
	"errors"
	"fmt"
	"log"

	"github.com/go-sql-driver/mysql"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
)

// callerHasRole is a local copy of userUsecase.CallerHasRole — inlined
// (rather than importing pkg/users/usecase) because pkg/users/usecase needs
// to import THIS package for Team Lead parity in AuthorizeActingOnUser,
// and Go doesn't allow the reverse import to also exist.
func callerHasRole(caller userModel.Users, name userModel.Role) bool {
	for _, ur := range caller.Roles {
		if ur.Role != nil && ur.Role.Name == name {
			return true
		}
	}
	return false
}

func CreateSpecialRoleAssignment(req model.CreateSpecialRoleAssignmentRequest, assignedById uint) (model.SpecialRoleAssignment, error) {
	db := database.GetDB()
	assignment := model.SpecialRoleAssignment{
		Role:         req.Role,
		UserID:       req.UserID,
		OperationID:  req.OperationID,
		AssignedByID: assignedById,
	}
	// The uniqueIndex on (user_id, operation_id, role) is the actual guard —
	// it rejects a duplicate no matter how the request arrived (double-tap,
	// retry, two concurrent callers), not just this one code path's own
	// check. HandleDBError turns MySQL 1062 into a clean, specific message
	// instead of a raw SQL error leaking to the client.
	if err := db.Create(&assignment).Error; err != nil {
		if isDuplicateKeyError(err) {
			return model.SpecialRoleAssignment{}, fmt.Errorf("this user is already assigned this role for this operation")
		}
		return model.SpecialRoleAssignment{}, exception.HandleDBError(err)
	}
	db.Preload("User").Preload("Operation").Preload("AssignedBy").First(&assignment, assignment.ID)
	return assignment, nil
}

// isDuplicateKeyError reports whether err is a MySQL unique-constraint
// violation (1062) — used to give the (user_id, operation_id, role) conflict
// a specific message rather than the generic "duplicate entry" one
// exception.HandleDBError would otherwise return.
func isDuplicateKeyError(err error) bool {
	var mysqlErr *mysql.MySQLError
	return errors.As(err, &mysqlErr) && mysqlErr.Number == 1062
}

func ListSpecialRoleAssignments(operationId uint) ([]model.SpecialRoleAssignment, error) {
	db := database.GetDB()
	var assignments []model.SpecialRoleAssignment
	query := db.Preload("User").Preload("Operation").Preload("AssignedBy").Order("created_at DESC")
	if operationId > 0 {
		query = query.Where("operation_id = ?", operationId)
	}
	if err := query.Find(&assignments).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return assignments, nil
}

// DeleteSpecialRoleAssignment is Admin-only. Previously any Gideon,
// system-wide, could delete any roster row by ID (or, briefly, any Gideon
// assigned to that specific operation) — roster management is now Admin
// exclusive, matching role-head and unit-head assignment.
func DeleteSpecialRoleAssignment(id uint, actor userModel.Users) error {
	db := database.GetDB()
	var assignment model.SpecialRoleAssignment
	if err := db.First(&assignment, id).Error; err != nil {
		return exception.HandleDBError(err)
	}
	if err := authorizeRosterOperationAccess(assignment.OperationID, actor); err != nil {
		return err
	}
	if err := db.Delete(&model.SpecialRoleAssignment{}, id).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// authorizeRosterOperationAccess is Admin-only — Gideon no longer manages
// roster assignments or team-lead designations, even for operations they're
// assigned to. The route itself is already Admin-only (AuthMiddlewareAdmin),
// so this always passes for the actual caller; kept as defense-in-depth,
// matching the same belt-and-braces pattern used for role-head assignment.
func authorizeRosterOperationAccess(operationId uint, actor userModel.Users) error {
	if callerHasRole(actor, userModel.ROLE_ADMIN) {
		return nil
	}
	return fmt.Errorf("only an admin can manage this operation's roster")
}

// SetRosterLead marks assignmentId as the team lead for its (operation_id,
// role) group — e.g. the Access Control lead for this specific operation —
// and un-marks any previous lead for that same group in the same
// transaction, since only one person can lead a given role on a given
// operation at a time. This is deliberately separate from, and unrelated to,
// the permanent Unit Head: a person can be this operation's Access Control
// lead today and someone else entirely can hold it on the next operation.
func SetRosterLead(assignmentId uint, actor userModel.Users) (model.SpecialRoleAssignment, error) {
	db := database.GetDB()
	var assignment model.SpecialRoleAssignment
	if err := db.First(&assignment, assignmentId).Error; err != nil {
		return model.SpecialRoleAssignment{}, exception.HandleDBError(err)
	}
	if err := authorizeRosterOperationAccess(assignment.OperationID, actor); err != nil {
		return model.SpecialRoleAssignment{}, err
	}

	txErr := db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(&model.SpecialRoleAssignment{}).
			Where("operation_id = ? AND role = ? AND id != ?", assignment.OperationID, assignment.Role, assignment.ID).
			Update("is_lead", false).Error; err != nil {
			return err
		}
		return tx.Model(&assignment).Update("is_lead", true).Error
	})
	if txErr != nil {
		return model.SpecialRoleAssignment{}, exception.HandleDBError(txErr)
	}

	db.Preload("User").Preload("Operation").Preload("AssignedBy").First(&assignment, assignment.ID)
	return assignment, nil
}

// UnsetRosterLead clears the lead marker from a roster entry without
// designating a replacement — leaving that role's group on that operation
// with no lead until someone is explicitly set again.
func UnsetRosterLead(assignmentId uint, actor userModel.Users) error {
	db := database.GetDB()
	var assignment model.SpecialRoleAssignment
	if err := db.First(&assignment, assignmentId).Error; err != nil {
		return exception.HandleDBError(err)
	}
	if err := authorizeRosterOperationAccess(assignment.OperationID, actor); err != nil {
		return err
	}
	if err := db.Model(&assignment).Update("is_lead", false).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// IsRosterLeadOfReporter reports whether actorId is the designated team lead,
// on operationId, of any role that reporterId is themselves assigned to on
// that same operation — used by incident authorization (EscalateIncidentToQRF,
// authorizeCloseIncident) so this operation's Access Control lead, for
// example, can act on an incident filed by one of their own group's members
// for that operation, the same way a permanent Unit Head can for their unit.
//
// Deliberately joins through the reporter's own roster roles rather than the
// incident's ReportType field: ReportType uses its own shorter enum spelling
// ("traffic", "me") that doesn't match the real role names roster entries are
// recorded under ("traffic_unit", "monitoring_evaluation" — see
// rosterRoleFor in pkg/incident/usecase), and a reporter can hold more than
// one role on the same operation, so "the role this report belongs to" isn't
// necessarily a single fixed value anyway — the correct question is simply
// "does the actor lead a role the reporter actually holds on this operation."
func IsRosterLeadOfReporter(operationId uint, actorId uint, reporterId uint) (bool, error) {
	if operationId == 0 || actorId == 0 || reporterId == 0 {
		return false, nil
	}
	db := database.GetDB()
	var reporterRoles []model.SpecialRole
	if err := db.Model(&model.SpecialRoleAssignment{}).
		Where("operation_id = ? AND user_id = ?", operationId, reporterId).
		Pluck("role", &reporterRoles).Error; err != nil {
		return false, exception.HandleDBError(err)
	}
	if len(reporterRoles) == 0 {
		return false, nil
	}
	var count int64
	if err := db.Model(&model.SpecialRoleAssignment{}).
		Where("operation_id = ? AND user_id = ? AND is_lead = ? AND role IN ?", operationId, actorId, true, reporterRoles).
		Count(&count).Error; err != nil {
		return false, exception.HandleDBError(err)
	}
	return count > 0, nil
}

// IsUserMemberOfGroupsLedBy is the operation-agnostic sibling of
// IsRosterLeadOfReporter: it reports whether targetUserId shares ANY
// (operation, role) with leaderId where leaderId is currently the team lead
// — i.e. "is targetUserId one of leaderId's people, on some operation."
// This is what gives a Team Lead parity with a permanent Unit Head for
// general user-management actions (viewing a profile, scheduling a shift,
// etc.) that aren't themselves tied to one specific operation the way an
// incident is — the caller doesn't have an operationId to pass in, so this
// checks across every group leaderId leads.
func IsUserMemberOfGroupsLedBy(leaderId uint, targetUserId uint) (bool, error) {
	if leaderId == 0 || targetUserId == 0 {
		return false, nil
	}
	// "lead" is reserved in MySQL 8 (window function) and cannot be used as a
	// bare table alias — hence "ld"/"mb" rather than the more readable name.
	var count int64
	err := database.GetDB().
		Table("special_role_assignments AS ld").
		Joins("JOIN special_role_assignments AS mb ON mb.operation_id = ld.operation_id AND mb.role = ld.role").
		Where("ld.user_id = ? AND ld.is_lead = ? AND mb.user_id = ?", leaderId, true, targetUserId).
		Count(&count).Error
	if err != nil {
		return false, exception.HandleDBError(err)
	}
	return count > 0, nil
}

// GetMyLeadershipGroups returns every (operation, role) roster entry where
// userId is currently the designated team lead — the entry point for a
// "what am I leading right now" dashboard. Any authenticated user can call
// this for themselves; it only ever returns their own leaderships.
func GetMyLeadershipGroups(userId uint) ([]model.SpecialRoleAssignment, error) {
	if userId == 0 {
		return nil, nil
	}
	var leaderships []model.SpecialRoleAssignment
	if err := database.GetDB().Preload("Operation").
		Where("user_id = ? AND is_lead = ?", userId, true).
		Order("created_at DESC").
		Find(&leaderships).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return leaderships, nil
}

// GetGroupMembers returns everyone assigned role on operationId — the full
// roster group a team lead is responsible for, including themselves.
func GetGroupMembers(operationId uint, role model.SpecialRole) ([]model.SpecialRoleAssignment, error) {
	var members []model.SpecialRoleAssignment
	if err := database.GetDB().Preload("User").
		Where("operation_id = ? AND role = ?", operationId, role).
		Order("is_lead DESC, created_at ASC").
		Find(&members).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return members, nil
}

// GetUserIdsLedBy returns the distinct set of user IDs who share ANY
// (operation, role) group with leaderId where leaderId currently leads it —
// i.e. everyone across every team leaderId leads, on any operation. Used to
// extend list-style Unit-Head-scoped endpoints (GetAllUsers,
// GetAllUsersLocations, GetUserCounts) to also include a Team Lead's people.
func GetUserIdsLedBy(leaderId uint) ([]uint, error) {
	if leaderId == 0 {
		return nil, nil
	}
	// "lead" is reserved in MySQL 8 and cannot be used as a bare table alias.
	var memberIds []uint
	err := database.GetDB().
		Table("special_role_assignments AS ld").
		Joins("JOIN special_role_assignments AS mb ON mb.operation_id = ld.operation_id AND mb.role = ld.role").
		Where("ld.user_id = ? AND ld.is_lead = ?", leaderId, true).
		Distinct("mb.user_id").
		Pluck("mb.user_id", &memberIds).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return memberIds, nil
}

// GetUserIdsOnOperations returns the distinct set of user ids rostered (via
// a special role assignment) to any of operationIds — used to scope a
// Gideon's authority (broadcast targeting, incident visibility) to the
// personnel actually serving on the operation(s) they command.
func GetUserIdsOnOperations(operationIds []uint) ([]uint, error) {
	if len(operationIds) == 0 {
		return nil, nil
	}
	var ids []uint
	if err := database.GetDB().Model(&model.SpecialRoleAssignment{}).
		Where("operation_id IN ?", operationIds).
		Distinct("user_id").
		Pluck("user_id", &ids).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return ids, nil
}

// IsCurrentlyATeamLead reports whether userId is the designated lead of ANY
// (operation, role) group right now — used where a caller needs a coarse
// "does this person have team-lead standing at all" check (e.g. deciding
// whether they get the broader broadcast privilege a permanent Unit Head
// has), as opposed to checking a specific target relationship.
func IsCurrentlyATeamLead(userId uint) (bool, error) {
	if userId == 0 {
		return false, nil
	}
	var count int64
	if err := database.GetDB().Model(&model.SpecialRoleAssignment{}).
		Where("user_id = ? AND is_lead = ?", userId, true).
		Limit(1).
		Count(&count).Error; err != nil {
		return false, exception.HandleDBError(err)
	}
	return count > 0, nil
}

// EnsureOperationRosterEntry records that a user contributed to an operation
// under a given role, if it isn't already on record — this is what lets the
// roster reflect everyone who actually showed up and worked an operation
// (via their reports auto-linking to it), not just people an Admin manually
// tagged with a specialist assignment. Silently idempotent: calling it again
// for the same user/role/operation is a no-op, and a lookup failure never
// blocks whatever triggered the roster entry (usually incident reporting).
//
// The First-then-Create below is a plain check-then-write with no lock
// between the two steps, so two calls racing for the same user/operation/role
// (e.g. two incident reports landing at nearly the same instant) can both
// pass the "not found yet" check before either Create finishes. That used to
// mean a genuine duplicate row, silently, since nothing else was in place to
// catch it. The uniqueIndex on (user_id, operation_id, role) is what actually
// closes the race now: whichever Create wins, the loser's insert fails with
// MySQL 1062, which is treated the same as "already on record" — this
// function's whole contract is silent idempotency, so a duplicate-key error
// here is expected outcome, not a failure to surface.
func EnsureOperationRosterEntry(userId uint, role model.SpecialRole, operationId uint) {
	if userId == 0 || role == "" || operationId == 0 {
		return
	}
	db := database.GetDB()
	var existing model.SpecialRoleAssignment
	err := db.Where("user_id = ? AND operation_id = ? AND role = ?", userId, operationId, role).
		First(&existing).Error
	if err == nil {
		// Already on record — nothing to do.
		return
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		// A real DB error (not "no such row") — don't treat it as "not
		// found" and risk creating a duplicate; just skip this attempt.
		return
	}
	if err := db.Create(&model.SpecialRoleAssignment{
		Role:         role,
		UserID:       userId,
		OperationID:  operationId,
		AssignedByID: userId,
	}).Error; err != nil && !isDuplicateKeyError(err) {
		log.Println("EnsureOperationRosterEntry: failed to record roster entry:", err)
	}
}
