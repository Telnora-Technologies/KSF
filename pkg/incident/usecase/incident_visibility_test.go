package usecase

import (
	"reflect"
	"strings"
	"testing"

	"github.com/ksf-service/pkg/incident/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

// Which reports an ordinary person can list, checked with real SQL: their own and assigned reports
// only while the operation is running; unclaimed reports only on operations they are on now; and
// other people's unclaimed Crowd Control reports only for the operation's team lead.
func TestOrdinaryVisibleIncidentClause(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	for _, stmt := range []string{
		`CREATE TABLE operations (id INTEGER PRIMARY KEY, status TEXT)`,
		`CREATE TABLE incidents (id INTEGER PRIMARY KEY, creator_id INTEGER, assigned_to INTEGER, operation_id INTEGER, report_type TEXT)`,
		`INSERT INTO operations VALUES (1,'active'),(2,'completed'),(3,'active')`,
		// id: what it is
		`INSERT INTO incidents VALUES
			(10, 7, 0, 1, 'crowd_control'),  -- mine, running operation
			(11, 7, 0, 2, 'crowd_control'),  -- mine, but the operation is finished
			(12, 9, 0, 1, 'crowd_control'),  -- someone else's unclaimed Crowd Control report, my running op
			(13, 9, 0, 1, 'access_control'), -- someone else's unclaimed report of another unit, my running op
			(14, 9, 7, 1, 'crowd_control'),  -- assigned to me, running op
			(15, 9, 7, 2, 'crowd_control'),  -- assigned to me, finished op
			(16, 9, 0, 3, 'crowd_control'),  -- unclaimed, an operation I am not on
			(17, 7, 0, NULL, 'general')      -- mine, very old with no operation`,
	} {
		if err := db.Exec(stmt).Error; err != nil {
			t.Fatalf("%s: %v", stmt, err)
		}
	}
	visible := func(userID uint, active, lead []uint) []int {
		where, args := ordinaryVisibleIncidentClause(userID, active, lead)
		var ids []int
		if err := db.Raw("SELECT id FROM incidents WHERE "+where+" ORDER BY id", args...).Scan(&ids).Error; err != nil {
			t.Fatal(err)
		}
		return ids
	}

	// An ordinary member on operation 1: own + assigned reports of running operations, plus the
	// unclaimed report of another unit; NOT the finished operation's, NOT others' Crowd Control.
	if got, want := visible(7, []uint{1}, nil), []int{10, 13, 14, 17}; !reflect.DeepEqual(got, want) {
		t.Fatalf("member sees %v, want %v", got, want)
	}
	// The same person as team lead of operation 1 also sees its unclaimed Crowd Control report.
	if got, want := visible(7, []uint{1}, []uint{1}), []int{10, 12, 13, 14, 17}; !reflect.DeepEqual(got, want) {
		t.Fatalf("team lead sees %v, want %v", got, want)
	}
	// On no running operation: only their own/assigned reports of running operations remain.
	if got, want := visible(7, nil, nil), []int{10, 14, 17}; !reflect.DeepEqual(got, want) {
		t.Fatalf("person on no operation sees %v, want %v", got, want)
	}
	// Nothing of the old "any unclaimed report anywhere" shape.
	where, _ := ordinaryVisibleIncidentClause(7, []uint{1}, nil)
	if strings.Contains(where, "OR assigned_to = 0") && !strings.Contains(where, "operation_id IN ?") {
		t.Fatalf("the unrestricted unclaimed clause must stay gone: %q", where)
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
