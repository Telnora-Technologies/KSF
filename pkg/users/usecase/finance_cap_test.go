package usecase

// Only TWO people may hold the Finance role (the Faithful Steward). Since the protected-seat rules (2026-10-16) the
// Admin can no longer give the role directly once somebody holds it, so the limit is tested where it still bites:
// EnforceFinanceCap, which the approval of a proposal and the very first (direct) grant both pass through, and the
// first direct grant itself. The Admin-facing rules are in finance_seat_guard_test.go.

import (
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func capCheck(t *testing.T, db *gorm.DB, userID uint, roleIDs []uint) error {
	t.Helper()
	return db.Transaction(func(tx *gorm.DB) error { return EnforceFinanceCap(tx, userID, roleIDs) })
}

func TestFinanceCap_RefusesAThirdHolder(t *testing.T) {
	db := setupUpdateUserRoleTestDB(t)
	fin := seedRole(t, db, userModel.ROLE_FINANCE)
	a, b, c := seedPlainUser(t, db, "fin_a"), seedPlainUser(t, db, "fin_b"), seedPlainUser(t, db, "fin_c")

	require.NoError(t, capCheck(t, db, a.ID, []uint{fin.ID}))
	grantRole(t, db, a.ID, fin.ID)
	require.NoError(t, capCheck(t, db, b.ID, []uint{fin.ID}))
	grantRole(t, db, b.ID, fin.ID)

	err := capCheck(t, db, c.ID, []uint{fin.ID})
	require.Error(t, err)
	require.Equal(t, "Only two people can hold the Finance role. Take it from one of them first.", err.Error())
	require.ErrorIs(t, err, ErrFinanceCap)

	// A current holder is never a "new" holder.
	require.NoError(t, capCheck(t, db, a.ID, []uint{fin.ID}))
}

func TestFinanceCap_DeletedOrInactiveHolderDoesNotCount(t *testing.T) {
	db := setupUpdateUserRoleTestDB(t)
	fin := seedRole(t, db, userModel.ROLE_FINANCE)
	a, b, c := seedPlainUser(t, db, "fin_a"), seedPlainUser(t, db, "fin_b"), seedPlainUser(t, db, "fin_c")
	grantRole(t, db, a.ID, fin.ID)
	grantRole(t, db, b.ID, fin.ID)
	require.Error(t, capCheck(t, db, c.ID, []uint{fin.ID}))

	require.NoError(t, db.Delete(&userModel.Users{}, b.ID).Error) // soft delete
	require.NoError(t, capCheck(t, db, c.ID, []uint{fin.ID}), "a deleted account does not hold a seat")
}

func TestFinanceCap_FirstDirectGrantIsOnlyWhenTheSeatIsEmpty(t *testing.T) {
	db := setupUpdateUserRoleTestDB(t)
	require.NoError(t, db.AutoMigrate(&userModel.DeletedAccountReservation{}))
	fin := seedRole(t, db, userModel.ROLE_FINANCE)
	a, b := seedPlainUser(t, db, "fin_a"), seedPlainUser(t, db, "fin_b")

	require.NoError(t, UpdateUserRole(a.ID, []uint{fin.ID}, actingAdmin(999)), "nobody holds the seat: the first holder is seated directly")
	require.EqualValues(t, 1, countRole(t, db, a.ID, fin.ID))
	err := UpdateUserRole(b.ID, []uint{fin.ID}, actingAdmin(999))
	require.ErrorIs(t, err, ErrSeatNeedsApproval)
	require.EqualValues(t, 0, countRole(t, db, b.ID, fin.ID))

	_, err = RegisterUser(userModel.Users{Firstname: "New", Lastname: "Person", UserName: "newperson1", Password: "Str0ng!Pass#word", Contact: "0801"}, []uint{fin.ID})
	require.ErrorIs(t, err, ErrSeatNeedsApproval, "creating an account with the role is a grant too")
	var n int64
	db.Model(&userModel.Users{}).Where("user_name = ?", "newperson1").Count(&n)
	require.EqualValues(t, 0, n, "the account must not be created when the role is refused")
}

func TestFinanceRoleIsAdminGrantable(t *testing.T) {
	require.True(t, userModel.IsAccountGrantableRole(userModel.ROLE_FINANCE))
}
