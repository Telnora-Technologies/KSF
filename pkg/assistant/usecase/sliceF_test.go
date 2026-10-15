package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	findingsModel "github.com/ksf-service/pkg/findings/model"
	findings "github.com/ksf-service/pkg/findings/usecase"
	opModel "github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func settingsDB(t *testing.T) (*gorm.DB, userModel.Users) {
	t.Helper()
	db := asstDB(t)
	require.NoError(t, db.AutoMigrate(&findingsModel.Finding{}, &findingsModel.JobRun{}, &findingsModel.FindingSetting{}, &findingsModel.FindingDigestLog{}))
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	return db, admin
}

func checkNow(t *testing.T, admin userModel.Users, kind string) findings.CheckState {
	t.Helper()
	list, err := findings.ListChecks(admin)
	require.NoError(t, err)
	for _, c := range list {
		if c.Kind == kind {
			return c
		}
	}
	t.Fatalf("no check %s", kind)
	return findings.CheckState{}
}

// say runs a sentence, then (when it asks to confirm) says Yes, and returns the final reply.
func sayAndConfirm(t *testing.T, admin userModel.Users, text string) (summary model.Response, final model.Response) {
	t.Helper()
	summary = send(t, admin, model.Response{}, text, "", false)
	require.True(t, summary.NeedsConfirm, said(summary))
	final = send(t, admin, summary, "", "", true)
	return summary, final
}

func TestMorningSummaryLookUp(t *testing.T) {
	db, admin := settingsDB(t)
	seedFinding(t, db, "op_no_gideon:operation:1", "Ops X has no Gideon", "critical", "open")
	today := time.Now().In(timeutil.WAT).Format("2006-01-02")
	require.NoError(t, db.Create(&opModel.Operations{Name: "Dawn March", Venue: "Hall", EventDate: today, StartTime: "23:00", EndTime: "23:59", CreatorId: admin.ID, Status: opModel.OperationStatusScheduled}).Error)

	r := send(t, admin, model.Response{}, "how is today looking", "", false)
	require.Equal(t, "adm-morning", r.Flow, said(r))
	require.True(t, r.Done)
	out := said(r)
	require.Contains(t, out, "1 problem")
	require.Contains(t, out, "Dawn March")
	require.Contains(t, out, "no Gideon yet")
	flowsOffered := map[string]bool{}
	for _, o := range r.Menu {
		flowsOffered[o.Flow] = true
	}
	require.True(t, flowsOffered["adm-attention"], "a button to the problems when there are some")
	require.True(t, flowsOffered["assign-gideon"], "a button to fix what the operation needs")
}

func TestMorningSummaryWhenAllIsClear(t *testing.T) {
	_, admin := settingsDB(t)
	r := send(t, admin, model.Response{}, "morning summary", "", false)
	require.Equal(t, "adm-morning", r.Flow, said(r))
	require.Contains(t, said(r), "Nothing needs you today")
	for _, o := range r.Menu {
		require.NotEqual(t, "adm-attention", o.Flow)
	}
}

func TestOpeningGetsOneLineFromTheMorningSummary(t *testing.T) {
	db, admin := settingsDB(t)
	r := send(t, admin, model.Response{}, "", "", false)
	require.NotContains(t, said(r), "need you", "nothing to say when all is clear")
	require.NotContains(t, said(r), "problem needs you")

	seedFinding(t, db, "op_no_gideon:operation:1", "Ops X has no Gideon", "critical", "open")
	seedFinding(t, db, "op_thin_roster:operation:2", "Ops Y has nobody on its roster", "warning", "open")
	r = send(t, admin, model.Response{}, "", "", false)
	require.Contains(t, said(r), "2 problems need you (1 critical).")
	require.Equal(t, 1, strings.Count(said(r), "need you"), "one short line, not a list")
	require.NotEmpty(t, r.Messages[0], "the greeting stays first")
	require.Contains(t, r.Messages[1], "need you")
}

func TestListOfChecksShowsStateLimitsAndOpenProblems(t *testing.T) {
	db, admin := settingsDB(t)
	seedFinding(t, db, "x", "Ops X has no Gideon", "critical", "open")
	off := false
	_, err := findings.SetCheck(admin, "equipment_overdue", &off, nil)
	require.NoError(t, err)
	_, err = findings.SetCheck(admin, "incident_unassigned", nil, map[string]float64{"minutes_warning": 20})
	require.NoError(t, err)

	r := send(t, admin, model.Response{}, "which checks are on", "", false)
	require.Equal(t, "adm-checks-list", r.Flow, said(r))
	out := said(r)
	require.Contains(t, out, "There are 11 problem checks: 10 on, 1 off.")
	require.Contains(t, out, "Incident nobody has taken: on, warns after 20 minutes, urgent after 60 minutes,")
	require.Contains(t, out, "Equipment overdue: OFF (no limits to change).")
	require.Contains(t, out, "Changed from the standard.")
	require.Contains(t, out, "1 problem is open now.")
	require.Contains(t, out, "The daily morning summary is on")
	require.Contains(t, out, "7 am")
}

func TestTurningACheckOffThenReadBack(t *testing.T) {
	db, admin := settingsDB(t)
	f := seedFinding(t, db, "eq", "Radios are late", "warning", "open")
	require.NoError(t, db.Model(&f).Update("kind", "equipment_overdue").Error)

	summary, final := sayAndConfirm(t, admin, "turn off the equipment check")
	require.Equal(t, "adm-check-set", summary.Flow)
	require.Contains(t, strings.Join(summary.Summary, " "), "Turn off the check “Equipment overdue”")
	require.Contains(t, strings.Join(summary.Summary, " "), "1 problem of this kind is open now and will be closed")
	require.True(t, final.Done, said(final))
	require.Contains(t, said(final), "Done. “Equipment overdue” is switched off.")
	require.Contains(t, said(final), "will close at the next round")
	require.Contains(t, said(final), "Checked: the check now shows as off.")
	require.False(t, checkNow(t, admin, "equipment_overdue").Enabled)

	// and back on
	_, final = sayAndConfirm(t, admin, "turn on the equipment check again")
	require.Contains(t, said(final), "switched on again")
	require.Contains(t, said(final), "Checked: the check now shows as on.")
	require.True(t, checkNow(t, admin, "equipment_overdue").Enabled)
}

func TestChangingALimitFromOneSentence(t *testing.T) {
	_, admin := settingsDB(t)
	summary, final := sayAndConfirm(t, admin, "warn me about unassigned incidents after 30 minutes")
	require.Equal(t, "adm-check-set", summary.Flow)
	require.Contains(t, strings.Join(summary.Summary, " "), "from 15 minutes to 30 minutes")
	require.Contains(t, said(final), "is now 30 minutes (it was 15 minutes)")
	require.Contains(t, said(final), "Checked: the saved limit is now 30 minutes.")
	require.Equal(t, float64(30), checkNow(t, admin, "incident_unassigned").Values["minutes_warning"])
	require.Equal(t, float64(60), checkNow(t, admin, "incident_unassigned").Values["minutes_critical"], "the other limit is untouched")
}

func TestAnAmbiguousLimitIsAskedNotGuessed(t *testing.T) {
	_, admin := settingsDB(t)
	r := send(t, admin, model.Response{}, "set the unassigned incident limit to 45 minutes", "", false)
	require.Equal(t, "adm-check-set", r.Flow, said(r))
	require.NotNil(t, r.Ask)
	require.Equal(t, "param", r.Ask.Field, "this check has two limits: which one?")
	require.Contains(t, said(r), "Which limit do you mean?")
	r = send(t, admin, r, "", "minutes_critical", false)
	require.NotNil(t, r.Ask)
	require.Equal(t, "value", r.Ask.Field)
	r = send(t, admin, r, "90 minutes", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	r = send(t, admin, r, "", "", true)
	require.Contains(t, said(r), "Checked: the saved limit is now 90 minutes.")
	require.Equal(t, float64(90), checkNow(t, admin, "incident_unassigned").Values["minutes_critical"])
}

func TestLimitMistakesAreExplainedPlainly(t *testing.T) {
	_, admin := settingsDB(t)

	// out of range: told the range, asked again, nothing changed
	r := send(t, admin, model.Response{}, "set the stale incident limit to 0", "", false)
	require.Equal(t, "adm-check-set", r.Flow, said(r))
	require.Contains(t, said(r), "must be a whole number from 1 to 168 hours. You said 0.")
	require.NotNil(t, r.Ask)
	require.Equal(t, "value", r.Ask.Field)
	r = send(t, admin, r, "500", "", false)
	require.Contains(t, said(r), "from 1 to 168 hours. You said 500.")
	require.False(t, r.NeedsConfirm)
	r = send(t, admin, r, "2.5", "", false)
	require.Contains(t, said(r), "whole number")
	r = send(t, admin, r, "banana", "", false)
	require.Contains(t, said(r), "Please type a whole number")
	r = send(t, admin, r, "90 minutes", "", false)
	require.Contains(t, said(r), "counted in whole hours")
	r = send(t, admin, r, "2 days", "", false)
	require.True(t, r.NeedsConfirm, said(r)) // 48 hours is fine
	r = send(t, admin, r, "", "", true)
	require.Equal(t, float64(48), checkNow(t, admin, "incident_stale").Values["hours"])

	// "urgent" cannot be lower than "warning"
	r = send(t, admin, model.Response{}, "set the urgent unassigned incident limit to 5 minutes", "", false)
	require.Contains(t, said(r), "cannot be lower than the warning limit")
	require.Equal(t, float64(60), checkNow(t, admin, "incident_unassigned").Values["minutes_critical"])

	// units are turned into the limit's own unit
	r = send(t, admin, model.Response{}, "set the unassigned incident warning to 1 hour", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, strings.Join(r.Summary, " "), "to 60 minutes")

	// a check with no limits says so
	r = send(t, admin, model.Response{}, "set the equipment limit to 5", "", false)
	require.Contains(t, said(r), "has no limit to change")
	require.NotNil(t, r.Ask)
	require.Equal(t, "what", r.Ask.Field)
	for _, o := range r.Ask.Options {
		require.NotEqual(t, "limit", o.Value, "a check without limits is never offered a limit")
	}
}

func TestPuttingACheckBackToStandard(t *testing.T) {
	_, admin := settingsDB(t)
	off := false
	_, err := findings.SetCheck(admin, "incident_stale", &off, map[string]float64{"hours": 12})
	require.NoError(t, err)
	require.True(t, checkNow(t, admin, "incident_stale").Customised)

	summary, final := sayAndConfirm(t, admin, "reset the stale incident check")
	require.Contains(t, strings.Join(summary.Summary, " "), "back to its standard limits")
	require.Contains(t, strings.Join(summary.Summary, " "), "Standard: warns after 6 hours without an update,")
	require.Contains(t, said(final), "Checked: the check shows its standard limits and is on.")
	st := checkNow(t, admin, "incident_stale")
	require.True(t, st.Enabled)
	require.False(t, st.Customised)
	require.Equal(t, float64(6), st.Values["hours"])
}

func TestTheDailySummaryOnOffAndHour(t *testing.T) {
	_, admin := settingsDB(t)
	state := func() findings.DigestState {
		d, err := findings.GetDigest(admin)
		require.NoError(t, err)
		return d
	}
	require.True(t, state().Enabled)

	summary, final := sayAndConfirm(t, admin, "stop the daily summary")
	require.Equal(t, "adm-digest-set", summary.Flow)
	require.Contains(t, strings.Join(summary.Summary, " "), "one setting for all the Admins")
	require.Contains(t, said(final), "Done. The daily morning summary is off.")
	require.Contains(t, said(final), "Checked:")
	require.False(t, state().Enabled)

	// "send ... at 8" also turns it back on
	summary, final = sayAndConfirm(t, admin, "send my morning summary at 8")
	require.Contains(t, strings.Join(summary.Summary, " "), "from 8 am")
	require.Contains(t, said(final), "on and goes out from 8 am (Nigerian time)")
	require.Equal(t, findings.DigestState{Enabled: true, Hour: 8}, findings.DigestState{Enabled: state().Enabled, Hour: state().Hour})

	_, final = sayAndConfirm(t, admin, "wake me with the summary at 6 am")
	require.Equal(t, 6, state().Hour)
	require.Contains(t, said(final), "6 am")

	_, final = sayAndConfirm(t, admin, "turn off the morning notification")
	require.False(t, state().Enabled)
	_, final = sayAndConfirm(t, admin, "turn on the morning summary")
	require.Contains(t, said(final), "Checked: the daily morning summary is on")
	require.True(t, state().Enabled)
	require.Equal(t, 6, state().Hour, "turning it on keeps the hour")
}

func TestTheSummaryHourMustBeInRange(t *testing.T) {
	_, admin := settingsDB(t)
	r := send(t, admin, model.Response{}, "send my morning summary at 3", "", false)
	require.Equal(t, "adm-digest-set", r.Flow, said(r))
	require.Contains(t, said(r), "between 4 am and 12 noon")
	require.NotNil(t, r.Ask)
	require.Equal(t, "hour", r.Ask.Field)
	r = send(t, admin, r, "7:30", "", false)
	require.Contains(t, said(r), "on the hour")
	r = send(t, admin, r, "8pm", "", false)
	require.Contains(t, said(r), "between 4 am and 12 noon")
	r = send(t, admin, r, "11", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	r = send(t, admin, r, "", "", true)
	d, err := findings.GetDigest(admin)
	require.NoError(t, err)
	require.Equal(t, 11, d.Hour)
}

func TestOnlyTheAdminCanUseTheSettingsFlows(t *testing.T) {
	db, _ := settingsDB(t)
	member := asstUser(t, db, "Dan", "Member", "dan", userModel.ROLE_ACCESS_CONTROL)
	for _, id := range []string{"adm-morning", "adm-checks-list", "adm-check-set", "adm-digest-set"} {
		_, err := Message(member, model.Request{Flow: id})
		require.Error(t, err, id)
	}
	for _, text := range []string{"turn off the equipment check", "morning summary", "which checks are on", "stop the daily summary"} {
		r := send(t, member, model.Response{}, text, "", false)
		require.NotContains(t, r.Flow, "adm-", text)
	}
	// the findings package refuses a non-Admin too, even if the flow were reached
	off := false
	_, err := findings.SetCheck(member, "equipment_overdue", &off, nil)
	require.Error(t, err)
	_, err = lookupMorning(db, member, fields{})
	require.Error(t, err)
	_, err = executeCheckSet(db, member, fields{"check": "equipment_overdue", "what": "off"})
	require.Error(t, err)
	_, err = executeDigestSet(db, member, fields{"what": "off"})
	require.Error(t, err)
}

func TestYesTicketRulesApplyToTheSettingsActions(t *testing.T) {
	_, admin := settingsDB(t)
	// a Yes without a summary this server showed does nothing
	r := send(t, admin, model.Response{Flow: "adm-check-set", Fields: map[string]string{"check": "equipment_overdue", "what": "off"}}, "", "", true)
	require.False(t, r.Done, said(r))
	require.True(t, r.NeedsConfirm)
	require.True(t, checkNow(t, admin, "equipment_overdue").Enabled, "nothing was changed")

	// the same Yes twice does it once
	r = send(t, admin, model.Response{Flow: "adm-check-set", Fields: map[string]string{"check": "equipment_overdue", "what": "off"}}, "", "", false)
	require.True(t, r.NeedsConfirm)
	first := send(t, admin, r, "", "", true)
	require.Contains(t, said(first), "switched off")
	second := send(t, admin, r, "", "", true)
	require.Contains(t, said(second), "already done")
}

func TestARefusedAnswerOrAFailedSaveIsShownPlainly(t *testing.T) {
	db, admin := settingsDB(t)

	// an answer that was never valid is refused at Yes, in plain words, and nothing changes
	r := send(t, admin, model.Response{Flow: "adm-check-set", Fields: map[string]string{"check": "incident_stale", "what": "limit", "param": "hours", "value": "500"}}, "", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	r = send(t, admin, r, "", "", true)
	require.False(t, r.Done && strings.Contains(said(r), "Done."), said(r))
	require.Contains(t, said(r), "One answer needs to change")
	require.Contains(t, said(r), "from 1 to 168 hours")
	require.Equal(t, float64(6), checkNow(t, admin, "incident_stale").Values["hours"])

	// the save itself failing (the settings table is gone): the reason is shown and the Assistant says it stopped
	r = send(t, admin, model.Response{Flow: "adm-digest-set", Fields: map[string]string{"what": "off"}}, "", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.NoError(t, db.Migrator().DropTable(&findingsModel.FindingSetting{}))
	r = send(t, admin, r, "", "", true)
	require.True(t, r.Done)
	require.Contains(t, said(r), "I could not do that:")
	require.Contains(t, said(r), "I stopped there and did nothing further")
	require.NotContains(t, said(r), "Done.")
}
