package usecase

import (
	"fmt"
	"log"
	"strings"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/Broadcast/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	specialRolesUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// CanCreateBroadcast reports whether user is allowed to send a broadcast at
// all — the route itself only required generic authentication, so any
// authenticated user (regardless of role) could previously reach
// resolveRecipientUserIds' "everyone" or "every admin/gideon" paths. A Team
// Lead gets the same broadcast privilege a permanent Unit Head used to have.
//
// C2c: the explicit Unit Head branch was removed here — Team Lead was
// already built as its deliberate, independent equivalent (this exact
// pairing is what the original comment above described), so removing it
// changes nothing for anyone who only ever had it through Team Lead standing.
func CanCreateBroadcast(user userModel.Users) bool {
	if userUsecase.CallerHasRole(user, userModel.ROLE_ADMIN) ||
		userUsecase.CallerHasRole(user, userModel.ROLE_GIDEON) {
		return true
	}
	isLead, err := specialRolesUsecase.IsCurrentlyATeamLead(user.ID)
	if err != nil {
		log.Println("CanCreateBroadcast: error checking team-lead status:", err)
		return false
	}
	return isLead
}

// fieldResponseRoles are the "boots on the ground" roles that need to be
// able to sound an emergency alert or flag a report to command directly —
// they don't get the general CanCreateBroadcast privilege (arbitrary
// title/message/targets), only the narrow shape ValidateFieldAlert allows.
var fieldResponseRoles = map[userModel.Role]bool{
	userModel.ROLE_CROWD_CONTROL:  true,
	userModel.ROLE_ACCESS_CONTROL: true,
	userModel.ROLE_TRAFFIC_UNIT:   true,
	userModel.ROLE_SURVEILLANCE:   true,
	userModel.ROLE_QUICK_RESPONSE: true,
	// B1b: transport staff have nobody to sound their own alarm to out on a
	// route - same narrow field-alert shape as the other 5, not the general
	// CanCreateBroadcast privilege.
	userModel.ROLE_TRANSPORT_LEAD:        true,
	userModel.ROLE_TRANSPORT_DISPATCHER:  true,
	userModel.ROLE_TRANSPORT_COORDINATOR: true,
	userModel.ROLE_TRANSPORT_CONDUCTOR:   true,
}

// fieldAlertNotifyRoles are the only roles a field-response officer may
// target by name — the command tier that a "notify QRF/Gideon/Admin"
// checkbox is meant to reach, not an arbitrary role.
var fieldAlertNotifyRoles = map[string]bool{
	string(userModel.ROLE_QUICK_RESPONSE): true,
	string(userModel.ROLE_GIDEON):         true,
	string(userModel.ROLE_ADMIN):          true,
	string(userModel.ROLE_MONITORING):     true,
}

// IsFieldResponseRole reports whether user holds one of the field-response
// roles that ValidateFieldAlert (not the general CanCreateBroadcast) governs.
func IsFieldResponseRole(user userModel.Users) bool {
	for _, r := range user.Roles {
		if r.Role != nil && fieldResponseRoles[r.Role.Name] {
			return true
		}
	}
	return false
}

// ValidateFieldAlert enforces the one shape a field-response officer's
// broadcast may take: either an emergency-type alert to everyone (the
// "Force Alert" panic button), or a role-only "notify command" targeting a
// small allowlist of command roles — never a specific unit or user, and
// never an arbitrary role. Field roles previously couldn't send a broadcast
// at all (CanCreateBroadcast didn't include them), so this exists instead of
// just adding them to CanCreateBroadcast, which would hand them the same
// unrestricted arbitrary-targeting privilege Admin/Gideon/Unit Head have.
func ValidateFieldAlert(item model.Broadcast) error {
	if len(item.Targets) == 0 {
		if item.Type != "emergency" {
			return fmt.Errorf("field roles can only broadcast an emergency-type alert to everyone")
		}
		return nil
	}
	for _, t := range item.Targets {
		if t.UserId != nil {
			return fmt.Errorf("field roles can only notify by role, not a specific user")
		}
		if t.RoleName == nil || !fieldAlertNotifyRoles[*t.RoleName] {
			return fmt.Errorf("field roles can only notify quick_response, gideon, admin, or monitoring_evaluation")
		}
	}
	return nil
}

// IsSecretaryRole reports whether user holds the Secretariat role (the Secretary).
func IsSecretaryRole(user userModel.Users) bool {
	return userUsecase.CallerHasRole(user, userModel.ROLE_SECRETARIAT)
}

// SecretaryEmergencyRefusal is the plain sentence the Secretary gets when they try to sound an alert.
const SecretaryEmergencyRefusal = "The Secretary can send an ordinary message to everyone, not an emergency alert."

// ValidateSecretaryBroadcast enforces the one shape the Secretary may send from the Broadcast Hub (2026-10-14): an
// ORDINARY text message to everyone (no targets) or to chosen roles. Never an emergency or force-alert, never a voice
// message, never a single person, an operation or the team leads: those belong to Admin, Gideon and team leads.
func ValidateSecretaryBroadcast(item model.Broadcast) error {
	if item.Type == "emergency" {
		return fmt.Errorf(SecretaryEmergencyRefusal)
	}
	if item.Type != "text" {
		return fmt.Errorf("the Secretary can send a written message to everyone")
	}
	for _, t := range item.Targets {
		if t.UserId != nil || t.OperationId != nil || t.TeamLeadsOnly {
			return fmt.Errorf("the Secretary can send a message to everyone or to a role, not to one person or an operation")
		}
		if t.RoleName == nil || strings.TrimSpace(*t.RoleName) == "" {
			return fmt.Errorf("choose a role, or send it to everyone")
		}
		if !knownRoleNames[strings.ToLower(strings.TrimSpace(*t.RoleName))] {
			return fmt.Errorf("that role does not exist. Choose a real role, or send it to everyone")
		}
	}
	return nil
}

// knownRoleNames are the account roles a message can be aimed at.
var knownRoleNames = map[string]bool{
	string(userModel.ROLE_GIDEON): true, string(userModel.ROLE_ADMIN): true, string(userModel.ROLE_MONITORING): true,
	string(userModel.ROLE_SURVEILLANCE): true, string(userModel.ROLE_ACCESS_CONTROL): true, string(userModel.ROLE_TRAFFIC_UNIT): true,
	string(userModel.ROLE_CROWD_CONTROL): true, string(userModel.ROLE_QUICK_RESPONSE): true, string(userModel.ROLE_TRANSPORT_LEAD): true,
	string(userModel.ROLE_TRANSPORT_DISPATCHER): true, string(userModel.ROLE_TRANSPORT_COORDINATOR): true,
	string(userModel.ROLE_TRANSPORT_CONDUCTOR): true, string(userModel.ROLE_INVENTORY): true, string(userModel.ROLE_SECRETARIAT): true,
	string(userModel.ROLE_FINANCE): true,
}

// isSecretaryBroadcast is a broadcast in the narrow shape above, sent by a Secretary who is not Admin.
func isSecretaryBroadcast(item model.Broadcast, user userModel.Users) bool {
	return !isBroadcastUnrestricted(user) && IsSecretaryRole(user) && ValidateSecretaryBroadcast(item) == nil
}

// isBroadcastUnrestricted reports whether user bypasses all broadcast-target
// scoping — only Admin broadcasts across everyone by design. Gideon used to
// be unconditionally unrestricted too, but a Gideon is assigned to one
// operation at a time and should only be able to reach that operation's own
// personnel (see validateGideonBroadcastScope); a plain Team Lead must have
// their targets scoped the same way (see validateTeamBroadcastScope).
func isBroadcastUnrestricted(user userModel.Users) bool {
	for _, r := range user.Roles {
		if r.Role != nil && r.Role.Name == userModel.ROLE_ADMIN {
			return true
		}
	}
	return false
}

// gideonOperationIds returns the ids of every ACTIVE operation user commands
// as Gideon — an ended operation (completed/archived/cancelled) drops out of
// scope immediately, even if the user still commands a different active one.
func gideonOperationIds(user userModel.Users) ([]uint, error) {
	var ids []uint
	if err := database.GetDB().Model(&operationsModel.Operations{}).
		Where("gideon_id = ? AND status = ?", user.ID, operationsModel.OperationStatusActive).
		Pluck("id", &ids).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return ids, nil
}

// userTargetsForIds builds one user target per id, leaving out `exclude` (the
// sender) and any repeat.
func userTargetsForIds(ids []uint, exclude uint) []model.BroadcastTarget {
	seen := map[uint]bool{exclude: true}
	targets := make([]model.BroadcastTarget, 0, len(ids))
	for _, id := range ids {
		if seen[id] {
			continue
		}
		seen[id] = true
		uid := id
		targets = append(targets, model.BroadcastTarget{UserId: &uid})
	}
	return targets
}

// gideonEveryoneTargets is what "Everyone" means for a Gideon: every person
// rostered on the active operation(s) they command - never the whole
// organization. The Broadcast screen sends "Everyone" as no targets at all,
// which the scope check below used to refuse, so the Gideon only ever saw
// "Failed to send".
func gideonEveryoneTargets(user userModel.Users) ([]model.BroadcastTarget, error) {
	opIds, err := gideonOperationIds(user)
	if err != nil {
		return nil, err
	}
	rosterIds, err := specialRolesUsecase.GetUserIdsOnOperations(opIds)
	if err != nil {
		return nil, err
	}
	targets := userTargetsForIds(rosterIds, user.ID)
	if len(targets) == 0 {
		return nil, fmt.Errorf("nobody is rostered on the operation you command yet, so there is no one to broadcast to")
	}
	return targets, nil
}

// validateGideonBroadcastScope restricts a Gideon-composed broadcast to the
// personnel actually rostered to an operation they command. A Gideon
// previously bypassed all target scoping like Admin, so selecting "Everyone"
// or an arbitrary unit/user on the Broadcast screen reached the whole
// organization, with no link back to the one operation they're actually
// assigned to. Pure role-name targeting is left alone: that shape is how the
// app's own internal notifications (escalate-to-admin, escalate-to-qrf,
// operation report) reach a small, fixed command tier, regardless of which
// specific Gideon triggered them — the Broadcast screen itself never exposes
// a raw role picker to a human Gideon, only Everyone/Units/Unit Heads/Users.
func validateGideonBroadcastScope(item model.Broadcast, user userModel.Users) error {
	// OperationId targeting is Admin's own recipient picker (send to everyone
	// rostered on operation X) — a Gideon reaches their own operation through
	// the roster/user-target path below already, so this is refused outright
	// rather than adding a second "is it their own operation" rule for a
	// shape their screen never sends anyway.
	for _, t := range item.Targets {
		if t.OperationId != nil && *t.OperationId != 0 {
			return fmt.Errorf("you cannot broadcast to a whole operation by id — target its personnel instead")
		}
	}
	hasUserTarget := false
	onlyRoleTargets := len(item.Targets) > 0
	for _, t := range item.Targets {
		if t.UserId != nil {
			hasUserTarget = true
			onlyRoleTargets = false
		}
	}
	if onlyRoleTargets {
		return nil
	}
	if len(item.Targets) == 0 {
		return fmt.Errorf("you can only broadcast to personnel on the operation you command, not the whole organization")
	}
	if !hasUserTarget {
		return nil
	}

	opIds, err := gideonOperationIds(user)
	if err != nil {
		return err
	}
	rosterIds, err := specialRolesUsecase.GetUserIdsOnOperations(opIds)
	if err != nil {
		return err
	}
	rosterSet := make(map[uint]bool, len(rosterIds))
	for _, id := range rosterIds {
		rosterSet[id] = true
	}
	for _, t := range item.Targets {
		if t.UserId != nil && !rosterSet[*t.UserId] {
			return fmt.Errorf("you can only broadcast to personnel on the operation you command")
		}
	}
	return nil
}

// ValidateUserComposedBroadcast applies to broadcasts a PERSON composes
// through the API. A Gideon (operation-only) may address only individual
// people on their operation's roster: a whole-role target reaches everyone
// holding that role organisation-wide. System-generated alerts call
// BroadCastMessage directly and are not affected.
//
// C2c: TeamLeadsOnly is deliberately NOT restricted here: an operation-scoped
// Gideon reaching every currently active team lead org-wide (a command-tier
// notice, not a personnel roster) is intentional, working behavior for this
// target - not the same "operation-only" boundary that applies to addressing
// an arbitrary role. The old UnitHeadsOnly restriction (and the Unit Head
// exemption above it) were removed along with the rest of the retired units
// system.
func ValidateUserComposedBroadcast(item model.Broadcast, user userModel.Users) error {
	if !userUsecase.CallerHasRole(user, userModel.ROLE_GIDEON) || isBroadcastUnrestricted(user) {
		return nil
	}
	for _, t := range item.Targets {
		if t.RoleName != nil && *t.RoleName != "" {
			return fmt.Errorf("you can only broadcast to people on the operation you command, not to a whole role")
		}
	}
	return nil
}

// validateTeamBroadcastScope ensures a plain Team Lead can only target their
// own team with a broadcast. Every target shape resolveRecipientUserIds
// understands must be checked here — no Targets at all is the "broadcast to
// everyone" case, and Targets[].UserId / Targets[].RoleName are just as
// capable of reaching users outside the caller's scope, so all of them need
// checking. A Team Lead reaches their team via one Targets[].UserId entry
// per member.
func validateTeamBroadcastScope(item model.Broadcast, user userModel.Users) error {
	if isBroadcastUnrestricted(user) {
		return nil
	}
	// OperationId targeting is Admin's own recipient picker — see the same
	// guard in validateGideonBroadcastScope.
	for _, t := range item.Targets {
		if t.OperationId != nil && *t.OperationId != 0 {
			return fmt.Errorf("you cannot broadcast to a whole operation by id")
		}
	}
	if len(item.Targets) == 0 {
		return fmt.Errorf("you can only broadcast to a team you lead")
	}
	for _, t := range item.Targets {
		if t.UserId != nil {
			isLed, err := specialRolesUsecase.IsUserMemberOfGroupsLedBy(user.ID, *t.UserId)
			if err != nil {
				return err
			}
			if !isLed {
				return fmt.Errorf("you can only broadcast to members of a team you lead")
			}
		}
		if t.RoleName != nil && *t.RoleName != "" {
			// Role-based targeting matches every holder of that role across
			// the whole system, regardless of team — there's no scoped
			// version of "everyone with role X" for a plain Team Lead to use.
			return fmt.Errorf("you cannot broadcast to a role — only to a team you lead or its members")
		}
		if t.TeamLeadsOnly {
			// Same reasoning as RoleName above: "every team lead org-wide" is
			// a command-tier action, not something scoped to the caller's own
			// team — a plain Team Lead never gets this, only an unrestricted
			// broadcaster (Admin) or Gideon.
			return fmt.Errorf("you cannot broadcast to every team lead — only to a team you lead or its members")
		}
	}
	return nil
}

// resolveRecipientUserIds figures out which users should be notified of a
// broadcast: everyone (no Targets at all), or any combination of explicit
// user/role/operation/team-leads-only targets.
func resolveRecipientUserIds(item model.Broadcast) []uint {
	return onlyActiveUserIds(resolveAllRecipientUserIds(item))
}

// onlyActiveUserIds keeps the ids of accounts that can use the app. A suspended
// or deactivated person is not notified, so no unread notice piles up for them
// and the records don't fill with rows nobody can read.
func onlyActiveUserIds(ids []uint) []uint {
	if len(ids) == 0 {
		return ids
	}
	var active []uint
	if err := database.GetDB().Model(&userModel.Users{}).Scopes(userModel.ActiveAccounts).
		Where("users.id IN ?", ids).Pluck("users.id", &active).Error; err != nil {
		// If the check itself fails, notify everyone rather than silently drop a
		// safety broadcast (an emergency notice must never be lost to a lookup error).
		return ids
	}
	return active
}

func resolveAllRecipientUserIds(item model.Broadcast) []uint {
	db := database.GetDB()
	userIdSet := map[uint]bool{}

	if len(item.Targets) == 0 {
		var ids []uint
		db.Model(&userModel.Users{}).Pluck("id", &ids)
		return ids
	}

	for _, t := range item.Targets {
		if t.UserId != nil {
			userIdSet[*t.UserId] = true
		}
		if t.TeamLeadsOnly {
			ids, err := specialRolesUsecase.GetAllCurrentTeamLeadUserIds()
			if err != nil {
				log.Println("resolveAllRecipientUserIds: team-leads-only lookup failed:", err)
			}
			for _, id := range ids {
				userIdSet[id] = true
			}
		}
		if t.RoleName != nil && *t.RoleName != "" {
			for _, id := range roleHolderIdsIncludingRoster(*t.RoleName) {
				userIdSet[id] = true
			}
		}
		if t.OperationId != nil && *t.OperationId != 0 {
			ids, err := specialRolesUsecase.GetUserIdsOnOperations([]uint{*t.OperationId})
			if err != nil {
				log.Printf("resolveAllRecipientUserIds: operation %d lookup failed: %v", *t.OperationId, err)
			}
			for _, id := range ids {
				userIdSet[id] = true
			}
		}
	}

	result := make([]uint, 0, len(userIdSet))
	for id := range userIdSet {
		result = append(result, id)
	}
	return result
}

// roleHolderIdsIncludingRoster returns everyone who holds roleName either as a
// permanent account role (user_roles) or through the roster (a
// special_role_assignments row on a still-active operation) — a role-targeted
// broadcast used to only reach the first group, silently leaving out anyone
// given the role only for one operation (e.g. an Access Control officer
// rostered onto a single event), even though addRosterRoles treats that
// exactly as holding the role for as long as the operation is active.
func roleHolderIdsIncludingRoster(roleName string) []uint {
	var ids []uint
	database.GetDB().Model(&userModel.UserRoles{}).
		Select("user_id").
		Joins("JOIN roles ON roles.id = user_roles.role_id").
		Where("roles.name = ?", roleName).
		Pluck("user_id", &ids)
	rosterIds, err := specialRolesUsecase.ActiveRosterUserIdsForRole(roleName)
	if err != nil {
		log.Printf("roleHolderIdsIncludingRoster(%q): roster lookup failed: %v", roleName, err)
		return ids
	}
	return append(ids, rosterIds...)
}

// NewBroadcastFromRequest builds a NEW broadcast from only what the sender may
// choose. The request body is decoded straight into the database model, so a
// sender could otherwise send an existing broadcast's `id` (overwriting it) or
// recipient rows carrying another broadcast's ids (redirecting who receives
// it). The id, creator and the recipient rows' own ids are the server's.
func NewBroadcastFromRequest(in model.Broadcast) model.Broadcast {
	out := model.Broadcast{
		Title:   in.Title,
		Type:    in.Type,
		Message: in.Message,
	}
	for _, t := range in.Targets {
		out.Targets = append(out.Targets, model.BroadcastTarget{
			UserId:        t.UserId,
			TeamLeadsOnly: t.TeamLeadsOnly,
			RoleName:      t.RoleName,
			OperationId:   t.OperationId,
		})
	}
	return out
}

// "roadcastUseCase handles business logic
func BroadCastMessage(item model.Broadcast, user userModel.Users) (model.Broadcast, error) {
	item.Creator = &user
	item.CreatorId = user.ID

	// An alert sounded from the ground (a field officer's emergency or "notify
	// command", or a Gideon's own emergency) is not a normal broadcast: it has its
	// own recipients (the sender's team, its lead, the operation's Gideon and the
	// command roles) and skips the team scope check, which no field person can
	// ever pass. See field_alert.go.
	if recipients, isAlert, err := fieldAlertRecipientIds(item, user); isAlert {
		if err != nil {
			return model.Broadcast{}, err
		}
		if len(recipients) == 0 {
			return model.Broadcast{}, fmt.Errorf("nobody could be notified: no active person is on your team or in the command roles")
		}
		return deliverBroadcast(alertWithRecipients(item, recipients), user, "sounded an alert: "+item.Title)
	}

	if isSecretaryBroadcast(item, user) {
		// The Secretary's ordinary message to everyone or to roles: no team or operation scoping applies.
		return deliverBroadcast(item, user, "the Secretary sent a message: "+item.Title)
	}

	if userUsecase.CallerHasRole(user, userModel.ROLE_GIDEON) && !userUsecase.CallerHasRole(user, userModel.ROLE_ADMIN) {
		if len(item.Targets) == 0 {
			expanded, err := gideonEveryoneTargets(user)
			if err != nil {
				return model.Broadcast{}, err
			}
			item.Targets = expanded
		}
		if err := validateGideonBroadcastScope(item, user); err != nil {
			return model.Broadcast{}, err
		}
	} else if err := validateTeamBroadcastScope(item, user); err != nil {
		return model.Broadcast{}, err
	}
	if !CanCreateBroadcast(user) {
		// The handler already gates on this (and the field-alert dispatch above
		// already returns for a valid field/monitoring alert before this line is
		// ever reached) — re-checked here so this function is safe to call from
		// anywhere, not just that one handler.
		switch {
		case IsFieldResponseRole(user):
			if err := ValidateFieldAlert(item); err != nil {
				return model.Broadcast{}, err
			}
		case CallerHasMonitoringRole(user):
			if err := ValidateMonitoringNotify(item); err != nil {
				return model.Broadcast{}, err
			}
		case IsSecretaryRole(user):
			if err := ValidateSecretaryBroadcast(item); err != nil {
				return model.Broadcast{}, err
			}
		default:
			return model.Broadcast{}, fmt.Errorf("only admin, gideon, team lead, the Secretary, a field-response role, or monitoring/evaluation (notify only) can send broadcasts")
		}
	}
	return deliverBroadcast(item, user, "admin created a broadcast message: "+item.Title)
}

// SystemNotifyRole delivers a role-targeted notification that is an automatic
// side effect of some other already-authorized action (e.g. escalating an
// incident to QRF or Admin) rather than a broadcast the actor personally
// composed. Calling BroadCastMessage for these used the escalating user's own
// identity, so validateTeamBroadcastScope silently rejected the role-wide
// target for any plain Team Lead - exactly the actor these escalation paths
// are built for - meaning QRF/Admin were never actually notified except when
// an Admin or the commanding Gideon happened to be the one escalating. This
// bypasses the personal broadcast-scope checks (item.Creator still records
// the real actor, for the audit trail) since the action that triggered this
// notification was already authorized by its own caller.
func SystemNotifyRole(item model.Broadcast, actor userModel.Users, auditText string) (model.Broadcast, error) {
	item.Creator = &actor
	item.CreatorId = actor.ID
	return deliverBroadcast(item, actor, auditText)
}

// deliverBroadcast saves a broadcast that has passed its checks, with its target
// rows and every recipient's notification, as one transaction. auditText is what
// the activity log says about it.
func deliverBroadcast(item model.Broadcast, user userModel.Users, auditText string) (model.Broadcast, error) {
	db := database.GetDB()
	// A7c: audio upload used to happen in a background goroutine, only ever
	// logged on failure - the caller always got back "broadcast sent" even
	// when the audio never made it to S3, leaving a broadcast with an empty
	// voice message and nobody ever told. Uploading here, before the save,
	// means a failure is a real error the sender sees immediately instead of
	// a silent gap.
	if item.Type == "audio" && item.Message != "" {
		data, contentType, err := misc.ParseBase64Image(item.Message)
		if err != nil {
			return model.Broadcast{}, fmt.Errorf("could not read the audio recording: %w", err)
		}
		link, err := misc.UploadItemToS3(data, contentType, map[string]string{
			"path_prefix": "audios/",
			"extension":   ".mp3",
		})
		if err != nil {
			return model.Broadcast{}, fmt.Errorf("audio could not be attached: %w", err)
		}
		item.Message = link
	}

	// Preserve targets separately — GORM would otherwise try to save them before item.ID exists
	targets := item.Targets
	item.Targets = nil

	// The broadcast row, its target rows, and the notification rows for every
	// resolved recipient are now one transaction: if notification creation
	// fails, the broadcast and its targets are rolled back too, instead of
	// leaving a "successful" broadcast in the database with nobody actually
	// notified. This closes the gap where BroadCastMessage always returned
	// success regardless of whether CreateNotificationsBulk's error was ever
	// checked (it wasn't) — a delivery failure now fails the whole call.
	var recipientIds []uint
	err := db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Save(&item).Error; err != nil {
			return exception.HandleDBError(err)
		}

		if len(targets) > 0 {
			for i := range targets {
				targets[i].ID = 0
				targets[i].BroadcastId = item.ID
			}
			if err := tx.Create(&targets).Error; err != nil {
				return exception.HandleDBError(err)
			}
			item.Targets = targets
		}

		recipientIds = resolveRecipientUserIds(item)
		broadcastId := item.ID
		if err := notificationsUsecase.CreateNotificationsBulkTx(tx, recipientIds, notificationsModel.NotifBroadcast, item.Title, item.Message, "broadcast", &broadcastId); err != nil {
			log.Printf("broadcast %q: notification creation failed, rolling back: %v", item.Title, err)
			return fmt.Errorf("broadcast could not be delivered: %w", err)
		}

		return nil
	})
	if err != nil {
		return model.Broadcast{}, err
	}

	// Audit-logged only after the transaction actually commits — a rolled-back
	// attempt never happened as far as the record is concerned.
	userrepo.UpdateAuditLog(user, "broadcast", auditText)

	// Every broadcast pushes to the phone now (owner decision), not only
	// emergencies - CreateNotificationsBulkTx above wrote the in-app rows
	// inside the transaction, but a push is an external call that must never
	// fire before that transaction is known to have committed, so it stays
	// here rather than moving inside the shared notification function the
	// way CreateNotification/CreateNotificationsBulk's callers get it for
	// free.
	notificationsUsecase.SendExpoPush(recipientIds, item.Title, item.Message, map[string]string{"type": "broadcast", "broadcast_id": fmt.Sprint(item.ID)})

	return item, nil
}

// BroadcastReceipt is one recipient's read state for a broadcast, sourced
// from the real notification row every recipient already gets — there is no
// separate "read the broadcast" record; this is that same one.
type BroadcastReceipt struct {
	UserId    uint   `json:"user_id"`
	Name      string `json:"name"`
	IsRead    bool   `json:"is_read"`
	CreatedAt string `json:"created_at"`
}

// GetBroadcastReceipts lists every recipient of broadcastId and whether they
// have read it — Admin only, or the person who sent it (so a Gideon can see
// their own broadcast's reach without needing Admin's wider access).
func GetBroadcastReceipts(broadcastId uint, actor userModel.Users) ([]BroadcastReceipt, error) {
	db := database.GetDB()
	var b model.Broadcast
	if err := db.First(&b, broadcastId).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) && b.CreatorId != actor.ID {
		return nil, fmt.Errorf("you can only see who read a broadcast you sent")
	}

	type row struct {
		UserId    uint
		Firstname string
		Lastname  string
		IsRead    bool
		CreatedAt string
	}
	var rows []row
	if err := db.Table("notifications").
		Select("notifications.user_id, users.firstname, users.lastname, notifications.is_read, notifications.created_at").
		Joins("JOIN users ON users.id = notifications.user_id").
		Where("notifications.reference_type = ? AND notifications.reference_id = ?", "broadcast", broadcastId).
		Order("users.firstname, users.lastname").
		Find(&rows).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	out := make([]BroadcastReceipt, 0, len(rows))
	for _, r := range rows {
		out = append(out, BroadcastReceipt{
			UserId:    r.UserId,
			Name:      strings.TrimSpace(r.Firstname + " " + r.Lastname),
			IsRead:    r.IsRead,
			CreatedAt: r.CreatedAt,
		})
	}
	return out, nil
}

// RecallBroadcast deletes a broadcast nobody has read yet — Admin, or the
// person who sent it. Once even one recipient has read their copy it is
// refused: pulling it back at that point would just make it look like it
// silently vanished for whoever already saw it, without actually un-telling
// them anything. There is no "edit" for the same reason — a sender who needs
// to correct something sends a follow-up broadcast instead.
func RecallBroadcast(broadcastId uint, actor userModel.Users) error {
	db := database.GetDB()
	var b model.Broadcast
	if err := db.First(&b, broadcastId).Error; err != nil {
		return exception.HandleDBError(err)
	}
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) && b.CreatorId != actor.ID {
		return fmt.Errorf("you can only recall a broadcast you sent")
	}
	var readCount int64
	if err := db.Table("notifications").
		Where("reference_type = ? AND reference_id = ? AND is_read = ?", "broadcast", broadcastId, true).
		Count(&readCount).Error; err != nil {
		return exception.HandleDBError(err)
	}
	if readCount > 0 {
		return fmt.Errorf("this broadcast has already been read by at least one person and can no longer be recalled")
	}
	return db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec("DELETE FROM notifications WHERE reference_type = ? AND reference_id = ?", "broadcast", broadcastId).Error; err != nil {
			return exception.HandleDBError(err)
		}
		if err := tx.Where("broadcast_id = ?", broadcastId).Delete(&model.BroadcastTarget{}).Error; err != nil {
			return exception.HandleDBError(err)
		}
		if err := tx.Delete(&b).Error; err != nil {
			return exception.HandleDBError(err)
		}
		userrepo.UpdateAuditLog(actor, "broadcast_recall", fmt.Sprintf("recalled broadcast %q before anyone read it", b.Title))
		return nil
	})
}

// RemoveBroadcastForEveryone is Admin's way to take a test or mistaken message
// away from every recipient's list, even after people have read it (RecallBroadcast
// above refuses once anyone has). The broadcast, who it was aimed at, and every
// recipient's notification about it are deleted, and the audit log keeps who
// removed which message. Admin only - a sender who made a mistake asks Admin, or
// recalls it while nobody has read it yet.
func RemoveBroadcastForEveryone(broadcastId uint, actor userModel.Users) error {
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return fmt.Errorf("only an Admin can remove a message for everyone")
	}
	db := database.GetDB()
	var b model.Broadcast
	if err := db.First(&b, broadcastId).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec("DELETE FROM notifications WHERE reference_type = ? AND reference_id = ?", "broadcast", broadcastId).Error; err != nil {
			return exception.HandleDBError(err)
		}
		if err := tx.Where("broadcast_id = ?", broadcastId).Delete(&model.BroadcastTarget{}).Error; err != nil {
			return exception.HandleDBError(err)
		}
		if err := tx.Delete(&b).Error; err != nil {
			return exception.HandleDBError(err)
		}
		userrepo.UpdateAuditLog(actor, "broadcast_removed", fmt.Sprintf("removed broadcast %q for everyone", b.Title))
		return nil
	})
}

// nameOnlySenders cuts each broadcast's sender down to id and name. The list is
// read by every recipient, and the sender's username, phone, email and rank are
// none of their business (the screens only ever show the name).
func nameOnlySenders(list []model.Broadcast) {
	for i := range list {
		list[i].Creator = list[i].Creator.NameOnly()
	}
}

// C2c: this used to also compute unit_ids from user.Units and match
// unit_id-based targets/legacy unit broadcasts, plus an isUnitHead-gated
// unit_heads_only branch - all removed along with the rest of the retired
// units system. One real behavior change on old data: a historical broadcast
// that was targeted at a specific unit (the legacy UnitId field, now unused)
// is no longer unit-scoped on read, so it surfaces the same as any other
// broadcast with no explicit Targets rows - the units table that used to
// scope it no longer has any code path reading it.
func GetBroadcast(user userModel.Users) ([]model.Broadcast, error) {
	db := database.GetDB()
	var BroadCasts []model.Broadcast

	var roleNames []string
	for _, ur := range user.Roles {
		if ur.Role == nil {
			continue
		}
		roleNames = append(roleNames, string(ur.Role.Name))
	}
	isTeamLead, err := specialRolesUsecase.IsCurrentlyATeamLead(user.ID)
	if err != nil {
		log.Println("GetBroadcast: could not check team-lead status:", err)
	}

	targetQuery := db.Model(&model.BroadcastTarget{}).
		Select("broadcast_id").
		Where("user_id = ?", user.ID)
	if isTeamLead {
		// A Team Lead isn't scoped to any single unit or operation, so this
		// reaches every currently active team lead org-wide.
		targetQuery = targetQuery.Or("team_leads_only = ?", true)
	}
	if len(roleNames) > 0 {
		targetQuery = targetQuery.Or("role_name IN ?", roleNames)
	}
	// A broadcast sent to "everyone on operation X" (Admin's operation
	// picker) — this reader sees it if they're on that operation's roster
	// right now, same as any other role/user target above.
	if opIds, oErr := specialRolesUsecase.GetActiveRosterOperationIds(user.ID); oErr == nil && len(opIds) > 0 {
		targetQuery = targetQuery.Or("operation_id IN ?", opIds)
	}

	// A broadcast with no explicit Targets rows at all reaches everyone.
	noTargetsQuery := db.Model(&model.Broadcast{}).
		Select("broadcasts.id").
		Joins("LEFT JOIN broadcast_targets ON broadcast_targets.broadcast_id = broadcasts.id").
		Where("broadcast_targets.id IS NULL")

	err = db.Preload(clause.Associations).
		Where("id IN (?)", noTargetsQuery).
		Or("id IN (?)", targetQuery).
		Find(&BroadCasts).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	// Reading broadcasts is not audited (it was noise in the log).
	nameOnlySenders(BroadCasts)
	return BroadCasts, nil
}
