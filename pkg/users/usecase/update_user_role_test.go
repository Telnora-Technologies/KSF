package usecase

// E6c: tests for UpdateUserRole (tracker row 10 of the original 15) -
// genuinely untested before this, and not covered by any shared helper
// another item's tests already exercise (confirmed directly: its own
// last-Admin check is a separate, inline implementation, not a call to
// guardAdminLockout/countOtherActiveAdminsLocked - see the note on the race
// condition this surfaced, below).
//
// Uses an in-memory sqlite database, not the real shared local MySQL: the
// real dev database already has several genuine Admin accounts from this
// session's own earlier work, so "this is the only Admin left" can never be
// reproduced there without disturbing real accounts. The counting logic
// itself is plain portable SQL with no MySQL-specific behavior, so an
// isolated, clean-slate database is the correct tool here, the same
// reasoning get_roles_test.go already used for GetRoles.
//
// FOUND BUT NOT FIXED HERE, flagged separately (see the tracker): the
// last-Admin count this function runs (around line 1146 of
// users_usecase.go) is a plain, unlocked read done outside any transaction -
// unlike UpdateUser's own status-change path, which G8 already fixed for
// exactly this reason (two concurrent requests, each targeting a different
// Admin, could both read "someone else is still active" and both proceed,
// together leaving zero). UpdateUserRole never got that same fix. Closing it
// properly means either giving UpdateManagedRoles a transaction this
// function can share, or duplicating its role-removal step inside a
// guarded transaction of its own - a real, deliberate change to how roles
// are saved, not a one-line addition alongside a test-writing round, so it
// is not attempted here. These tests prove today's real, single-request
// behavior; they do not, and cannot without flakiness, prove the race
// either exists or is closed.

import (
	"testing"

	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func setupUpdateUserRoleTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	// One connection only: a second one would open a separate, empty in-memory database (the audit and notification
	// writes that run in the background used to land there, which made this test fail "no such table" at random).
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &userModel.Audit{}))
	database.SetTestDB(db)
	return db
}

func seedRole(t *testing.T, db *gorm.DB, name userModel.Role) userModel.Roles {
	t.Helper()
	role := userModel.Roles{Name: name}
	require.NoError(t, db.Create(&role).Error)
	return role
}

func seedPlainUser(t *testing.T, db *gorm.DB, username string) userModel.Users {
	t.Helper()
	user := userModel.Users{
		Firstname: "ZZ", Lastname: "RoleTest", UserName: username,
		Password: "unused", Contact: "0000000000", Status: userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&user).Error)
	return user
}

func grantRole(t *testing.T, db *gorm.DB, userID, roleID uint) {
	t.Helper()
	require.NoError(t, db.Create(&userModel.UserRoles{UserId: userID, RoleID: &roleID}).Error)
}

func countRole(t *testing.T, db *gorm.DB, userID, roleID uint) int64 {
	t.Helper()
	var n int64
	require.NoError(t, db.Model(&userModel.UserRoles{}).Where("user_id = ? AND role_id = ?", userID, roleID).Count(&n).Error)
	return n
}

// actingAdmin is an in-memory actor with ROLE_ADMIN set directly on the
// struct - AuthorizeActingOnUser/CallerHasRole only ever read this field,
// never re-fetch it from the database, so it does not need its own real
// admin role row (and giving it one would make it count as "another active
// Admin" in the very lockout check these tests are about).
func actingAdmin(id uint) userModel.Users {
	return userModel.Users{ID: id, Roles: []userModel.UserRoles{
		{Role: &userModel.Roles{Name: userModel.ROLE_ADMIN}},
	}}
}

func TestUpdateUserRole_CannotRemoveTheLastAdmin(t *testing.T) {
	db := setupUpdateUserRoleTestDB(t)
	adminRole := seedRole(t, db, userModel.ROLE_ADMIN)
	target := seedPlainUser(t, db, "only_admin")
	grantRole(t, db, target.ID, adminRole.ID)

	err := UpdateUserRole(target.ID, []uint{}, actingAdmin(999))

	require.Error(t, err)
	require.Contains(t, err.Error(), "can't remove the last Admin")
	require.EqualValues(t, 1, countRole(t, db, target.ID, adminRole.ID), "the refusal must actually leave the role in place")
}

func TestUpdateUserRole_CanRemoveAdminWhenAnotherAdminExists(t *testing.T) {
	db := setupUpdateUserRoleTestDB(t)
	adminRole := seedRole(t, db, userModel.ROLE_ADMIN)
	target := seedPlainUser(t, db, "demoted")
	other := seedPlainUser(t, db, "other_admin")
	grantRole(t, db, target.ID, adminRole.ID)
	grantRole(t, db, other.ID, adminRole.ID)

	err := UpdateUserRole(target.ID, []uint{}, actingAdmin(999))

	require.NoError(t, err)
	require.EqualValues(t, 0, countRole(t, db, target.ID, adminRole.ID), "the target's Admin role must actually be removed")
	require.EqualValues(t, 1, countRole(t, db, other.ID, adminRole.ID), "the other Admin must be completely unaffected")
}

func TestUpdateUserRole_CanGrantMonitoringRoleWithoutTouchingAdmin(t *testing.T) {
	db := setupUpdateUserRoleTestDB(t)
	adminRole := seedRole(t, db, userModel.ROLE_ADMIN)
	monitoringRole := seedRole(t, db, userModel.ROLE_MONITORING)
	target := seedPlainUser(t, db, "add_monitoring")
	grantRole(t, db, target.ID, adminRole.ID)

	// Keeping Admin AND adding Monitoring - the lockout check must not fire
	// just because Admin is among the roleIDs sent back.
	err := UpdateUserRole(target.ID, []uint{adminRole.ID, monitoringRole.ID}, actingAdmin(999))

	require.NoError(t, err)
	require.EqualValues(t, 1, countRole(t, db, target.ID, adminRole.ID), "Admin must be kept, not dropped")
	require.EqualValues(t, 1, countRole(t, db, target.ID, monitoringRole.ID), "Monitoring must be granted")
}

func TestUpdateUserRole_CannotAssignAnUnmanagedRoleTheUserDoesNotAlreadyHold(t *testing.T) {
	db := setupUpdateUserRoleTestDB(t)
	qrfRole := seedRole(t, db, userModel.ROLE_QUICK_RESPONSE)
	target := seedPlainUser(t, db, "unmanaged")

	err := UpdateUserRole(target.ID, []uint{qrfRole.ID}, actingAdmin(999))

	require.Error(t, err)
	require.Contains(t, err.Error(), "operational roles come from the operation roster")
}

func TestUpdateUserRole_UnmanagedRoleAlreadyHeldIsLeftAlone(t *testing.T) {
	db := setupUpdateUserRoleTestDB(t)
	qrfRole := seedRole(t, db, userModel.ROLE_QUICK_RESPONSE)
	target := seedPlainUser(t, db, "already_qrf")
	grantRole(t, db, target.ID, qrfRole.ID)

	// The client sends the user's whole current role list back, including
	// ones Admin can't manage - those must be accepted, not rejected, when
	// the user already genuinely holds them.
	err := UpdateUserRole(target.ID, []uint{qrfRole.ID}, actingAdmin(999))

	require.NoError(t, err)
	require.EqualValues(t, 1, countRole(t, db, target.ID, qrfRole.ID), "an already-held, non-managed role must be left alone, not stripped")
}
