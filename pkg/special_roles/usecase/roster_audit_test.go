package usecase

import (
	"strings"
	"testing"

	operationsModel "github.com/ksf-service/pkg/operations/model"
	"github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

func TestRosterAuditTextNamesEveryone(t *testing.T) {
	admin := userModel.Users{ID: 1, Firstname: "Grace", Lastname: "Mensah", UserName: "grace.m"}
	a := model.SpecialRoleAssignment{
		Role:        "access_control",
		UserID:      7,
		OperationID: 3,
		User:        &userModel.Users{ID: 7, Firstname: "Kofi", Lastname: "A", UserName: "kofi.a"},
		Operation:   &operationsModel.Operations{ID: 3, Name: "Harvest Gala"},
	}
	got := rosterAuditText(admin, a, "added to the roster:")
	want := `Grace Mensah (grace.m) added to the roster: Kofi A (kofi.a) (operation "Harvest Gala", access_control)`
	if got != want {
		t.Errorf("got  %q\nwant %q", got, want)
	}
}

func TestRosterAuditTextSurvivesMissingNames(t *testing.T) {
	admin := userModel.Users{ID: 1, UserName: "grace.m"}
	got := rosterAuditText(admin, model.SpecialRoleAssignment{Role: "surveillance", UserID: 9, OperationID: 4}, "removed from the roster:")
	if !strings.Contains(got, "user #9") || !strings.Contains(got, "operation #4") {
		t.Errorf("fallbacks missing: %q", got)
	}
}
