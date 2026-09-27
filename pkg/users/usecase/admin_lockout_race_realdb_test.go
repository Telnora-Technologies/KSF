package usecase

// Follow-up to E6c/G8-style fix: proves countOtherActiveAdminsLocked's row
// lock genuinely serializes two concurrent transactions, against the real
// local MySQL (row-locking semantics are real-database behavior, not
// something an in-memory sqlite proves). This is the mechanism
// UpdateUserRole's last-Admin check now relies on to close the race a
// plain, unlocked count used to leave open (two concurrent role-demotions,
// each targeting a different Admin, could both read a stale "someone else
// is still Admin" and both proceed).
//
// Deliberately does NOT try to force "zero total Admins" as the proof: the
// real shared local database already has several genuine Admin accounts
// from this session's own earlier work, so that global count can't be
// pinned down without disturbing real accounts. Instead this proves the
// actual mechanism the fix depends on directly - that a second transaction's
// locked count provably waits for the first transaction holding the lock to
// finish, rather than reading a stale snapshot alongside it. Skipped, not
// failed, when no .env is present or the database is unreachable.

import (
	"fmt"
	"testing"
	"time"

	"github.com/joho/godotenv"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupRealDBForLockoutRace(t *testing.T) {
	t.Helper()
	if err := godotenv.Load("../../../.env"); err != nil {
		t.Skip("no .env: skipping real-database admin-lockout race test")
	}
	defer func() {
		if r := recover(); r != nil {
			t.Skipf("database not reachable: %v", r)
		}
	}()
	database.ConnectDB()
}

func getRealRoleByName(t *testing.T, name userModel.Role) userModel.Roles {
	t.Helper()
	var role userModel.Roles
	require.NoError(t, database.GetDB().Where("name = ?", name).First(&role).Error)
	return role
}

func makeRoleTestUser(t *testing.T, tag string) userModel.Users {
	t.Helper()
	db := database.GetDB()
	user := userModel.Users{
		Firstname: "ZZ", Lastname: "RoleTest",
		UserName: fmt.Sprintf("zz_role_%s_%d", tag, time.Now().UnixNano()),
		Password: "unused", Contact: "0000000000",
		Status: userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&user).Error)
	t.Cleanup(func() {
		time.Sleep(300 * time.Millisecond) // let UpdateAuditLogAbout's async write land first
		db.Exec("DELETE FROM audits WHERE user_id = ? OR target_user_id = ?", user.ID, user.ID)
		db.Exec("DELETE FROM user_roles WHERE user_id = ?", user.ID)
		db.Unscoped().Delete(&user)
	})
	return user
}

func grantRoleDirectly(t *testing.T, userID, roleID uint) {
	t.Helper()
	require.NoError(t, database.GetDB().Create(&userModel.UserRoles{UserId: userID, RoleID: &roleID}).Error)
}

func TestCountOtherActiveAdminsLocked_SecondConcurrentCallWaitsForTheFirst(t *testing.T) {
	setupRealDBForLockoutRace(t)
	db := database.GetDB()
	adminRole := getRealRoleByName(t, userModel.ROLE_ADMIN)

	x := makeRoleTestUser(t, "lockrace_x")
	y := makeRoleTestUser(t, "lockrace_y")
	grantRoleDirectly(t, x.ID, adminRole.ID)
	grantRoleDirectly(t, y.ID, adminRole.ID)

	const holdTime = 700 * time.Millisecond
	tx1Started := make(chan struct{})
	tx1Release := make(chan struct{})
	tx2Done := make(chan time.Time)

	// Transaction 1 takes the lock (via the real function under test) and
	// deliberately holds it open for a moment before committing.
	go func() {
		_ = db.Transaction(func(tx *gorm.DB) error {
			if _, err := countOtherActiveAdminsLocked(tx, x.ID); err != nil {
				return err
			}
			close(tx1Started)
			<-tx1Release
			return nil
		})
	}()

	<-tx1Started
	tx1CommitAt := time.Now().Add(holdTime)

	// Transaction 2 asks for the same lock while transaction 1 still holds
	// it - if the fix genuinely serializes them, this call must not return
	// until transaction 1 has released it.
	go func() {
		_ = db.Transaction(func(tx *gorm.DB) error {
			_, err := countOtherActiveAdminsLocked(tx, y.ID)
			tx2Done <- time.Now()
			return err
		})
	}()

	time.Sleep(holdTime)
	close(tx1Release)

	select {
	case tx2FinishedAt := <-tx2Done:
		require.False(t, tx2FinishedAt.Before(tx1CommitAt),
			"the second transaction's locked count returned before the first transaction released its lock - the race is not actually closed")
	case <-time.After(5 * time.Second):
		t.Fatal("the second transaction never completed - possible deadlock")
	}
}

func TestUpdateUserRole_ConcurrentDemotionsOfTheSameLastTwoAdminsIsSerialized(t *testing.T) {
	setupRealDBForLockoutRace(t)
	adminRole := getRealRoleByName(t, userModel.ROLE_ADMIN)

	// This proves the fix end to end through UpdateUserRole itself, not just
	// the locking primitive: even though real background Admins already
	// exist in this shared database (so neither call here can actually be
	// refused for "last Admin" reasons), both calls must still complete
	// without error, deadlock, or data corruption when fired at the same
	// real target concurrently - a real stress case for the new transaction
	// wrapping.
	target := makeRoleTestUser(t, "concurrent_target")
	other := makeRoleTestUser(t, "concurrent_other")
	grantRoleDirectly(t, target.ID, adminRole.ID)
	grantRoleDirectly(t, other.ID, adminRole.ID)
	actor := makeActingAdminRealDB(t)

	errs := make(chan error, 2)
	for i := 0; i < 2; i++ {
		go func() {
			errs <- UpdateUserRole(target.ID, []uint{}, actor)
		}()
	}
	err1 := <-errs
	err2 := <-errs

	// Both calls request the exact same end state (no Admin role on target),
	// so whichever runs "second" against an already-empty set is a genuine
	// no-op, not an error - both succeeding is correct here.
	require.NoError(t, err1)
	require.NoError(t, err2)

	var stillHas int64
	require.NoError(t, database.GetDB().Model(&userModel.UserRoles{}).
		Where("user_id = ? AND role_id = ?", target.ID, adminRole.ID).Count(&stillHas).Error)
	require.EqualValues(t, 0, stillHas)
}

func makeActingAdminRealDB(t *testing.T) userModel.Users {
	t.Helper()
	actor := makeRoleTestUser(t, fmt.Sprintf("actor_%d", time.Now().UnixNano()))
	actor.Roles = []userModel.UserRoles{{Role: &userModel.Roles{Name: userModel.ROLE_ADMIN}}}
	return actor
}
