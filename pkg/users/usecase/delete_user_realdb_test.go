package usecase

// E6c: real-database (+ real Redis, for session invalidation) tests for
// DeleteUser end to end — the pure guard logic (guardAccountDeletion) is
// already thoroughly unit-tested in users_account_deletion_test.go; this
// covers the real function itself: does it actually soft-delete (not hard-
// delete), audit correctly, and enforce authorization. Permanent, not
// throwaway.

import (
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func TestDeleteUser_OrdinaryUser_SoftDeletesAndAudits(t *testing.T) {
	setupRealDBAndRedisForLogin(t)
	db := database.GetDB()

	admin := userModel.Users{
		Firstname: "ZZ", Lastname: "DeleteAdmin",
		UserName: fmt.Sprintf("zz_del_admin_%d", time.Now().UnixNano()),
		Password: "x", Contact: "0000000000", Status: userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&admin).Error)
	admin.Roles = []userModel.UserRoles{{Role: &userModel.Roles{Name: userModel.ROLE_ADMIN}}}

	target := userModel.Users{
		Firstname: "ZZ", Lastname: "DeleteTarget",
		UserName: fmt.Sprintf("zz_del_target_%d", time.Now().UnixNano()),
		Password: "x", Contact: "0000000000", Status: userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&target).Error)
	t.Cleanup(func() {
		time.Sleep(300 * time.Millisecond)
		db.Exec("DELETE FROM audits WHERE user_id IN (?, ?)", admin.ID, target.ID)
		db.Exec("DELETE FROM deleted_account_reservations WHERE user_name = ?", target.UserName)
		db.Unscoped().Delete(&userModel.Users{}, target.ID)
		db.Unscoped().Delete(&admin)
	})

	require.NoError(t, DeleteUser(target.ID, admin))

	// Soft-deleted: gone from an ordinary query, but the row itself (and its
	// history) still fully exists.
	var notFound userModel.Users
	err := db.First(&notFound, target.ID).Error
	if err == nil {
		t.Error("a deleted user should not be found by an ordinary query anymore")
	}
	var stillThere userModel.Users
	require.NoError(t, db.Unscoped().First(&stillThere, target.ID).Error)
	if stillThere.DeletedAt.Time.IsZero() {
		t.Error("expected DeletedAt to be set (soft delete), it's zero")
	}

	// UpdateAuditLogAbout stores the ACTOR as user_id and the affected person
	// as target_user_id - not the other way around.
	deadline := time.Now().Add(2 * time.Second)
	var auditCount int64
	for {
		require.NoError(t, db.Table("audits").Where("user_id = ? AND target_user_id = ? AND action = ?", admin.ID, target.ID, "delete_user").Count(&auditCount).Error)
		if auditCount > 0 || time.Now().After(deadline) {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if auditCount == 0 {
		t.Error("expected a real 'delete_user' audit row (actor=admin, target=deleted account), found none")
	}
}

func TestDeleteUser_SelfDelete_AlwaysRefused(t *testing.T) {
	setupRealDBAndRedisForLogin(t)
	db := database.GetDB()

	admin := userModel.Users{
		Firstname: "ZZ", Lastname: "DeleteSelf",
		UserName: fmt.Sprintf("zz_del_self_%d", time.Now().UnixNano()),
		Password: "x", Contact: "0000000000", Status: userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&admin).Error)
	admin.Roles = []userModel.UserRoles{{Role: &userModel.Roles{Name: userModel.ROLE_ADMIN}}}
	t.Cleanup(func() {
		db.Unscoped().Delete(&admin)
	})

	err := DeleteUser(admin.ID, admin)
	if !errors.Is(err, ErrForbidden) {
		t.Errorf("self-delete should be refused with ErrForbidden, got: %v", err)
	}

	// Must genuinely still exist, untouched.
	var stillActive userModel.Users
	require.NoError(t, db.First(&stillActive, admin.ID).Error)
}

func TestDeleteUser_NonAdminCannotDeleteSomeoneElse(t *testing.T) {
	setupRealDBAndRedisForLogin(t)
	db := database.GetDB()

	plainUser := userModel.Users{
		Firstname: "ZZ", Lastname: "DeletePlain",
		UserName: fmt.Sprintf("zz_del_plain_%d", time.Now().UnixNano()),
		Password: "x", Contact: "0000000000", Status: userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&plainUser).Error)
	// No Roles set - an ordinary, non-admin account.

	other := userModel.Users{
		Firstname: "ZZ", Lastname: "DeleteOther",
		UserName: fmt.Sprintf("zz_del_other_%d", time.Now().UnixNano()),
		Password: "x", Contact: "0000000000", Status: userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&other).Error)
	t.Cleanup(func() {
		db.Unscoped().Delete(&plainUser)
		db.Unscoped().Delete(&other)
	})

	err := DeleteUser(other.ID, plainUser)
	if !errors.Is(err, ErrForbidden) {
		t.Errorf("a non-admin deleting someone else should be refused with ErrForbidden, got: %v", err)
	}

	var stillActive userModel.Users
	require.NoError(t, db.First(&stillActive, other.ID).Error)
}
