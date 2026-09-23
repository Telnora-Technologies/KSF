package usecase

import (
	"errors"
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
)

// stubLookups replaces the database-backed lookups for one test and reports
// how often the Gideon roster was consulted.
func stubLookups(t *testing.T, roster []uint, rosterErr error, leadOf bool) *int {
	t.Helper()
	oldRoster, oldLead := gideonRosterLookup, groupLeadLookup
	calls := 0
	gideonRosterLookup = func(uint) ([]uint, error) {
		calls++
		return roster, rosterErr
	}
	groupLeadLookup = func(uint, uint) (bool, error) { return leadOf, nil }
	t.Cleanup(func() { gideonRosterLookup, groupLeadLookup = oldRoster, oldLead })
	return &calls
}

// A Gideon is operation-only: they may act on (and see) only the people
// rostered on an ACTIVE operation they command.
func TestAuthorizeActingOnUser_GideonIsScopedToTheirRoster(t *testing.T) {
	gideon := actorWithRole(2, userModel.ROLE_GIDEON)

	tests := []struct {
		name    string
		actor   userModel.Users
		target  uint
		roster  []uint
		wantErr bool
	}{
		{"admin may act on anyone", actorWithRole(1, userModel.ROLE_ADMIN), 9, nil, false},
		{"anyone may act on themselves", gideon, 2, nil, false},
		{"gideon may act on a rostered person", gideon, 11, []uint{10, 11}, false},
		{"gideon may NOT act on someone off the roster", gideon, 9, []uint{10, 11}, true},
		{"gideon with no active operation (empty roster) may not act on others", gideon, 9, nil, true},
		{"gideon may NOT act on an admin", gideon, 1, []uint{10, 11}, true},
		{"plain user may not act on others", actorWithRole(3, ""), 9, []uint{9}, true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			stubLookups(t, tc.roster, nil, false)
			err := AuthorizeActingOnUser(tc.actor, tc.target)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("expected an error, got nil")
				}
				if !errors.Is(err, ErrForbidden) {
					t.Fatalf("expected ErrForbidden, got %v", err)
				}
				return
			}
			if err != nil {
				t.Fatalf("expected no error, got %v", err)
			}
		})
	}
}

// The roster lookup must only run for a Gideon, and its failure must not be
// swallowed into an "allowed" answer.
func TestGideonRosterContains(t *testing.T) {
	t.Run("not a gideon: roster never consulted", func(t *testing.T) {
		calls := stubLookups(t, []uint{9}, nil, false)
		ok, err := gideonRosterContains(actorWithRole(3, ""), 9)
		if err != nil || ok {
			t.Fatalf("want (false, nil), got (%v, %v)", ok, err)
		}
		if *calls != 0 {
			t.Fatalf("roster consulted %d times for a non-Gideon", *calls)
		}
	})
	t.Run("lookup error is returned, not treated as allowed", func(t *testing.T) {
		stubLookups(t, nil, errors.New("db down"), false)
		ok, err := gideonRosterContains(actorWithRole(2, userModel.ROLE_GIDEON), 9)
		if err == nil || ok {
			t.Fatalf("want (false, error), got (%v, %v)", ok, err)
		}
	})
}
