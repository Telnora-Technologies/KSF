package usecase

// E6c: real tests for BroadCastMessage (tracker row 8 of the original 15) -
// the actual send/persist/notify orchestration every broadcast (including
// every emergency field alert) goes through. resolveRecipientUserIds and
// GetBroadcast's team-leads-only scoping already have their own tests
// (team_leads_only_test.go, in this same package) - this covers the piece
// they don't: who's authorized to call this function at all, and that a
// real broadcast, its target rows, and every real recipient's notification
// row actually get persisted together, not just that the recipient LIST is
// computed correctly.
//
// Against the real local MySQL, not an in-memory database: deliverBroadcast
// reads the users table (resolveRecipientUserIds -> onlyActiveUserIds) from
// a second connection while its own transaction is still open on the first
// - a real, permanent, unbreakable deadlock under SQLite's simplified
// locking model (the blocked read is nested inside the very transaction
// holding the lock, in the same call stack, so no busy-timeout or retry can
// ever resolve it - confirmed by trying exactly that first). Real MySQL,
// which this code actually runs on, has no such problem: a second
// connection reading an unlocked table while another holds an unrelated
// write is perfectly ordinary. Skipped, not failed, when no .env is present
// or the database is unreachable.

import (
	"fmt"
	"testing"
	"time"

	"github.com/joho/godotenv"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/Broadcast/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	specialRolesModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func setupRealDBForBroadcastMessage(t *testing.T) {
	t.Helper()
	if err := godotenv.Load("../../../.env"); err != nil {
		t.Skip("no .env: skipping real-database BroadCastMessage tests")
	}
	defer func() {
		if r := recover(); r != nil {
			t.Skipf("database not reachable: %v", r)
		}
	}()
	database.ConnectDB()
}

func makeBroadcastTestUser(t *testing.T, tag string) userModel.Users {
	t.Helper()
	db := database.GetDB()
	user := userModel.Users{
		Firstname: "ZZ", Lastname: "Broadcast",
		UserName: fmt.Sprintf("zz_bcast_%s_%d", tag, time.Now().UnixNano()),
		Password: "unused", Contact: "0000000000", Status: userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&user).Error)
	t.Cleanup(func() {
		time.Sleep(300 * time.Millisecond)
		db.Exec("DELETE FROM notifications WHERE user_id = ?", user.ID)
		db.Exec("DELETE FROM audits WHERE user_id = ? OR target_user_id = ?", user.ID, user.ID)
		db.Exec("DELETE FROM user_roles WHERE user_id = ?", user.ID)
		db.Exec("DELETE FROM special_role_assignments WHERE user_id = ?", user.ID)
		db.Unscoped().Delete(&user)
	})
	return user
}

func makeBroadcastTestOperation(t *testing.T, creatorID uint) operationsModel.Operations {
	t.Helper()
	db := database.GetDB()
	op := operationsModel.Operations{
		Name: fmt.Sprintf("zz_bcast_op_%d", time.Now().UnixNano()), Venue: "v", EventDate: "2026-01-01",
		Status: operationsModel.OperationStatusActive, CreatorId: creatorID,
	}
	require.NoError(t, db.Create(&op).Error)
	t.Cleanup(func() { db.Unscoped().Delete(&op) })
	return op
}

func getBroadcastRealRole(t *testing.T, name userModel.Role) userModel.Roles {
	t.Helper()
	var role userModel.Roles
	require.NoError(t, database.GetDB().Where("name = ?", name).First(&role).Error)
	return role
}

func actorWithRealRole(userID uint, roleName userModel.Role) userModel.Users {
	return userModel.Users{ID: userID, Roles: []userModel.UserRoles{{Role: &userModel.Roles{Name: roleName}}}}
}

func hasBroadcastNotification(t *testing.T, userID uint, refID uint) bool {
	t.Helper()
	var count int64
	require.NoError(t, database.GetDB().Model(&notificationsModel.Notification{}).
		Where("user_id = ? AND reference_type = ? AND reference_id = ?", userID, "broadcast", refID).Count(&count).Error)
	return count > 0
}

func TestBroadCastMessage_AdminBroadcastPersistsAndNotifiesRecipients(t *testing.T) {
	setupRealDBForBroadcastMessage(t)
	admin := makeBroadcastTestUser(t, "admin")
	bystander := makeBroadcastTestUser(t, "bystander")
	adminActor := actorWithRealRole(admin.ID, userModel.ROLE_ADMIN)

	saved, err := BroadCastMessage(model.Broadcast{Title: "zz test all hands", Type: "text", Message: "test"}, adminActor)
	require.NoError(t, err)
	t.Cleanup(func() {
		db := database.GetDB()
		db.Exec("DELETE FROM broadcast_targets WHERE broadcast_id = ?", saved.ID)
		db.Unscoped().Delete(&model.Broadcast{}, saved.ID)
	})

	require.NotZero(t, saved.ID)
	var reread model.Broadcast
	require.NoError(t, database.GetDB().First(&reread, saved.ID).Error)
	require.Equal(t, "zz test all hands", reread.Title, "the broadcast row must actually be persisted")
	require.True(t, hasBroadcastNotification(t, bystander.ID, saved.ID), "an org-wide admin broadcast must reach a real, unrelated user")
}

func TestBroadCastMessage_FieldAlertReachesOnlyTeamAndCommandNotABystander(t *testing.T) {
	setupRealDBForBroadcastMessage(t)
	admin := makeBroadcastTestUser(t, "admin2")
	sender := makeBroadcastTestUser(t, "field_sender")
	teammate := makeBroadcastTestUser(t, "field_teammate")
	qrf := makeBroadcastTestUser(t, "qrf_command")
	bystander := makeBroadcastTestUser(t, "unrelated_bystander")

	qrfRole := getBroadcastRealRole(t, userModel.ROLE_QUICK_RESPONSE)
	require.NoError(t, database.GetDB().Create(&userModel.UserRoles{UserId: qrf.ID, RoleID: &qrfRole.ID}).Error)

	op := makeBroadcastTestOperation(t, admin.ID)
	db := database.GetDB()
	require.NoError(t, db.Create(&specialRolesModel.SpecialRoleAssignment{
		Role: "access_control", UserID: sender.ID, OperationID: op.ID, AssignedByID: admin.ID,
	}).Error)
	require.NoError(t, db.Create(&specialRolesModel.SpecialRoleAssignment{
		Role: "access_control", UserID: teammate.ID, OperationID: op.ID, AssignedByID: admin.ID,
	}).Error)
	// Registered after the operation's own cleanup (makeBroadcastTestOperation
	// above), so LIFO runs this first - these roster rows must be gone before
	// the operation delete they reference is attempted.
	t.Cleanup(func() { db.Exec("DELETE FROM special_role_assignments WHERE operation_id = ?", op.ID) })

	senderActor := actorWithRealRole(sender.ID, userModel.ROLE_ACCESS_CONTROL)
	saved, err := BroadCastMessage(model.Broadcast{Title: "zz test SOS", Type: "emergency", Message: "help"}, senderActor)
	require.NoError(t, err)
	t.Cleanup(func() {
		db.Exec("DELETE FROM broadcast_targets WHERE broadcast_id = ?", saved.ID)
		db.Unscoped().Delete(&model.Broadcast{}, saved.ID)
	})

	require.True(t, hasBroadcastNotification(t, teammate.ID, saved.ID), "a Force Alert must reach the sender's own teammate")
	require.True(t, hasBroadcastNotification(t, qrf.ID, saved.ID), "a Force Alert must reach the command tier (QRF)")
	require.False(t, hasBroadcastNotification(t, bystander.ID, saved.ID), "a Force Alert must never reach an unrelated bystander")
	require.False(t, hasBroadcastNotification(t, sender.ID, saved.ID), "the sender must never notify themselves")
}

// "Refused when nobody to notify" is deliberately NOT tested here against
// the real shared local database: the field-alert command tier always
// includes at least one real, currently active Admin account (this app
// cannot function without one), so "zero recipients" can never actually be
// reproduced against real, shared data without disturbing real accounts -
// the same class of problem UpdateUserRole's own "last Admin" scenario hit
// (see update_user_role_test.go). The rule itself (refuse cleanly when the
// resolved recipient list is empty) is a simple, direct length check right
// in BroadCastMessage's own body, not complex enough to need a dedicated
// isolated-database test to trust.

// A plain user with no role and no targets is refused by
// validateTeamBroadcastScope's own "you can only broadcast to a team you
// lead" check before CanCreateBroadcast's generic fallback is ever reached -
// confirmed by reading the real control flow, not assumed. Either way, the
// real point holds: an unauthorized sender is refused, and nothing is saved.
func TestBroadCastMessage_RefusedForAnUnauthorizedSender(t *testing.T) {
	setupRealDBForBroadcastMessage(t)
	plainUser := makeBroadcastTestUser(t, "plain")

	_, err := BroadCastMessage(model.Broadcast{Title: "zz test unauthorized", Type: "text", Message: "test"}, plainUser)

	require.Error(t, err)
	require.Contains(t, err.Error(), "you can only broadcast to a team you lead")

	var count int64
	require.NoError(t, database.GetDB().Model(&model.Broadcast{}).Where("title = ?", "zz test unauthorized").Count(&count).Error)
	require.Zero(t, count, "a refused broadcast must never be saved")
}
