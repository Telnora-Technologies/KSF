package usecase

import (
	"strings"
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
)

func person(id uint, first, last, user string) userModel.Users {
	return userModel.Users{ID: id, Firstname: first, Lastname: last, UserName: user}
}

func TestAuditPersonNames(t *testing.T) {
	cases := []struct {
		u    userModel.Users
		want string
	}{
		{person(1, "Grace", "Mensah", "grace.m"), "Grace Mensah (grace.m)"},
		{person(2, "Kofi", "", ""), "Kofi"},
		{person(3, "", "", "kofi.a"), "kofi.a"},
		{person(4, "", "", ""), "user #4"},
	}
	for _, c := range cases {
		if got := AuditPerson(c.u); got != c.want {
			t.Errorf("AuditPerson(%+v) = %q, want %q", c.u, got, c.want)
		}
	}
}

func TestProfileChangesNamesFieldsNotValues(t *testing.T) {
	oldMail, newMail := "a@x.org", "b@x.org"
	before := userModel.Users{Firstname: "Ada", Lastname: "L", Contact: "0700", Email: &oldMail, Status: "active", Photo: "OLDPHOTO", Rank: "Sgt"}
	after := before
	after.Firstname = "Adaeze"
	after.Contact = "0711"
	after.Email = &newMail
	after.Photo = "NEWPHOTO"
	after.Status = "suspended"

	got := strings.Join(profileChanges(before, after), " | ")
	for _, want := range []string{"first name", "contact", "email", "photo", "status (active to suspended)"} {
		if !strings.Contains(got, want) {
			t.Errorf("missing %q in %q", want, got)
		}
	}
	for _, leak := range []string{"0711", "0700", "b@x.org", "a@x.org", "NEWPHOTO", "OLDPHOTO", "Adaeze"} {
		if strings.Contains(got, leak) {
			t.Errorf("the audit text leaks a value %q: %q", leak, got)
		}
	}
	if strings.Contains(got, "last name") || strings.Contains(got, "rank") {
		t.Errorf("unchanged fields listed: %q", got)
	}
	if len(profileChanges(before, before)) != 0 {
		t.Error("no change should list nothing")
	}
}

func TestProfileUpdateTextNamesBothPeople(t *testing.T) {
	admin := person(1, "Grace", "Mensah", "grace.m")
	target := person(2, "Kofi", "A", "kofi.a")

	text := profileUpdateText(admin, target, []string{"contact"})
	if !strings.Contains(text, "Grace Mensah (grace.m) edited the profile of Kofi A (kofi.a): contact") {
		t.Errorf("unexpected text: %q", text)
	}
	self := profileUpdateText(admin, admin, []string{"photo"})
	if !strings.Contains(self, "edited their own profile: photo") {
		t.Errorf("unexpected self text: %q", self)
	}
	if !strings.HasSuffix(profileUpdateText(admin, target, nil), ": nothing") {
		t.Error("an edit that changed nothing should say so")
	}
}

func TestRoleNamesText(t *testing.T) {
	roles := []userModel.Roles{{ID: 1, Name: userModel.ROLE_ADMIN}, {ID: 2, Name: userModel.ROLE_MONITORING}}
	if got := roleNamesText([]uint{1, 2}, roles); got != "admin, monitoring_evaluation" {
		t.Errorf("got %q", got)
	}
	if got := roleNamesText(nil, roles); got != "no Admin or M&E role" {
		t.Errorf("got %q", got)
	}
	if got := roleNamesText([]uint{99}, roles); got != "no Admin or M&E role" {
		t.Errorf("an unknown id should not be named, got %q", got)
	}
}
