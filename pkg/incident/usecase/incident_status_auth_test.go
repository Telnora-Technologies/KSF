package usecase

import (
	"errors"
	"strings"
	"testing"

	"github.com/ksf-service/pkg/incident/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
)

// stubLookups replaces the three database lookups for one test and restores them.
func stubLookups(t *testing.T, gideonInScope, rosterLead, unitHead bool, lookupErr error) {
	t.Helper()
	oldG, oldR, oldU := incidentInGideonScope, rosterLeadOfReporter, unitHeadOfMember
	incidentInGideonScope = func(model.Incident, userModel.Users) (bool, error) { return gideonInScope, lookupErr }
	rosterLeadOfReporter = func(uint, uint, uint) (bool, error) { return rosterLead, lookupErr }
	unitHeadOfMember = func(uint, uint) (bool, error) { return unitHead, lookupErr }
	t.Cleanup(func() { incidentInGideonScope, rosterLeadOfReporter, unitHeadOfMember = oldG, oldR, oldU })
}

func opID(n uint) *uint { return &n }

// Only the people responsible for a report may change its status. Anyone else -
// including its own reporter, an unrelated field worker, a person with no role,
// and M&E - is refused.
func TestAuthorizeManageIncident(t *testing.T) {
	report := model.Incident{ID: 57, CreatorId: 9, OperationId: opID(4), AssignedTo: 0}
	assigned := model.Incident{ID: 58, CreatorId: 9, OperationId: opID(4), AssignedTo: 20}

	tests := []struct {
		name       string
		incident   model.Incident
		actor      userModel.Users
		gideon     bool // Gideon commands this report's operation
		rosterLead bool // actor is the reporter's team lead on that operation
		unitHead   bool
		wantErr    bool
	}{
		{"admin", report, reporter(1, userModel.ROLE_ADMIN), false, false, false, false},
		{"the person it is assigned to", assigned, reporter(20, userModel.ROLE_QUICK_RESPONSE), false, false, false, false},
		{"gideon of this operation", report, reporter(2, userModel.ROLE_GIDEON), true, false, false, false},
		{"gideon of ANOTHER operation", report, reporter(2, userModel.ROLE_GIDEON), false, false, false, true},
		{"reporter's team lead", report, reporter(30), false, true, false, false},
		{"reporter's unit head (legacy)", report, reporter(31), false, false, true, false},
		{"the reporter themselves", report, reporter(9, userModel.ROLE_SURVEILLANCE), false, false, false, true},
		{"unrelated field worker", report, reporter(40, userModel.ROLE_SURVEILLANCE), false, false, false, true},
		{"person with no role", report, reporter(41), false, false, false, true},
		{"M&E only reads", report, reporter(42, userModel.ROLE_MONITORING), false, false, false, true},
		{"assigned to someone else, not me", assigned, reporter(43, userModel.ROLE_QUICK_RESPONSE), false, false, false, true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			stubLookups(t, tc.gideon, tc.rosterLead, tc.unitHead, nil)
			err := authorizeManageIncident(tc.incident, tc.actor)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("expected a refusal, got nil")
				}
				if !errors.Is(err, userUsecase.ErrForbidden) {
					t.Fatalf("a refusal must be a 403-type error, got %v", err)
				}
				if !strings.Contains(err.Error(), "can't change the status of this report") {
					t.Fatalf("unhelpful message: %v", err)
				}
				return
			}
			if err != nil {
				t.Fatalf("expected to be allowed, got %v", err)
			}
		})
	}
}

// If a lookup fails, the change is NOT allowed (fail closed), and the error is
// reported rather than swallowed.
func TestAuthorizeManageIncident_LookupFailureBlocks(t *testing.T) {
	stubLookups(t, false, false, false, errors.New("db down"))
	err := authorizeManageIncident(model.Incident{ID: 1, CreatorId: 9, OperationId: opID(4)}, reporter(40, userModel.ROLE_SURVEILLANCE))
	if err == nil {
		t.Fatalf("must not allow the change when a check cannot be made")
	}
}

// A report with no operation and no creator record cannot be managed by an
// ordinary person through the roster lookup.
func TestAuthorizeManageIncident_NoOperation(t *testing.T) {
	stubLookups(t, false, true, false, nil) // even if the lead lookup said yes, it must not be asked
	called := false
	rosterLeadOfReporter = func(uint, uint, uint) (bool, error) { called = true; return true, nil }
	if err := authorizeManageIncident(model.Incident{ID: 1, CreatorId: 9, OperationId: nil}, reporter(30)); err == nil {
		t.Fatalf("an ordinary person must be refused on a report with no operation")
	}
	if called {
		t.Fatalf("the roster lookup must not run without an operation")
	}
}

// Only the four real statuses are accepted.
func TestValidateIncidentStatus(t *testing.T) {
	for _, ok := range []string{"Open", "In Progress", "Resolved", "Closed"} {
		if err := validateIncidentStatus(ok); err != nil {
			t.Errorf("%q must be valid: %v", ok, err)
		}
	}
	for _, bad := range []string{"", "open", "Pending", "CLOSED", "In  Progress", "Done", "'; drop table incidents;--"} {
		if err := validateIncidentStatus(bad); err == nil {
			t.Errorf("%q must be refused", bad)
		}
	}
}
