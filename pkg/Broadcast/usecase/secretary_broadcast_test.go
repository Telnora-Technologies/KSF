package usecase

import (
	"testing"

	"github.com/ksf-service/pkg/Broadcast/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

func TestValidateSecretaryBroadcast(t *testing.T) {
	uid := uint(3)
	op := uint(2)
	blank := ""
	nonsense := "wizards"
	cases := []struct {
		name string
		item model.Broadcast
		ok   bool
	}{
		{"ordinary message to everyone", model.Broadcast{Type: "text"}, true},
		{"ordinary message to a role", model.Broadcast{Type: "text", Targets: []model.BroadcastTarget{roleTarget(userModel.ROLE_GIDEON)}}, true},
		{"emergency alert refused", model.Broadcast{Type: "emergency"}, false},
		{"voice message refused", model.Broadcast{Type: "audio"}, false},
		{"one person refused", model.Broadcast{Type: "text", Targets: []model.BroadcastTarget{{UserId: &uid}}}, false},
		{"an operation refused", model.Broadcast{Type: "text", Targets: []model.BroadcastTarget{{OperationId: &op}}}, false},
		{"team leads refused", model.Broadcast{Type: "text", Targets: []model.BroadcastTarget{{TeamLeadsOnly: true}}}, false},
		{"empty role refused", model.Broadcast{Type: "text", Targets: []model.BroadcastTarget{{RoleName: &blank}}}, false},
		{"unknown role refused", model.Broadcast{Type: "text", Targets: []model.BroadcastTarget{{RoleName: &nonsense}}}, false},
	}
	for _, c := range cases {
		err := ValidateSecretaryBroadcast(c.item)
		if (err == nil) != c.ok {
			t.Errorf("%s: err=%v, want ok=%v", c.name, err, c.ok)
		}
	}
	if err := ValidateSecretaryBroadcast(model.Broadcast{Type: "emergency"}); err == nil || err.Error() != SecretaryEmergencyRefusal {
		t.Errorf("the emergency refusal must be the plain sentence, got %v", err)
	}
}

func TestIsSecretaryBroadcast(t *testing.T) {
	text := model.Broadcast{Type: "text"}
	cases := []struct {
		name string
		item model.Broadcast
		user userModel.Users
		want bool
	}{
		{"secretary, ordinary, everyone", text, withRoles(userModel.ROLE_SECRETARIAT), true},
		{"secretary, emergency", model.Broadcast{Type: "emergency"}, withRoles(userModel.ROLE_SECRETARIAT), false},
		{"admin keeps the unrestricted path", text, withRoles(userModel.ROLE_ADMIN, userModel.ROLE_SECRETARIAT), false},
		{"other roles unchanged", text, withRoles(userModel.ROLE_MONITORING), false},
		{"gideon unchanged", text, withRoles(userModel.ROLE_GIDEON), false},
		{"no role", text, withRoles(), false},
	}
	for _, c := range cases {
		if got := isSecretaryBroadcast(c.item, c.user); got != c.want {
			t.Errorf("%s: got %v want %v", c.name, got, c.want)
		}
	}
	// The Secretary is not a field-response role, so the field-alert path never applies to them.
	if IsFieldResponseRole(withRoles(userModel.ROLE_SECRETARIAT)) {
		t.Error("the Secretary is not a field-response role")
	}
}
