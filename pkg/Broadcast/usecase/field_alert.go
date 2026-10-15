package usecase

import (
	"fmt"
	"sort"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/Broadcast/model"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	specialRolesUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
)

// commandAlertRoles are the roles every emergency alert reaches, whichever
// operation it comes from.
var commandAlertRoles = []string{
	string(userModel.ROLE_ADMIN),
	string(userModel.ROLE_QUICK_RESPONSE),
	string(userModel.ROLE_MONITORING),
}

// isGideonEmergency is a Gideon's own emergency (no targets, everyone): it may
// not go to the whole organization, only to the people on the operation the
// Gideon commands and to the command roles.
func isGideonEmergency(item model.Broadcast, user userModel.Users) bool {
	return userUsecase.CallerHasRole(user, userModel.ROLE_GIDEON) &&
		!isBroadcastUnrestricted(user) &&
		item.Type == "emergency" && len(item.Targets) == 0
}

// isFieldAlert is an alert in the narrow shape ValidateFieldAlert allows, sent by
// a field-response officer who is not Admin.
func isFieldAlert(item model.Broadcast, user userModel.Users) bool {
	return !isBroadcastUnrestricted(user) && IsFieldResponseRole(user) && ValidateFieldAlert(item) == nil
}

// CallerHasMonitoringRole reports whether user holds Monitoring/M&E — exported
// for the handler's own pre-check, mirroring IsFieldResponseRole.
func CallerHasMonitoringRole(user userModel.Users) bool {
	return userUsecase.CallerHasRole(user, userModel.ROLE_MONITORING)
}

// isMonitoringNotify is Monitoring/M&E's "Send to Admin" — the same narrow
// role-only notify shape a field officer gets (ValidateMonitoringNotify), but
// never the "emergency to everyone" shape: M&E holds no roster team for a
// wider alert to reach, so that shape isn't offered to them at all.
func isMonitoringNotify(item model.Broadcast, user userModel.Users) bool {
	return !isBroadcastUnrestricted(user) && userUsecase.CallerHasRole(user, userModel.ROLE_MONITORING) && ValidateMonitoringNotify(item) == nil
}

// ValidateMonitoringNotify enforces the one shape Monitoring/M&E may send: a
// role-only "notify command" targeting the same narrow allowlist a field
// officer's notify checkbox uses — never an emergency to everyone, and never
// a specific unit, user or operation.
func ValidateMonitoringNotify(item model.Broadcast) error {
	if len(item.Targets) == 0 {
		return fmt.Errorf("monitoring/evaluation can only notify a specific role, not everyone")
	}
	for _, t := range item.Targets {
		if t.UserId != nil || t.OperationId != nil {
			return fmt.Errorf("monitoring/evaluation can only notify by role, not a specific user or operation")
		}
		if t.RoleName == nil || !fieldAlertNotifyRoles[*t.RoleName] {
			return fmt.Errorf("monitoring/evaluation can only notify quick_response, gideon, admin, or monitoring_evaluation")
		}
	}
	return nil
}

// fieldAlertRecipientIds says whether item is an alert (isAlert) and, if so, who
// it goes to: never the sender, only accounts that can use the app.
//
//   - Emergency to everyone from a field officer: their team (same role, same
//     active operation, lead included), that operation's Gideon, and the command
//     roles. With no active operation, only the command roles.
//   - Emergency from a Gideon: the people rostered on the operation(s) the
//     Gideon commands, and the command roles.
//   - "Notify by role" from a field officer: exactly the roles named. "gideon"
//     means the Gideon of the sender's own active operation, not every Gideon.
func fieldAlertRecipientIds(item model.Broadcast, user userModel.Users) (ids []uint, isAlert bool, err error) {
	switch {
	case isGideonEmergency(item, user):
		isAlert = true
		opIds, e := gideonOperationIds(user)
		if e != nil {
			return nil, true, e
		}
		roster, e := specialRolesUsecase.GetUserIdsOnOperations(opIds)
		if e != nil {
			return nil, true, e
		}
		command, e := roleHolderIds(commandAlertRoles...)
		if e != nil {
			return nil, true, e
		}
		ids = append(roster, command...)
	case isFieldAlert(item, user) || isMonitoringNotify(item, user):
		isAlert = true
		if len(item.Targets) == 0 {
			team, e := specialRolesUsecase.GetTeammateUserIds(user.ID)
			if e != nil {
				return nil, true, e
			}
			gideons, e := ownOperationGideonIds(user.ID)
			if e != nil {
				return nil, true, e
			}
			command, e := roleHolderIds(commandAlertRoles...)
			if e != nil {
				return nil, true, e
			}
			ids = append(append(team, gideons...), command...)
			break
		}
		for _, t := range item.Targets {
			role := *t.RoleName // ValidateFieldAlert guarantees it is set
			if role == string(userModel.ROLE_GIDEON) {
				gideons, e := ownOperationGideonIds(user.ID)
				if e != nil {
					return nil, true, e
				}
				ids = append(ids, gideons...)
				continue
			}
			holders, e := roleHolderIds(role)
			if e != nil {
				return nil, true, e
			}
			ids = append(ids, holders...)
		}
	default:
		return nil, false, nil
	}
	// Owner decision: an M&E-only account gets no transport data anywhere, so an alert sounded by Transport staff
	// never reaches one (command roles and by-name targets included). Admin and people who also hold a Transport
	// role still get it.
	if holdsTransportRole(user) {
		var e error
		if ids, e = dropMonitoringOnly(ids); e != nil {
			return nil, true, e
		}
	}
	return activeRecipients(ids, user.ID), true, nil
}

// holdsTransportRole says whether the sender is Transport staff (any of the four Transport roles).
func holdsTransportRole(user userModel.Users) bool {
	for _, r := range userModel.TransportRoles {
		if user.HoldsRoleNow(r) {
			return true
		}
	}
	return false
}

// dropMonitoringOnly removes M&E-only accounts (M&E with no Admin and no Transport role) from the list.
func dropMonitoringOnly(ids []uint) ([]uint, error) {
	me, err := roleHolderIds(string(userModel.ROLE_MONITORING))
	if err != nil || len(me) == 0 {
		return ids, err
	}
	keepNames := []string{string(userModel.ROLE_ADMIN)}
	for _, r := range userModel.TransportRoles {
		keepNames = append(keepNames, string(r))
	}
	others, err := roleHolderIds(keepNames...)
	if err != nil {
		return nil, err
	}
	meOnly := map[uint]bool{}
	for _, id := range me {
		meOnly[id] = true
	}
	for _, id := range others {
		delete(meOnly, id)
	}
	out := make([]uint, 0, len(ids))
	for _, id := range ids {
		if !meOnly[id] {
			out = append(out, id)
		}
	}
	return out, nil
}

// activeRecipients removes the sender and repeats, and keeps only accounts that
// can use the app, in a stable order.
func activeRecipients(ids []uint, senderId uint) []uint {
	seen := map[uint]bool{senderId: true}
	unique := make([]uint, 0, len(ids))
	for _, id := range ids {
		if id == 0 || seen[id] {
			continue
		}
		seen[id] = true
		unique = append(unique, id)
	}
	active := onlyActiveUserIds(unique)
	sort.Slice(active, func(i, j int) bool { return active[i] < active[j] })
	return active
}

// alertWithRecipients turns an alert into one addressed to exactly those people,
// so it appears only in their lists (a role target would show it to everyone
// holding that role, in every operation).
func alertWithRecipients(item model.Broadcast, recipients []uint) model.Broadcast {
	item.Targets = make([]model.BroadcastTarget, 0, len(recipients))
	for _, id := range recipients {
		uid := id
		item.Targets = append(item.Targets, model.BroadcastTarget{UserId: &uid})
	}
	return item
}

// roleHolderIds returns the users who hold any of the named roles — as a
// permanent account role, or (for a roster-grantable role like
// quick_response) through the roster while their operation is active.
func roleHolderIds(roleNames ...string) ([]uint, error) {
	var ids []uint
	if err := database.GetDB().Model(&userModel.UserRoles{}).
		Select("user_id").
		Joins("JOIN roles ON roles.id = user_roles.role_id").
		Where("roles.name IN ?", roleNames).
		Pluck("user_id", &ids).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	for _, role := range roleNames {
		rosterIds, err := specialRolesUsecase.ActiveRosterUserIdsForRole(role)
		if err != nil {
			return nil, err
		}
		ids = append(ids, rosterIds...)
	}
	return ids, nil
}

// ownOperationGideonIds returns the Gideons of the active operations userId is
// on the roster of.
func ownOperationGideonIds(userId uint) ([]uint, error) {
	opIds, err := specialRolesUsecase.GetActiveRosterOperationIds(userId)
	if err != nil || len(opIds) == 0 {
		return nil, err
	}
	var ids []uint
	if err := database.GetDB().Model(&operationsModel.Operations{}).
		Where("id IN ? AND status = ? AND gideon_id IS NOT NULL AND gideon_id <> 0", opIds, operationsModel.OperationStatusActive).
		Pluck("gideon_id", &ids).Error; err != nil {
		return nil, fmt.Errorf("could not find the operation's Gideon: %w", exception.HandleDBError(err))
	}
	return ids, nil
}
