package usecase

import (
	"encoding/json"
	"strings"
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
)

func TestRoleListNamesNoFormerHead(t *testing.T) {
	head := uint(9)
	roles := []userModel.Roles{
		{ID: 1, Name: userModel.ROLE_ADMIN, HeadUserId: &head,
			Head: &userModel.RoleHeadInfo{ID: 9, Firstname: "Kofi", Lastname: "A", Photo: "https://img/k.jpg"}},
		{ID: 2, Name: userModel.ROLE_MONITORING},
	}

	stripRoleHeads(roles)

	body, _ := json.Marshal(roles)
	text := string(body)
	for _, leak := range []string{"Kofi", "https://img/k.jpg", "head_user_id", "\"head\""} {
		if strings.Contains(text, leak) {
			t.Errorf("the role list still shows a former head (%q): %s", leak, text)
		}
	}
	if roles[0].ID != 1 || roles[0].Name != userModel.ROLE_ADMIN || roles[1].Name != userModel.ROLE_MONITORING {
		t.Error("the roles themselves must be kept")
	}
}
