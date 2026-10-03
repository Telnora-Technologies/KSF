package token

// G7b: proves the redesigned session storage against the real local Redis -
// permanent, not throwaway, since this guards a real security property (a raw
// bearer token must never sit in Redis as a literal, readable key) that a
// future change could silently reintroduce. Skipped, not failed, when no
// .env is present or Redis is unreachable, matching every other real-service
// test in this project.

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/joho/godotenv"
	"github.com/ksf-service/config/database"
	"github.com/stretchr/testify/require"
)

func setupRealRedisForTokenTests(t *testing.T) {
	t.Helper()
	if err := godotenv.Load("../../.env"); err != nil {
		t.Skip("no .env: skipping real-Redis token tests")
	}
	defer func() {
		if r := recover(); r != nil {
			t.Skipf("redis not reachable: %v", r)
		}
	}()
	database.ConnectRedis()
}

func TestStoreAndVerifyToken_RoundTrips(t *testing.T) {
	setupRealRedisForTokenTests(t)
	tok := fmt.Sprintf("zz_tok_%d", time.Now().UnixNano())
	require.NoError(t, StoreToken(tok, 999999))
	defer InvalidateToken(tok)

	ok, err := VerifyToken(tok)
	require.NoError(t, err)
	require.True(t, ok, "a stored token must verify as active")
}

// The whole point of G7b: the literal token string must never itself be a
// Redis key, so someone who can only read Redis's own keys (SCAN/KEYS, a
// backup, a replication stream) never sees a usable bearer token.
func TestStoreToken_DoesNotUseRawTokenAsRedisKey(t *testing.T) {
	setupRealRedisForTokenTests(t)
	tok := fmt.Sprintf("zz_tok_rawkey_%d", time.Now().UnixNano())
	require.NoError(t, StoreToken(tok, 999999))
	defer InvalidateToken(tok)

	client := database.GetRedisClient()
	rawKey := tokenPrefix + tok
	exists, err := client.Exists(context.Background(), rawKey).Result()
	require.NoError(t, err)
	require.EqualValues(t, 0, exists, "the raw token must never be the literal Redis key")

	hashedKey := redisKeyFor(tok)
	require.NotEqual(t, rawKey, hashedKey)
	existsHashed, err := client.Exists(context.Background(), hashedKey).Result()
	require.NoError(t, err)
	require.EqualValues(t, 1, existsHashed, "the hashed key is where the token actually lives")
}

func TestInvalidateToken_RemovesIt(t *testing.T) {
	setupRealRedisForTokenTests(t)
	tok := fmt.Sprintf("zz_tok_inval_%d", time.Now().UnixNano())
	require.NoError(t, StoreToken(tok, 999999))

	require.NoError(t, InvalidateToken(tok))

	ok, err := VerifyToken(tok)
	require.NoError(t, err)
	require.False(t, ok, "an invalidated token must not verify")
}

func TestInvalidateUserTokens_RemovesOnlyThatUsersTokens(t *testing.T) {
	setupRealRedisForTokenTests(t)
	userA := uint(time.Now().UnixNano() % 1_000_000)
	userB := userA + 1

	tokA := fmt.Sprintf("zz_tok_userA_%d", time.Now().UnixNano())
	tokB := fmt.Sprintf("zz_tok_userB_%d", time.Now().UnixNano())
	require.NoError(t, StoreToken(tokA, userA))
	require.NoError(t, StoreToken(tokB, userB))
	defer InvalidateToken(tokB)

	require.NoError(t, InvalidateUserTokens(userA))

	okA, err := VerifyToken(tokA)
	require.NoError(t, err)
	require.False(t, okA, "userA's token must be gone")

	okB, err := VerifyToken(tokB)
	require.NoError(t, err)
	require.True(t, okB, "userB's own token must be untouched")
}

func TestInvalidateOtherUserTokens_KeepsTheCallersOwnSession(t *testing.T) {
	setupRealRedisForTokenTests(t)
	user := uint(time.Now().UnixNano() % 1_000_000)

	current := fmt.Sprintf("zz_tok_current_%d", time.Now().UnixNano())
	other := fmt.Sprintf("zz_tok_other_%d", time.Now().UnixNano())
	require.NoError(t, StoreToken(current, user))
	require.NoError(t, StoreToken(other, user))
	defer InvalidateToken(current)

	require.NoError(t, InvalidateOtherUserTokens(user, current))

	okCurrent, err := VerifyToken(current)
	require.NoError(t, err)
	require.True(t, okCurrent, "the session making the change must survive")

	okOther, err := VerifyToken(other)
	require.NoError(t, err)
	require.False(t, okOther, "every other session of that user must end")
}

func TestShortenTokenLife_NeverLengthensIt(t *testing.T) {
	setupRealRedisForTokenTests(t)
	tok := fmt.Sprintf("zz_tok_shorten_%d", time.Now().UnixNano())
	require.NoError(t, StoreTokenFor(tok, 999999, 30*time.Minute))
	defer InvalidateToken(tok)

	require.NoError(t, ShortenTokenLife(tok, 2*time.Minute))

	client := database.GetRedisClient()
	ttl, err := client.TTL(context.Background(), redisKeyFor(tok)).Result()
	require.NoError(t, err)
	require.LessOrEqual(t, ttl, 2*time.Minute)
	require.Greater(t, ttl, time.Duration(0))
}
