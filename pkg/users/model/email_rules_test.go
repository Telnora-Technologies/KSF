package model

import "testing"

func TestCheckEmail(t *testing.T) {
	for _, ok := range []string{"", "name@place.com", "first.last+tag@sub.example.org", "a@b.co"} {
		if err := CheckEmail(ok); err != nil {
			t.Errorf("%q should be accepted: %v", ok, err)
		}
	}
	for _, bad := range []string{
		"name", "name@", "@place.com", "name@place", "name place@x.com",
		"Name <name@place.com>", " name@place.com", "name@place.com ", "a@b@c.com", "name@.com",
	} {
		if err := CheckEmail(bad); err == nil {
			t.Errorf("%q should be refused", bad)
		}
	}
}

func TestEmailCheckedOnEditAndAddUser(t *testing.T) {
	if err := (UserRequest{Email: "not-an-email"}).ValidateUpdateUser(); err == nil {
		t.Error("an edit with a bad email must be refused")
	}
	if err := (UserRequest{Email: "ok@place.com"}).ValidateUpdateUser(); err != nil {
		t.Errorf("an edit with a good email was refused: %v", err)
	}
	if err := (UserRequest{}).ValidateUpdateUser(); err != nil {
		t.Errorf("an edit with no email must still work: %v", err)
	}
	add := UserRequest{Firstname: "Ada", Lastname: "L", UserName: "ada.l", Password: "long-enough-1", Email: "bad"}
	if err := add.ValidateAdminCreateUser(); err == nil {
		t.Error("Add User with a bad email must be refused")
	}
	add.Email = "ada@place.com"
	if err := add.ValidateAdminCreateUser(); err != nil {
		t.Errorf("Add User with a good email was refused: %v", err)
	}
}
