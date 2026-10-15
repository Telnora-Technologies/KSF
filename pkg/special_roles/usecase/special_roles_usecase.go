package usecase

import (
	"errors"
	"fmt"
	"log"
	"strings"

	"github.com/go-sql-driver/mysql"
	"github.com/ksf-service/config/database"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	"github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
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

// rosterAuditText is the audit sentence for a roster action, e.g.
// `Grace M (grace.m) added Kofi A (kofi.a) to the roster of operation "Gala" as access_control`.
func rosterAuditText(actor userModel.Users, a model.SpecialRoleAssignment, doing string) string {
	person := fmt.Sprintf("user #%d", a.UserID)
	if a.User != nil {
		person = a.User.AuditName()
	}
	operation := fmt.Sprintf("operation #%d", a.OperationID)
	if a.Operation != nil {
		operation = fmt.Sprintf("operation %q", a.Operation.Name)
	}
	return fmt.Sprintf("%s %s %s (%s, %s)", actor.AuditName(), doing, person, operation, a.Role)
}

// auditRoster files a roster action under the Admin who did it, about the
// person it concerns.
func auditRoster(actor userModel.Users, a model.SpecialRoleAssignment, action, doing string) {
	userrepo.UpdateAuditLogAbout(actor, a.UserID, action, rosterAuditText(actor, a, doing))
}

// notifyRosterChange tells the PERSON a roster change is about, not the
// admin who made it — the admin already has the audit line above, and is the
// one who just did it, so telling them too would be telling them about their
// own action. Before this, a person found out they'd been added, removed, or
// made/unmade a team lead only by noticing it themselves — including a
// zero-role person, who couldn't even see notifications until that was fixed
// (B10). A missing Operation name (a deleted row's own audit copy) is shown
// as "the operation" rather than failing the whole notice.
func notifyRosterChange(a model.SpecialRoleAssignment, title, body string) {
	// B13b: this used to carry the roster row's own id (a.ID), not the
	// operation's - the only real deep-link a "roster changed" notification
	// could ever lead to (operationRoster) needs an operation id, so the
	// wrong number was being sent even before a frontend link existed to
	// misdirect. A plain field on the row itself, always populated
	// regardless of whether Operation was preloaded.
	refId := a.OperationID
	// CreateNotification pushes to the phone itself now - no separate
	// SendExpoPush call needed here.
	if _, err := notificationsUsecase.CreateNotification(a.UserID, notificationsModel.NotifOperationalUpdate, title, body, "special_role_assignment", &refId); err != nil {
		log.Printf("roster change on assignment %d: could not notify user %d: %v", a.ID, a.UserID, err)
	}
}

// notifyGideonOfRosterChange (C15b) tells the operation's own commander when
// their roster changes under them — the affected person already gets their
// own notice from notifyRosterChange above; the Gideon previously heard
// nothing unless they opened the app and checked. Silent no-op when the
// operation has no Gideon assigned, or its Operation wasn't preloaded.
func notifyGideonOfRosterChange(a model.SpecialRoleAssignment, title, body string) {
	if a.Operation == nil || a.Operation.GideonId == 0 {
		return
	}
	// B13b: same fix as notifyRosterChange above - the operation's id, not
	// the roster row's. This is the copy that actually deep-links today
	// (a Gideon has real read-only access to operationRoster).
	refId := a.OperationID
	if _, err := notificationsUsecase.CreateNotification(a.Operation.GideonId, notificationsModel.NotifOperationalUpdate, title, body, "special_role_assignment", &refId); err != nil {
		log.Printf("roster change on assignment %d: could not notify gideon %d: %v", a.ID, a.Operation.GideonId, err)
	}
}

func operationName(a model.SpecialRoleAssignment) string {
	if a.Operation != nil && a.Operation.Name != "" {
		return a.Operation.Name
	}
	return "the operation"
}

// loadRosterRow reads a roster row with the person and operation, for naming
// them in the audit line.
func loadRosterRow(id uint) (model.SpecialRoleAssignment, error) {
	var a model.SpecialRoleAssignment
	if err := database.GetDB().Preload("User").Preload("Operation").First(&a, id).Error; err != nil {
		return model.SpecialRoleAssignment{}, exception.HandleDBError(err)
	}
	return a, nil
}

// requireOperationNotEnded refuses to let a roster ADD proceed once its
// operation is over (completed/archived/cancelled). It deliberately does not
// look at the event date — pre-assigning someone to a future, still-active
// operation is intentional (see the comment on SpecialRoleAssignment) and
// must keep working exactly as before; only a genuinely-ended operation is
// blocked. Removal (DeleteSpecialRoleAssignment/UnsetRosterLead) never calls
// this — cleaning up an ended operation's roster must always stay possible.
func requireOperationNotEnded(operationId uint) error {
	var op operationsModel.Operations
	if err := database.GetDB().Select("id", "status").First(&op, operationId).Error; err != nil {
		return exception.HandleDBError(err)
	}
	switch op.Status {
	case operationsModel.OperationStatusCompleted, operationsModel.OperationStatusArchived, operationsModel.OperationStatusCancelled:
		return fmt.Errorf("cannot assign a roster role: this operation has already ended (%s)", op.Status)
	}
	return nil
}

func CreateSpecialRoleAssignment(req model.CreateSpecialRoleAssignmentRequest, assigner userModel.Users) (model.SpecialRoleAssignment, error) {
	db := database.GetDB()
	// Nobody suspended or deactivated goes on a roster.
	if err := userrepo.RequireActiveAccount(req.UserID); err != nil {
		return model.SpecialRoleAssignment{}, err
	}
	// A future, still-active operation is fine (pre-assignment); an already
	// ended one is not.
	if err := requireOperationNotEnded(req.OperationID); err != nil {
		return model.SpecialRoleAssignment{}, err
	}
	assignedById := assigner.ID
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
	auditRoster(assigner, assignment, "roster_add", "added to the roster:")
	notifyRosterChange(assignment, "Added to a roster",
		fmt.Sprintf("You were added to %s as %s.", operationName(assignment), assignment.Role))
	notifyGideonOfRosterChange(assignment, "Roster changed",
		fmt.Sprintf("%s was added to %s as %s.", rosterPersonName(assignment), operationName(assignment), assignment.Role))
	return assignment, nil
}

// rosterPersonName names the person a roster assignment concerns, for a
// message read by someone ELSE (the Gideon) — same "user #<id>" fallback
// rosterAuditText already uses when User wasn't preloaded.
func rosterPersonName(a model.SpecialRoleAssignment) string {
	if a.User != nil {
		return a.User.AuditName()
	}
	return fmt.Sprintf("user #%d", a.UserID)
}

// isDuplicateKeyError reports whether err is a MySQL unique-constraint
// violation (1062) — used to give the (user_id, operation_id, role) conflict
// a specific message rather than the generic "duplicate entry" one
// exception.HandleDBError would otherwise return.
func isDuplicateKeyError(err error) bool {
	var mysqlErr *mysql.MySQLError
	return errors.As(err, &mysqlErr) && mysqlErr.Number == 1062
}

func ListSpecialRoleAssignments(operationId uint, actor userModel.Users) ([]model.SpecialRoleAssignment, error) {
	db := database.GetDB()
	// Admin and M&E may read any roster. A Gideon (operation-only) may read
	// only the roster of an operation they command.
	if !callerHasRole(actor, userModel.ROLE_ADMIN) && !callerHasRole(actor, userModel.ROLE_MONITORING) {
		if operationId == 0 {
			return nil, fmt.Errorf("operation_id is required")
		}
		var owned int64
		if err := db.Table("operations").Where("id = ? AND gideon_id = ?", operationId, actor.ID).Count(&owned).Error; err != nil {
			return nil, exception.HandleDBError(err)
		}
		if owned == 0 {
			return nil, fmt.Errorf("you can only view the roster of an operation you command")
		}
	}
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
	// Read the names before the row is gone, for the audit line.
	named, _ := loadRosterRow(id)
	if err := db.Delete(&model.SpecialRoleAssignment{}, id).Error; err != nil {
		return exception.HandleDBError(err)
	}
	auditRoster(actor, named, "roster_remove", "removed from the roster:")
	notifyRosterChange(named, "Removed from a roster",
		fmt.Sprintf("You were removed from %s as %s.", operationName(named), named.Role))
	notifyGideonOfRosterChange(named, "Roster changed",
		fmt.Sprintf("%s was removed from %s as %s.", rosterPersonName(named), operationName(named), named.Role))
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
	if err := requireOperationNotEnded(assignment.OperationID); err != nil {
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
	auditRoster(actor, assignment, "roster_lead_set", "made team lead:")
	notifyRosterChange(assignment, "You are now a team lead",
		fmt.Sprintf("You are now the team lead for %s on %s.", assignment.Role, operationName(assignment)))
	notifyGideonOfRosterChange(assignment, "Roster changed",
		fmt.Sprintf("%s is now the team lead for %s on %s.", rosterPersonName(assignment), assignment.Role, operationName(assignment)))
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
	if named, err := loadRosterRow(assignmentId); err == nil {
		auditRoster(actor, named, "roster_lead_unset", "is no longer team lead:")
		notifyRosterChange(named, "No longer a team lead",
			fmt.Sprintf("You are no longer the team lead for %s on %s.", named.Role, operationName(named)))
		notifyGideonOfRosterChange(named, "Roster changed",
			fmt.Sprintf("%s is no longer the team lead for %s on %s.", rosterPersonName(named), named.Role, operationName(named)))
	}
	return nil
}

// A team lead is a lead ONLY while the operation is still active. The is_lead
// marker stays on the roster row when an operation ends (the roster is kept as
// a record), so every "is this person a lead?" question below also requires the
// operation to be active; otherwise a former lead kept their authority over the
// old team for ever.

// operationIsActive reports whether operationId exists and is active.
func operationIsActive(operationId uint) (bool, error) {
	var n int64
	if err := database.GetDB().Table("operations").
		Where("id = ? AND status = ?", operationId, operationsModel.OperationStatusActive).
		Count(&n).Error; err != nil {
		return false, exception.HandleDBError(err)
	}
	return n > 0, nil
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
	// A team lead's standing lasts only while their operation is active.
	active, err := operationIsActive(operationId)
	if err != nil || !active {
		return false, err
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
		Joins("JOIN operations AS op ON op.id = ld.operation_id AND op.status = ?", operationsModel.OperationStatusActive).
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
		Joins("JOIN operations ON operations.id = special_role_assignments.operation_id AND operations.status = ?", operationsModel.OperationStatusActive).
		Where("special_role_assignments.user_id = ? AND special_role_assignments.is_lead = ?", userId, true).
		Order("special_role_assignments.created_at DESC").
		Find(&leaderships).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return leaderships, nil
}

// GetMyRosterGroups returns every roster entry the user holds on an ACTIVE
// operation, lead or not — the groups whose members they are allowed to see
// as teammates. GetMyLeadershipGroups above is the lead-only subset.
func GetMyRosterGroups(userId uint) ([]model.SpecialRoleAssignment, error) {
	if userId == 0 {
		return nil, nil
	}
	var groups []model.SpecialRoleAssignment
	if err := database.GetDB().Preload("Operation").
		Joins("JOIN operations ON operations.id = special_role_assignments.operation_id AND operations.status = ?", operationsModel.OperationStatusActive).
		Where("special_role_assignments.user_id = ?", userId).
		Order("special_role_assignments.created_at DESC").
		Find(&groups).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return groups, nil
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
		Joins("JOIN operations AS op ON op.id = ld.operation_id AND op.status = ?", operationsModel.OperationStatusActive).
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

// transportTeamRoles are the whole Transport chain of command on one
// operation. Unlike a same-role roster group (e.g. Traffic Unit officers,
// who really are each other's only peers), Transport's 4 roles are a
// hierarchy that has to talk to itself: a Lead needs to reach their
// Dispatcher, a Dispatcher their Coordinators, a Coordinator their
// Conductors, and an emergency alert from any one of them needs to reach
// the rest of the chain, not just people who happen to share that exact
// role. GetTeammateUserIds treats all 4 as one team for this reason.
var transportTeamRoles = []string{
	string(userModel.ROLE_TRANSPORT_LEAD),
	string(userModel.ROLE_TRANSPORT_DISPATCHER),
	string(userModel.ROLE_TRANSPORT_COORDINATOR),
	string(userModel.ROLE_TRANSPORT_CONDUCTOR),
}

func isTransportTeamRole(role string) bool {
	for _, r := range transportTeamRoles {
		if r == role {
			return true
		}
	}
	return false
}

// GetTeammateUserIds returns the people on userId's team(s), excluding userId:
// everyone with the same role on the same ACTIVE operation, team lead
// included - except Transport's 4 roles, which count as one team on that
// operation (see transportTeamRoles). A person's team is exactly one
// (operation, role-or-role-group) roster group, so someone who holds two
// roles on an operation (or is on two operations) has more than one.
// Used to say who an emergency alert from userId reaches, and who a chat
// directory offers as messageable.
func GetTeammateUserIds(userId uint) ([]uint, error) {
	if userId == 0 {
		return nil, nil
	}

	type rosterRow struct {
		OperationID uint
		Role        string
	}
	var mine []rosterRow
	if err := database.GetDB().
		Table("special_role_assignments AS sra").
		Joins("JOIN operations AS op ON op.id = sra.operation_id AND op.status = ?", operationsModel.OperationStatusActive).
		Where("sra.user_id = ?", userId).
		Select("sra.operation_id, sra.role").
		Scan(&mine).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	seen := map[uint]bool{}
	var ids []uint
	for _, m := range mine {
		roles := []string{m.Role}
		if isTransportTeamRole(m.Role) {
			roles = transportTeamRoles
		}
		var mateIds []uint
		if err := database.GetDB().
			Model(&model.SpecialRoleAssignment{}).
			Where("operation_id = ? AND role IN ? AND user_id <> ?", m.OperationID, roles, userId).
			Distinct("user_id").
			Pluck("user_id", &mateIds).Error; err != nil {
			return nil, exception.HandleDBError(err)
		}
		for _, id := range mateIds {
			if !seen[id] {
				seen[id] = true
				ids = append(ids, id)
			}
		}
	}

	// Transport people also share a team through a transport program they are
	// staffed on (the program staff list), not only through an operation roster.
	// Raw SQL on purpose: this package must not import transport.
	var programMates []uint
	if err := database.GetDB().Raw(`
		SELECT DISTINCT other.user_id
		FROM transport_program_staff mine
		JOIN transport_programs p ON p.id = mine.program_id AND p.status <> 'closed'
		JOIN transport_program_staff other ON other.program_id = mine.program_id AND other.user_id <> mine.user_id
		WHERE mine.user_id = ?`, userId).Scan(&programMates).Error; err == nil {
		for _, id := range programMates {
			if !seen[id] {
				seen[id] = true
				ids = append(ids, id)
			}
		}
	}
	return ids, nil
}

// ActiveRosterUserIdsForRole returns the ids of everyone who currently holds
// role through the roster: a special_role_assignments row for that role on an
// operation that is still active. This is the roster half of "who holds role
// X" — the account half (a permanent user_roles row) is a plain join the
// caller already knows how to do; the two are combined by whoever asked (e.g.
// a role-targeted broadcast), never merged here, so this package stays free
// of a userModel.UserRoles query of its own.
func ActiveRosterUserIdsForRole(role string) ([]uint, error) {
	if role == "" {
		return nil, nil
	}
	var ids []uint
	if err := database.GetDB().
		Table("special_role_assignments AS a").
		Joins("JOIN operations AS op ON op.id = a.operation_id AND op.status = ?", operationsModel.OperationStatusActive).
		Where("a.role = ?", role).
		Distinct().
		Pluck("a.user_id", &ids).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return ids, nil
}

// GetActiveRosterOperationIds returns the ids of the ACTIVE operations userId
// is on the roster of (in any role).
func GetActiveRosterOperationIds(userId uint) ([]uint, error) {
	if userId == 0 {
		return nil, nil
	}
	var ids []uint
	err := database.GetDB().
		Table("special_role_assignments AS a").
		Joins("JOIN operations AS op ON op.id = a.operation_id AND op.status = ?", operationsModel.OperationStatusActive).
		Where("a.user_id = ?", userId).
		Distinct("a.operation_id").
		Pluck("a.operation_id", &ids).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return ids, nil
}

// GetActiveRosterOperationIdsForRole is GetActiveRosterOperationIds narrowed
// to one specific role — e.g. "which active operations is this person the
// transport lead of", used to let a Transport Lead pick only from operations
// they actually lead when creating a transport program.
func GetActiveRosterOperationIdsForRole(userId uint, role model.SpecialRole) ([]uint, error) {
	if userId == 0 || role == "" {
		return nil, nil
	}
	var ids []uint
	err := database.GetDB().
		Table("special_role_assignments AS a").
		Joins("JOIN operations AS op ON op.id = a.operation_id AND op.status = ?", operationsModel.OperationStatusActive).
		Where("a.user_id = ? AND a.role = ?", userId, role).
		Distinct("a.operation_id").
		Pluck("a.operation_id", &ids).Error
	if err != nil {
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
		Joins("JOIN operations ON operations.id = special_role_assignments.operation_id AND operations.status = ?", operationsModel.OperationStatusActive).
		Where("special_role_assignments.user_id = ? AND special_role_assignments.is_lead = ?", userId, true).
		Limit(1).
		Count(&count).Error; err != nil {
		return false, exception.HandleDBError(err)
	}
	return count > 0, nil
}

// IsCurrentlyATeamLeadOfRole reports whether userId currently leads role
// specifically (not just any role) on an active operation, and if so, which
// one — used to scope a role-specific team-lead power (e.g. Traffic Unit's
// own authority to create/manage parking zones) to the operation the lead
// actually serves on, unlike IsCurrentlyATeamLead above which doesn't care
// which role is led.
func IsCurrentlyATeamLeadOfRole(userId uint, role model.SpecialRole) (operationId uint, isLead bool, err error) {
	if userId == 0 {
		return 0, false, nil
	}
	var assignment model.SpecialRoleAssignment
	dbErr := database.GetDB().
		Joins("JOIN operations ON operations.id = special_role_assignments.operation_id AND operations.status = ?", operationsModel.OperationStatusActive).
		Where("special_role_assignments.user_id = ? AND special_role_assignments.role = ? AND special_role_assignments.is_lead = ?", userId, role, true).
		First(&assignment).Error
	if dbErr != nil {
		if errors.Is(dbErr, gorm.ErrRecordNotFound) {
			return 0, false, nil
		}
		return 0, false, exception.HandleDBError(dbErr)
	}
	return assignment.OperationID, true, nil
}

// GetAllCurrentTeamLeadUserIds returns the distinct ids of every person
// currently leading any (operation, role) group org-wide - the "team leads
// only" broadcast target's recipient list, same standing IsCurrentlyATeamLead
// checks for one person at a time.
func GetAllCurrentTeamLeadUserIds() ([]uint, error) {
	var ids []uint
	if err := database.GetDB().Model(&model.SpecialRoleAssignment{}).
		Joins("JOIN operations ON operations.id = special_role_assignments.operation_id AND operations.status = ?", operationsModel.OperationStatusActive).
		Where("special_role_assignments.is_lead = ?", true).
		Distinct().Pluck("special_role_assignments.user_id", &ids).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return ids, nil
}

// GetLeadUserIdsOnOperations returns the team leads (is_lead) of every roster
// group on the given operations, counting only operations that are active now.
// Used so a team lead's chat directory can include the other team leads working
// the same operation(s), not only their own team.
func GetLeadUserIdsOnOperations(operationIds []uint) ([]uint, error) {
	if len(operationIds) == 0 {
		return nil, nil
	}
	var ids []uint
	if err := database.GetDB().Model(&model.SpecialRoleAssignment{}).
		Joins("JOIN operations ON operations.id = special_role_assignments.operation_id AND operations.status = ?", operationsModel.OperationStatusActive).
		Where("special_role_assignments.operation_id IN ? AND special_role_assignments.is_lead = ?", operationIds, true).
		Distinct().Pluck("special_role_assignments.user_id", &ids).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return ids, nil
}

// (removed, owner decision 2026-09-27) EnsureOperationRosterEntry used to
// auto-record a reporter onto an operation's roster as a side effect of
// filing a report. The only way onto a roster now is an Admin explicitly
// adding someone (CreateSpecialRoleAssignment) - its one real call site, in
// ReportIncident, was removed at the same time.

// GetActiveFieldRosterOperationIds: the running operations on which this person
// holds one of the five field roles (Surveillance, Access Control, Traffic Unit,
// Crowd Control, Quick Response). Transport roles do not count here.
func GetActiveFieldRosterOperationIds(userId uint) ([]uint, error) {
	if userId == 0 {
		return nil, nil
	}
	var ids []uint
	err := database.GetDB().
		Table("special_role_assignments AS a").
		Joins("JOIN operations AS op ON op.id = a.operation_id AND op.status = ?", operationsModel.OperationStatusActive).
		Where("a.user_id = ? AND a.role IN ?", userId, fieldRoleNames()).
		Distinct("a.operation_id").
		Pluck("a.operation_id", &ids).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return ids, nil
}

// GetFieldUserIdsOnOperations: everyone holding one of the five field roles on
// the given operations - the people who may all chat with one another.
func GetFieldUserIdsOnOperations(operationIds []uint) ([]uint, error) {
	if len(operationIds) == 0 {
		return nil, nil
	}
	var ids []uint
	if err := database.GetDB().Model(&model.SpecialRoleAssignment{}).
		Where("operation_id IN ? AND role IN ?", operationIds, fieldRoleNames()).
		Distinct("user_id").
		Pluck("user_id", &ids).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return ids, nil
}

// The five field roles (not the four Transport roles).
func fieldRoleNames() []string {
	return []string{
		string(userModel.ROLE_SURVEILLANCE),
		string(userModel.ROLE_ACCESS_CONTROL),
		string(userModel.ROLE_TRAFFIC_UNIT),
		string(userModel.ROLE_CROWD_CONTROL),
		string(userModel.ROLE_QUICK_RESPONSE),
	}
}

// OversightMember is one person on a team, for the M&E / Admin "My Team" overview.
type OversightMember struct {
	UserID uint   `json:"user_id"`
	Name   string `json:"name"`
	IsLead bool   `json:"is_lead"`
}

// OversightGroup is one team on a running operation: a roster role's people, or the
// operation's Gideon on their own.
type OversightGroup struct {
	OperationID   uint              `json:"operation_id"`
	OperationName string            `json:"operation_name"`
	Role          string            `json:"role"`
	Members       []OversightMember `json:"members"`
}

// GetOversightTeams lists every team on every RUNNING operation (each roster role's people,
// team lead first, plus the operation's Gideon), for M&E and Admin to see who is on which team.
// Names only, no incidents. The caller (the API layer) restricts it to M&E and Admin.
//
// An M&E-only caller (no Admin, no Transport role) gets no Transport data: roster rows of a transport_* role and
// the teams made of them are left out. Admin, and anyone who also holds a Transport role, see everything.
func GetOversightTeams(caller userModel.Users) ([]OversightGroup, error) {
	db := database.GetDB()
	hideTransport := caller.IsMonitoringOnly()

	var ops []operationsModel.Operations
	if err := db.Where("status = ?", operationsModel.OperationStatusActive).Order("id").Find(&ops).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	if len(ops) == 0 {
		return []OversightGroup{}, nil
	}
	opIDs := make([]uint, 0, len(ops))
	for _, o := range ops {
		opIDs = append(opIDs, o.ID)
	}

	var rows []model.SpecialRoleAssignment
	if err := db.Preload("User").
		Where("operation_id IN ?", opIDs).
		Order("operation_id ASC, role ASC, is_lead DESC, created_at ASC").
		Find(&rows).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	nameOf := func(u *userModel.Users) string {
		if u == nil {
			return ""
		}
		return strings.TrimSpace(u.Firstname + " " + u.Lastname)
	}

	groups := []OversightGroup{}
	index := map[string]int{}
	for _, o := range ops {
		if o.GideonId != 0 {
			var g userModel.Users
			if err := db.First(&g, o.GideonId).Error; err == nil {
				groups = append(groups, OversightGroup{
					OperationID: o.ID, OperationName: o.Name, Role: string(userModel.ROLE_GIDEON),
					Members: []OversightMember{{UserID: g.ID, Name: nameOf(&g), IsLead: true}},
				})
			}
		}
		for _, r := range rows {
			if r.OperationID != o.ID {
				continue
			}
			if hideTransport && userModel.IsTransportRoleName(string(r.Role)) {
				continue
			}
			key := fmt.Sprintf("%d|%s", o.ID, r.Role)
			i, ok := index[key]
			if !ok {
				groups = append(groups, OversightGroup{OperationID: o.ID, OperationName: o.Name, Role: string(r.Role), Members: []OversightMember{}})
				i = len(groups) - 1
				index[key] = i
			}
			groups[i].Members = append(groups[i].Members, OversightMember{UserID: r.UserID, Name: nameOf(r.User), IsLead: r.IsLead})
		}
	}
	return groups, nil
}

// GetMonitoringTeam lists every active M&E account - the M&E team itself, which has no
// operation roster because M&E is a permanent role.
func GetMonitoringTeam() ([]OversightMember, error) {
	var users []userModel.Users
	if err := database.GetDB().
		Joins("JOIN user_roles ON user_roles.user_id = users.id").
		Joins("JOIN roles ON roles.id = user_roles.role_id AND roles.name = ?", string(userModel.ROLE_MONITORING)).
		Where("users.deleted_at IS NULL AND users.status = ?", userModel.USER_STATUS_ACTIVE).
		Group("users.id").
		Order("users.firstname ASC, users.lastname ASC").
		Find(&users).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	out := make([]OversightMember, 0, len(users))
	for _, u := range users {
		out = append(out, OversightMember{UserID: u.ID, Name: strings.TrimSpace(u.Firstname + " " + u.Lastname)})
	}
	return out, nil
}