package usecase

import (
	"testing"

	"github.com/ksf-service/pkg/Broadcast/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

func broadcastActor(roles ...userModel.Role) userModel.Users {
	u := userModel.Users{}
	u.ID = 7
	for _, r := range roles {
		role := r
		u.Roles = append(u.Roles, userModel.UserRoles{Role: &userModel.Roles{Name: role}})
	}
	return u
}

func TestValidateUserComposedBroadcast(t *testing.T) {
	adminRole := string(userModel.ROLE_ADMIN)
	userID := uint(11)

	tests := []struct {
		name    string
		actor   userModel.Users
		targets []model.BroadcastTarget
		wantErr bool
	}{
		{"gideon to specific rostered users is allowed", broadcastActor(userModel.ROLE_GIDEON),
			[]model.BroadcastTarget{{UserId: &userID}}, false},
		{"gideon may not target a whole role", broadcastActor(userModel.ROLE_GIDEON),
			[]model.BroadcastTarget{{RoleName: &adminRole}}, true},
		{"gideon may not mix a role into a user list", broadcastActor(userModel.ROLE_GIDEON),
			[]model.BroadcastTarget{{UserId: &userID}, {RoleName: &adminRole}}, true},
		{"gideon 'unit heads only' would reach nobody and is rejected", broadcastActor(userModel.ROLE_GIDEON),
			[]model.BroadcastTarget{{UnitHeadsOnly: true}}, true},
		{"admin may target a role", broadcastActor(userModel.ROLE_ADMIN),
			[]model.BroadcastTarget{{RoleName: &adminRole}}, false},
		{"a gideon who is also admin keeps admin reach", broadcastActor(userModel.ROLE_GIDEON, userModel.ROLE_ADMIN),
			[]model.BroadcastTarget{{RoleName: &adminRole}}, false},
		{"non-gideon is not affected here", broadcastActor(userModel.ROLE_UNIT_HEAD),
			[]model.BroadcastTarget{{UnitHeadsOnly: true}}, false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidateUserComposedBroadcast(model.Broadcast{Targets: tc.targets}, tc.actor)
			if tc.wantErr && err == nil {
				t.Fatalf("expected an error, got nil")
			}
			if !tc.wantErr && err != nil {
				t.Fatalf("expected no error, got %v", err)
			}
		})
	}
}
