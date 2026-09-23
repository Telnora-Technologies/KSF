package usecase

import (
	"context"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
)

// Sign-in guessing limit. Five wrong sign-ins for the same username within 15
// minutes lock THAT username for 15 minutes; even the right password is refused
// while it is locked. A correct sign-in clears the count. It is keyed on the
// username, not the phone's address: behind the server's proxy every phone
// shares one address, so an address limit would lock everybody out at once.
const (
	maxFailedLogins   = 5
	failedLoginWindow = 15 * time.Minute
	loginLockDuration = 15 * time.Minute
)

// ErrTooManyLoginAttempts marks a sign-in refused because the username is
// temporarily locked. Callers map it to 429.
var ErrTooManyLoginAttempts = errors.New("too many failed sign-in attempts")

type tooManyAttemptsError struct {
	retryAfter time.Duration
}

func (e tooManyAttemptsError) Error() string {
	minutes := int((e.retryAfter + time.Minute - 1) / time.Minute)
	if minutes < 1 {
		minutes = 1
	}
	unit := "minutes"
	if minutes == 1 {
		unit = "minute"
	}
	return fmt.Sprintf("Too many failed sign-in attempts. Try again in %d %s.", minutes, unit)
}

func (e tooManyAttemptsError) Is(target error) bool { return target == ErrTooManyLoginAttempts }

// LoginRetryAfter reports how long a locked-out person must wait, if err is a
// sign-in lock (so the HTTP layer can send a Retry-After header).
func LoginRetryAfter(err error) (time.Duration, bool) {
	var e tooManyAttemptsError
	if errors.As(err, &e) {
		return e.retryAfter, true
	}
	return 0, false
}

// loginCounterStore is the small piece of storage the guard needs, so the rules
// can be tested without Redis. Keys are already normalised by the guard.
type loginCounterStore interface {
	// IncrementFailures adds one to the failure count for key, starting the
	// counting window on the first failure, and returns the new count.
	IncrementFailures(key string, window time.Duration) (int64, error)
	ClearFailures(key string) error
	SetLock(key string, d time.Duration) error
	// LockRemaining returns how long key stays locked (0 = not locked).
	LockRemaining(key string) (time.Duration, error)
}

type loginGuard struct {
	store       loginCounterStore
	maxFailures int64
	window      time.Duration
	lockFor     time.Duration
}

// normalizeLoginKey makes "Admin", "ADMIN" and " admin " the same username, as
// the database already treats them; otherwise changing the case would dodge the
// limit.
func normalizeLoginKey(username string) string {
	return strings.ToLower(strings.TrimSpace(username))
}

// Check returns a lock error if this username is currently locked. A storage
// failure never blocks sign-in (the guard fails open and logs).
func (g loginGuard) Check(username string) error {
	remaining, err := g.store.LockRemaining(normalizeLoginKey(username))
	if err != nil {
		log.Println("loginGuard.Check: could not read the lock (allowing sign-in):", err)
		return nil
	}
	if remaining > 0 {
		return tooManyAttemptsError{retryAfter: remaining}
	}
	return nil
}

// RecordFailure counts one wrong sign-in. When it reaches the limit the username
// is locked and the returned error says so; otherwise it returns nil.
func (g loginGuard) RecordFailure(username string) error {
	key := normalizeLoginKey(username)
	n, err := g.store.IncrementFailures(key, g.window)
	if err != nil {
		log.Println("loginGuard.RecordFailure: could not count the failure:", err)
		return nil
	}
	if n < g.maxFailures {
		return nil
	}
	if err := g.store.SetLock(key, g.lockFor); err != nil {
		log.Println("loginGuard.RecordFailure: could not set the lock:", err)
		return nil
	}
	_ = g.store.ClearFailures(key)
	return tooManyAttemptsError{retryAfter: g.lockFor}
}

// Clear forgets earlier wrong sign-ins after a correct one.
func (g loginGuard) Clear(username string) {
	if err := g.store.ClearFailures(normalizeLoginKey(username)); err != nil {
		log.Println("loginGuard.Clear: could not clear the count:", err)
	}
}

// redisLoginStore keeps the counts and locks in the Redis that already holds
// the sign-in sessions. Both keys expire on their own.
type redisLoginStore struct{}

const (
	loginFailPrefix = "login_fail:"
	loginLockPrefix = "login_lock:"
)

func (redisLoginStore) IncrementFailures(key string, window time.Duration) (int64, error) {
	client := database.GetRedisClient()
	if client == nil {
		return 0, errors.New("redis client not initialized")
	}
	ctx := context.Background()
	n, err := client.Incr(ctx, loginFailPrefix+key).Result()
	if err != nil {
		return 0, err
	}
	if n == 1 {
		if err := client.Expire(ctx, loginFailPrefix+key, window).Err(); err != nil {
			return n, err
		}
	}
	return n, nil
}

func (redisLoginStore) ClearFailures(key string) error {
	client := database.GetRedisClient()
	if client == nil {
		return errors.New("redis client not initialized")
	}
	return client.Del(context.Background(), loginFailPrefix+key).Err()
}

func (redisLoginStore) SetLock(key string, d time.Duration) error {
	client := database.GetRedisClient()
	if client == nil {
		return errors.New("redis client not initialized")
	}
	return client.Set(context.Background(), loginLockPrefix+key, "1", d).Err()
}

func (redisLoginStore) LockRemaining(key string) (time.Duration, error) {
	client := database.GetRedisClient()
	if client == nil {
		return 0, errors.New("redis client not initialized")
	}
	ttl, err := client.TTL(context.Background(), loginLockPrefix+key).Result()
	if err != nil {
		return 0, err
	}
	if ttl <= 0 { // -2: no such key, -1: no expiry set
		return 0, nil
	}
	return ttl, nil
}

var defaultLoginGuard = loginGuard{
	store:       redisLoginStore{},
	maxFailures: maxFailedLogins,
	window:      failedLoginWindow,
	lockFor:     loginLockDuration,
}
