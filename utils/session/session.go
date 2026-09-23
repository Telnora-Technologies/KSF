// Package session holds the rules for how long a sign-in lasts and when it is quietly
// renewed. A sign-in pass (token) lasts Lifetime. While the app is being used, once the
// pass is RenewAfter old, the server hands over a fresh one with the next answer, so
// work is never cut off by a timer. The chain of renewals can run for at most
// MaxSession (default 12 hours) from the moment of the real password sign-in; after
// that the person signs in again.
package session

import (
	"os"
	"strconv"
	"time"
)

const (
	// Lifetime is how long one pass is valid.
	Lifetime = 30 * time.Minute
	// RenewAfter is how old a pass must be before the server offers a fresh one.
	RenewAfter = 15 * time.Minute
	// OldPassGrace is how much longer the replaced pass keeps working, so requests that
	// are already on their way with it do not fail.
	OldPassGrace = 2 * time.Minute
	// minUseful: a renewal that would last less than this is not worth issuing.
	minUseful = time.Minute

	defaultMaxSessionHours = 12
)

// MaxSession is the longest a session may last from the real sign-in, including all
// renewals. Set MAX_SESSION_HOURS to change it (default 12).
func MaxSession() time.Duration {
	if v, err := strconv.Atoi(os.Getenv("MAX_SESSION_HOURS")); err == nil && v > 0 {
		return time.Duration(v) * time.Hour
	}
	return defaultMaxSessionHours * time.Hour
}

// Decision is what to do about a pass presented right now.
type Decision struct {
	Renew     bool
	NewExpiry time.Time // when the fresh pass expires (only when Renew)
}

// Decide says whether to issue a fresh pass. issuedAt is when the presented pass was
// made, originalAt when the person really signed in with their password, and
// currentExpiry when the presented pass expires.
func Decide(now, issuedAt, originalAt, currentExpiry time.Time, max time.Duration) Decision {
	limit := originalAt.Add(max)
	if !now.Before(limit) {
		return Decision{} // the day's limit has passed: no more renewals
	}
	if now.Sub(issuedAt) < RenewAfter {
		return Decision{} // still fresh
	}
	expiry := now.Add(Lifetime)
	if expiry.After(limit) {
		expiry = limit // never run past the limit
	}
	// Not worth it if the new pass would barely outlast the one already held.
	if expiry.Sub(now) < minUseful || !expiry.After(currentExpiry) {
		return Decision{}
	}
	return Decision{Renew: true, NewExpiry: expiry}
}
