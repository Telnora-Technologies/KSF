package usecase

// E6c: real tests for AttachOperationToUser and UpdateOperation (tracker row
// 3 of the original 15) - assigning/reassigning who commands an operation,
// and editing an operation in a way that can end it as a side effect.
// Genuinely untested before this. Reuses the same real-local-MySQL setup
// already established in this package's own gideon_role_sync_realdb_test.go
// (setupRealDBForGideonSync, makeGideonSyncTestUser,
// makeOperationForGideonSync, hasGideonRole).

import (
	"testing"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/operations/model"
	"github.com/stretchr/testify/require"
)

func TestAttachOperationToUser_AssignsGideonAndGrantsTheRole(t *testing.T) {
	setupRealDBForGideonSync(t)
	admin := makeGideonSyncTestUser(t, "attach_admin")
	target := makeGideonSyncTestUser(t, "attach_target")
	op := makeOperationForGideonSync(t, "attach", admin.ID, model.OperationStatusActive, "2099-01-01", 0)

	saved, err := AttachOperationToUser(target.ID, op.ID, admin)

	require.NoError(t, err)
	require.Equal(t, target.ID, saved.GideonId)
	require.True(t, hasGideonRole(t, target.ID), "the newly assigned commander must be granted the gideon role")
}

func TestAttachOperationToUser_RefusedWhenTheOperationIsNotActive(t *testing.T) {
	setupRealDBForGideonSync(t)
	admin := makeGideonSyncTestUser(t, "attach_admin2")
	target := makeGideonSyncTestUser(t, "attach_target2")
	op := makeOperationForGideonSync(t, "attach_ended", admin.ID, model.OperationStatusCompleted, "2020-01-01", 0)

	_, err := AttachOperationToUser(target.ID, op.ID, admin)

	require.Error(t, err)
	require.Contains(t, err.Error(), "has ended")
	require.False(t, hasGideonRole(t, target.ID), "a refused assignment must never grant the role anyway")
}

func TestAttachOperationToUser_RefusedWhenPersonAlreadyCommandsADifferentActiveOperation(t *testing.T) {
	setupRealDBForGideonSync(t)
	admin := makeGideonSyncTestUser(t, "attach_admin3")
	target := makeGideonSyncTestUser(t, "attach_target3")
	alreadyCommanded := makeOperationForGideonSync(t, "attach_already", admin.ID, model.OperationStatusActive, "2099-01-01", target.ID)
	newOp := makeOperationForGideonSync(t, "attach_new", admin.ID, model.OperationStatusActive, "2099-01-01", 0)

	_, err := AttachOperationToUser(target.ID, newOp.ID, admin)

	require.Error(t, err)
	require.Contains(t, err.Error(), "one operation at a time")

	var reread model.Operations
	require.NoError(t, database.GetDB().First(&reread, alreadyCommanded.ID).Error)
	require.Equal(t, target.ID, reread.GideonId, "the person's real existing command must be completely unaffected by the refused attempt")
}

func TestAttachOperationToUser_ReassigningRevokesThePreviousCommandersRole(t *testing.T) {
	setupRealDBForGideonSync(t)
	admin := makeGideonSyncTestUser(t, "attach_admin4")
	previous := makeGideonSyncTestUser(t, "attach_previous")
	next := makeGideonSyncTestUser(t, "attach_next")
	syncGideonRoleGrant(previous.ID)
	op := makeOperationForGideonSync(t, "attach_reassign", admin.ID, model.OperationStatusActive, "2099-01-01", previous.ID)

	saved, err := AttachOperationToUser(next.ID, op.ID, admin)

	require.NoError(t, err)
	require.Equal(t, next.ID, saved.GideonId)
	require.True(t, hasGideonRole(t, next.ID), "the new commander must be granted the role")
	require.False(t, hasGideonRole(t, previous.ID), "the previous commander, who now commands nothing, must lose the role")
}

func TestAttachOperationToUser_RefusedForASuspendedTarget(t *testing.T) {
	setupRealDBForGideonSync(t)
	admin := makeGideonSyncTestUser(t, "attach_admin5")
	suspended := makeGideonSyncTestUser(t, "attach_suspended")
	require.NoError(t, database.GetDB().Model(&suspended).Update("status", "suspended").Error)
	op := makeOperationForGideonSync(t, "attach_suspend_target", admin.ID, model.OperationStatusActive, "2099-01-01", 0)

	_, err := AttachOperationToUser(suspended.ID, op.ID, admin)

	require.Error(t, err)
	require.False(t, hasGideonRole(t, suspended.ID))
}

func TestUpdateOperation_ChangingStatusAwayFromActiveRevokesTheCommandersRole(t *testing.T) {
	setupRealDBForGideonSync(t)
	admin := makeGideonSyncTestUser(t, "update_admin")
	commander := makeGideonSyncTestUser(t, "update_commander")
	syncGideonRoleGrant(commander.ID)
	op := makeOperationForGideonSync(t, "update_cancel", admin.ID, model.OperationStatusActive, "2099-01-01", commander.ID)

	updates := model.Operations{
		Name: op.Name, Venue: op.Venue, EventDate: op.EventDate, Status: model.OperationStatusCancelled,
	}
	saved, err := UpdateOperation(op.ID, updates, admin)

	require.NoError(t, err)
	require.Equal(t, model.OperationStatusCancelled, saved.Status)
	require.False(t, hasGideonRole(t, commander.ID), "cancelling the operation must revoke the commander's role, the same as archiving or completing it")
}

func TestUpdateOperation_OmittedStatusLeavesTheRealStatusUnchanged(t *testing.T) {
	setupRealDBForGideonSync(t)
	admin := makeGideonSyncTestUser(t, "update_admin2")
	op := makeOperationForGideonSync(t, "update_omit", admin.ID, model.OperationStatusArchived, "2020-01-01", 0)

	updates := model.Operations{Name: "renamed", Venue: op.Venue, EventDate: op.EventDate} // Status left blank
	saved, err := UpdateOperation(op.ID, updates, admin)

	require.NoError(t, err)
	require.Equal(t, model.OperationStatusArchived, saved.Status, "omitting status on an edit must never silently un-archive the operation")
	require.Equal(t, "renamed", saved.Name)
}

func TestUpdateOperation_InvalidZoneIdIsRefused(t *testing.T) {
	setupRealDBForGideonSync(t)
	admin := makeGideonSyncTestUser(t, "update_admin3")
	op := makeOperationForGideonSync(t, "update_badzone", admin.ID, model.OperationStatusActive, "2099-01-01", 0)
	bogusZoneId := uint(999999999)

	_, err := UpdateOperation(op.ID, model.Operations{
		Name: op.Name, Venue: op.Venue, EventDate: op.EventDate, OperationalZoneId: &bogusZoneId,
	}, admin)

	require.Error(t, err)
	require.Contains(t, err.Error(), "invalid operational zone id")
}
