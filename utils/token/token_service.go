package token

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	crypt "github.com/ksf-service/utils/encryption"
)

const (
	tokenPrefix = "active_token:"
	tokenTTL    = 30 * time.Minute // Match JWT expiration time
)

// StoreToken stores an active token in Redis
func StoreToken(token string, userID uint) error {
	client := database.GetRedisClient()
	ctx := context.Background()

	key := fmt.Sprintf("%s%s", tokenPrefix, token)
	err := client.Set(ctx, key, userID, tokenTTL).Err()
	if err != nil {
		return fmt.Errorf("error storing token in redis: %v", err)
	}
	return nil
}

// StoreTokenFor stores an active token that lives for ttl (a renewed pass may be
// shorter than a full lifetime near the end of the session limit).
func StoreTokenFor(token string, userID uint, ttl time.Duration) error {
	client := database.GetRedisClient()
	if client == nil {
		return fmt.Errorf("redis client not initialized")
	}
	key := fmt.Sprintf("%s%s", tokenPrefix, token)
	if err := client.Set(context.Background(), key, userID, ttl).Err(); err != nil {
		return fmt.Errorf("error storing token in redis: %v", err)
	}
	return nil
}

// ShortenTokenLife lets a replaced token live only a little longer (never longer than
// it already would), so requests already in flight with it still succeed.
func ShortenTokenLife(token string, maxRemaining time.Duration) error {
	client := database.GetRedisClient()
	if client == nil {
		return fmt.Errorf("redis client not initialized")
	}
	ctx := context.Background()
	key := fmt.Sprintf("%s%s", tokenPrefix, token)
	remaining, err := client.TTL(ctx, key).Result()
	if err != nil {
		return fmt.Errorf("error reading token life: %v", err)
	}
	if remaining > maxRemaining {
		return client.Expire(ctx, key, maxRemaining).Err()
	}
	return nil
}

// VerifyToken checks if token is still active in Redis
func VerifyToken(token string) (bool, error) {
	client := database.GetRedisClient()
	if client == nil {
		return false, fmt.Errorf("redis client not initialized")
	}
	ctx := context.Background()

	key := fmt.Sprintf("%s%s", tokenPrefix, token)
	val, err := client.Get(ctx, key).Result()
	if err != nil {
		// Token not found or Redis error
		return false, nil
	}
	return val != "", nil
}

// InvalidateToken removes a token from Redis (logout)
func InvalidateToken(token string) error {
	client := database.GetRedisClient()
	ctx := context.Background()

	key := fmt.Sprintf("%s%s", tokenPrefix, token)
	err := client.Del(ctx, key).Err()
	if err != nil {
		return fmt.Errorf("error invalidating token: %v", err)
	}
	return nil
}

// InvalidateUserTokens signs a user out everywhere by removing every active
// token that belongs to them. Tokens are stored per token (value = user id),
// so this scans the active-token keys; there are only ever a handful, each
// living 30 minutes.
func InvalidateUserTokens(userID uint) error {
	client := database.GetRedisClient()
	if client == nil {
		return fmt.Errorf("redis client not initialized")
	}
	ctx := context.Background()
	want := fmt.Sprint(userID)

	var cursor uint64
	for {
		keys, next, err := client.Scan(ctx, cursor, tokenPrefix+"*", 200).Result()
		if err != nil {
			return fmt.Errorf("error scanning tokens: %v", err)
		}
		for _, key := range keys {
			val, err := client.Get(ctx, key).Result()
			if err != nil || val != want {
				continue
			}
			if err := client.Del(ctx, key).Err(); err != nil {
				return fmt.Errorf("error invalidating token: %v", err)
			}
		}
		cursor = next
		if cursor == 0 {
			return nil
		}
	}
}

// ExtractTokenFromHeader extracts JWT token from Authorization header
func ExtractTokenFromHeader(authHeader string) (string, error) {
	const bearerPrefix = "Bearer "
	if len(authHeader) < len(bearerPrefix) || authHeader[:len(bearerPrefix)] != bearerPrefix {
		return "", fmt.Errorf("invalid authorization header format")
	}
	token := strings.TrimSpace(authHeader[len(bearerPrefix):])
	if token == "" {
		return "", fmt.Errorf("token is empty")
	}
	return token, nil
}

// GetUserIDFromToken extracts user ID from JWT token
func GetUserIDFromToken(token string) (uint, error) {
	jwt, err := crypt.DecodeJwt(token)
	if err != nil {
		return 0, fmt.Errorf("error decoding token: %v", err)
	}

	claimsMap, ok := jwt["user"].(map[string]interface{})
	if !ok {
		return 0, fmt.Errorf("invalid token claims")
	}

	var userID uint
	switch v := claimsMap["ID"].(type) {
	case float64:
		userID = uint(v)
	case int:
		userID = uint(v)
	case uint:
		userID = v
	default:
		return 0, fmt.Errorf("invalid user ID type in JWT")
	}

	return userID, nil
}
