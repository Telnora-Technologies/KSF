package model_test

// E6c: GetRoles/addRosterRoles is the one function every authenticated
// request and several permission checks across the app build on (permanent
// account roles plus roster-granted roles while an operation is active),
// with no dedicated test of its own before this - only exercised indirectly,
// for one narrow case, by pkg/chat/usecase's can_create_group_test.go. Uses
// an in-memory sqlite database (the same pattern that test already
// established), not the real MySQL/Redis - GetRoles/addRosterRoles do their
// own real queries against it, nothing stubbed.
//
// An external _test package (not plain `package model`) on purpose:
// pkg/special_roles/model already imports pkg/users/model (see
// addRosterRoles's own comment about raw table names for this exact
// reason), so importing it back from inside package model itself would be a
// real import cycle.

import (
	"testing"

	"github.com/ksf-service/config/database"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	specialRolesModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func setupRolesTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{},
		&operationsModel.Operations{},
		&specialRolesModel.SpecialRoleAssignment{},
	))
	database.SetTestDB(db)
	return db
}

func roleNames(u userModel.Users) []string {
	names := make([]string, 0, len(u.Roles))
	for _, r := range u.Roles {
		if r.Role != nil {
			names = append(names, string(r.Role.Name))
		}
	}
	return names
}

func TestGetRoles_ZeroRolesIsNotAnError(t *testing.T) {
	db := setupRolesTestDB(t)
	user := userModel.Users{Firstname: "Z", Lastname: "U", UserName: "zz_none", Contact: "1"}
	require.NoError(t, db.Create(&user).Error)

	require.NoError(t, user.GetRoles())
	require.Empty(t, roleNames(user))
}

func TestGetRoles_PermanentRoleOnly(t *testing.T) {
	db := setupRolesTestDB(t)
	user := userModel.Users{Firstname: "Z", Lastname: "U", UserName: "zz_perm", Contact: "1"}
	require.NoError(t, db.Create(&user).Error)
	role := userModel.Roles{Name: userModel.ROLE_ADMIN}
	require.NoError(t, db.Create(&role).Error)
	require.NoError(t, db.Create(&userModel.UserRoles{UserId: user.ID, RoleID: &role.ID}).Error)

	require.NoError(t, user.GetRoles())
	require.Equal(t, []string{string(userModel.ROLE_ADMIN)}, roleNames(user))
}

func TestGetRoles_RosterRoleCountsOnlyWhileOperationIsActive(t *testing.T) {
	db := setupRolesTestDB(t)
	user := userModel.Users{Firstname: "Z", Lastname: "U", UserName: "zz_roster", Contact: "1"}
	require.NoError(t, db.Create(&user).Error)
	require.NoError(t, db.Create(&userModel.Roles{Name: userModel.ROLE_SURVEILLANCE}).Error)
	op := operationsModel.Operations{Name: "Op", Venue: "v", EventDate: "2026-01-01", Status: operationsModel.OperationStatusActive, CreatorId: user.ID}
	require.NoError(t, db.Create(&op).Error)
	require.NoError(t, db.Create(&specialRolesModel.SpecialRoleAssignment{
		Role: specialRolesModel.SpecialRole(userModel.ROLE_SURVEILLANCE), UserID: user.ID, OperationID: op.ID, AssignedByID: user.ID,
	}).Error)

	require.NoError(t, user.GetRoles())
	require.Equal(t, []string{string(userModel.ROLE_SURVEILLANCE)}, roleNames(user), "an active-operation roster role must be granted")

	// The operation ends - the same role must stop counting, with no other
	// change (it is never written to user_roles, so nothing to clean up).
	require.NoError(t, db.Model(&op).Update("status", operationsModel.OperationStatusCompleted).Error)
	user.Roles = nil
	require.NoError(t, user.GetRoles())
	require.Empty(t, roleNames(user), "a roster role from an ended operation must not still count")
}

func TestGetRoles_SameRoleHeldPermanentlyAndByRosterIsNotDoubleCounted(t *testing.T) {
	db := setupRolesTestDB(t)
	user := userModel.Users{Firstname: "Z", Lastname: "U", UserName: "zz_both", Contact: "1"}
	require.NoError(t, db.Create(&user).Error)
	role := userModel.Roles{Name: userModel.ROLE_SURVEILLANCE}
	require.NoError(t, db.Create(&role).Error)
	require.NoError(t, db.Create(&userModel.UserRoles{UserId: user.ID, RoleID: &role.ID}).Error)
	op := operationsModel.Operations{Name: "Op", Venue: "v", EventDate: "2026-01-01", Status: operationsModel.OperationStatusActive, CreatorId: user.ID}
	require.NoError(t, db.Create(&op).Error)
	require.NoError(t, db.Create(&specialRolesModel.SpecialRoleAssignment{
		Role: specialRolesModel.SpecialRole(userModel.ROLE_SURVEILLANCE), UserID: user.ID, OperationID: op.ID, AssignedByID: user.ID,
	}).Error)

	require.NoError(t, user.GetRoles())
	require.Equal(t, []string{string(userModel.ROLE_SURVEILLANCE)}, roleNames(user), "holding the same role both ways must still show up exactly once")
}

// Gideon is deliberately excluded from RosterGrantedRoles (granted another
// way) - a roster row naming it must never be treated as a real role grant.
func TestGetRoles_RosterRoleOutsideTheAllowlistIsIgnored(t *testing.T) {
	db := setupRolesTestDB(t)
	user := userModel.Users{Firstname: "Z", Lastname: "U", UserName: "zz_notallowed", Contact: "1"}
	require.NoError(t, db.Create(&user).Error)
	op := operationsModel.Operations{Name: "Op", Venue: "v", EventDate: "2026-01-01", Status: operationsModel.OperationStatusActive, CreatorId: user.ID}
	require.NoError(t, db.Create(&op).Error)
	require.NoError(t, db.Create(&specialRolesModel.SpecialRoleAssignment{
		Role: specialRolesModel.SpecialRole(userModel.ROLE_GIDEON), UserID: user.ID, OperationID: op.ID, AssignedByID: user.ID,
	}).Error)

	require.NoError(t, user.GetRoles())
	require.Empty(t, roleNames(user), "a roster row for a non-roster-grantable role must never count as holding it")
}
