package middleware

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/dgrijalva/jwt-go"
	"github.com/joho/godotenv"
	"github.com/ksf-service/config/database"
	crypt "github.com/ksf-service/utils/encryption"
	"github.com/ksf-service/utils/session"
	"github.com/ksf-service/utils/token"
)

// These tests use the real local Redis (the same one the server uses) and remove every
// key they make. They are skipped when Redis or the .env settings are not available.
func setupRedis(t *testing.T) {
	t.Helper()
	if err := godotenv.Load("../.env"); err != nil {
		t.Skip("no .env: skipping the Redis-backed session tests")
	}
	defer func() {
		if r := recover(); r != nil {
			t.Skipf("Redis not reachable: %v", r)
		}
	}()
	database.ConnectRedis()
	if os.Getenv("JWT_SECRET") == "" {
		t.Skip("no JWT_SECRET")
	}
}

var testUserID uint = 987654

func makePass(t *testing.T, issued, original, expires time.Time) string {
	t.Helper()
	pass := crypt.JwtSession(map[string]interface{}{"ID": testUserID, "UserName": "zz.session.test"}, issued, original, expires)
	ttl := time.Until(expires)
	if ttl <= 0 {
		ttl = time.Minute
	}
	if err := token.StoreTokenFor(pass, testUserID, ttl); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = token.InvalidateToken(pass) })
	return pass
}

func bearer(pass string) string { return "Bearer " + pass }

func TestSessionRenewal(t *testing.T) {
	setupRedis(t)
	now := time.Now()

	// 1. a fresh pass is left alone
	fresh := makePass(t, now.Add(-5*time.Minute), now.Add(-5*time.Minute), now.Add(25*time.Minute))
	if got := renewedPass(bearer(fresh), "/api/v1/user", now); got != "" {
		t.Error("a 5-minute-old pass must not be renewed")
	}

	// 2. an old pass is renewed; the fresh one is live, keeps the ORIGINAL sign-in time,
	// lasts a full 30 minutes, and the old one keeps working only for the grace period
	orig := now.Add(-time.Hour)
	old := makePass(t, now.Add(-20*time.Minute), orig, now.Add(10*time.Minute))
	newPass := renewedPass(bearer(old), "/api/v1/user", now)
	if newPass == "" {
		t.Fatal("a 20-minute-old pass should be renewed")
	}
	t.Cleanup(func() { _ = token.InvalidateToken(newPass) })
	if active, _ := token.VerifyToken(newPass); !active {
		t.Error("the fresh pass is not live in Redis")
	}
	claims, err := crypt.DecodeJwt(newPass)
	if err != nil {
		t.Fatal(err)
	}
	issued, gotOrig, exp := crypt.SessionTimes(claims, session.Lifetime)
	t.Logf("fresh pass: issued %ds ago, original sign-in %s ago, lasts %s", int(time.Since(issued).Seconds()), time.Since(gotOrig).Round(time.Minute), time.Until(exp).Round(time.Minute))
	if gotOrig.Unix() != orig.Unix() {
		t.Errorf("the original sign-in time was lost: %v vs %v", gotOrig, orig)
	}
	if d := time.Until(exp); d < 29*time.Minute || d > 31*time.Minute {
		t.Errorf("a renewed pass should last about 30 minutes, lasts %s", d)
	}
	if id, _ := token.GetUserIDFromToken(newPass); id != testUserID {
		t.Errorf("the fresh pass belongs to user %d, want %d", id, testUserID)
	}
	if active, _ := token.VerifyToken(old); !active {
		t.Error("the old pass must keep working for the grace period")
	}
	ttl, _ := database.GetRedisClient().TTL(context.Background(), "active_token:"+old).Result()
	t.Logf("old pass now lives another %s", ttl.Round(time.Second))
	if ttl > session.OldPassGrace+2*time.Second || ttl <= 0 {
		t.Errorf("the old pass should live at most %s more, has %s", session.OldPassGrace, ttl)
	}

	// 3. past the session limit: no renewal
	past := makePass(t, now.Add(-20*time.Minute), now.Add(-(12*time.Hour + 5*time.Minute)), now.Add(10*time.Minute))
	if got := renewedPass(bearer(past), "/api/v1/user", now); got != "" {
		t.Error("a session older than the limit must not be renewed")
	}

	// 4. near the limit: the fresh pass is cut down to end exactly at the limit
	near := makePass(t, now.Add(-20*time.Minute), now.Add(-(11*time.Hour + 40*time.Minute)), now.Add(10*time.Minute))
	capped := renewedPass(bearer(near), "/api/v1/user", now)
	if capped == "" {
		t.Fatal("near the limit a shorter renewal is still expected")
	}
	t.Cleanup(func() { _ = token.InvalidateToken(capped) })
	cclaims, _ := crypt.DecodeJwt(capped)
	_, _, cexp := crypt.SessionTimes(cclaims, session.Lifetime)
	if d := time.Until(cexp); d < 19*time.Minute || d > 21*time.Minute {
		t.Errorf("the pass should end at the 12-hour limit (about 20 minutes from now), ends in %s", d)
	}

	// 5. a pass that was signed out (not live in Redis) cannot renew
	out := makePass(t, now.Add(-20*time.Minute), now.Add(-time.Hour), now.Add(10*time.Minute))
	_ = token.InvalidateToken(out)
	if got := renewedPass(bearer(out), "/api/v1/user", now); got != "" {
		t.Error("a signed-out pass must not renew")
	}

	// 6. signing in and out never renew; nor does missing/garbage authorisation
	again := makePass(t, now.Add(-20*time.Minute), now.Add(-time.Hour), now.Add(10*time.Minute))
	for _, path := range []string{"/api/v1/auth/login", "/api/v1/auth/logout"} {
		if got := renewedPass(bearer(again), path, now); got != "" {
			t.Errorf("%s must not renew", path)
		}
	}
	for _, h := range []string{"", "Bearer", "Bearer ", "Basic abc", "Bearer not-a-real-token", "Bearer a.b.c"} {
		if got := renewedPass(h, "/api/v1/user", now); got != "" {
			t.Errorf("authorization %q must not renew", h)
		}
	}

	// 7. a pass made before renewal existed (no iat/orig) still renews
	oldStyle := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"user": map[string]interface{}{"ID": testUserID, "UserName": "zz.session.test"},
		"exp":  now.Add(10 * time.Minute).Unix(),
	})
	oldStyleStr, _ := oldStyle.SignedString([]byte(os.Getenv("JWT_SECRET")))
	_ = token.StoreTokenFor(oldStyleStr, testUserID, 10*time.Minute)
	t.Cleanup(func() { _ = token.InvalidateToken(oldStyleStr) })
	migrated := renewedPass(bearer(oldStyleStr), "/api/v1/user", now)
	if migrated == "" {
		t.Error("a pass made before renewal existed should renew once it is 15 minutes old")
	} else {
		t.Cleanup(func() { _ = token.InvalidateToken(migrated) })
	}
}

// The header is what the app reads.
func TestRenewSessionSetsTheHeader(t *testing.T) {
	setupRedis(t)
	now := time.Now()
	oldPass := makePass(t, now.Add(-20*time.Minute), now.Add(-time.Hour), now.Add(10*time.Minute))

	called := false
	next := func(w http.ResponseWriter, r *http.Request) { called = true; w.WriteHeader(http.StatusOK) }

	req := httptest.NewRequest(http.MethodGet, "/api/v1/user", nil)
	req.Header.Set("Authorization", bearer(oldPass))
	rec := httptest.NewRecorder()
	RenewSession(rec, req, next)
	fresh := rec.Header().Get(SessionHeader)
	if fresh != "" {
		t.Cleanup(func() { _ = token.InvalidateToken(fresh) })
	}
	if !called || rec.Code != http.StatusOK {
		t.Error("the request itself must still be handled")
	}
	if fresh == "" || fresh == oldPass {
		t.Errorf("header %s missing or unchanged", SessionHeader)
	}

	// no header when nothing is due, and the request still goes through
	young := makePass(t, now, now, now.Add(30*time.Minute))
	req2 := httptest.NewRequest(http.MethodGet, "/api/v1/user", nil)
	req2.Header.Set("Authorization", bearer(young))
	rec2 := httptest.NewRecorder()
	called = false
	RenewSession(rec2, req2, next)
	if rec2.Header().Get(SessionHeader) != "" || !called {
		t.Error("a young pass must get no header and still be handled")
	}
}
