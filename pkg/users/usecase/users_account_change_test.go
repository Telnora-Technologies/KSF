package usecase

import (
	"errors"
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
)

// Gideon is an operation-only role: it must have no authority to edit or
// delete other people's accounts. None of these cases reach the database.
func TestAuthorizeAccountChange(t *testing.T) {
	tests := []struct {
		name    string
		actor   userModel.Users
		target  uint
		wantErr bool
	}{
		{"admin may change any account", actorWithRole(1, userModel.ROLE_ADMIN), 9, false},
		{"admin may change their own account", actorWithRole(1, userModel.ROLE_ADMIN), 1, false},
		{"gideon cannot edit or delete another account", actorWithRole(2, userModel.ROLE_GIDEON), 9, true},
		{"gideon cannot touch an admin account", actorWithRole(2, userModel.ROLE_GIDEON), 1, true},
		{"gideon may still edit their own profile", actorWithRole(2, userModel.ROLE_GIDEON), 2, false},
		{"plain user cannot change another account", actorWithRole(3, ""), 9, true},
		{"plain user may edit their own profile", actorWithRole(3, ""), 3, false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := AuthorizeAccountChange(tc.actor, tc.target)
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
