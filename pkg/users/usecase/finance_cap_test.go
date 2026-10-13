package usecase

// Only TWO people may hold the Finance role (the Faithful Steward). Every way the Admin can give a role is
// covered: the single role editor (UpdateUserRole, also used by the Assistant), creating an account with
// roles (RegisterUser, used by Add User and by the bulk import).

import (
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func TestFinanceCap_RoleEditorRefusesAThirdHolder(t *testing.T) {
	db := setupUpdateUserRoleTestDB(t)
	fin := seedRole(t, db, userModel.ROLE_FINANCE)
	a, b, c := seedPlainUser(t, db, "fin_a"), seedPlainUser(t, db, "fin_b"), seedPlainUser(t, db, "fin_c")

	require.NoError(t, UpdateUserRole(a.ID, []uint{fin.ID}, actingAdmin(999)))
	require.NoError(t, UpdateUserRole(b.ID, []uint{fin.ID}, actingAdmin(999)))

	err := UpdateUserRole(c.ID, []uint{fin.ID}, actingAdmin(999))
	require.Error(t, err)
	require.Equal(t, "Only two people can hold the Finance role. Take it from one of them first.", err.Error())
	require.ErrorIs(t, err, ErrFinanceCap)
	require.EqualValues(t, 0, countRole(t, db, c.ID, fin.ID), "nothing is granted when refused")

	// A current holder sending the role back again (the client sends the whole list) is not a new holder.
	require.NoError(t, UpdateUserRole(a.ID, []uint{fin.ID}, actingAdmin(999)))
	require.EqualValues(t, 1, countRole(t, db, a.ID, fin.ID))

	// Take it from one of them, then the third can have it.
	require.NoError(t, UpdateUserRole(a.ID, []uint{}, actingAdmin(999)))
	require.NoError(t, UpdateUserRole(c.ID, []uint{fin.ID}, actingAdmin(999)))
	require.EqualValues(t, 1, countRole(t, db, c.ID, fin.ID))
}

func TestFinanceCap_DeletedOrInactiveHolderDoesNotCount(t *testing.T) {
	db := setupUpdateUserRoleTestDB(t)
	fin := seedRole(t, db, userModel.ROLE_FINANCE)
	a, b, c := seedPlainUser(t, db, "fin_a"), seedPlainUser(t, db, "fin_b"), seedPlainUser(t, db, "fin_c")
	grantRole(t, db, a.ID, fin.ID)
	grantRole(t, db, b.ID, fin.ID)
	require.Error(t, UpdateUserRole(c.ID, []uint{fin.ID}, actingAdmin(999)))

	require.NoError(t, db.Delete(&userModel.Users{}, b.ID).Error) // soft delete
	require.NoError(t, UpdateUserRole(c.ID, []uint{fin.ID}, actingAdmin(999)), "a deleted account does not hold a seat")
}

func TestFinanceCap_CreatingAccountsWithTheRole(t *testing.T) {
	db := setupUpdateUserRoleTestDB(t)
	require.NoError(t, db.AutoMigrate(&userModel.DeletedAccountReservation{}))
	fin := seedRole(t, db, userModel.ROLE_FINANCE)
	a, b := seedPlainUser(t, db, "fin_a"), seedPlainUser(t, db, "fin_b")
	grantRole(t, db, a.ID, fin.ID)
	grantRole(t, db, b.ID, fin.ID)

	_, err := RegisterUser(userModel.Users{Firstname: "New", Lastname: "Person", UserName: "newperson1", Password: "Str0ng!Pass#word", Contact: "0801"}, []uint{fin.ID})
	require.Error(t, err)
	require.Equal(t, FinanceCapMessage, err.Error())
	var n int64
	db.Model(&userModel.Users{}).Where("user_name = ?", "newperson1").Count(&n)
	require.EqualValues(t, 0, n, "the account must not be created when the role is refused")

	// One seat free: creating works, and the next one is refused.
	require.NoError(t, UpdateUserRole(b.ID, []uint{}, actingAdmin(999)))
	_, err = RegisterUser(userModel.Users{Firstname: "New", Lastname: "Person", UserName: "newperson2", Password: "Str0ng!Pass#word", Contact: "0802"}, []uint{fin.ID})
	require.NoError(t, err)
	_, err = RegisterUser(userModel.Users{Firstname: "New", Lastname: "Person", UserName: "newperson3", Password: "Str0ng!Pass#word", Contact: "0803"}, []uint{fin.ID})
	require.EqualError(t, err, FinanceCapMessage)
}

func TestFinanceRoleIsAdminGrantable(t *testing.T) {
	require.True(t, userModel.IsAccountGrantableRole(userModel.ROLE_FINANCE))
}
