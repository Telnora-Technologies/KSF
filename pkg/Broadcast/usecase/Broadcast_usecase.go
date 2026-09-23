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
	unitModel "github.com/ksf-service/pkg/units/model"
	unitsUsecase "github.com/ksf-service/pkg/units/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/exception"
	"github.com/ksf-service/utils/misc"
	"github.com/ksf-service/utils/safego"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// CanCreateBroadcast reports whether user is allowed to send a broadcast at
// all — the route itself only required generic authentication, so any
// authenticated user (regardless of role) could previously reach
// resolveRecipientUserIds' "everyone" or "every admin/gideon" paths. A Team
// Lead gets the same broadcast privilege a permanent Unit Head has, scoped
// down to their own team the same way (see validateUnitHeadBroadcastScope).
func CanCreateBroadcast(user userModel.Users) bool {
	if userUsecase.CallerHasRole(user, userModel.ROLE_ADMIN) ||
		userUsecase.CallerHasRole(user, userModel.ROLE_GIDEON) ||
		userUsecase.CallerHasRole(user, userModel.ROLE_UNIT_HEAD) {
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
	if item.UnitId != 0 {
		return fmt.Errorf("field roles cannot target a specific unit")
	}
	if len(item.Targets) == 0 {
		if item.Type != "emergency" {
			return fmt.Errorf("field roles can only broadcast an emergency-type alert to everyone")
		}
		return nil
	}
	for _, t := range item.Targets {
		if t.UserId != nil || t.UnitId != nil {
			return fmt.Errorf("field roles can only notify by role, not a specific user or unit")
		}
		if t.RoleName == nil || !fieldAlertNotifyRoles[*t.RoleName] {
			return fmt.Errorf("field roles can only notify quick_response, gideon, admin, or monitoring_evaluation")
		}
	}
	return nil
}

// isBroadcastUnrestricted reports whether user bypasses all broadcast-target
// scoping — only Admin broadcasts across everyone by design. Gideon used to
// be unconditionally unrestricted too, but a Gideon is assigned to one
// operation at a time and should only be able to reach that operation's own
// personnel (see validateGideonBroadcastScope); a plain Unit Head or Team
// Lead must have their targets scoped the same way (see
// validateUnitHeadBroadcastScope).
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
	hasUnitTarget := item.UnitId != 0
	hasUserTarget := false
	onlyRoleTargets := len(item.Targets) > 0
	for _, t := range item.Targets {
		if t.UnitId != nil {
			hasUnitTarget = true
			onlyRoleTargets = false
		}
		if t.UserId != nil {
			hasUserTarget = true
			onlyRoleTargets = false
		}
	}
	if onlyRoleTargets {
		return nil
	}
	if hasUnitTarget {
		return fmt.Errorf("you can only broadcast to specific personnel on the operation you command, not by unit")
	}
	if item.UnitId == 0 && len(item.Targets) == 0 {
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
// holding that role organisation-wide, and "unit heads only" carries no
// recipients on its own (it only works inside a unit target), so it used to
// report success while reaching nobody. System-generated alerts call
// BroadCastMessage directly and are not affected.
func ValidateUserComposedBroadcast(item model.Broadcast, user userModel.Users) error {
	if !userUsecase.CallerHasRole(user, userModel.ROLE_GIDEON) ||
		isBroadcastUnrestricted(user) ||
		userUsecase.CallerHasRole(user, userModel.ROLE_UNIT_HEAD) {
		return nil
	}
	for _, t := range item.Targets {
		if t.RoleName != nil && *t.RoleName != "" {
			return fmt.Errorf("you can only broadcast to people on the operation you command, not to a whole role")
		}
		if t.UnitHeadsOnly {
			return fmt.Errorf("you can only broadcast to people on the operation you command, not to unit heads")
		}
	}
	return nil
}

// validateUnitHeadBroadcastScope ensures a plain Unit Head, or a Team Lead,
// can only target units/teams they actually head/lead with a broadcast —
// the two are independent (a caller only needs one). Every target shape
// resolveRecipientUserIds understands must be checked here — UnitId=0 with no
// Targets is the legacy "broadcast to everyone" case, and Targets[].UserId /
// Targets[].RoleName are just as capable of reaching users outside the
// caller's scope as Targets[].UnitId is, so all of them need checking, not
// just the one that happened to be checked originally. There's no
// operation-scoped equivalent of UnitId targeting, so a Team Lead reaches
// their team via one Targets[].UserId entry per member, same mechanism a
// Unit Head uses for a single member outside a whole-unit broadcast.
func validateUnitHeadBroadcastScope(item model.Broadcast, user userModel.Users) error {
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
	if item.UnitId == 0 && len(item.Targets) == 0 {
		return fmt.Errorf("you can only broadcast to a unit you head or a team you lead")
	}
	checkUnit := func(unitId uint) error {
		headed, err := unitsUsecase.IsUnitHeadOf(user.ID, unitId)
		if err != nil {
			return err
		}
		if !headed {
			return fmt.Errorf("you can only broadcast to a unit you head")
		}
		return nil
	}
	if item.UnitId != 0 {
		if err := checkUnit(item.UnitId); err != nil {
			return err
		}
	}
	for _, t := range item.Targets {
		if t.UnitId != nil {
			if err := checkUnit(*t.UnitId); err != nil {
				return err
			}
		}
		if t.UserId != nil {
			inScope, err := unitsUsecase.IsUserMemberOfUnitsHeadedBy(user.ID, *t.UserId)
			if err != nil {
				return err
			}
			if !inScope {
				isLed, err := specialRolesUsecase.IsUserMemberOfGroupsLedBy(user.ID, *t.UserId)
				if err != nil {
					return err
				}
				if !isLed {
					return fmt.Errorf("you can only broadcast to members of a unit you head or a team you lead")
				}
			}
		}
		if t.RoleName != nil && *t.RoleName != "" {
			// Role-based targeting matches every holder of that role across
			// the whole system, regardless of unit/team — there's no scoped
			// version of "everyone with role X" for a plain Unit Head or
			// Team Lead to use.
			return fmt.Errorf("you cannot broadcast to a role — only to units/teams you lead or their members")
		}
	}
	return nil
}

// resolveRecipientUserIds figures out which users should be notified of a broadcast:
// everyone (legacy UnitId=0 with no targets), a legacy single unit, or any combination
// of explicit unit/user/unit-heads-only targets.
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

	if item.UnitId == 0 && len(item.Targets) == 0 {
		var ids []uint
		db.Model(&userModel.Users{}).Pluck("id", &ids)
		return ids
	}

	if item.UnitId != 0 {
		var ids []uint
		db.Model(&unitModel.UserUnits{}).Where("unit_id = ?", item.UnitId).Pluck("user_id", &ids)
		for _, id := range ids {
			userIdSet[id] = true
		}
	}

	for _, t := range item.Targets {
		if t.UserId != nil {
			userIdSet[*t.UserId] = true
		}
		if t.UnitId != nil {
			var ids []uint
			q := db.Model(&unitModel.UserUnits{}).Where("unit_id = ?", *t.UnitId)
			if t.UnitHeadsOnly {
				q = q.Where("user_id IN (?)", db.Model(&userModel.UserRoles{}).
					Select("user_id").
					Joins("JOIN roles ON roles.id = user_roles.role_id").
					Where("roles.name = ?", userModel.ROLE_UNIT_HEAD))
			}
			q.Pluck("user_id", &ids)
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
		UnitId:  in.UnitId,
	}
	for _, t := range in.Targets {
		out.Targets = append(out.Targets, model.BroadcastTarget{
			UnitId:        t.UnitId,
			UserId:        t.UserId,
			UnitHeadsOnly: t.UnitHeadsOnly,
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
	db := database.GetDB()

	// An alert sounded from the ground (a field officer's emergency or "notify
	// command", or a Gideon's own emergency) is not a normal broadcast: it has its
	// own recipients (the sender's team, its lead, the operation's Gideon and the
	// command roles) and skips the unit-head scope check, which no field person
	// can ever pass. See field_alert.go.
	if recipients, isAlert, err := fieldAlertRecipientIds(item, user); isAlert {
		if err != nil {
			return model.Broadcast{}, err
		}
		if len(recipients) == 0 {
			return model.Broadcast{}, fmt.Errorf("nobody could be notified: no active person is on your team or in the command roles")
		}
		return deliverBroadcast(alertWithRecipients(item, recipients), user, "sounded an alert: "+item.Title)
	}

	//check that the unit id parsed exists
	if item.UnitId != 0 {
		unit := unitModel.Units{ID: item.UnitId}
		err := db.Find(&unit)
		if err.Error != nil {
			return model.Broadcast{}, exception.HandleDBError(err.Error)
		}
		if err.RowsAffected == 0 {
			return model.Broadcast{}, fmt.Errorf("invalid unit found")
		}
	}

	if userUsecase.CallerHasRole(user, userModel.ROLE_GIDEON) && !userUsecase.CallerHasRole(user, userModel.ROLE_ADMIN) {
		if err := validateGideonBroadcastScope(item, user); err != nil {
			return model.Broadcast{}, err
		}
	} else if err := validateUnitHeadBroadcastScope(item, user); err != nil {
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
		default:
			return model.Broadcast{}, fmt.Errorf("only admin, gideon, unit head, a field-response role, or monitoring/evaluation (notify only) can send broadcasts")
		}
	}
	return deliverBroadcast(item, user, "admin created a broadcast message: "+item.Title)
}

// deliverBroadcast saves a broadcast that has passed its checks, with its target
// rows and every recipient's notification, as one transaction. auditText is what
// the activity log says about it.
func deliverBroadcast(item model.Broadcast, user userModel.Users, auditText string) (model.Broadcast, error) {
	db := database.GetDB()
	// audio upload used to spawn its goroutine here and let it write
	// item.Message/db.Save(&item) directly on this shared struct — the same
	// variable the code below keeps mutating (item.Targets = nil, another
	// db.Save, item.Targets = targets again) with no synchronization. Two
	// goroutines racing on the same struct's fields. Deferred to after
	// item.ID exists (below) and rewritten to only ever touch its own local
	// copy, mirroring the fix already applied to AttachMediaToIncident.
	var pendingAudio string
	if item.Type == "audio" {
		pendingAudio = item.Message
		item.Message = ""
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

	// An emergency is the one broadcast kind that should wake someone's phone,
	// not just wait in the bell — groundwork for B8 (real push notifications);
	// does nothing until a device is actually registered (needs the phone's
	// own build with the push module, and the Firebase project the server
	// doesn't need but Expo's build step does).
	if item.Type == "emergency" {
		notificationsUsecase.SendExpoPush(recipientIds, item.Title, item.Message, map[string]string{"type": "broadcast", "broadcast_id": fmt.Sprint(item.ID)})
	}

	if pendingAudio != "" {
		broadcastID := item.ID
		go func() {
			defer safego.Recover("usecase.BroadCastMessage")

			log.Println("=============== uploading to s3 audio in go routine ===========")
			data, contentType, err := misc.ParseBase64Image(pendingAudio)
			if err != nil {
				log.Println("Error parsing base64:", err)
				return
			}
			link, err := misc.UploadItemToS3(data, contentType, map[string]string{
				"path_prefix": "audios/",
				"extension":   ".mp3",
			})
			if err != nil {
				log.Println("Error uploading audio to S3:", err)
				return
			}
			log.Println("audio uploaded successfully:", link)

			var dbItem model.Broadcast
			if err := db.First(&dbItem, broadcastID).Error; err != nil {
				log.Println("Error loading broadcast before saving audio link:", err)
				return
			}
			dbItem.Message = link
			if err := db.Save(&dbItem).Error; err != nil {
				log.Println("Error saving broadcast audio link:", err)
			}
		}()
	}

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

// nameOnlySenders cuts each broadcast's sender down to id and name. The list is
// read by every recipient, and the sender's username, phone, email and rank are
// none of their business (the screens only ever show the name).
func nameOnlySenders(list []model.Broadcast) {
	for i := range list {
		list[i].Creator = list[i].Creator.NameOnly()
	}
}

func GetBroadcast(user userModel.Users) ([]model.Broadcast, error) {
	//first get all the broadcast
	db := database.GetDB()
	var BroadCasts []model.Broadcast
	var unit_ids []interface{}
	//get the unit ids
	log.Println("========== no of unit ids ===========", len(user.Units))
	for _, items := range user.Units {
		unit_ids = append(unit_ids, items.UnitID)
	}
	log.Println("------ unit ids for the user ----------", unit_ids)

	isUnitHead := false
	var roleNames []string
	for _, ur := range user.Roles {
		if ur.Role == nil {
			continue
		}
		roleNames = append(roleNames, string(ur.Role.Name))
		if ur.Role.Name == userModel.ROLE_UNIT_HEAD {
			isUnitHead = true
		}
	}

	targetQuery := db.Model(&model.BroadcastTarget{}).
		Select("broadcast_id").
		Where("user_id = ? OR unit_id IN ?", user.ID, unit_ids)
	if isUnitHead {
		targetQuery = targetQuery.Or("unit_heads_only = ? AND unit_id IN ?", true, unit_ids)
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

	// A broadcast with no explicit Targets rows falls back to the legacy
	// UnitId-based rule: UnitId=0 means everyone, UnitId=N means that unit.
	// A broadcast WITH explicit Targets must match one of those targets —
	// UnitId defaults to 0 whenever a broadcast is scoped purely by role/user
	// Targets, so treating "unit_id = 0" as "everyone" regardless of Targets
	// would leak every role-scoped broadcast to the entire system.
	noTargetsQuery := db.Model(&model.Broadcast{}).
		Select("broadcasts.id").
		Joins("LEFT JOIN broadcast_targets ON broadcast_targets.broadcast_id = broadcasts.id").
		Where("broadcast_targets.id IS NULL")

	err := db.Preload(clause.Associations).
		Where(db.Where("unit_id = 0 OR unit_id IN ?", unit_ids).Where("id IN (?)", noTargetsQuery)).
		Or("id IN (?)", targetQuery).
		Find(&BroadCasts).Error
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	// Reading broadcasts is not audited (it was noise in the log).
	nameOnlySenders(BroadCasts)
	return BroadCasts, nil
}
