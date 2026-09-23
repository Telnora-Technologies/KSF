package usecase

import (
	"reflect"
	"strings"
	"testing"

	"github.com/ksf-service/pkg/incident/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

// An ordinary person sees their own reports, reports assigned to them, and
// unclaimed reports ONLY on operations they are currently on. Unclaimed reports
// of other operations are never included.
func TestOrdinaryVisibleIncidentClause(t *testing.T) {
	where, args := ordinaryVisibleIncidentClause(7, nil)
	if strings.Contains(where, "assigned_to = 0") || strings.Contains(where, "operation_id") {
		t.Fatalf("with no active operation nothing unclaimed may be visible, got %q", where)
	}
	if !reflect.DeepEqual(args, []interface{}{uint(7), uint(7)}) {
		t.Fatalf("unexpected args %v", args)
	}

	where, args = ordinaryVisibleIncidentClause(7, []uint{3, 4})
	if !strings.Contains(where, "assigned_to = 0 AND operation_id IN ?") {
		t.Fatalf("unclaimed reports must be limited to the person's operations, got %q", where)
	}
	if len(args) != 3 || !reflect.DeepEqual(args[2], []uint{3, 4}) {
		t.Fatalf("unexpected args %v", args)
	}
	// never the old "any unclaimed report anywhere" shape
	if strings.Contains(where, "OR assigned_to = 0") {
		t.Fatalf("the unrestricted 'OR assigned_to = 0' clause must be gone: %q", where)
	}
}

func fullPerson(id uint) *userModel.Users {
	email := "someone@example.com"
	return &userModel.Users{
		ID: id, Firstname: "Ada", Lastname: "Obi", Othername: "Chi", UserName: "ada.obi",
		Contact: "+234 800 000 0000", Email: &email, Photo: "https://x/y.jpg", Rank: "Sergeant",
		Status: "active", MustChangePassword: true,
		CurrentLocation: &userModel.CurrentLocation{Address: "Gate 3", Latitude: 1, Longitude: 2},
	}
}

// Colleagues see who filed a report (name), not their phone, email, photo,
// rank, username or location. Your own reports keep everything.
func TestRedactIncidentPeople(t *testing.T) {
	incidents := []model.Incident{
		{ID: 1, CreatorId: 9, Creator: fullPerson(9), ReviewedBy: fullPerson(20)},
		{ID: 2, CreatorId: 5, Creator: fullPerson(5)}, // the viewer's own report
		{ID: 3, CreatorId: 9, Creator: nil},           // no creator loaded
	}
	redactIncidentPeople(incidents, 5)

	c := incidents[0].Creator
	if c == nil || c.ID != 9 || c.Firstname != "Ada" || c.Lastname != "Obi" {
		t.Fatalf("name and id must remain: %+v", c)
	}
	if c.Contact != "" || c.Email != nil || c.Photo != "" || c.Rank != "" || c.UserName != "" ||
		c.Othername != "" || c.CurrentLocation != nil || c.Status != "" || c.MustChangePassword {
		t.Fatalf("private details must be removed: %+v", c)
	}
	r := incidents[0].ReviewedBy
	if r == nil || r.Firstname != "Ada" || r.Contact != "" || r.Email != nil {
		t.Fatalf("the reviewer must be shrunk too: %+v", r)
	}

	own := incidents[1].Creator
	if own == nil || own.Contact == "" || own.Email == nil || own.UserName == "" {
		t.Fatalf("a person's own report keeps their own details: %+v", own)
	}
	if incidents[2].Creator != nil {
		t.Fatalf("a missing creator must stay missing (and not panic)")
	}
}
