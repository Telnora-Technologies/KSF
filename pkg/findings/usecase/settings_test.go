package usecase

import (
	"strings"
	"testing"
	"time"

	attModel "github.com/ksf-service/pkg/attendance/model"
	"github.com/ksf-service/pkg/findings/model"
	incModel "github.com/ksf-service/pkg/incident/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	rcModel "github.com/ksf-service/pkg/routine_check/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// detect runs one detector with the settings that are stored right now.
func detect(t *testing.T, db *gorm.DB, kind string, now time.Time) []Detected {
	t.Helper()
	found, err := detectorFor(t, kind).Detect(db, now, LoadSettings(db))
	require.NoError(t, err)
	return found
}

func params(t *testing.T, admin userModel.Users, kind string, p map[string]float64) {
	t.Helper()
	_, err := SetCheck(admin, kind, nil, p)
	require.NoError(t, err)
}

func boolp(b bool) *bool { return &b }

func TestCatalogCoversEveryDetectorWithTheOldDefaults(t *testing.T) {
	cat := CheckCatalog()
	require.Len(t, cat, 12)
	byKind := map[string]CheckInfo{}
	for _, c := range cat {
		byKind[c.Kind] = c
		require.NotEmpty(t, c.Title)
		require.NotEmpty(t, c.Description)
		require.NotNil(t, c.Params)
		for _, p := range c.Params {
			require.NotEmpty(t, p.Label)
			require.Contains(t, []string{"minutes", "hours", "count", "times"}, p.Unit)
			require.LessOrEqual(t, p.Min, p.Default, c.Kind+"."+p.Key)
			require.LessOrEqual(t, p.Default, p.Max, c.Kind+"."+p.Key)
		}
	}
	for _, d := range Detectors() {
		_, ok := byKind[d.Kind]
		require.True(t, ok, "no catalog entry for %s", d.Kind)
	}
	// the defaults are exactly what the checks always did
	want := map[string]map[string]float64{
		KindOpNoGideon:         {"hours_ahead": 24},
		KindOpThinRoster:       {"hours_ahead": 24},
		KindOpenCheckinOld:     {"hours": 24},
		KindIncidentUnassigned: {"minutes_warning": 15, "minutes_critical": 60, "moderate_factor": 2},
		KindIncidentStale:      {"hours": 6, "moderate_factor": 2},
		KindEquipmentOverdue:   {},
		KindCheckinRefusals:    {"warn_count": 3, "critical_count": 6},
		KindRoutineUnanswered:  {"hours": 6},
		KindOpStuck:            {"hours_after_end": 12, "minutes_late_start": 30},
		KindOpNoVenue:          {},
		KindJobStale:           {"multiplier": 3},
		KindNoPushTokenAdmin:   {},
	}
	cfg := DefaultSettings()
	for kind, ps := range want {
		require.Len(t, byKind[kind].Params, len(ps), kind)
		for k, v := range ps {
			require.Equal(t, v, cfg.Num(kind, k), kind+"."+k)
		}
		require.True(t, cfg.Enabled(kind))
	}
}

func TestListChecksShowsDefaultsAndOpenCounts(t *testing.T) {
	db, admin, now := baseTest(t)
	fop(t, db, "Nogi", "active", now.Add(-time.Hour), 0)
	round(t, db, KindOpNoGideon, now)
	list, err := ListChecks(admin)
	require.NoError(t, err)
	require.Len(t, list, 12)
	var got CheckState
	for _, c := range list {
		require.True(t, c.Enabled)
		require.False(t, c.Customised)
		if c.Kind == KindOpNoGideon {
			got = c
		}
	}
	require.Equal(t, 1, got.OpenCount)
	require.Equal(t, map[string]float64{"hours_ahead": 24}, got.Values)
	require.Equal(t, "Operation without a Gideon", got.Title)
}

func TestIncidentUnassignedHonoursChangedLimits(t *testing.T) {
	db, admin, now := baseTest(t)
	inc := incModel.Incident{IncidentCode: "INC-1", Title: "Fight", Type: "fight", Severity: "critical", Status: "Open", CreatorId: 1, CreatedAt: now.Add(-20 * time.Minute)}
	require.NoError(t, db.Create(&inc).Error)
	require.Len(t, detect(t, db, KindIncidentUnassigned, now), 1, "the standard 15 minutes")
	params(t, admin, KindIncidentUnassigned, map[string]float64{"minutes_warning": 30})
	require.Empty(t, detect(t, db, KindIncidentUnassigned, now), "20 minutes is under the new 30")
	found := detect(t, db, KindIncidentUnassigned, now.Add(15*time.Minute))
	require.Len(t, found, 1)
	require.Equal(t, "warning", found[0].Severity)
	params(t, admin, KindIncidentUnassigned, map[string]float64{"minutes_critical": 45})
	found = detect(t, db, KindIncidentUnassigned, now.Add(30*time.Minute)) // 50 minutes old
	require.Equal(t, "critical", found[0].Severity)
}

func TestEveryDetectorHonoursItsChangedLimit(t *testing.T) {
	db, admin, now := baseTest(t)

	// op_no_gideon and op_thin_roster: look-ahead
	fop(t, db, "Later", "scheduled", now.Add(5*time.Hour), 0)
	require.Len(t, detect(t, db, KindOpNoGideon, now), 1)
	require.Len(t, detect(t, db, KindOpThinRoster, now), 1)
	params(t, admin, KindOpNoGideon, map[string]float64{"hours_ahead": 2})
	params(t, admin, KindOpThinRoster, map[string]float64{"hours_ahead": 2})
	require.Empty(t, detect(t, db, KindOpNoGideon, now))
	require.Empty(t, detect(t, db, KindOpThinRoster, now))
	params(t, admin, KindOpNoGideon, map[string]float64{"hours_ahead": 6})
	require.Len(t, detect(t, db, KindOpNoGideon, now), 1)
	require.Empty(t, detect(t, db, KindOpThinRoster, now), "the other check keeps its own limit")

	// open_checkin_old
	op := fop(t, db, "Parade", "active", now.Add(-12*time.Hour), 9)
	require.NoError(t, db.Create(&attModel.Attendance{UserId: 21, OperationId: op.ID, Day: "2026-10-12", CheckedInAt: now.Add(-10 * time.Hour)}).Error)
	require.Empty(t, detect(t, db, KindOpenCheckinOld, now))
	params(t, admin, KindOpenCheckinOld, map[string]float64{"hours": 8})
	require.Len(t, detect(t, db, KindOpenCheckinOld, now), 1)

	// incident_stale
	require.NoError(t, db.Create(&incModel.Incident{IncidentCode: "INC-4", Title: "Theft", Type: "theft", Severity: "high", Status: "In Progress", AssignedTo: 5,
		CreatorId: 1, CreatedAt: now.Add(-9 * time.Hour), UpdatedAt: now.Add(-7 * time.Hour)}).Error)
	require.Len(t, detect(t, db, KindIncidentStale, now), 1)
	params(t, admin, KindIncidentStale, map[string]float64{"hours": 12})
	require.Empty(t, detect(t, db, KindIncidentStale, now))

	// routine_unanswered
	rop := fop(t, db, "Day Shift", "active", now.Add(-10*time.Hour), 9)
	rq := rcModel.Request{RequesterId: admin.ID, OperationId: rop.ID, Scope: "all", CreatedAt: now.Add(-7 * time.Hour)}
	require.NoError(t, db.Create(&rq).Error)
	require.NoError(t, db.Create(&rcModel.RequestTarget{RequestId: rq.ID, UserId: 11}).Error)
	require.Len(t, detect(t, db, KindRoutineUnanswered, now), 1)
	params(t, admin, KindRoutineUnanswered, map[string]float64{"hours": 12})
	require.Empty(t, detect(t, db, KindRoutineUnanswered, now))

	// op_stuck: both limits
	end := now.Add(-14 * time.Hour)
	stuck := fop(t, db, "Long Gone", "active", now.Add(-30*time.Hour), 9)
	db.Model(&stuck).Updates(map[string]interface{}{"end_time": end.Format("15:04"), "end_date": end.Format("2006-01-02")})
	fop(t, db, "Late Starter", "scheduled", now.Add(-40*time.Minute), 9)
	require.Len(t, detect(t, db, KindOpStuck, now), 2)
	params(t, admin, KindOpStuck, map[string]float64{"hours_after_end": 24})
	require.Len(t, detect(t, db, KindOpStuck, now), 1, "the long-ended one is no longer stuck")
	params(t, admin, KindOpStuck, map[string]float64{"minutes_late_start": 60})
	require.Empty(t, detect(t, db, KindOpStuck, now))
}

func TestCheckinRefusalsCounts(t *testing.T) {
	db, admin, now := baseTest(t)
	u := fuser(t, db, "Rex", "Refused")
	for i := 0; i < 3; i++ {
		require.NoError(t, db.Create(&attModel.CheckAttempt{UserId: u.ID, OperationId: 1, Kind: "in", Reason: attModel.ReasonOutside,
			CreatedAt: now.Add(-time.Duration(i+1) * time.Hour)}).Error)
	}
	found := detect(t, db, KindCheckinRefusals, now)
	require.Len(t, found, 1)
	require.Equal(t, "warning", found[0].Severity)
	params(t, admin, KindCheckinRefusals, map[string]float64{"warn_count": 5, "critical_count": 8})
	require.Empty(t, detect(t, db, KindCheckinRefusals, now))
	params(t, admin, KindCheckinRefusals, map[string]float64{"warn_count": 2, "critical_count": 3})
	found = detect(t, db, KindCheckinRefusals, now)
	require.Len(t, found, 1)
	require.Equal(t, "critical", found[0].Severity)
}

func TestJobStaleMultiplier(t *testing.T) {
	db, admin, now := baseTest(t)
	old := processStart
	processStart = now.Add(-24 * time.Hour)
	defer func() { processStart = old }()
	last := now.Add(-20 * time.Minute)
	started, finished := last, last
	require.NoError(t, db.Create(&model.JobRun{Name: "slowpoke", ExpectedEverySeconds: 300, LastStartedAt: &started, LastFinishedAt: &finished, LastOK: true}).Error)
	require.Len(t, detect(t, db, KindJobStale, now), 1, "20 minutes is more than 3 x 5")
	params(t, admin, KindJobStale, map[string]float64{"multiplier": 5})
	require.Empty(t, detect(t, db, KindJobStale, now), "20 minutes is under 5 x 5")
	sum, err := summaryAt(db, now, LoadSettings(db))
	require.NoError(t, err)
	require.True(t, sum.JobsOK, "the summary uses the same multiplier")
}

func TestDisablingACheckResolvesItsFindingsAndStopsNewOnes(t *testing.T) {
	db, admin, now := baseTest(t)
	op := fop(t, db, "Quiet Op", "active", now.Add(-time.Hour), 0)
	fop(t, db, "Other Op", "active", now.Add(-time.Hour), 7)
	dets := []Detector{detectorFor(t, KindOpNoGideon), detectorFor(t, KindOpThinRoster)}
	sum := runAllAt(db, dets, now)
	require.Equal(t, 3, sum.Opened, "one no-Gideon, and two empty rosters")
	require.Equal(t, model.StatusOpen, only(t, db, KindOpNoGideon).Status)
	before := notifCount(db)

	st, err := SetCheck(admin, KindOpNoGideon, boolp(false), nil)
	require.NoError(t, err)
	require.False(t, st.Enabled)
	require.True(t, st.Customised)
	sum = runAllAt(db, dets, now.Add(time.Minute))
	f := only(t, db, KindOpNoGideon)
	require.Equal(t, model.StatusResolved, f.Status)
	require.Equal(t, "this check was turned off", f.Note)
	require.Equal(t, before, notifCount(db), "closing is quiet")
	require.Empty(t, sum.Failed)

	// a new problem of that kind does not open while it is off
	fop(t, db, "Brand New", "active", now.Add(-time.Hour), 0)
	runAllAt(db, dets, now.Add(2*time.Minute))
	var n int64
	db.Model(&model.Finding{}).Where("kind = ?", KindOpNoGideon).Count(&n)
	require.EqualValues(t, 1, n)
	// other checks carry on
	db.Model(&model.Finding{}).Where("kind = ? AND status = ?", KindOpThinRoster, model.StatusOpen).Count(&n)
	require.EqualValues(t, 3, n)

	// switched back on: it opens again, and tells the Admin
	st, err = SetCheck(admin, KindOpNoGideon, boolp(true), nil)
	require.NoError(t, err)
	require.True(t, st.Enabled)
	require.False(t, st.Customised, "back to the standard, so nothing is stored")
	sum = runAllAt(db, dets, now.Add(3*time.Minute))
	require.Equal(t, 2, sum.Results[0].Seen)
	db.Model(&model.Finding{}).Where("kind = ? AND status = ?", KindOpNoGideon, model.StatusOpen).Count(&n)
	require.EqualValues(t, 2, n)
	reopened := model.Finding{}
	require.NoError(t, db.Where("subject_id = ? AND kind = ?", op.ID, KindOpNoGideon).First(&reopened).Error)
	require.Equal(t, model.StatusOpen, reopened.Status)
	require.Equal(t, uint(2), reopened.Occurrences)
	require.Empty(t, reopened.Note)
}

func TestSettingsValidation(t *testing.T) {
	db, admin, _ := baseTest(t)
	_ = db
	_, err := SetCheck(admin, "no_such_check", boolp(false), nil)
	require.ErrorContains(t, err, "I do not know a problem check")
	_, err = SetCheck(admin, KindIncidentStale, nil, map[string]float64{"minutes": 5})
	require.ErrorContains(t, err, "has no setting called")
	_, err = SetCheck(admin, KindEquipmentOverdue, nil, map[string]float64{"hours": 5})
	require.ErrorContains(t, err, "no limits that can be changed")
	_, err = SetCheck(admin, KindIncidentStale, nil, map[string]float64{"hours": 0})
	require.ErrorContains(t, err, "must be between 1 and 168")
	_, err = SetCheck(admin, KindIncidentStale, nil, map[string]float64{"hours": 169})
	require.ErrorContains(t, err, "must be between")
	_, err = SetCheck(admin, KindIncidentStale, nil, map[string]float64{"hours": 2.5})
	require.ErrorContains(t, err, "whole number")
	_, err = SetCheck(admin, KindOpStuck, nil, map[string]float64{"minutes_late_start": 4})
	require.ErrorContains(t, err, "must be between 5 and 720")
	_, err = SetCheck(admin, KindIncidentStale, nil, nil)
	require.ErrorContains(t, err, "Nothing to change")
	// warning above urgent, in one call and against what is stored
	_, err = SetCheck(admin, KindIncidentUnassigned, nil, map[string]float64{"minutes_warning": 90, "minutes_critical": 30})
	require.ErrorContains(t, err, "urgent limit cannot be lower")
	_, err = SetCheck(admin, KindIncidentUnassigned, nil, map[string]float64{"minutes_warning": 90})
	require.ErrorContains(t, err, "urgent limit cannot be lower", "90 is above the stored 60")
	_, err = SetCheck(admin, KindCheckinRefusals, nil, map[string]float64{"warn_count": 7})
	require.ErrorContains(t, err, "urgent limit cannot be lower")
	// a refused change stores nothing
	list, err := ListChecks(admin)
	require.NoError(t, err)
	for _, c := range list {
		require.False(t, c.Customised, c.Kind)
	}
	// both together are fine
	st, err := SetCheck(admin, KindIncidentUnassigned, nil, map[string]float64{"minutes_warning": 90, "minutes_critical": 120})
	require.NoError(t, err)
	require.Equal(t, 90.0, st.Values["minutes_warning"])
	require.Equal(t, 120.0, st.Values["minutes_critical"])
}

func TestSettingsAreAdminOnly(t *testing.T) {
	db, admin, _ := baseTest(t)
	member := fuser(t, db, "Dan", "Member", userModel.ROLE_ACCESS_CONTROL)
	_, err := ListChecks(member)
	require.EqualError(t, err, "only the Admin can do that")
	_, err = SetCheck(member, KindOpStuck, boolp(false), nil)
	require.EqualError(t, err, "only the Admin can do that")
	_, err = ResetCheck(member, KindOpStuck)
	require.EqualError(t, err, "only the Admin can do that")
	_, err = Morning(member)
	require.EqualError(t, err, "only the Admin can do that")
	_, err = GetDigest(member)
	require.EqualError(t, err, "only the Admin can do that")
	_, err = SetDigest(member, boolp(false), nil)
	require.EqualError(t, err, "only the Admin can do that")
	// an Admin whose roles were not loaded is refused too
	bare := userModel.Users{}
	bare.ID = admin.ID
	_, err = ListChecks(bare)
	require.Error(t, err)
	var n int64
	db.Model(&model.FindingSetting{}).Count(&n)
	require.EqualValues(t, 0, n)
}

func TestResetCheckAndSettingsDoNotLeakBetweenKinds(t *testing.T) {
	db, admin, _ := baseTest(t)
	params(t, admin, KindOpenCheckinOld, map[string]float64{"hours": 48})
	params(t, admin, KindRoutineUnanswered, map[string]float64{"hours": 72})
	_, err := SetCheck(admin, KindOpStuck, boolp(false), map[string]float64{"hours_after_end": 20})
	require.NoError(t, err)
	cfg := LoadSettings(db)
	require.Equal(t, 48.0, cfg.Num(KindOpenCheckinOld, "hours"))
	require.Equal(t, 72.0, cfg.Num(KindRoutineUnanswered, "hours"))
	require.Equal(t, 24.0, cfg.Num(KindOpNoGideon, "hours_ahead"), "untouched kinds keep the standard")
	require.Equal(t, 6.0, cfg.Num(KindIncidentStale, "hours"))
	require.False(t, cfg.Enabled(KindOpStuck))
	require.True(t, cfg.Enabled(KindOpenCheckinOld))

	st, err := ResetCheck(admin, KindOpStuck)
	require.NoError(t, err)
	require.True(t, st.Enabled)
	require.False(t, st.Customised)
	require.Equal(t, 12.0, st.Values["hours_after_end"])
	cfg = LoadSettings(db)
	require.Equal(t, 48.0, cfg.Num(KindOpenCheckinOld, "hours"), "reset touches only its own check")
	_, err = ResetCheck(admin, "nope")
	require.ErrorContains(t, err, "I do not know")
	// resetting a check that was never changed is fine and changes nothing
	_, err = ResetCheck(admin, KindIncidentStale)
	require.NoError(t, err)
	require.Equal(t, 6.0, LoadSettings(db).Num(KindIncidentStale, "hours"))
}

func TestSettingChangesAreAudited(t *testing.T) {
	db, admin, _ := baseTest(t)
	params(t, admin, KindIncidentStale, map[string]float64{"hours": 10})
	_, err := SetCheck(admin, KindIncidentStale, boolp(false), nil)
	require.NoError(t, err)
	_, err = ResetCheck(admin, KindIncidentStale)
	require.NoError(t, err)
	_, err = SetDigest(admin, boolp(false), nil)
	require.NoError(t, err)
	require.Eventually(t, func() bool {
		var rows []userModel.Audit
		db.Where("action = ?", "findings").Find(&rows)
		text := ""
		for _, r := range rows {
			text += r.Details + "\n"
		}
		return strings.Contains(text, "changed the problem check \"Incident not updated for hours\": ") &&
			strings.Contains(text, "6 h -> 10 h") && strings.Contains(text, "turned on -> turned off") && strings.Contains(text, "reset to the standard") &&
			strings.Contains(text, "changed the morning summary: switched on -> off")
	}, 3*time.Second, 20*time.Millisecond)
}

func TestUnknownStoredValuesFallBackToTheDefault(t *testing.T) {
	db, _, _ := baseTest(t)
	require.NoError(t, db.Create(&model.FindingSetting{Key: "check.incident_stale.hours", Value: "banana"}).Error)
	require.NoError(t, db.Create(&model.FindingSetting{Key: "check.open_checkin_old.hours", Value: "99999"}).Error)
	cfg := LoadSettings(db)
	require.Equal(t, 6.0, cfg.Num(KindIncidentStale, "hours"))
	require.Equal(t, 24.0, cfg.Num(KindOpenCheckinOld, "hours"))
	require.Equal(t, 0.0, cfg.Num("unknown", "x"))
}

func modInc(t *testing.T, db *gorm.DB, code, sev, status string, created time.Time) incModel.Incident {
	t.Helper()
	inc := incModel.Incident{IncidentCode: code, Title: "T " + code, Type: "x", Severity: sev, Status: status, CreatorId: 1, CreatedAt: created}
	require.NoError(t, db.Create(&inc).Error)
	return inc
}

func TestModerateIncidentsAreWatchedWithLongerLimits(t *testing.T) {
	db, admin, now := baseTest(t)
	modInc(t, db, "INC-M1", "moderate", "Open", now.Add(-20*time.Minute))
	require.Empty(t, detect(t, db, KindIncidentUnassigned, now), "20 minutes is under the moderate limit of 30")
	found := detect(t, db, KindIncidentUnassigned, now.Add(15*time.Minute)) // 35 minutes old
	require.Len(t, found, 1)
	require.Equal(t, "warning", found[0].Severity)
	// even long after twice the urgent limit, a moderate one stays a warning
	found = detect(t, db, KindIncidentUnassigned, now.Add(5*time.Hour))
	require.Len(t, found, 1)
	require.Equal(t, "warning", found[0].Severity)
	// factor 1 = the same limits as a serious incident, but still never above a warning
	params(t, admin, KindIncidentUnassigned, map[string]float64{"moderate_factor": 1})
	found = detect(t, db, KindIncidentUnassigned, now)
	require.Len(t, found, 1)
	require.Equal(t, "warning", found[0].Severity)
	// a change through SetCheck is used
	params(t, admin, KindIncidentUnassigned, map[string]float64{"moderate_factor": 4})
	require.Empty(t, detect(t, db, KindIncidentUnassigned, now.Add(15*time.Minute)), "35 minutes is under 4 x 15")
	require.Len(t, detect(t, db, KindIncidentUnassigned, now.Add(45*time.Minute)), 1)
}

func TestMinorIncidentsAreNeverWatchedAndCriticalIsUnchanged(t *testing.T) {
	db, _, now := baseTest(t)
	modInc(t, db, "INC-L1", "minor", "Open", now.Add(-48*time.Hour))
	modInc(t, db, "INC-L2", "Minor", "In Progress", now.Add(-48*time.Hour))
	require.Empty(t, detect(t, db, KindIncidentUnassigned, now))
	require.Empty(t, detect(t, db, KindIncidentStale, now))
	c := modInc(t, db, "INC-C1", "critical", "Open", now.Add(-20*time.Minute))
	found := detect(t, db, KindIncidentUnassigned, now)
	require.Len(t, found, 1)
	require.Equal(t, uint(c.ID), found[0].SubjectID)
	require.Equal(t, "warning", found[0].Severity)
	db.Model(&c).Update("created_at", now.Add(-2*time.Hour))
	require.Equal(t, "critical", detect(t, db, KindIncidentUnassigned, now)[0].Severity)
}

func TestModerateStaleIncidentUsesTheFactor(t *testing.T) {
	db, admin, now := baseTest(t)
	inc := modInc(t, db, "INC-M2", "moderate", "In Progress", now.Add(-48*time.Hour))
	db.Model(&inc).UpdateColumn("updated_at", now.Add(-8*time.Hour))
	require.Empty(t, detect(t, db, KindIncidentStale, now), "8 hours is under 2 x 6")
	db.Model(&inc).UpdateColumn("updated_at", now.Add(-13*time.Hour))
	found := detect(t, db, KindIncidentStale, now)
	require.Len(t, found, 1)
	require.Equal(t, "warning", found[0].Severity)
	params(t, admin, KindIncidentStale, map[string]float64{"moderate_factor": 1})
	db.Model(&inc).UpdateColumn("updated_at", now.Add(-8*time.Hour))
	require.Len(t, detect(t, db, KindIncidentStale, now), 1, "factor 1 = the same 6 hours")
}

// An operation with no venue pin raises a finding (critical when running, a warning before it starts); it clears
// by itself once a pin is set, and an operation that is over is not watched.
func TestOperationWithoutAVenueRaisesAFindingAndClearsWhenPinned(t *testing.T) {
	db, _, now := baseTest(t)
	run := fop(t, db, "Rising Sun", "active", now.Add(-time.Hour), 1)
	soon := fop(t, db, "Coming Soon", "scheduled", now.Add(48*time.Hour), 1)
	fop(t, db, "Old One", "completed", now.Add(-72*time.Hour), 1)
	found := detect(t, db, KindOpNoVenue, now)
	require.Len(t, found, 2)
	bySubject := map[uint]Detected{}
	for _, d := range found {
		bySubject[d.SubjectID] = d
	}
	require.Equal(t, "critical", bySubject[run.ID].Severity)
	require.Equal(t, "warning", bySubject[soon.ID].Severity)
	require.Equal(t, "Rising Sun has no venue set", bySubject[run.ID].Title)
	require.Contains(t, bySubject[run.ID].Why, "nobody on it can check in")

	round(t, db, KindOpNoVenue, now)
	var open int64
	db.Model(&model.Finding{}).Where("kind = ? AND status = ?", KindOpNoVenue, model.StatusOpen).Count(&open)
	require.EqualValues(t, 2, open)

	lat, lng := 6.5, 3.3
	require.NoError(t, db.Model(&opModel.Operations{}).Where("id = ?", run.ID).Updates(map[string]interface{}{"venue_latitude": lat, "venue_longitude": lng}).Error)
	found = detect(t, db, KindOpNoVenue, now)
	require.Len(t, found, 1)
	require.Equal(t, soon.ID, found[0].SubjectID)
	round(t, db, KindOpNoVenue, now.Add(time.Minute))
	db.Model(&model.Finding{}).Where("kind = ? AND status = ?", KindOpNoVenue, model.StatusOpen).Count(&open)
	require.EqualValues(t, 1, open, "the finding for the pinned operation resolved by itself")
}
