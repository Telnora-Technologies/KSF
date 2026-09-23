package usecase

import (
	"errors"
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
)

func adminUser(id uint) userModel.Users {
	role := &userModel.Roles{Name: userModel.ROLE_ADMIN}
	return userModel.Users{ID: id, Roles: []userModel.UserRoles{{Role: role}}}
}

func TestOnlyAdminChangesNameAndRank(t *testing.T) {
	current := userModel.Users{ID: 7, Firstname: "Kofi", Lastname: "Asante", Rank: "Sergeant"}
	self := userModel.Users{ID: 7}
	admin := adminUser(1)

	refused := []userModel.UserRequest{
		{Firstname: "Kofi-Colonel"},
		{Lastname: "Mensah"},
		{Rank: "Colonel"},
		{Firstname: "Kofi", Lastname: "Asante", Rank: "Colonel"}, // one changed field is enough
	}
	for _, r := range refused {
		err := authorizeIdentityChange(self, current, r)
		if err == nil {
			t.Errorf("a normal person changed their own name or rank: %+v", r)
		} else if !errors.Is(err, ErrForbidden) {
			t.Errorf("the refusal must be a 403 (ErrForbidden), got %v", err)
		}
	}

	allowed := []userModel.UserRequest{
		{},
		{Firstname: "Kofi", Lastname: "Asante", Rank: "Sergeant"}, // same values sent back
		{Contact: "0700111222"},
		{Email: "kofi@place.com"},
		{Photo: "https://img/x.jpg"},
		{Firstname: "", Lastname: "", Rank: "", Contact: "0700"}, // blank means "not sent"
	}
	for _, r := range allowed {
		if err := authorizeIdentityChange(self, current, r); err != nil {
			t.Errorf("a normal person was refused for %+v: %v", r, err)
		}
	}

	// An Admin may change anyone's, including their own.
	for _, r := range refused {
		if err := authorizeIdentityChange(admin, current, r); err != nil {
			t.Errorf("an Admin was refused for %+v: %v", r, err)
		}
	}
	if err := authorizeIdentityChange(adminUser(7), current, userModel.UserRequest{Rank: "Major"}); err != nil {
		t.Errorf("an Admin editing their own rank was refused: %v", err)
	}
}
