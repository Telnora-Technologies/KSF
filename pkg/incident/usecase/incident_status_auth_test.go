package usecase

import (
	"errors"
	"strings"
	"testing"

	"github.com/ksf-service/pkg/incident/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
)

// stubLookups replaces the two database lookups for one test and restores them.
func stubLookups(t *testing.T, gideonInScope, rosterLead bool, lookupErr error) {
	t.Helper()
	oldG, oldR := incidentInGideonScope, rosterLeadOfReporter
	incidentInGideonScope = func(model.Incident, userModel.Users) (bool, error) { return gideonInScope, lookupErr }
	rosterLeadOfReporter = func(uint, uint, uint) (bool, error) { return rosterLead, lookupErr }
	t.Cleanup(func() { incidentInGideonScope, rosterLeadOfReporter = oldG, oldR })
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
		wantErr    bool
	}{
		{"admin", report, reporter(1, userModel.ROLE_ADMIN), false, false, false},
		{"the person it is assigned to", assigned, reporter(20, userModel.ROLE_QUICK_RESPONSE), false, false, false},
		{"gideon of this operation", report, reporter(2, userModel.ROLE_GIDEON), true, false, false},
		{"gideon of ANOTHER operation", report, reporter(2, userModel.ROLE_GIDEON), false, false, true},
		{"reporter's team lead", report, reporter(30), false, true, false},
		// C2c: a plain Unit Head with no other relation to this report is no
		// longer a valid path - Team Lead (above) is the real, permanent
		// equivalent now.
		{"reporter's unit head, no longer honored", report, reporter(31), false, false, true},
		{"the reporter themselves", report, reporter(9, userModel.ROLE_SURVEILLANCE), false, false, true},
		{"unrelated field worker", report, reporter(40, userModel.ROLE_SURVEILLANCE), false, false, true},
		{"person with no role", report, reporter(41), false, false, true},
		{"M&E only reads", report, reporter(42, userModel.ROLE_MONITORING), false, false, true},
		{"assigned to someone else, not me", assigned, reporter(43, userModel.ROLE_QUICK_RESPONSE), false, false, true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			stubLookups(t, tc.gideon, tc.rosterLead, nil)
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
	stubLookups(t, false, false, errors.New("db down"))
	err := authorizeManageIncident(model.Incident{ID: 1, CreatorId: 9, OperationId: opID(4)}, reporter(40, userModel.ROLE_SURVEILLANCE))
	if err == nil {
		t.Fatalf("must not allow the change when a check cannot be made")
	}
}

// A report with no operation and no creator record cannot be managed by an
// ordinary person through the roster lookup.
func TestAuthorizeManageIncident_NoOperation(t *testing.T) {
	stubLookups(t, false, true, nil) // even if the lead lookup said yes, it must not be asked
	called := false
	rosterLeadOfReporter = func(uint, uint, uint) (bool, error) { called = true; return true, nil }
	if err := authorizeManageIncident(model.Incident{ID: 1, CreatorId: 9, OperationId: nil}, reporter(30)); err == nil {
		t.Fatalf("an ordinary person must be refused on a report with no operation")
	}
	if called {
		t.Fatalf("the roster lookup must not run without an operation")
	}
}

// G2: the person a report is actually assigned to may always close it, even
// when they are also its own creator — a field officer who filed a report
// about something they then also handled themselves must not be refused
// just for being the reporter, when they're also the genuine assignee.
func TestAuthorizeCloseIncident_AssignedReporterCanCloseOwnReport(t *testing.T) {
	incident := model.Incident{ID: 1, CreatorId: 9, AssignedTo: 9}
	if err := authorizeCloseIncident(incident, reporter(9, userModel.ROLE_ACCESS_CONTROL)); err != nil {
		t.Fatalf("the assigned responder must be allowed to close their own report, got %v", err)
	}
}

// An ordinary reporter who is NOT the assignee is still refused, unchanged.
func TestAuthorizeCloseIncident_UnassignedReporterStillRefused(t *testing.T) {
	incident := model.Incident{ID: 1, CreatorId: 9, AssignedTo: 0}
	if err := authorizeCloseIncident(incident, reporter(9, userModel.ROLE_ACCESS_CONTROL)); err == nil {
		t.Fatalf("a reporter who isn't the assignee must still be refused")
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
