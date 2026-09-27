package usecase

import (
	"testing"

	"github.com/ksf-service/pkg/Broadcast/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

func withRoles(roles ...userModel.Role) userModel.Users {
	u := userModel.Users{ID: 7}
	for _, r := range roles {
		u.Roles = append(u.Roles, userModel.UserRoles{Role: &userModel.Roles{Name: r}})
	}
	return u
}

func roleTarget(r userModel.Role) model.BroadcastTarget {
	s := string(r)
	return model.BroadcastTarget{RoleName: &s}
}

func TestIsFieldAlert(t *testing.T) {
	userId := uint(3)
	cases := []struct {
		name string
		item model.Broadcast
		user userModel.Users
		want bool
	}{
		{"field officer emergency to everyone", model.Broadcast{Type: "emergency"}, withRoles(userModel.ROLE_ACCESS_CONTROL), true},
		{"field officer plain text to everyone", model.Broadcast{Type: "text"}, withRoles(userModel.ROLE_ACCESS_CONTROL), false},
		// B1b: transport staff now get the same personal alert path.
		{"transport dispatcher emergency to everyone", model.Broadcast{Type: "emergency"}, withRoles(userModel.ROLE_TRANSPORT_DISPATCHER), true},
		{"transport coordinator emergency to everyone", model.Broadcast{Type: "emergency"}, withRoles(userModel.ROLE_TRANSPORT_COORDINATOR), true},
		{"transport conductor emergency to everyone", model.Broadcast{Type: "emergency"}, withRoles(userModel.ROLE_TRANSPORT_CONDUCTOR), true},
		{"transport lead emergency to everyone", model.Broadcast{Type: "emergency"}, withRoles(userModel.ROLE_TRANSPORT_LEAD), true},
		{"transport dispatcher notifies admin", model.Broadcast{Type: "text", Targets: []model.BroadcastTarget{roleTarget(userModel.ROLE_ADMIN)}}, withRoles(userModel.ROLE_TRANSPORT_DISPATCHER), true},
		{"field officer notifies admin", model.Broadcast{Type: "text", Targets: []model.BroadcastTarget{roleTarget(userModel.ROLE_ADMIN)}}, withRoles(userModel.ROLE_CROWD_CONTROL), true},
		{"field officer notifies gideon and qrf", model.Broadcast{Type: "text", Targets: []model.BroadcastTarget{roleTarget(userModel.ROLE_GIDEON), roleTarget(userModel.ROLE_QUICK_RESPONSE)}}, withRoles(userModel.ROLE_SURVEILLANCE), true},
		{"field officer notifies a role outside the command tier", model.Broadcast{Type: "text", Targets: []model.BroadcastTarget{roleTarget(userModel.ROLE_CROWD_CONTROL)}}, withRoles(userModel.ROLE_ACCESS_CONTROL), false},
		{"field officer names a person", model.Broadcast{Type: "text", Targets: []model.BroadcastTarget{{UserId: &userId}}}, withRoles(userModel.ROLE_ACCESS_CONTROL), false},
		{"admin is not a field alert (unrestricted path)", model.Broadcast{Type: "emergency"}, withRoles(userModel.ROLE_ADMIN, userModel.ROLE_ACCESS_CONTROL), false},
		{"non-field role", model.Broadcast{Type: "emergency"}, withRoles(userModel.ROLE_MONITORING), false},
		{"no roles", model.Broadcast{Type: "emergency"}, withRoles(), false},
	}
	for _, c := range cases {
		if got := isFieldAlert(c.item, c.user); got != c.want {
			t.Errorf("%s: isFieldAlert = %v, want %v", c.name, got, c.want)
		}
	}
}

func TestIsGideonEmergency(t *testing.T) {
	cases := []struct {
		name string
		item model.Broadcast
		user userModel.Users
		want bool
	}{
		{"gideon emergency to everyone", model.Broadcast{Type: "emergency"}, withRoles(userModel.ROLE_GIDEON), true},
		{"gideon plain text", model.Broadcast{Type: "text"}, withRoles(userModel.ROLE_GIDEON), false},
		{"gideon emergency with a target", model.Broadcast{Type: "emergency", Targets: []model.BroadcastTarget{roleTarget(userModel.ROLE_ADMIN)}}, withRoles(userModel.ROLE_GIDEON), false},
		{"admin who is also gideon stays unrestricted", model.Broadcast{Type: "emergency"}, withRoles(userModel.ROLE_ADMIN, userModel.ROLE_GIDEON), false},
		{"field officer is not a gideon", model.Broadcast{Type: "emergency"}, withRoles(userModel.ROLE_ACCESS_CONTROL), false},
	}
	for _, c := range cases {
		if got := isGideonEmergency(c.item, c.user); got != c.want {
			t.Errorf("%s: isGideonEmergency = %v, want %v", c.name, got, c.want)
		}
	}
}

func TestAlertWithRecipientsAddressesExactlyThosePeople(t *testing.T) {
	in := model.Broadcast{Title: "SOS", Type: "emergency", Targets: []model.BroadcastTarget{roleTarget(userModel.ROLE_ADMIN)}}
	out := alertWithRecipients(in, []uint{4, 8})
	if len(out.Targets) != 2 {
		t.Fatalf("want 2 targets, got %d", len(out.Targets))
	}
	for i, want := range []uint{4, 8} {
		got := out.Targets[i]
		if got.UserId == nil || *got.UserId != want || got.RoleName != nil {
			t.Errorf("target %d should be exactly user %d, got %+v", i, want, got)
		}
	}
	if out.Title != "SOS" || out.Type != "emergency" {
		t.Errorf("title/type must be kept, got %q/%q", out.Title, out.Type)
	}
}
