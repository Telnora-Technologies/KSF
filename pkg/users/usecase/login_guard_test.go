package usecase

import (
	"errors"
	"strings"
	"testing"
	"time"
)

// fakeLoginStore is an in-memory stand-in for Redis: counts and locks, no clock.
type fakeLoginStore struct {
	counts  map[string]int64
	locks   map[string]time.Duration
	failing bool
}

func newFakeLoginStore() *fakeLoginStore {
	return &fakeLoginStore{counts: map[string]int64{}, locks: map[string]time.Duration{}}
}

func (f *fakeLoginStore) IncrementFailures(key string, _ time.Duration) (int64, error) {
	if f.failing {
		return 0, errors.New("store down")
	}
	f.counts[key]++
	return f.counts[key], nil
}
func (f *fakeLoginStore) ClearFailures(key string) error {
	if f.failing {
		return errors.New("store down")
	}
	delete(f.counts, key)
	return nil
}
func (f *fakeLoginStore) SetLock(key string, d time.Duration) error {
	if f.failing {
		return errors.New("store down")
	}
	f.locks[key] = d
	return nil
}
func (f *fakeLoginStore) LockRemaining(key string) (time.Duration, error) {
	if f.failing {
		return 0, errors.New("store down")
	}
	return f.locks[key], nil
}

func testGuard(store loginCounterStore) loginGuard {
	return loginGuard{store: store, maxFailures: 5, window: 15 * time.Minute, lockFor: 15 * time.Minute}
}

// Four wrong passwords are tolerated; the fifth locks the username, and while it
// is locked the guard refuses further attempts.
func TestLoginGuard_LocksOnTheFifthWrongPassword(t *testing.T) {
	g := testGuard(newFakeLoginStore())
	for i := 1; i <= 4; i++ {
		if err := g.RecordFailure("admin"); err != nil {
			t.Fatalf("failure %d must not lock yet, got %v", i, err)
		}
		if err := g.Check("admin"); err != nil {
			t.Fatalf("after %d failures the username must still be usable, got %v", i, err)
		}
	}
	err := g.RecordFailure("admin")
	if !errors.Is(err, ErrTooManyLoginAttempts) {
		t.Fatalf("the fifth failure must lock the username, got %v", err)
	}
	if err := g.Check("admin"); !errors.Is(err, ErrTooManyLoginAttempts) {
		t.Fatalf("a locked username must be refused, got %v", err)
	}
}

// A correct sign-in wipes the count, so an honest person who mistypes a few
// times is never locked out.
func TestLoginGuard_ACorrectSignInResetsTheCount(t *testing.T) {
	g := testGuard(newFakeLoginStore())
	for i := 0; i < 3; i++ {
		g.RecordFailure("admin")
	}
	g.Clear("admin")
	for i := 0; i < 4; i++ {
		if err := g.RecordFailure("admin"); err != nil {
			t.Fatalf("count should have restarted from zero, got %v on failure %d", err, i+1)
		}
	}
}

// "Admin", "ADMIN" and " admin " are the same username to the database, so they
// must share one count; otherwise changing the case would dodge the limit.
func TestLoginGuard_SameUsernameIgnoringCaseAndSpaces(t *testing.T) {
	g := testGuard(newFakeLoginStore())
	variants := []string{"admin", "Admin", "ADMIN", " admin", "admin "}
	var last error
	for _, v := range variants {
		last = g.RecordFailure(v)
	}
	if !errors.Is(last, ErrTooManyLoginAttempts) {
		t.Fatalf("five variants of one username must lock it, got %v", last)
	}
	if err := g.Check("aDmIn"); !errors.Is(err, ErrTooManyLoginAttempts) {
		t.Fatalf("every variant must be locked, got %v", err)
	}
}

// Locking one username must not affect anyone else.
func TestLoginGuard_UsernamesAreIndependent(t *testing.T) {
	g := testGuard(newFakeLoginStore())
	for i := 0; i < 5; i++ {
		g.RecordFailure("admin")
	}
	if err := g.Check("someone.else"); err != nil {
		t.Fatalf("another username must not be locked, got %v", err)
	}
}

// If the counter store is down, signing in must still work (fail open) - the
// guard must never become the reason nobody can sign in.
func TestLoginGuard_FailsOpenWhenStorageIsDown(t *testing.T) {
	store := newFakeLoginStore()
	store.failing = true
	g := testGuard(store)
	if err := g.Check("admin"); err != nil {
		t.Fatalf("Check must fail open, got %v", err)
	}
	if err := g.RecordFailure("admin"); err != nil {
		t.Fatalf("RecordFailure must fail open, got %v", err)
	}
	g.Clear("admin") // must not panic
}

// The message tells the person how long to wait, rounded UP, in plain words.
func TestTooManyAttemptsMessage(t *testing.T) {
	tests := []struct {
		wait time.Duration
		want string
	}{
		{15 * time.Minute, "Try again in 15 minutes."},
		{14*time.Minute + 10*time.Second, "Try again in 15 minutes."},
		{time.Minute, "Try again in 1 minute."},
		{30 * time.Second, "Try again in 1 minute."},
		{0, "Try again in 1 minute."},
	}
	for _, tc := range tests {
		got := tooManyAttemptsError{retryAfter: tc.wait}.Error()
		if !strings.Contains(got, tc.want) {
			t.Errorf("wait %v: %q does not contain %q", tc.wait, got, tc.want)
		}
	}
}

func TestLoginRetryAfter(t *testing.T) {
	wait, ok := LoginRetryAfter(tooManyAttemptsError{retryAfter: 7 * time.Minute})
	if !ok || wait != 7*time.Minute {
		t.Fatalf("got %v %v", wait, ok)
	}
	if _, ok := LoginRetryAfter(errors.New("invalid username or password")); ok {
		t.Fatalf("an ordinary error is not a lock")
	}
}
