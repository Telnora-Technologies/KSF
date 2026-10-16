package usecase

// The protected Finance seat, as the Admin meets it (R1, R2, R6). A recording hook stands in for Finance.

import (
	"sync"
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

type seatEv struct{ kind, actor, target string }

func recordSeatEvents(t *testing.T) *[]seatEv {
	t.Helper()
	var mu sync.Mutex
	var got []seatEv
	prev := userModel.SeatHooks
	userModel.SeatHooks = userModel.FinanceSeatHooks{Event: func(kind string, a, b userModel.Users, _ string) {
		mu.Lock()
		defer mu.Unlock()
		got = append(got, seatEv{kind, a.UserName, b.UserName})
	}}
	t.Cleanup(func() { userModel.SeatHooks = prev })
	return &got
}

type seatWorld struct {
	db          *gorm.DB
	fin, admin  userModel.Roles
	holder, two userModel.Users
	person      userModel.Users
}

func newSeatWorld(t *testing.T) seatWorld {
	db := setupUpdateUserRoleTestDB(t)
	require.NoError(t, db.AutoMigrate(&userModel.DeletedAccountReservation{}))
	w := seatWorld{db: db}
	w.fin, w.admin = seedRole(t, db, userModel.ROLE_FINANCE), seedRole(t, db, userModel.ROLE_ADMIN)
	w.holder, w.two, w.person = seedPlainUser(t, db, "holder_one"), seedPlainUser(t, db, "holder_two"), seedPlainUser(t, db, "plain_person")
	return w
}

func TestSeat_R1_NoPersonHoldsAdminAndFinance(t *testing.T) {
	w := newSeatWorld(t)
	ev := recordSeatEvents(t)
	// Granting Finance to an Admin account (the seat is empty, so it is not a proposal question).
	grantRole(t, w.db, w.person.ID, w.admin.ID)
	err := UpdateUserRole(w.person.ID, []uint{w.admin.ID, w.fin.ID}, actingAdmin(999))
	require.ErrorIs(t, err, ErrAdminFinanceSplit)
	require.Equal(t, "The Admin and the Finance seat cannot be held by the same person.", err.Error())
	require.EqualValues(t, 0, countRole(t, w.db, w.person.ID, w.fin.ID))

	// Granting Admin to a Finance holder.
	grantRole(t, w.db, w.holder.ID, w.fin.ID)
	err = UpdateUserRole(w.holder.ID, []uint{w.fin.ID, w.admin.ID}, actingAdmin(999))
	require.ErrorIs(t, err, ErrAdminFinanceSplit)
	require.EqualValues(t, 0, countRole(t, w.db, w.holder.ID, w.admin.ID))

	// Creating an account with both (bulk import and Add User go through RegisterUser).
	_, err = RegisterUser(userModel.Users{Firstname: "N", Lastname: "P", UserName: "bothperson", Password: "Str0ng!Pass#word", Contact: "0801"}, []uint{w.admin.ID, w.fin.ID})
	require.ErrorIs(t, err, ErrAdminFinanceSplit)
	var n int64
	w.db.Model(&userModel.Users{}).Where("user_name = ?", "bothperson").Count(&n)
	require.EqualValues(t, 0, n)

	kinds := []string{}
	for _, e := range *ev {
		kinds = append(kinds, e.kind)
	}
	require.Contains(t, kinds, userModel.SeatEventRefusedBoth)
}

func TestSeat_R1_AnAccountThatAlreadyHoldsBothKeepsWorking(t *testing.T) {
	w := newSeatWorld(t)
	other := seedPlainUser(t, w.db, "other_admin")
	grantRole(t, w.db, other.ID, w.admin.ID) // a second Admin, so the last-Admin guard is not in the way
	grantRole(t, w.db, w.holder.ID, w.fin.ID)
	grantRole(t, w.db, w.holder.ID, w.admin.ID)
	// Sending the same two roles back (the editor does this on every save) is not a change.
	require.NoError(t, UpdateUserRole(w.holder.ID, []uint{w.fin.ID, w.admin.ID}, actingAdmin(999)))
	// Dropping Admin resolves it.
	require.NoError(t, UpdateUserRole(w.holder.ID, []uint{w.fin.ID}, actingAdmin(999)))
	require.EqualValues(t, 1, countRole(t, w.db, w.holder.ID, w.fin.ID))
}

func TestSeat_R2_AdminCannotGrantOrTakeDirectlyOnceSomebodyHoldsTheSeat(t *testing.T) {
	w := newSeatWorld(t)
	ev := recordSeatEvents(t)
	// Empty seat: the first holder is seated directly, and Finance is told.
	require.NoError(t, UpdateUserRole(w.holder.ID, []uint{w.fin.ID}, actingAdmin(999)))
	require.EqualValues(t, 1, countRole(t, w.db, w.holder.ID, w.fin.ID))
	require.Equal(t, userModel.SeatEventBootstrap, (*ev)[0].kind)

	// Now a second person cannot be seated directly.
	err := UpdateUserRole(w.two.ID, []uint{w.fin.ID}, actingAdmin(999))
	require.ErrorIs(t, err, ErrSeatNeedsApproval)
	// And the holder cannot lose the role directly.
	err = UpdateUserRole(w.holder.ID, []uint{}, actingAdmin(999))
	require.ErrorIs(t, err, ErrSeatProtected)
	require.Equal(t, "This person holds the protected Finance seat. A seat change needs the Finance holders' approval.", err.Error())
	require.EqualValues(t, 1, countRole(t, w.db, w.holder.ID, w.fin.ID))
	last := (*ev)[len(*ev)-1]
	require.Equal(t, userModel.SeatEventRefusedRemove, last.kind)
}

func TestSeat_R6_AdminCannotDisableOrDeleteAHolder_ButCanAfterTheSeatIsEmpty(t *testing.T) {
	w := newSeatWorld(t)
	ev := recordSeatEvents(t)
	admin := actingAdmin(999)
	grantRole(t, w.db, w.holder.ID, w.fin.ID)

	_, err := UpdateUser(w.holder.ID, userModel.UserRequest{Status: userModel.USER_STATUS_SUSPENDED}, admin)
	require.ErrorIs(t, err, ErrSeatProtected)
	_, err = UpdateUser(w.holder.ID, userModel.UserRequest{Status: userModel.USER_STATUS_INACTIVE}, admin)
	require.ErrorIs(t, err, ErrSeatProtected)
	var u userModel.Users
	require.NoError(t, w.db.First(&u, w.holder.ID).Error)
	require.Equal(t, userModel.USER_STATUS_ACTIVE, u.Status)

	require.ErrorIs(t, DeleteUser(w.holder.ID, admin), ErrSeatProtected)
	require.NoError(t, w.db.First(&u, w.holder.ID).Error, "still there")

	// A plain profile edit of a holder is fine.
	_, err = UpdateUser(w.holder.ID, userModel.UserRequest{Contact: "0800"}, admin)
	require.NoError(t, err)

	kinds := map[string]bool{}
	for _, e := range *ev {
		kinds[e.kind] = true
	}
	require.True(t, kinds[userModel.SeatEventRefusedDisable] && kinds[userModel.SeatEventRefusedDelete])

	// After the seat is vacated, the departed person's account is an ordinary account again.
	require.NoError(t, w.db.Where("user_id = ?", w.holder.ID).Delete(&userModel.UserRoles{}).Error)
	_, err = UpdateUser(w.holder.ID, userModel.UserRequest{Status: userModel.USER_STATUS_SUSPENDED}, admin)
	require.NoError(t, err)
	require.NoError(t, DeleteUser(w.holder.ID, admin))
}

func TestSeat_PasswordResetOfAHolderRaisesAnEvent_ButNotOfAnOrdinaryPerson(t *testing.T) {
	w := newSeatWorld(t)
	ev := recordSeatEvents(t)
	grantRole(t, w.db, w.holder.ID, w.fin.ID)
	_, err := AdminResetPassword(w.person.ID, actingAdmin(999))
	require.NoError(t, err)
	require.Empty(t, *ev)
	_, err = AdminResetPassword(w.holder.ID, actingAdmin(999))
	require.NoError(t, err)
	require.Len(t, *ev, 1)
	require.Equal(t, userModel.SeatEventPasswordReset, (*ev)[0].kind)
}

func TestSeat_BootstrapThroughCreateUserIsReported(t *testing.T) {
	w := newSeatWorld(t)
	ev := recordSeatEvents(t)
	_, err := RegisterUser(userModel.Users{Firstname: "N", Lastname: "P", UserName: "firstholder", Password: "Str0ng!Pass#word", Contact: "0801"}, []uint{w.fin.ID})
	require.NoError(t, err)
	require.Len(t, *ev, 1)
	require.Equal(t, userModel.SeatEventBootstrap, (*ev)[0].kind)
}

func TestSeat_ProposeNeedsFinanceToBeRegistered(t *testing.T) {
	newSeatWorld(t)
	prev := userModel.SeatHooks
	userModel.SeatHooks = userModel.FinanceSeatHooks{}
	defer func() { userModel.SeatHooks = prev }()
	_, err := ProposeFinanceSeat(actingAdmin(999), 5, true, "x")
	require.Error(t, err)
	_, err = ProposeFinanceSeat(userModel.Users{ID: 3}, 5, true, "x")
	require.ErrorIs(t, err, ErrForbidden)
}
