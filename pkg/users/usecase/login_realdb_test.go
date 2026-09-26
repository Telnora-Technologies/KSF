package usecase

// E6c: real-database (+ real Redis, since the login lockout guard lives
// there) tests for LoginUser — one of the 15 highest-risk, zero-coverage
// functions the original audit named by name. Permanent, not throwaway:
// stays in the tree like operations_realdb_test.go and its siblings.
// Skipped, not failed, when no .env is present or either service is
// unreachable, matching every other real-database test in this project.

import (
	"fmt"
	"testing"
	"time"

	"github.com/joho/godotenv"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	crypt "github.com/ksf-service/utils/encryption"
	"github.com/stretchr/testify/require"
)

// waitForLoginAuditRow polls briefly for a real audit row - UpdateAuditLog
// writes fire-and-forget on a goroutine (see userrepo.UpdateAuditLog), so it
// can genuinely land a few milliseconds after LoginUser itself returns.
func waitForLoginAuditRow(t *testing.T, userID uint, action string) int64 {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for {
		var count int64
		require.NoError(t, database.GetDB().Table("audits").Where("user_id = ? AND action = ?", userID, action).Count(&count).Error)
		if count > 0 || time.Now().After(deadline) {
			return count
		}
		time.Sleep(20 * time.Millisecond)
	}
}

func setupRealDBAndRedisForLogin(t *testing.T) {
	t.Helper()
	if err := godotenv.Load("../../../.env"); err != nil {
		t.Skip("no .env: skipping real-database login tests")
	}
	defer func() {
		if r := recover(); r != nil {
			t.Skipf("database/redis not reachable: %v", r)
		}
	}()
	database.ConnectDB()
	database.ConnectRedis()
}

func TestLoginUser_CorrectPasswordOnActiveAccount_Succeeds(t *testing.T) {
	setupRealDBAndRedisForLogin(t)
	db := database.GetDB()

	username := fmt.Sprintf("zz_login_ok_%d", time.Now().UnixNano())
	const password = "a-real-password-123"
	hashed, err := crypt.HashPassword(password)
	require.NoError(t, err)
	user := userModel.Users{
		Firstname: "ZZ", Lastname: "Login",
		UserName: username, Password: hashed, Contact: "0000000000",
		Status: userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&user).Error)
	t.Cleanup(func() {
		defaultLoginGuard.Clear(username)
		time.Sleep(300 * time.Millisecond)
		db.Exec("DELETE FROM audits WHERE user_id = ?", user.ID)
		db.Unscoped().Delete(&user)
	})

	loggedIn, jwt, err := LoginUser(userModel.Users{UserName: username, Password: password})
	require.NoError(t, err)
	if jwt == "" {
		t.Error("expected a real session token, got an empty string")
	}
	if loggedIn.ID != user.ID {
		t.Errorf("logged in user id = %d, want %d", loggedIn.ID, user.ID)
	}

	// LastLogin was really updated in the database, not just on the returned struct.
	var reread userModel.Users
	require.NoError(t, db.First(&reread, user.ID).Error)
	if reread.LastLogin == nil || time.Since(*reread.LastLogin) > 5*time.Second {
		t.Errorf("LastLogin not updated to now: %v", reread.LastLogin)
	}

	// A real "login" audit line was written.
	if waitForLoginAuditRow(t, user.ID, "login") == 0 {
		t.Error("expected a real 'login' audit row, found none")
	}
}

func TestLoginUser_WrongPassword_RefusedWithGenericMessage(t *testing.T) {
	setupRealDBAndRedisForLogin(t)
	db := database.GetDB()

	username := fmt.Sprintf("zz_login_wrongpw_%d", time.Now().UnixNano())
	hashed, err := crypt.HashPassword("the-real-password")
	require.NoError(t, err)
	user := userModel.Users{
		Firstname: "ZZ", Lastname: "Login",
		UserName: username, Password: hashed, Contact: "0000000000",
		Status: userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&user).Error)
	t.Cleanup(func() {
		defaultLoginGuard.Clear(username)
		time.Sleep(300 * time.Millisecond)
		db.Exec("DELETE FROM audits WHERE user_id = ?", user.ID)
		db.Unscoped().Delete(&user)
	})

	_, jwt, err := LoginUser(userModel.Users{UserName: username, Password: "totally-wrong"})
	if err == nil || err.Error() != "invalid username or password" {
		t.Errorf("wrong password: err = %v, want the generic 'invalid username or password'", err)
	}
	if jwt != "" {
		t.Error("a failed login must never return a real session token")
	}

	if waitForLoginAuditRow(t, user.ID, "failed_login") == 0 {
		t.Error("expected a real 'failed_login' audit row, found none")
	}
}

func TestLoginUser_UnknownUsername_SameGenericMessageAsWrongPassword(t *testing.T) {
	setupRealDBAndRedisForLogin(t)

	username := fmt.Sprintf("zz_login_ghost_%d", time.Now().UnixNano())
	t.Cleanup(func() { defaultLoginGuard.Clear(username) })

	_, jwt, err := LoginUser(userModel.Users{UserName: username, Password: "anything"})
	// A distinct message here would let an attacker tell a real username from
	// a made-up one straight off the login form - this is the whole point of
	// the dummy-hash-comparison path in LoginUser.
	if err == nil || err.Error() != "invalid username or password" {
		t.Errorf("unknown username: err = %v, want the exact same generic message a wrong password gets", err)
	}
	if jwt != "" {
		t.Error("a failed login for an unknown username must never return a real session token")
	}
}

func TestLoginUser_CorrectPasswordButSuspendedAccount_RefusedAfterPasswordCheck(t *testing.T) {
	setupRealDBAndRedisForLogin(t)
	db := database.GetDB()

	username := fmt.Sprintf("zz_login_suspended_%d", time.Now().UnixNano())
	const password = "a-real-password-456"
	hashed, err := crypt.HashPassword(password)
	require.NoError(t, err)
	user := userModel.Users{
		Firstname: "ZZ", Lastname: "Login",
		UserName: username, Password: hashed, Contact: "0000000000",
		Status: userModel.USER_STATUS_SUSPENDED,
	}
	require.NoError(t, db.Create(&user).Error)
	t.Cleanup(func() {
		defaultLoginGuard.Clear(username)
		time.Sleep(300 * time.Millisecond)
		db.Exec("DELETE FROM audits WHERE user_id = ?", user.ID)
		db.Unscoped().Delete(&user)
	})

	_, jwt, err := LoginUser(userModel.Users{UserName: username, Password: password})
	// The password WAS right, so this must be refused with a SPECIFIC reason
	// (checked only after the password check succeeds - see LoginUser's own
	// comment on why: never let a suspended-account message leak account
	// existence to someone still guessing the password).
	if err == nil || err.Error() != "this account is suspended. Contact your administrator" {
		t.Errorf("suspended account, correct password: err = %v", err)
	}
	if jwt != "" {
		t.Error("a suspended account must never receive a real session token")
	}

	if waitForLoginAuditRow(t, user.ID, "login_refused") == 0 {
		t.Error("expected a real 'login_refused' audit row, found none")
	}
}
