package usecase

import (
	"fmt"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	bcModel "github.com/ksf-service/pkg/Broadcast/model"
	attModel "github.com/ksf-service/pkg/attendance/model"
	chatModel "github.com/ksf-service/pkg/chat/model"
	incModel "github.com/ksf-service/pkg/incident/model"
	invModel "github.com/ksf-service/pkg/inventory/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	"github.com/ksf-service/pkg/opsrecord/model"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	reModel "github.com/ksf-service/pkg/rule_engine/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	shModel "github.com/ksf-service/pkg/shifts/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	trModel "github.com/ksf-service/pkg/transport/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

var fixedNow = time.Date(2026, 10, 15, 12, 0, 0, 0, time.UTC)

type world struct {
	db                    *gorm.DB
	admin, gideon, member userModel.Users
	ada, bob              userModel.Users
	opA, opB              opModel.Operations
}

func newWorld(t *testing.T) *world {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, _ := db.DB()
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &userModel.Audit{}, &userModel.LocationHistory{},
		&opModel.OperationalZones{}, &opModel.Operations{}, &srModel.SpecialRoleAssignment{},
		&incModel.IncidentLocation{}, &incModel.Incident{}, &rcModel.RoutineCheck{}, &rcModel.Request{}, &rcModel.RequestTarget{},
		&attModel.Attendance{}, &attModel.CheckAttempt{}, &bcModel.Broadcast{}, &bcModel.BroadcastTarget{}, &shModel.Shift{}))
	database.SetTestDB(db)
	// best effort: the optional sources exist in this world (the last test removes one to prove the record survives)
	_ = db.AutoMigrate(&invModel.Item{}, &invModel.Move{}, &invModel.Request{}, &secModel.RollCall{}, &secModel.RollCallEntry{},
		&trModel.TransportProgram{}, &chatModel.ChatConversation{}, &reModel.Trigger{}, &reModel.TriggerLog{})
	now = func() time.Time { return fixedNow }
	pdfCompress = false
	t.Cleanup(func() {
		now = time.Now
		pdfCompress = true
		exportRowCap = model.MaxExportRows
		pdfRowCap = model.MaxPDFRows
	})

	w := &world{db: db}
	mk := func(first, last string, role userModel.Role) userModel.Users {
		u := userModel.Users{Firstname: first, Lastname: last, UserName: strings.ToLower(first + last), Contact: "08000000000", Status: userModel.USER_STATUS_ACTIVE}
		e := strings.ToLower(first) + "@example.com"
		u.Email = &e
		require.NoError(t, db.Create(&u).Error)
		if role != "" {
			r := userModel.Roles{}
			require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
			require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
			u.Roles = append(u.Roles, userModel.UserRoles{UserId: u.ID, RoleID: &r.ID, Role: &r})
		}
		return u
	}
	w.admin = mk("Ada", "Admin", userModel.ROLE_ADMIN)
	w.gideon = mk("Gid", "Eon", userModel.ROLE_GIDEON)
	w.member = mk("Mia", "Member", userModel.ROLE_ACCESS_CONTROL)
	w.ada = mk("Adaeze", "Obi", userModel.ROLE_ACCESS_CONTROL)
	w.bob = mk("Bob", "Okoro", userModel.ROLE_SURVEILLANCE)
	end := "2026-10-14"
	w.opA = opModel.Operations{Name: "Jericho March", Venue: "Stadium", EventDate: "2026-10-14", EndDate: &end, StartTime: "08:00", EndTime: "18:00", CreatorId: w.admin.ID, GideonId: w.gideon.ID, Status: "completed"}
	w.opB = opModel.Operations{Name: "Gate B", Venue: "Hall", EventDate: "2026-10-14", StartTime: "08:00", EndTime: "18:00", CreatorId: w.admin.ID, Status: "completed"}
	require.NoError(t, db.Create(&w.opA).Error)
	require.NoError(t, db.Create(&w.opB).Error)
	require.NoError(t, db.Model(&opModel.Operations{}).Where("1 = 1").Update("created_at", time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC)).Error)
	require.NoError(t, db.Create(&srModel.SpecialRoleAssignment{Role: "access_control", UserID: w.ada.ID, OperationID: w.opA.ID, AssignedByID: w.admin.ID, IsLead: true}).Error)
	return w
}

// wat builds a moment from Nigerian clock time on 2026-10-14 (+dayOffset), as UTC.
func wat(dayOffset int, hh, mm int) time.Time {
	return time.Date(2026, 10, 14+dayOffset, hh, mm, 0, 0, time.FixedZone("WAT", 3600)).UTC()
}

func (w *world) incident(t *testing.T, op uint, by uint, code, sev, status, desc string, at time.Time) incModel.Incident {
	in := incModel.Incident{IncidentCode: code, Title: "Gate trouble " + code, Type: "Crowd", Description: desc, Severity: sev, Status: status, CreatorId: by, OperationId: &op, MediaURLs: "a.jpg,b.jpg"}
	require.NoError(t, w.db.Create(&in).Error)
	require.NoError(t, w.db.Model(&in).Update("created_at", at).Error)
	return in
}

func (w *world) check(t *testing.T, op, by uint, status, notes string, at time.Time) rcModel.RoutineCheck {
	c := rcModel.RoutineCheck{UserId: by, OperationId: op, Day: "2026-10-14", Status: status, Notes: notes}
	require.NoError(t, w.db.Create(&c).Error)
	require.NoError(t, w.db.Model(&c).Update("created_at", at).Error)
	return c
}

func (w *world) checkin(t *testing.T, op, by uint, in time.Time, out *time.Time, day string) attModel.Attendance {
	d := 20.0
	a := attModel.Attendance{UserId: by, OperationId: op, Day: day, CheckedInAt: in, CheckedOutAt: out, InDistanceM: &d, UnlockMethod: "biometric"}
	require.NoError(t, w.db.Create(&a).Error)
	return a
}

func (w *world) audit(t *testing.T, by uint, action, details string, at time.Time) {
	a := userModel.Audit{UserId: by, Action: action, Details: details}
	require.NoError(t, w.db.Create(&a).Error)
	require.NoError(t, w.db.Model(&a).Update("created_at", at).Error)
}

func (w *world) ping(t *testing.T, uid uint, lat, lng float64, at time.Time) {
	p := userModel.LocationHistory{UserId: uid, Latitude: lat, Longitude: lng}
	require.NoError(t, w.db.Create(&p).Error)
	require.NoError(t, w.db.Model(&p).Update("created_at", at).Error)
}

func q(kv ...string) model.Query {
	v := url.Values{}
	for i := 0; i+1 < len(kv); i += 2 {
		v.Set(kv[i], kv[i+1])
	}
	out, err := ParseQuery(v)
	if err != nil {
		panic(err)
	}
	return out
}

func ids(p model.Page) []string {
	var out []string
	for _, it := range p.Items {
		out = append(out, it["id"].(string))
	}
	return out
}

func seedBoth(t *testing.T, w *world) {
	w.incident(t, w.opA.ID, w.ada.ID, "INC-A-1", "critical", "Open", "Fight at the east gate", wat(0, 10, 0))
	w.incident(t, w.opA.ID, w.bob.ID, "INC-A-2", "minor", "Closed", "Lost bag", wat(0, 11, 0))
	w.incident(t, w.opB.ID, w.bob.ID, "INC-B-1", "critical", "Open", "B gate fire", wat(0, 10, 30))
	w.check(t, w.opA.ID, w.ada.ID, "ok", "All calm", wat(0, 9, 0))
	w.check(t, w.opA.ID, w.bob.ID, "issue", "Broken radio", wat(0, 12, 0))
	w.check(t, w.opB.ID, w.bob.ID, "ok", "B calm", wat(0, 9, 30))
	out := wat(0, 17, 0)
	w.checkin(t, w.opA.ID, w.ada.ID, wat(0, 8, 5), &out, "2026-10-14")
	w.checkin(t, w.opA.ID, w.bob.ID, wat(0, 9, 0), nil, "2026-10-14")
	w.checkin(t, w.opB.ID, w.bob.ID, wat(0, 8, 0), nil, "2026-10-14")
	w.audit(t, w.admin.ID, "operation", "admin updated operation: Jericho March", wat(-1, 9, 0))
	w.audit(t, w.admin.ID, "operation", "admin updated operation: Gate B", wat(-1, 9, 5))
	w.audit(t, w.admin.ID, "roster_add", `Ada Admin (adaadmin) added to the roster: Adaeze Obi (adaezeobi) (operation "Jericho March", access_control)`, wat(-1, 9, 10))
	w.audit(t, w.admin.ID, "incident_close", "closed incident INC-A-2 (Resolved)", wat(0, 12, 0))
	w.audit(t, w.admin.ID, "incident_close", "closed incident INC-B-1 (Resolved)", wat(0, 12, 5))
}

func admin(w *world) userModel.Users { return w.admin }

func TestEachCategoryOnlyShowsItsOwnOperation(t *testing.T) {
	w := newWorld(t)
	seedBoth(t, w)
	p, err := List(w.admin, w.opA.ID, "incidents", q())
	require.NoError(t, err)
	require.Equal(t, 2, p.Total)
	for _, it := range p.Items {
		require.NotContains(t, it["code"], "INC-B")
	}
	p, err = List(w.admin, w.opB.ID, "incidents", q())
	require.NoError(t, err)
	require.Equal(t, 1, p.Total)
	require.Equal(t, "INC-B-1", p.Items[0]["code"])

	p, _ = List(w.admin, w.opA.ID, "routine_checks", q())
	require.Equal(t, 2, p.Total)
	for _, it := range p.Items {
		require.NotContains(t, it["note"], "B calm")
	}
	p, _ = List(w.admin, w.opA.ID, "attendance", q())
	require.Equal(t, 3, p.Total) // ada in, ada out, bob in
	p, _ = List(w.admin, w.opB.ID, "attendance", q())
	require.Equal(t, 1, p.Total)

	p, _ = List(w.admin, w.opA.ID, "activity", q())
	var texts []string
	for _, it := range p.Items {
		texts = append(texts, it["description"].(string))
	}
	all := strings.Join(texts, "\n")
	require.Contains(t, all, "updated operation: Jericho March")
	require.Contains(t, all, "INC-A-2")
	require.Contains(t, all, "added to the roster")
	require.NotContains(t, all, "Gate B")
	require.NotContains(t, all, "INC-B-1")

	// the timeline of B holds none of A
	p, _ = List(w.admin, w.opB.ID, "timeline", q("order", "asc"))
	for _, it := range p.Items {
		require.NotContains(t, fmt.Sprint(it), "Jericho")
		require.NotContains(t, fmt.Sprint(it), "INC-A")
	}

	s, err := Summary(w.admin, w.opA.ID)
	require.NoError(t, err)
	require.Equal(t, 2, s.Counts.Incidents)
	require.Equal(t, 2, s.Counts.RoutineChecks)
	require.Equal(t, 3, s.Counts.Attendance)
	require.Equal(t, "Jericho March", s.Operation.Name)
	require.Equal(t, "Gid Eon", s.Operation.GideonName)
	require.NotNil(t, s.FirstEventAt)
	require.Equal(t, 3, s.PeopleTotal) // gideon, ada, bob
}

func TestFilters(t *testing.T) {
	w := newWorld(t)
	seedBoth(t, w)
	// person
	p, _ := List(w.admin, w.opA.ID, "incidents", q("person_id", fmt.Sprint(w.bob.ID)))
	require.Len(t, ids(p), 1)
	require.Equal(t, 1, p.Total)
	require.Equal(t, "Bob Okoro", p.FiltersUsed.Person)
	// severity and status
	p, _ = List(w.admin, w.opA.ID, "incidents", q("severity", "CRITICAL"))
	require.Equal(t, 1, p.Total)
	p, _ = List(w.admin, w.opA.ID, "incidents", q("status", "closed"))
	require.Equal(t, 1, p.Total)
	// free text
	p, _ = List(w.admin, w.opA.ID, "incidents", q("q", "east gate"))
	require.Equal(t, 1, p.Total)
	p, _ = List(w.admin, w.opA.ID, "routine_checks", q("q", "radio"))
	require.Equal(t, 1, p.Total)
	p, _ = List(w.admin, w.opA.ID, "incidents", q("q", "adaeze")) // by person name
	require.Equal(t, 1, p.Total)
	// kind
	p, _ = List(w.admin, w.opA.ID, "attendance", q("kind", "check_out"))
	require.Equal(t, 1, p.Total)
	p, _ = List(w.admin, w.opA.ID, "timeline", q("kind", "attendance"))
	require.Equal(t, 3, p.Total)
	p, _ = List(w.admin, w.opA.ID, "timeline", q("kind", "routine_checks.check"))
	require.Equal(t, 2, p.Total)
	// dates: WAT day bounds. 23:30 WAT on the 14th is still the 14th; 00:10 WAT on the 15th is the 15th.
	w.incident(t, w.opA.ID, w.ada.ID, "INC-A-LATE", "minor", "Open", "late night", wat(0, 23, 30))
	w.incident(t, w.opA.ID, w.ada.ID, "INC-A-NEXT", "minor", "Open", "after midnight", wat(1, 0, 10))
	p, _ = List(w.admin, w.opA.ID, "incidents", q("from", "2026-10-14", "to", "2026-10-14"))
	require.Equal(t, 3, p.Total)
	p, _ = List(w.admin, w.opA.ID, "incidents", q("from", "2026-10-15", "to", "2026-10-15"))
	require.Equal(t, 1, p.Total)
	require.Equal(t, "INC-A-NEXT", p.Items[0]["code"])
	p, _ = List(w.admin, w.opA.ID, "incidents", q("from", "2026-10-15"))
	require.Equal(t, 1, p.Total)
	p, _ = List(w.admin, w.opA.ID, "incidents", q("to", "2026-10-13"))
	require.Equal(t, 0, p.Total)
	require.NotNil(t, p.Items)
}

func TestValidation(t *testing.T) {
	w := newWorld(t)
	_, err := ParseQuery(url.Values{"from": {"14/10/2026"}})
	var in *InputError
	require.ErrorAs(t, err, &in)
	_, err = ParseQuery(url.Values{"to": {"2026-13-40"}})
	require.ErrorAs(t, err, &in)
	_, err = ParseQuery(url.Values{"from": {"2026-10-14"}, "to": {"2026-10-01"}})
	require.ErrorAs(t, err, &in)
	for _, l := range []string{"0", "201", "x", "-1"} {
		_, err = ParseQuery(url.Values{"limit": {l}})
		require.ErrorAs(t, err, &in, l)
	}
	_, err = ParseQuery(url.Values{"order": {"sideways"}})
	require.ErrorAs(t, err, &in)
	_, err = ParseQuery(url.Values{"page": {"0"}})
	require.ErrorAs(t, err, &in)
	_, err = ParseQuery(url.Values{"max_points": {"5000"}})
	require.ErrorAs(t, err, &in)
	d, err := ParseQuery(url.Values{})
	require.NoError(t, err)
	require.Equal(t, 50, d.Limit)
	require.Equal(t, 1, d.Page)

	_, err = List(w.admin, 99999, "incidents", q())
	require.ErrorIs(t, err, ErrNotFound)
	require.Equal(t, "That operation was not found.", err.Error())
	_, err = Summary(w.admin, 99999)
	require.ErrorIs(t, err, ErrNotFound)
	_, err = List(w.admin, w.opA.ID, "nonsense", q())
	require.ErrorAs(t, err, &in)
	_, err = List(w.admin, w.opA.ID, "gps", q())
	require.ErrorAs(t, err, &in)
	_, err = Export(w.admin, w.opA.ID, "nonsense", "csv", q())
	require.ErrorAs(t, err, &in)
	_, err = Export(w.admin, w.opA.ID, "incidents", "docx", q())
	require.ErrorAs(t, err, &in)
}

func TestPaginationAndTimelineOrder(t *testing.T) {
	w := newWorld(t)
	for i := 0; i < 7; i++ {
		w.incident(t, w.opA.ID, w.ada.ID, fmt.Sprintf("INC-P-%d", i), "minor", "Open", "x", wat(0, 8+i, 0))
	}
	p, err := List(w.admin, w.opA.ID, "incidents", q("limit", "3", "page", "1", "order", "asc"))
	require.NoError(t, err)
	require.Equal(t, 7, p.Total)
	require.Len(t, p.Items, 3)
	require.Equal(t, "INC-P-0", p.Items[0]["code"])
	p, _ = List(w.admin, w.opA.ID, "incidents", q("limit", "3", "page", "3", "order", "asc"))
	require.Len(t, p.Items, 1)
	require.Equal(t, "INC-P-6", p.Items[0]["code"])
	p, _ = List(w.admin, w.opA.ID, "incidents", q("limit", "3", "page", "9"))
	require.Len(t, p.Items, 0)
	require.Equal(t, 7, p.Total)
	// default is newest first
	p, _ = List(w.admin, w.opA.ID, "incidents", q())
	require.Equal(t, "INC-P-6", p.Items[0]["code"])

	// timeline merges categories in time order, both ways
	w.check(t, w.opA.ID, w.bob.ID, "ok", "fine", wat(0, 8, 30))
	out := wat(0, 12, 0)
	w.checkin(t, w.opA.ID, w.ada.ID, wat(0, 7, 55), &out, "2026-10-14")
	asc, _ := List(w.admin, w.opA.ID, "timeline", q("order", "asc", "limit", "200"))
	desc, _ := List(w.admin, w.opA.ID, "timeline", q("order", "desc", "limit", "200"))
	require.Equal(t, asc.Total, desc.Total)
	var prev string
	cats := map[string]bool{}
	for _, it := range asc.Items {
		at := it["at"].(string)
		require.GreaterOrEqual(t, at, prev)
		prev = at
		cats[it["category"].(string)] = true
		require.Contains(t, it["kind"], ".")
		require.True(t, strings.HasPrefix(it["kind"].(string), it["category"].(string)+"."))
	}
	require.True(t, cats["incidents"] && cats["routine_checks"] && cats["attendance"])
	for i := range asc.Items {
		require.Equal(t, asc.Items[i]["id"], desc.Items[len(desc.Items)-1-i]["id"])
	}
	require.Equal(t, "attendance.check_in", asc.Items[0]["kind"])
}

func TestItemShape(t *testing.T) {
	w := newWorld(t)
	seedBoth(t, w)
	p, _ := List(w.admin, w.opA.ID, "incidents", q("severity", "critical"))
	it := p.Items[0]
	for _, k := range []string{"id", "category", "kind", "at", "at_local", "person", "title", "detail", "severity", "status", "ref", "code", "type", "location_text", "reporter", "assigned_to", "resolved_at", "media_count"} {
		require.Contains(t, it, k)
	}
	person := it["person"].(*model.Person)
	require.Equal(t, "Adaeze Obi", person.Name)
	require.Contains(t, person.RoleLabels, "Access Control (team lead)")
	require.Equal(t, 2, it["media_count"])
	require.Equal(t, "Adaeze Obi", it["reporter"])
	require.Equal(t, "Wed 14 Oct 2026, 10:00", it["at_local"])
	require.Equal(t, "2026-10-14T09:00:00Z", it["at"])

	a, _ := List(w.admin, w.opA.ID, "attendance", q("kind", "check_in", "order", "asc"))
	ci := a.Items[0]
	require.Equal(t, "check_in", ci["event"])
	require.Equal(t, true, ci["within_venue"])
	require.Equal(t, "fingerprint", ci["method"])
	require.Nil(t, ci["late_minutes"]) // 08:05 is inside the 15 minutes of grace
	bobIn, _ := List(w.admin, w.opA.ID, "attendance", q("kind", "check_in", "person_id", fmt.Sprint(w.bob.ID)))
	require.Equal(t, 60, bobIn.Items[0]["late_minutes"])
}

// The Admin only receives from the Secretariat: its roll calls and its audit trail never appear in the Admin's
// Operation record, while every other activity source stays.
func TestSecretariatRollCallsAndTrailAreNotInTheAdminsRecord(t *testing.T) {
	w := newWorld(t)
	seedBoth(t, w)
	require.NoError(t, w.db.Create(&secModel.RollCall{Kind: "operation", Title: "Morning roll call", OperationID: w.opA.ID, Day: "2026-10-14", Status: "closed", TakenBy: w.ada.ID}).Error)
	w.audit(t, w.ada.ID, "secretariat", `started a roll call for "Jericho March"`, wat(0, 8, 0))
	p, err := List(w.admin, w.opA.ID, "activity", q())
	require.NoError(t, err)
	require.Greater(t, p.Total, 0, "the other activity stays")
	for _, it := range p.Items {
		text := fmt.Sprint(it)
		require.NotContains(t, text, "Morning roll call")
		require.NotContains(t, text, "roll_call")
		require.NotContains(t, text, "Roll call")
		require.NotContains(t, text, "started a roll call")
	}
	p, err = List(w.admin, w.opA.ID, "timeline", q())
	require.NoError(t, err)
	for _, it := range p.Items {
		require.NotContains(t, fmt.Sprint(it), "roll call")
	}
}
