package usecase

// E6c: real-database tests for syncGideonRoleGrant/syncGideonRoleRevoke (the
// sole source of Gideon authority - tracker row 2 of the original 15) and
// CompleteExpiredOperations (the unattended sweep that calls revoke - row 1),
// picked together since they share the same real-DB fixtures and one calls
// the other. Neither had any test before this. Permanent, not throwaway -
// stays in the tree like operations_realdb_test.go and its siblings.
// Skipped, not failed, when no .env is present or the database is
// unreachable, matching every other real-database test in this project.

import (
	"fmt"
	"testing"
	"time"

	"github.com/joho/godotenv"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func setupRealDBForGideonSync(t *testing.T) {
	t.Helper()
	if err := godotenv.Load("../../../.env"); err != nil {
		t.Skip("no .env: skipping real-database Gideon-role-sync tests")
	}
	defer func() {
		if r := recover(); r != nil {
			t.Skipf("database not reachable: %v", r)
		}
	}()
	database.ConnectDB()
}

func makeGideonSyncTestUser(t *testing.T, tag string) userModel.Users {
	t.Helper()
	db := database.GetDB()
	user := userModel.Users{
		Firstname: "ZZ", Lastname: "GideonSync",
		UserName: fmt.Sprintf("zz_gideon_sync_%s_%d", tag, time.Now().UnixNano()),
		Password: "unused", Contact: "0000000000",
		Status: userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&user).Error)
	t.Cleanup(func() {
		// CompleteExpiredOperations writes a real audit row for the
		// operation's creator, on a goroutine (see pkg/users/repository) - a
		// short wait lets it land before this deletes the user, otherwise the
		// audit row's not-null FK blocks the delete and leaves the user
		// behind (seen happen without this wait).
		time.Sleep(300 * time.Millisecond)
		db.Exec("DELETE FROM audits WHERE user_id = ?", user.ID)
		db.Exec("DELETE FROM user_roles WHERE user_id = ?", user.ID)
		db.Unscoped().Delete(&user)
	})
	return user
}

func hasGideonRole(t *testing.T, userID uint) bool {
	t.Helper()
	var count int64
	require.NoError(t, database.GetDB().Table("user_roles").
		Joins("JOIN roles ON roles.id = user_roles.role_id").
		Where("user_roles.user_id = ? AND roles.name = ?", userID, userModel.ROLE_GIDEON).
		Count(&count).Error)
	return count > 0
}

func makeOperationForGideonSync(t *testing.T, tag string, creatorID uint, status, eventDate string, gideonID uint) model.Operations {
	t.Helper()
	db := database.GetDB()
	op := model.Operations{
		Name: fmt.Sprintf("zz_gideon_sync_op_%s_%d", tag, time.Now().UnixNano()),
		Venue: "Test Venue", EventDate: eventDate, Status: status,
		CreatorId: creatorID, GideonId: gideonID,
	}
	require.NoError(t, db.Create(&op).Error)
	t.Cleanup(func() { db.Unscoped().Delete(&op) })
	return op
}

func TestSyncGideonRoleGrant_GivesTheRoleOnlyOnce(t *testing.T) {
	setupRealDBForGideonSync(t)
	user := makeGideonSyncTestUser(t, "grant")

	require.False(t, hasGideonRole(t, user.ID), "must not start with the role")
	syncGideonRoleGrant(user.ID)
	require.True(t, hasGideonRole(t, user.ID), "grant must give the role")

	// Calling it again with the role already held must not create a duplicate row.
	syncGideonRoleGrant(user.ID)
	var count int64
	require.NoError(t, database.GetDB().Table("user_roles").
		Joins("JOIN roles ON roles.id = user_roles.role_id").
		Where("user_roles.user_id = ? AND roles.name = ?", user.ID, userModel.ROLE_GIDEON).
		Count(&count).Error)
	require.EqualValues(t, 1, count, "granting twice must not double-grant")
}

func TestSyncGideonRoleRevoke_KeepsRoleWhileStillCommandingAnotherActiveOperation(t *testing.T) {
	setupRealDBForGideonSync(t)
	user := makeGideonSyncTestUser(t, "keep")
	syncGideonRoleGrant(user.ID)
	require.True(t, hasGideonRole(t, user.ID))

	// Still commands a second, separate active operation.
	makeOperationForGideonSync(t, "still_active", user.ID, model.OperationStatusActive, "2099-01-01", user.ID)

	syncGideonRoleRevoke(user.ID)

	require.True(t, hasGideonRole(t, user.ID), "must not lose Gideon authority while still commanding a different active operation")
}

func TestSyncGideonRoleRevoke_RemovesRoleOnceNoActiveOperationRemains(t *testing.T) {
	setupRealDBForGideonSync(t)
	user := makeGideonSyncTestUser(t, "revoke")
	syncGideonRoleGrant(user.ID)
	require.True(t, hasGideonRole(t, user.ID))

	// The only operation they commanded has already ended.
	makeOperationForGideonSync(t, "ended", user.ID, model.OperationStatusCompleted, "2020-01-01", user.ID)

	syncGideonRoleRevoke(user.ID)

	require.False(t, hasGideonRole(t, user.ID), "must lose Gideon authority once no active operation remains")
}

func TestCompleteExpiredOperations_EndsExpiredOperationsAndRevokesGideon(t *testing.T) {
	setupRealDBForGideonSync(t)
	db := database.GetDB()
	commander := makeGideonSyncTestUser(t, "sweep")
	syncGideonRoleGrant(commander.ID)
	require.True(t, hasGideonRole(t, commander.ID))

	expired := makeOperationForGideonSync(t, "expired", commander.ID, model.OperationStatusActive, "2020-01-01", commander.ID)
	stillGoing := makeOperationForGideonSync(t, "not_expired", commander.ID, model.OperationStatusActive, "2099-01-01", 0)

	completed, err := CompleteExpiredOperations()
	require.NoError(t, err)

	var gotIDs []uint
	for _, op := range completed {
		gotIDs = append(gotIDs, op.ID)
	}
	require.Contains(t, gotIDs, expired.ID, "the expired operation must be reported as completed")
	require.NotContains(t, gotIDs, stillGoing.ID, "an operation whose event date hasn't passed must be left alone")

	var reread model.Operations
	require.NoError(t, db.First(&reread, expired.ID).Error)
	require.Equal(t, model.OperationStatusCompleted, reread.Status)

	var stillGoingReread model.Operations
	require.NoError(t, db.First(&stillGoingReread, stillGoing.ID).Error)
	require.Equal(t, model.OperationStatusActive, stillGoingReread.Status, "an unexpired operation's status must not change")

	require.False(t, hasGideonRole(t, commander.ID), "the commander's only active operation just ended, so Gideon authority must be revoked")
}

func TestCompleteExpiredOperations_ArchivedOperationIsNeverTouched(t *testing.T) {
	setupRealDBForGideonSync(t)
	db := database.GetDB()
	commander := makeGideonSyncTestUser(t, "archived")
	archived := makeOperationForGideonSync(t, "archived", commander.ID, model.OperationStatusArchived, "2020-01-01", commander.ID)

	_, err := CompleteExpiredOperations()
	require.NoError(t, err)

	var reread model.Operations
	require.NoError(t, db.First(&reread, archived.ID).Error)
	require.Equal(t, model.OperationStatusArchived, reread.Status, "an already-archived operation must never be silently overwritten to completed")
}
