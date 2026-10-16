// Package ratelimit is a small in-memory limiter: "at most N hits per key in a time window". It is used to keep
// public (no sign-in) addresses from being hammered or guessed at. State lives in this server process only; a
// restart gives everybody a fresh allowance, which is acceptable for this purpose.
package ratelimit

import (
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

// Limiter allows at most Max hits per key within Window (a sliding window).
type Limiter struct {
	Max    int
	Window time.Duration

	mu     sync.Mutex
	hits   map[string][]time.Time
	nextGC time.Time
	now    func() time.Time
}

// New makes a limiter.
func New(max int, window time.Duration) *Limiter {
	return &Limiter{Max: max, Window: window, hits: map[string][]time.Time{}, now: time.Now}
}

// SetClockForTest replaces the clock.
func (l *Limiter) SetClockForTest(f func() time.Time) { l.mu.Lock(); l.now = f; l.mu.Unlock() }

// Reset forgets every hit (used by tests).
func (l *Limiter) Reset() { l.mu.Lock(); l.hits = map[string][]time.Time{}; l.mu.Unlock() }

// Allow records one hit for the key and says whether it is within the limit. A refused hit is not recorded, so a
// caller who waits is let in again as soon as old hits leave the window.
func (l *Limiter) Allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	t := l.now()
	cut := t.Add(-l.Window)
	if t.After(l.nextGC) {
		for k, list := range l.hits {
			if len(list) == 0 || !list[len(list)-1].After(cut) {
				delete(l.hits, k)
			}
		}
		l.nextGC = t.Add(l.Window)
	}
	list := l.hits[key]
	keep := list[:0]
	for _, h := range list {
		if h.After(cut) {
			keep = append(keep, h)
		}
	}
	if len(keep) >= l.Max {
		l.hits[key] = keep
		return false
	}
	l.hits[key] = append(keep, t)
	return true
}

// ClientIP is the address of the person asking. The server sits behind a proxy that appends the real address to
// X-Forwarded-For, so the LAST entry is the one the proxy saw; anything a caller typed earlier in the list is
// ignored. Without that header the direct connection address is used.
func ClientIP(r *http.Request) string {
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		parts := strings.Split(xff, ",")
		if ip := strings.TrimSpace(parts[len(parts)-1]); ip != "" {
			return ip
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}
