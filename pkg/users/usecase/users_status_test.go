package usecase

import (
	"errors"
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
)

func actorWithRole(id uint, role userModel.Role) userModel.Users {
	u := userModel.Users{}
	u.ID = id
	if role != "" {
		u.Roles = []userModel.UserRoles{{Role: &userModel.Roles{Name: role}}}
	}
	return u
}

func TestAuthorizeStatusChange(t *testing.T) {
	tests := []struct {
		name      string
		actor     userModel.Users
		target    uint
		current   string
		requested string
		wantErr   bool
	}{
		{"plain user cannot reactivate themselves", actorWithRole(5, ""), 5, "suspended", "active", true},
		{"plain user cannot deactivate themselves", actorWithRole(5, ""), 5, "active", "inactive", true},
		{"resending the same status is a no-op", actorWithRole(5, ""), 5, "active", "active", false},
		{"no status requested", actorWithRole(5, ""), 5, "active", "", false},
		{"editing someone else is left to AuthorizeAccountChange", actorWithRole(5, ""), 9, "active", "suspended", false},
		{"admin may change their own status", actorWithRole(5, userModel.ROLE_ADMIN), 5, "active", "inactive", false},
		{"gideon cannot change their own status", actorWithRole(5, userModel.ROLE_GIDEON), 5, "suspended", "active", true},
		{"unit head cannot reactivate themselves", actorWithRole(5, userModel.ROLE_UNIT_HEAD), 5, "suspended", "active", true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := authorizeStatusChange(tc.actor, tc.target, tc.current, tc.requested)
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
