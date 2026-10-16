package ratelimit

import (
	"net/http/httptest"
	"testing"
	"time"
)

func TestLimiterSlidingWindow(t *testing.T) {
	now := time.Date(2026, 10, 16, 10, 0, 0, 0, time.UTC)
	l := New(3, time.Minute)
	l.SetClockForTest(func() time.Time { return now })
	for i := 0; i < 3; i++ {
		if !l.Allow("a") {
			t.Fatalf("hit %d should pass", i)
		}
	}
	if l.Allow("a") {
		t.Fatal("the 4th hit inside the minute must be refused")
	}
	if !l.Allow("b") {
		t.Fatal("another key has its own allowance")
	}
	now = now.Add(61 * time.Second)
	if !l.Allow("a") {
		t.Fatal("after the window the key is let in again")
	}
}

func TestRefusedHitsAreNotCounted(t *testing.T) {
	now := time.Now()
	l := New(1, time.Minute)
	l.SetClockForTest(func() time.Time { return now })
	l.Allow("k")
	for i := 0; i < 50; i++ {
		l.Allow("k") // refused each time
	}
	now = now.Add(61 * time.Second)
	if !l.Allow("k") {
		t.Fatal("hammering must not extend the wait")
	}
}

func TestOldKeysAreForgotten(t *testing.T) {
	now := time.Now()
	l := New(5, time.Minute)
	l.SetClockForTest(func() time.Time { return now })
	for i := 0; i < 100; i++ {
		l.Allow(string(rune('a'+i%26)) + string(rune(i)))
	}
	now = now.Add(3 * time.Minute)
	l.Allow("fresh")
	l.mu.Lock()
	n := len(l.hits)
	l.mu.Unlock()
	if n != 1 {
		t.Fatalf("old keys should have been dropped, have %d", n)
	}
}

func TestClientIPUsesLastForwardedEntry(t *testing.T) {
	r := httptest.NewRequest("GET", "/", nil)
	r.RemoteAddr = "10.0.0.5:4444"
	if got := ClientIP(r); got != "10.0.0.5" {
		t.Fatal(got)
	}
	r.Header.Set("X-Forwarded-For", "1.1.1.1, 2.2.2.2, 203.0.113.9")
	if got := ClientIP(r); got != "203.0.113.9" {
		t.Fatal("a caller-typed first entry must not win:", got)
	}
}
