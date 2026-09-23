package usecase

import (
	"reflect"
	"strings"
	"testing"

	operationsModel "github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

func reporter(id uint, roles ...userModel.Role) userModel.Users {
	u := userModel.Users{}
	u.ID = id
	for _, r := range roles {
		role := r
		u.Roles = append(u.Roles, userModel.UserRoles{Role: &userModel.Roles{Name: role}})
	}
	return u
}

func activeOp(id uint) operationsModel.Operations {
	return operationsModel.Operations{ID: id, Status: operationsModel.OperationStatusActive}
}

// A report may only be filed against an active operation the reporter belongs
// to (roster / command), except Admin and M&E who work across operations.
func TestReportOperationAllowed(t *testing.T) {
	ended := operationsModel.Operations{ID: 5, Status: operationsModel.OperationStatusArchived}

	tests := []struct {
		name       string
		op         operationsModel.Operations
		user       userModel.Users
		candidates []uint
		wantErr    bool
	}{
		{"rostered on that operation", activeOp(5), reporter(10, userModel.ROLE_SURVEILLANCE), []uint{5}, false},
		{"rostered on two operations, names one of them", activeOp(6), reporter(10, userModel.ROLE_SURVEILLANCE), []uint{5, 6}, false},
		{"NOT rostered on that operation", activeOp(7), reporter(10, userModel.ROLE_SURVEILLANCE), []uint{5, 6}, true},
		{"rostered nowhere", activeOp(5), reporter(10, userModel.ROLE_SURVEILLANCE), nil, true},
		{"operation is not active", ended, reporter(10, userModel.ROLE_SURVEILLANCE), []uint{5}, true},
		{"admin may file against any active operation", activeOp(9), reporter(1, userModel.ROLE_ADMIN), nil, false},
		{"M&E may file against any active operation", activeOp(9), reporter(2, userModel.ROLE_MONITORING), nil, false},
		{"admin still cannot use an ended operation", ended, reporter(1, userModel.ROLE_ADMIN), nil, true},
		{"gideon commanding it (candidate list includes it)", activeOp(3), reporter(4, userModel.ROLE_GIDEON), []uint{3}, false},
		{"gideon NOT commanding it", activeOp(8), reporter(4, userModel.ROLE_GIDEON), []uint{3}, true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := reportOperationAllowed(tc.op, tc.user, tc.candidates)
			if tc.wantErr && err == nil {
				t.Fatalf("expected an error, got nil")
			}
			if !tc.wantErr && err != nil {
				t.Fatalf("expected no error, got %v", err)
			}
		})
	}
}

// STRICT rule: no operation, no report. Exactly one candidate links
// automatically; several must be chosen; none is refused - with a message that
// says whether nothing is active or the reporter is simply not on an operation.
func TestDecideReportOperation(t *testing.T) {
	tests := []struct {
		name       string
		candidates []uint
		anyActive  bool
		wantID     uint
		wantErr    string
	}{
		{"exactly one operation links automatically", []uint{5}, true, 5, ""},
		{"two operations must be chosen", []uint{5, 6}, true, 0, "more than one active operation"},
		{"three operations must be chosen", []uint{5, 6, 7}, true, 0, "more than one active operation"},
		{"nothing is active anywhere", nil, false, 0, "no active operation right now"},
		{"operations exist but the reporter is on none", nil, true, 0, "not on an active operation"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			id, err := decideReportOperation(tc.candidates, tc.anyActive)
			if tc.wantErr == "" {
				if err != nil || id != tc.wantID {
					t.Fatalf("want id %d and no error, got id %d, err %v", tc.wantID, id, err)
				}
				return
			}
			if err == nil {
				t.Fatalf("expected an error containing %q, got nil (id %d)", tc.wantErr, id)
			}
			if !strings.Contains(err.Error(), tc.wantErr) {
				t.Fatalf("error %q does not contain %q", err.Error(), tc.wantErr)
			}
		})
	}
}

func TestUniqueIds(t *testing.T) {
	got := uniqueIds([]uint{3, 1, 3}, nil, []uint{2, 1, 4})
	want := []uint{3, 1, 2, 4}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
	if got := uniqueIds(); len(got) != 0 {
		t.Fatalf("empty input should give empty output, got %v", got)
	}
}
