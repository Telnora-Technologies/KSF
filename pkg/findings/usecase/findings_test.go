package usecase

import (
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	attModel "github.com/ksf-service/pkg/attendance/model"
	"github.com/ksf-service/pkg/findings/model"
	incModel "github.com/ksf-service/pkg/incident/model"
	invModel "github.com/ksf-service/pkg/inventory/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func fdb(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &userModel.Audit{},
		&opModel.OperationalZones{}, &opModel.Operations{}, &srModel.SpecialRoleAssignment{},
		&attModel.Attendance{}, &attModel.CheckAttempt{}, &notificationsModel.Notification{}, &notificationsModel.PushToken{},
		&rcModel.Request{}, &rcModel.RequestTarget{},
		&incModel.IncidentLocation{}, &incModel.Incident{},
		&invModel.Item{}, &invModel.Move{},
		&secModel.RegisterEntry{}, &secModel.Action{},
		&model.Finding{}, &model.JobRun{}, &model.FindingSetting{}, &model.FindingDigestLog{},
	))
	database.SetTestDB(db)
	return db
}

func fuser(t *testing.T, db *gorm.DB, first, last string, roles ...userModel.Role) userModel.Users {
	t.Helper()
	u := userModel.Users{Firstname: first, Lastname: last, UserName: first + last, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&u).Error)
	for _, role := range roles {
		r := userModel.Roles{}
		require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
		require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
		u.Roles = append(u.Roles, userModel.UserRoles{UserId: u.ID, RoleID: &r.ID, Role: &r})
	}
	return u
}

func detectorFor(t *testing.T, kind string) Detector {
	for _, d := range Detectors() {
		if d.Kind == kind {
			return d
		}
	}
	t.Fatalf("no detector %s", kind)
	return Detector{}
}

// round runs ONE detector the way the engine does and returns what it did.
func round(t *testing.T, db *gorm.DB, kind string, now time.Time) Result {
	t.Helper()
	found, err := detectorFor(t, kind).Detect(db, now, LoadSettings(db))
	require.NoError(t, err)
	r, err := upsertAt(db, kind, found, now)
	require.NoError(t, err)
	return r
}

func notifCount(db *gorm.DB) int64 {
	var n int64
	db.Model(&notificationsModel.Notification{}).Where("type = ?", string(NotifFinding)).Count(&n)
	return n
}

func only(t *testing.T, db *gorm.DB, kind string) model.Finding {
	t.Helper()
	var fs []model.Finding
	require.NoError(t, db.Where("kind = ?", kind).Find(&fs).Error)
	require.Len(t, fs, 1, "exactly one finding of kind %s", kind)
	return fs[0]
}

// lifecycle is the contract every detector must keep: opens once and tells the Admin once, a repeat does not
// duplicate or notify again, a cleared condition resolves by itself, a returning one reopens and tells again.
func lifecycle(t *testing.T, db *gorm.DB, kind string, now time.Time, wantSeverity string, on, off func()) model.Finding {
	t.Helper()
	before := notifCount(db)
	on()
	r := round(t, db, kind, now)
	require.Equal(t, 1, r.Opened, "opens")
	require.Equal(t, 1, r.Notified)
	f := only(t, db, kind)
	require.Equal(t, model.StatusOpen, f.Status)
	require.Equal(t, wantSeverity, f.Severity)
	require.NotEmpty(t, f.Why)
	require.NotEmpty(t, f.Suggestion)
	require.Equal(t, before+1, notifCount(db))
	require.NotNil(t, f.NotifiedAt)

	r = round(t, db, kind, now.Add(time.Minute))
	require.Equal(t, 0, r.Opened+r.Reopened+r.Notified, "a repeat is quiet")
	require.Equal(t, 1, r.Updated)
	only(t, db, kind)
	require.Equal(t, before+1, notifCount(db), "no second notification")

	off()
	r = round(t, db, kind, now.Add(2*time.Minute))
	require.Equal(t, 1, r.Resolved)
	f = only(t, db, kind)
	require.Equal(t, model.StatusResolved, f.Status)
	require.NotNil(t, f.ResolvedAt)
	require.Equal(t, before+1, notifCount(db), "resolving is quiet")

	on()
	r = round(t, db, kind, now.Add(3*time.Minute))
	require.Equal(t, 1, r.Reopened)
	require.Equal(t, 1, r.Notified)
	f = only(t, db, kind)
	require.Equal(t, model.StatusOpen, f.Status)
	require.Equal(t, uint(2), f.Occurrences)
	require.Nil(t, f.ResolvedAt)
	require.Equal(t, before+2, notifCount(db), "a return is told again")
	return f
}

func fop(t *testing.T, db *gorm.DB, name, status string, start time.Time, gideon uint) opModel.Operations {
	t.Helper()
	op := opModel.Operations{
		Name: name, Venue: "Hall", EventDate: start.In(WAT).Format("2006-01-02"), StartTime: start.In(WAT).Format("15:04"),
		Status: status, CreatorId: 1, GideonId: gideon,
	}
	require.NoError(t, db.Create(&op).Error)
	return op
}

func baseTest(t *testing.T) (*gorm.DB, userModel.Users, time.Time) {
	db := fdb(t)
	admin := fuser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	return db, admin, time.Now().UTC()
}

func TestOpNoGideon(t *testing.T) {
	db, _, now := baseTest(t)
	op := fop(t, db, "Dawn March", "scheduled", now.Add(5*time.Hour), 0)
	f := lifecycle(t, db, KindOpNoGideon, now, "warning",
		func() { db.Model(&op).Update("gideon_id", 0) },
		func() { db.Model(&op).Update("gideon_id", 7) })
	require.Contains(t, f.Why, "starts in 4 h")
	require.Contains(t, f.Why, "Dawn March")
	require.Equal(t, op.ID, *f.OperationID)
	// once it is running the same problem is critical
	db.Model(&op).Updates(map[string]interface{}{"status": "active", "gideon_id": 0})
	round(t, db, KindOpNoGideon, now.Add(time.Hour))
	require.Equal(t, "critical", only(t, db, KindOpNoGideon).Severity)
	// an operation more than a day away is not yet a worry
	fop(t, db, "Far March", "scheduled", now.Add(72*time.Hour), 0)
	found, err := detectorFor(t, KindOpNoGideon).Detect(db, now, DefaultSettings())
	require.NoError(t, err)
	require.Len(t, found, 1)
}

func TestOpThinRoster(t *testing.T) {
	db, admin, now := baseTest(t)
	op := fop(t, db, "Night Watch", "active", now.Add(-time.Hour), 9)
	var asg srModel.SpecialRoleAssignment
	f := lifecycle(t, db, KindOpThinRoster, now, "critical",
		func() { db.Where("operation_id = ?", op.ID).Delete(&srModel.SpecialRoleAssignment{}) },
		func() {
			asg = srModel.SpecialRoleAssignment{Role: "access_control", UserID: admin.ID, OperationID: op.ID, AssignedByID: admin.ID}
			require.NoError(t, db.Create(&asg).Error)
		})
	require.Contains(t, f.Why, "0 people")
}

func TestOpenCheckinOld(t *testing.T) {
	db, admin, now := baseTest(t)
	op := fop(t, db, "Old Parade", "completed", now.Add(-48*time.Hour), 9)
	a := attModel.Attendance{UserId: admin.ID, OperationId: op.ID, Day: "2026-10-10", CheckedInAt: now.Add(-30 * time.Hour)}
	b := attModel.Attendance{UserId: admin.ID + 1, OperationId: op.ID, Day: "2026-10-10", CheckedInAt: now.Add(-3 * time.Hour)}
	require.NoError(t, db.Create(&a).Error)
	require.NoError(t, db.Create(&b).Error)
	f := lifecycle(t, db, KindOpenCheckinOld, now, "warning",
		func() {
			db.Model(&attModel.Attendance{}).Where("id IN ?", []uint{a.ID, b.ID}).Update("checked_out_at", nil)
		},
		func() {
			db.Model(&attModel.Attendance{}).Where("id IN ?", []uint{a.ID, b.ID}).Update("checked_out_at", now)
		})
	require.Contains(t, f.Why, "2 people are still checked in")
	require.Contains(t, f.Title, "2 people")
}

func TestIncidentUnassigned(t *testing.T) {
	db, _, now := baseTest(t)
	inc := incModel.Incident{IncidentCode: "INC-1", Title: "Fight at gate", Type: "fight", Severity: "critical", Status: "Open", CreatorId: 1, CreatedAt: now.Add(-20 * time.Minute)}
	require.NoError(t, db.Create(&inc).Error)
	// a young one, and a low one, are left alone
	young := incModel.Incident{IncidentCode: "INC-2", Title: "Young", Type: "x", Severity: "critical", Status: "Open", CreatorId: 1, CreatedAt: now.Add(-5 * time.Minute)}
	low := incModel.Incident{IncidentCode: "INC-3", Title: "Low", Type: "x", Severity: "minor", Status: "Open", CreatorId: 1, CreatedAt: now.Add(-5 * time.Hour)}
	require.NoError(t, db.Create(&young).Error)
	require.NoError(t, db.Create(&low).Error)
	f := lifecycle(t, db, KindIncidentUnassigned, now, "warning",
		func() { db.Model(&inc).Update("assigned_to", 0) },
		func() { db.Model(&inc).Update("assigned_to", 5) })
	require.Contains(t, f.Why, " min ago")
	// after an hour with nobody it is critical
	db.Model(&inc).Update("created_at", now.Add(-2*time.Hour))
	round(t, db, KindIncidentUnassigned, now.Add(5*time.Minute))
	require.Equal(t, "critical", only(t, db, KindIncidentUnassigned).Severity)
}

func TestIncidentStale(t *testing.T) {
	db, _, now := baseTest(t)
	inc := incModel.Incident{IncidentCode: "INC-4", Title: "Theft", Type: "theft", Severity: "high", Status: "In Progress", AssignedTo: 5, CreatorId: 1,
		CreatedAt: now.Add(-9 * time.Hour), UpdatedAt: now.Add(-7 * time.Hour)}
	require.NoError(t, db.Create(&inc).Error)
	f := lifecycle(t, db, KindIncidentStale, now, "warning",
		func() {
			db.Model(&incModel.Incident{}).Where("id = ?", inc.ID).UpdateColumn("updated_at", now.Add(-7*time.Hour))
		},
		func() {
			db.Model(&incModel.Incident{}).Where("id = ?", inc.ID).UpdateColumn("updated_at", now.Add(-time.Hour))
		})
	require.Contains(t, f.Why, "7 h")
}

func TestEquipmentOverdue(t *testing.T) {
	db, admin, now := baseTest(t)
	holder := fuser(t, db, "Hank", "Holder")
	item := invModel.Item{Name: "Radio", Code: "RAD-1"}
	require.NoError(t, db.Create(&item).Error)
	due := now.Add(-48 * time.Hour)
	issue := invModel.Move{ItemID: item.ID, Kind: invModel.MoveIssue, Quantity: 2, StoreDelta: -2, HolderDelta: 2,
		HolderType: invModel.HolderUser, HolderID: holder.ID, ActorID: admin.ID, DueAt: &due}
	require.NoError(t, db.Create(&issue).Error)
	var ret invModel.Move
	f := lifecycle(t, db, KindEquipmentOverdue, now, "warning",
		func() { db.Where("kind = ?", "return").Delete(&invModel.Move{}) },
		func() {
			ret = invModel.Move{ItemID: item.ID, Kind: "return", Quantity: 2, StoreDelta: 2, HolderDelta: -2,
				HolderType: invModel.HolderUser, HolderID: holder.ID, ActorID: admin.ID}
			require.NoError(t, db.Create(&ret).Error)
		})
	require.Contains(t, f.Why, "Hank Holder")
	require.Contains(t, f.Why, "Radio")
	require.Contains(t, f.Why, "2 days")
	// not yet due is fine
	later := now.Add(48 * time.Hour)
	db.Model(&issue).Update("due_at", later)
	found, err := detectorFor(t, KindEquipmentOverdue).Detect(db, now, DefaultSettings())
	require.NoError(t, err)
	require.Empty(t, found)
}

// The Admin only receives from the Secretariat: the two old checks about its letters and actions are gone, and
// whatever they left behind is cleared the next time the watcher runs.
func TestRemovedSecretariatChecksAreGoneAndTheirLeftoversCleared(t *testing.T) {
	db, admin, now := baseTest(t)
	for _, d := range Detectors() {
		require.NotEqual(t, "letters_no_owner", d.Kind)
		require.NotEqual(t, "actions_no_owner", d.Kind)
	}
	for _, c := range CheckCatalog() {
		require.NotEqual(t, "letters_no_owner", c.Kind)
		require.NotEqual(t, "actions_no_owner", c.Kind)
	}
	// an old open finding, an old heartbeat and an old stored limit from before the removal
	require.NoError(t, db.Create(&model.Finding{DedupeKey: "letters_no_owner:register:0", Kind: "letters_no_owner", SubjectType: "register", Severity: "warning",
		Title: "2 letters nobody is dealing with", Why: "x", Status: model.StatusOpen, FirstSeen: now, LastSeen: now, OpenedAt: now, Occurrences: 1}).Error)
	require.NoError(t, db.Create(&model.JobRun{Name: "detector:actions_no_owner", ExpectedEverySeconds: 60, LastOK: true}).Error)
	require.NoError(t, db.Create(&model.FindingSetting{Key: "check.letters_no_owner.hours", Value: "48"}).Error)
	// a letter and an action nobody holds no longer raise anything
	require.NoError(t, db.Create(&secModel.RegisterEntry{Direction: secModel.DirIn, RefCode: "KSF/IN/2026/0001", Party: "Ministry", Subject: "Permit", Status: secModel.RegReceived,
		CreatedBy: admin.ID, CreatedAt: now.Add(-30 * time.Hour)}).Error)
	require.NoError(t, db.Create(&secModel.Action{Text: "Book the hall", Status: secModel.ActionOpen, CreatedBy: admin.ID, CreatedAt: now.Add(-26 * time.Hour)}).Error)

	runAllAt(db, Detectors(), now)

	var n int64
	db.Model(&model.Finding{}).Where("kind IN ?", []string{"letters_no_owner", "actions_no_owner"}).Count(&n)
	require.EqualValues(t, 0, n)
	db.Model(&model.JobRun{}).Where("name LIKE ?", "detector:%no_owner").Count(&n)
	require.EqualValues(t, 0, n)
	var all []model.Finding
	require.NoError(t, db.Find(&all).Error)
	for _, f := range all {
		require.NotContains(t, f.Why, "KSF/IN/2026/0001")
		require.NotContains(t, f.Why, "Book the hall")
	}
	_, err := ListChecks(admin)
	require.NoError(t, err, "a stored limit for a removed check must not matter")
}

func TestCheckinRefusals(t *testing.T) {
	db, _, now := baseTest(t)
	u := fuser(t, db, "Rex", "Refused")
	add := func(n int, reason string) {
		for i := 0; i < n; i++ {
			require.NoError(t, db.Create(&attModel.CheckAttempt{UserId: u.ID, OperationId: 1, Kind: "in", Reason: reason, CreatedAt: now.Add(-time.Duration(i+1) * time.Hour)}).Error)
		}
	}
	base := func() {
		add(1, attModel.ReasonOutside)
		add(1, attModel.ReasonWrongPhone)
		add(1, attModel.ReasonMockLocation)
	}
	base()
	// an attempt refused by the retired fingerprint rule (old rows), one for a missing venue, and an old one do not count
	require.NoError(t, db.Create(&attModel.CheckAttempt{UserId: u.ID, Kind: "in", Reason: attModel.ReasonNoUnlock, CreatedAt: now.Add(-time.Hour)}).Error)
	require.NoError(t, db.Create(&attModel.CheckAttempt{UserId: u.ID, Kind: "in", Reason: attModel.ReasonNoVenue, CreatedAt: now.Add(-time.Hour)}).Error)
	require.NoError(t, db.Create(&attModel.CheckAttempt{UserId: u.ID, Kind: "in", Reason: attModel.ReasonOutside, CreatedAt: now.Add(-40 * time.Hour)}).Error)
	f := lifecycle(t, db, KindCheckinRefusals, now, "warning",
		func() {
			var n int64
			db.Model(&attModel.CheckAttempt{}).Where("reason IN ?", []string{attModel.ReasonOutside, attModel.ReasonMockLocation, attModel.ReasonWrongPhone}).Where("created_at > ?", now.Add(-30*time.Hour)).Count(&n)
			if n == 0 {
				base()
			}
		},
		func() {
			db.Where("reason IN ? AND created_at > ?", []string{attModel.ReasonOutside, attModel.ReasonMockLocation, attModel.ReasonWrongPhone}, now.Add(-30*time.Hour)).Delete(&attModel.CheckAttempt{})
		})
	require.Contains(t, f.Why, "3 refused")
	require.Contains(t, f.Why, "1 outside the venue")
	require.Contains(t, f.Why, "1 tried a different phone")
	require.Contains(t, f.Why, "1 with a fake location")
	// six or more is critical
	add(3, attModel.ReasonMockLocation)
	round(t, db, KindCheckinRefusals, now.Add(time.Minute))
	require.Equal(t, "critical", only(t, db, KindCheckinRefusals).Severity)
}

func TestRoutineUnanswered(t *testing.T) {
	db, admin, now := baseTest(t)
	op := fop(t, db, "Day Shift", "active", now.Add(-10*time.Hour), 9)
	req := rcModel.Request{RequesterId: admin.ID, OperationId: op.ID, Scope: "all", CreatedAt: now.Add(-7 * time.Hour)}
	require.NoError(t, db.Create(&req).Error)
	t1 := rcModel.RequestTarget{RequestId: req.ID, UserId: 11}
	t2 := rcModel.RequestTarget{RequestId: req.ID, UserId: 12}
	require.NoError(t, db.Create(&t1).Error)
	require.NoError(t, db.Create(&t2).Error)
	f := lifecycle(t, db, KindRoutineUnanswered, now, "warning",
		func() { db.Model(&rcModel.RequestTarget{}).Where("request_id = ?", req.ID).Update("answered_at", nil) },
		func() { db.Model(&rcModel.RequestTarget{}).Where("request_id = ?", req.ID).Update("answered_at", now) })
	require.Contains(t, f.Why, "2 people have still")
}

func TestOpStuck(t *testing.T) {
	db, _, now := baseTest(t)
	end := now.Add(-14 * time.Hour)
	op := fop(t, db, "Long Gone", "active", now.Add(-30*time.Hour), 9)
	db.Model(&op).Updates(map[string]interface{}{"end_time": end.Format("15:04"), "end_date": end.Format("2006-01-02")})
	f := lifecycle(t, db, KindOpStuck, now, "warning",
		func() { db.Model(&op).Update("status", "active") },
		func() { db.Model(&op).Update("status", "completed") })
	require.Contains(t, f.Why, "14 h")
	// a scheduled operation whose start passed more than 30 minutes ago
	late := fop(t, db, "Late Starter", "scheduled", now.Add(-2*time.Hour), 9)
	found, err := detectorFor(t, KindOpStuck).Detect(db, now, DefaultSettings())
	require.NoError(t, err)
	require.Len(t, found, 2)
	_ = late
}

func TestJobStale(t *testing.T) {
	db, _, now := baseTest(t)
	old := processStart
	processStart = now.Add(-24 * time.Hour)
	defer func() { processStart = old }()
	last := now.Add(-1 * time.Hour)
	started, finished := last, last // separate copies: gorm writes through pointers
	j := model.JobRun{Name: "gone_quiet", ExpectedEverySeconds: 60, LastStartedAt: &started, LastFinishedAt: &finished, LastOK: true}
	require.NoError(t, db.Create(&j).Error)
	jobs := func() *gorm.DB { return db.Model(&model.JobRun{}).Where("id = ?", j.ID) }
	f := lifecycle(t, db, KindJobStale, now, "critical",
		func() { jobs().Update("last_finished_at", last) },
		func() { jobs().Update("last_finished_at", now) })
	require.Contains(t, f.Why, "gone_quiet")
	// failing twice in a row is critical too, even if it ran a moment ago
	jobs().Updates(map[string]interface{}{"last_finished_at": now, "fail_streak": 2, "last_ok": false, "last_error": "db down"})
	found, err := detectorFor(t, KindJobStale).Detect(db, now, DefaultSettings())
	require.NoError(t, err)
	require.Len(t, found, 1)
	require.Contains(t, found[0].Why, "db down")
	// a job that has simply not had time since a restart is not blamed
	processStart = now.Add(-10 * time.Second)
	jobs().Updates(map[string]interface{}{"last_finished_at": last, "fail_streak": 0})
	found, _ = detectorFor(t, KindJobStale).Detect(db, now, DefaultSettings())
	require.Empty(t, found)
}

func TestNoPushTokenAdmin(t *testing.T) {
	db, admin, now := baseTest(t)
	f := lifecycle(t, db, KindNoPushTokenAdmin, now, "info",
		func() { db.Where("user_id = ?", admin.ID).Delete(&notificationsModel.PushToken{}) },
		func() {
			require.NoError(t, db.Create(&notificationsModel.PushToken{UserId: admin.ID, Token: "ExponentPushToken[x]", Platform: "android"}).Error)
		})
	require.Contains(t, f.Why, "Ada Admin")
}

func TestAcknowledgedStaysQuietAndEscalationHappensOnce(t *testing.T) {
	db, admin, now := baseTest(t)
	op := fop(t, db, "Quiet Op", "active", now.Add(-time.Hour), 0)
	round(t, db, KindOpNoGideon, now)
	f := only(t, db, KindOpNoGideon)
	require.Equal(t, "critical", f.Severity)
	// before 24 hours: no escalation
	require.Equal(t, 0, escalate(db, now.Add(23*time.Hour)))
	// after 24 hours un-acknowledged: exactly one escalation, then never more
	before := notifCount(db)
	require.Equal(t, 1, escalate(db, now.Add(25*time.Hour)))
	require.Equal(t, before+1, notifCount(db))
	require.Equal(t, 0, escalate(db, now.Add(50*time.Hour)))
	require.Equal(t, before+1, notifCount(db))
	require.NotNil(t, only(t, db, KindOpNoGideon).EscalatedAt)

	// an acknowledged one stays acknowledged and silent while it lasts
	require.NoError(t, db.Model(&model.Finding{}).Where("id = ?", f.ID).Updates(map[string]interface{}{"escalated_at": nil}).Error)
	_, err := Acknowledge(admin, f.ID, "I know, on it")
	require.NoError(t, err)
	before = notifCount(db)
	r := round(t, db, KindOpNoGideon, now.Add(26*time.Hour))
	require.Equal(t, 1, r.Updated)
	got := only(t, db, KindOpNoGideon)
	require.Equal(t, model.StatusAcknowledged, got.Status)
	require.Equal(t, "I know, on it", got.Note)
	require.Equal(t, 0, escalate(db, now.Add(80*time.Hour)), "an acknowledged finding is never escalated")
	require.Equal(t, before, notifCount(db))
	// and resolves by itself when the cause goes
	db.Model(&op).Update("gideon_id", 4)
	r = round(t, db, KindOpNoGideon, now.Add(27*time.Hour))
	require.Equal(t, 1, r.Resolved)
	require.Equal(t, model.StatusResolved, only(t, db, KindOpNoGideon).Status)
}

func TestOneDetectorFailingDoesNotStopTheOthers(t *testing.T) {
	db, _, now := baseTest(t)
	fop(t, db, "Solo", "active", now.Add(-time.Hour), 0)
	dets := []Detector{
		{"boom", func(*gorm.DB, time.Time, Settings) ([]Detected, error) { return nil, errors.New("table missing") }},
		{"panic", func(*gorm.DB, time.Time, Settings) ([]Detected, error) { panic("oops") }},
		detectorFor(t, KindOpNoGideon),
	}
	sum := runAllAt(db, dets, now)
	require.ElementsMatch(t, []string{"boom", "panic"}, sum.Failed)
	require.Equal(t, 1, sum.Opened, "the good detector still ran")
	var j model.JobRun
	require.NoError(t, db.Where("name = ?", "detector:boom").First(&j).Error)
	require.False(t, j.LastOK)
	require.Contains(t, j.LastError, "table missing")
	require.Equal(t, uint(1), j.FailStreak)
	var fj model.JobRun
	require.NoError(t, db.Where("name = ?", "findings").First(&fj).Error)
	require.NotNil(t, fj.LastFinishedAt)
	// the second failure in a row makes the job_stale detector raise it
	runAllAt(db, dets, now.Add(time.Minute))
	found, err := detectJobStale(db, now.Add(2*time.Minute), DefaultSettings())
	require.NoError(t, err)
	require.NotEmpty(t, found)
}

func TestTwoRunsAtOnceNeverMakeTwoFindings(t *testing.T) {
	db, _, now := baseTest(t)
	d := []Detected{{SubjectType: "operation", SubjectID: 5, SubjectLabel: "X", Severity: "warning", Title: "T", Why: "w", Suggestion: "s"}}
	var wg sync.WaitGroup
	for i := 0; i < 6; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, _ = upsertAt(db, "race_kind", d, now)
		}()
	}
	wg.Wait()
	var n int64
	db.Model(&model.Finding{}).Where("kind = ?", "race_kind").Count(&n)
	require.EqualValues(t, 1, n)
	require.EqualValues(t, 1, notifCount(db), "told once")
}

func TestScoreIsExplainable(t *testing.T) {
	now := time.Now()
	f := model.Finding{Severity: "critical", Status: "open", OpenedAt: now.Add(-5 * time.Hour)}
	require.Equal(t, 100+5+10, Score(f, now))
	require.Equal(t, "critical, open 5 h, not yet seen", ScoreReason(f, now))
	old := model.Finding{Severity: "warning", Status: "open", OpenedAt: now.Add(-100 * time.Hour)}
	require.Equal(t, 50+24+10, Score(old, now), "the age bonus stops at 24")
	ack := model.Finding{Severity: "info", Status: "acknowledged", OpenedAt: now.Add(-10 * time.Minute)}
	at := now
	ack.AcknowledgedAt = &at
	require.Equal(t, 10, Score(ack, now))
	require.Equal(t, "info, just opened, acknowledged", ScoreReason(ack, now))
	// ranking: a fresh critical outranks an old warning; ties go to the newest
	views := rank([]model.Finding{old, f}, now)
	require.Equal(t, "critical", views[0].Severity)
}

func TestOnlyTheAdminMayUseFindings(t *testing.T) {
	db, admin, now := baseTest(t)
	member := fuser(t, db, "Dan", "Member", userModel.ROLE_ACCESS_CONTROL)
	fop(t, db, "Guarded", "active", now.Add(-time.Hour), 0)
	_, err := RunNow(admin)
	require.NoError(t, err)
	var f model.Finding
	require.NoError(t, db.First(&f).Error)

	_, err = ListForAdmin(member, "", 10)
	require.Error(t, err)
	_, err = Summary(member)
	require.Error(t, err)
	_, err = Acknowledge(member, f.ID, "")
	require.Error(t, err)
	_, err = Resolve(member, f.ID, "")
	require.Error(t, err)
	_, err = RunNow(member)
	require.Error(t, err)
	_, err = Get(userModel.Users{}, f.ID)
	require.Error(t, err)

	list, err := ListForAdmin(admin, "", 10)
	require.NoError(t, err)
	require.NotEmpty(t, list)
	s, err := Summary(admin)
	require.NoError(t, err)
	require.GreaterOrEqual(t, s.Open, 1)
	require.GreaterOrEqual(t, s.Critical, 1)
	require.NotEmpty(t, s.Jobs)
	_, err = ListViews(admin, "nonsense", "", 10)
	require.Error(t, err)
}

func TestAcknowledgeAndResolveByHand(t *testing.T) {
	db, admin, now := baseTest(t)
	fop(t, db, "Hand", "active", now.Add(-time.Hour), 0)
	round(t, db, KindOpNoGideon, now)
	f := only(t, db, KindOpNoGideon)

	v, err := Acknowledge(admin, f.ID, "looking")
	require.NoError(t, err)
	require.Equal(t, model.StatusAcknowledged, v.Status)
	require.Equal(t, admin.ID, *v.AcknowledgedByID)
	require.Contains(t, v.ScoreReason, "acknowledged")

	v, err = Resolve(admin, f.ID, "fixed by phone")
	require.NoError(t, err)
	require.Equal(t, model.StatusResolved, v.Status)
	_, err = Resolve(admin, f.ID, "")
	require.Error(t, err)
	_, err = Acknowledge(admin, f.ID, "")
	require.Error(t, err)

	// the cause is still there: the next round opens it again and tells the Admin again
	before := notifCount(db)
	r := round(t, db, KindOpNoGideon, now.Add(time.Minute))
	require.Equal(t, 1, r.Reopened)
	require.Equal(t, before+1, notifCount(db))

	// audit rows are written
	require.Eventually(t, func() bool {
		var n int64
		db.Model(&userModel.Audit{}).Where("action = ?", "findings").Count(&n)
		return n >= 2
	}, 3*time.Second, 20*time.Millisecond)
	_, err = Get(admin, 99999)
	require.Error(t, err)
}

func TestBeatRecordsAHeartbeatAndNeverPanics(t *testing.T) {
	db, _, _ := baseTest(t)
	BeatNow("shift_reminder", 300)
	BeatNow("shift_reminder", 300)
	var j model.JobRun
	require.NoError(t, db.Where("name = ?", "shift_reminder").First(&j).Error)
	require.Equal(t, uint(2), j.Runs)
	require.Equal(t, uint(300), j.ExpectedEverySeconds)
	require.True(t, j.LastOK)
	Beat("async_one", 60)
	require.Eventually(t, func() bool {
		var n int64
		db.Model(&model.JobRun{}).Where("name = ?", "async_one").Count(&n)
		return n == 1
	}, 3*time.Second, 20*time.Millisecond)
	Beat("", -5) // nonsense is swallowed
	database.SetTestDB(nil)
	BeatNow("x", 1) // no database: swallowed
	Beat("x", 1)
	time.Sleep(50 * time.Millisecond)
	database.SetTestDB(db)
}

// A round that opens many problems at once (the first round on a long history, or a new check) sends the Admin ONE
// summary, not one alert per old problem.
func TestManyNewProblemsAreOneSummaryAlert(t *testing.T) {
	db := fdb(t)
	fuser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	now := time.Now()
	var found []Detected
	for i := 1; i <= 8; i++ {
		found = append(found, Detected{SubjectType: "incident", SubjectID: uint(i), SubjectLabel: "x", Severity: model.SevWarning, Title: "old", Why: "old", Suggestion: "look"})
	}
	r, err := upsertAt(db, "test_many", found, now)
	require.NoError(t, err)
	require.Equal(t, 8, r.Opened)
	require.Equal(t, 8, r.Notified)
	require.EqualValues(t, 1, notifCount(db), "one summary for one Admin")
	var n notificationsModel.Notification
	require.NoError(t, db.Where("type = ?", string(NotifFinding)).First(&n).Error)
	require.Contains(t, n.Title, "8 problems found")

	// a few new problems are still told one by one
	few := found[:3]
	for i := range few {
		few[i].SubjectID += 100
	}
	r, err = upsertAt(db, "test_few", few, now)
	require.NoError(t, err)
	require.Equal(t, 3, r.Notified)
	require.EqualValues(t, 4, notifCount(db))
}