package http

// E6c: real-database + real-Redis tests for fetchUserFromToken/AuthMiddleware
// - the one function every authenticated route in the app passes through
// (17 AuthMiddleware* variants all delegate to it), and one this session's
// own G7b change (hashing the Redis key) sits directly underneath. Permanent,
// not throwaway: stays in the tree like login_realdb_test.go and its
// siblings. Skipped, not failed, when no .env is present or the database/
// Redis are unreachable, matching every other real-service test here.

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/joho/godotenv"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	crypt "github.com/ksf-service/utils/encryption"
	"github.com/ksf-service/utils/token"
	"github.com/stretchr/testify/require"
)

func setupRealDBAndRedisForAuth(t *testing.T) {
	t.Helper()
	if err := godotenv.Load("../../.env"); err != nil {
		t.Skip("no .env: skipping real-database auth-middleware tests")
	}
	defer func() {
		if r := recover(); r != nil {
			t.Skipf("database/redis not reachable: %v", r)
		}
	}()
	database.ConnectDB()
	database.ConnectRedis()
}

// makeRealUser inserts a real, throwaway user row and cleans it up afterward.
func makeRealUser(t *testing.T, mutate func(*userModel.Users)) userModel.Users {
	t.Helper()
	db := database.GetDB()
	username := fmt.Sprintf("zz_auth_mw_%d", time.Now().UnixNano())
	user := userModel.Users{
		Firstname: "ZZ", Lastname: "AuthMiddleware",
		UserName: username, Password: "unused", Contact: "0000000000",
		Status: userModel.USER_STATUS_ACTIVE,
	}
	if mutate != nil {
		mutate(&user)
	}
	require.NoError(t, db.Create(&user).Error)
	t.Cleanup(func() { db.Unscoped().Delete(&user) })
	return user
}

// makeRealToken mints a real JWT for user and stores it as a real, active
// session in Redis, exactly as a real login does.
func makeRealToken(t *testing.T, userID uint) string {
	t.Helper()
	now := time.Now()
	pass := crypt.JwtSession(map[string]interface{}{"ID": userID, "UserName": "zz"}, now, now, now.Add(30*time.Minute))
	require.NoError(t, token.StoreTokenFor(pass, userID, 30*time.Minute))
	t.Cleanup(func() { _ = token.InvalidateToken(pass) })
	return pass
}

func requestWith(bearer string) *http.Request {
	r := httptest.NewRequest(http.MethodGet, "/api/v1/some-protected-route", nil)
	if bearer != "" {
		r.Header.Set("Authorization", "Bearer "+bearer)
	}
	return r
}

// runAuthMiddleware drives the real AuthMiddleware end to end and reports
// what it actually did: the status code it answered with, and whether next
// (the protected handler) was ever reached.
func runAuthMiddleware(r *http.Request) (status int, nextCalled bool, gotUser userModel.Users) {
	rec := httptest.NewRecorder()
	handler := AuthMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		nextCalled = true
		gotUser = GetLoggedInUser(r)
		w.WriteHeader(http.StatusOK)
	}))
	handler.ServeHTTP(rec, r)
	return rec.Code, nextCalled, gotUser
}

func TestAuthMiddleware_ValidTokenActiveUser_Succeeds(t *testing.T) {
	setupRealDBAndRedisForAuth(t)
	user := makeRealUser(t, nil)
	tok := makeRealToken(t, user.ID)

	status, called, gotUser := runAuthMiddleware(requestWith(tok))

	require.Equal(t, http.StatusOK, status)
	require.True(t, called, "the protected handler must run for a valid, active session")
	require.Equal(t, user.ID, gotUser.ID)
}

func TestAuthMiddleware_NoAuthorizationHeader_Refused(t *testing.T) {
	setupRealDBAndRedisForAuth(t)
	status, called, _ := runAuthMiddleware(requestWith(""))
	require.Equal(t, http.StatusUnauthorized, status)
	require.False(t, called)
}

func TestAuthMiddleware_MalformedHeader_Refused(t *testing.T) {
	setupRealDBAndRedisForAuth(t)
	r := httptest.NewRequest(http.MethodGet, "/api/v1/some-protected-route", nil)
	r.Header.Set("Authorization", "NotBearer something")
	status, called, _ := runAuthMiddleware(r)
	require.Equal(t, http.StatusUnauthorized, status)
	require.False(t, called)
}

func TestAuthMiddleware_TokenNotInRedis_Refused(t *testing.T) {
	setupRealDBAndRedisForAuth(t)
	user := makeRealUser(t, nil)
	// A real, correctly-signed JWT for a real user - but never stored in Redis,
	// exactly what a stolen-and-replayed or already-logged-out token looks like.
	now := time.Now()
	neverStored := crypt.JwtSession(map[string]interface{}{"ID": user.ID, "UserName": "zz"}, now, now, now.Add(30*time.Minute))

	status, called, _ := runAuthMiddleware(requestWith(neverStored))

	require.Equal(t, http.StatusUnauthorized, status)
	require.False(t, called, "a token Redis doesn't recognize must never reach the protected handler")
}

func TestAuthMiddleware_LoggedOutToken_Refused(t *testing.T) {
	setupRealDBAndRedisForAuth(t)
	user := makeRealUser(t, nil)
	tok := makeRealToken(t, user.ID)
	require.NoError(t, token.InvalidateToken(tok)) // simulate a real logout

	status, called, _ := runAuthMiddleware(requestWith(tok))

	require.Equal(t, http.StatusUnauthorized, status)
	require.False(t, called)
}

func TestAuthMiddleware_TokenForDeletedUser_Refused(t *testing.T) {
	setupRealDBAndRedisForAuth(t)
	user := makeRealUser(t, nil)
	tok := makeRealToken(t, user.ID)
	// The account is removed after the token was issued - the same shape as a
	// still-live session belonging to someone who no longer has an account.
	require.NoError(t, database.GetDB().Unscoped().Delete(&user).Error)

	status, called, _ := runAuthMiddleware(requestWith(tok))

	require.Equal(t, http.StatusUnauthorized, status)
	require.False(t, called)
}

func TestAuthMiddleware_SuspendedAccount_Refused(t *testing.T) {
	setupRealDBAndRedisForAuth(t)
	user := makeRealUser(t, func(u *userModel.Users) { u.Status = userModel.USER_STATUS_SUSPENDED })
	tok := makeRealToken(t, user.ID)

	status, called, _ := runAuthMiddleware(requestWith(tok))

	require.Equal(t, http.StatusUnauthorized, status, "a suspended account's own valid token must still be refused")
	require.False(t, called)
}

func TestAuthMiddleware_ForcedPasswordChange_BlocksOtherRoutesButAllowsTheException(t *testing.T) {
	setupRealDBAndRedisForAuth(t)
	user := makeRealUser(t, func(u *userModel.Users) { u.MustChangePassword = true })
	tok := makeRealToken(t, user.ID)

	// An ordinary protected route is refused, with 403 (not 401 - the app must
	// not sign this person out mid-forced-reset, only steer them to the
	// password screen).
	status, called, _ := runAuthMiddleware(requestWith(tok))
	require.Equal(t, http.StatusForbidden, status)
	require.False(t, called)

	// The one route this state is still allowed to reach (reading your own
	// profile) must go through.
	r := httptest.NewRequest(http.MethodGet, "/api/v1/user", nil)
	r.Header.Set("Authorization", "Bearer "+tok)
	status, called, gotUser := runAuthMiddleware(r)
	require.Equal(t, http.StatusOK, status)
	require.True(t, called)
	require.Equal(t, user.ID, gotUser.ID)
}
