package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	shiftModel "github.com/ksf-service/pkg/shifts/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"github.com/stretchr/testify/require"
)

func admWorld(t *testing.T) lookupWorld {
	t.Helper()
	w := newLookupWorld(t)
	require.NoError(t, w.db.AutoMigrate(&shiftModel.Shift{}, &attendanceModel.UserDevice{}))
	return w
}

func auditHas(t *testing.T, w lookupWorld, action, contains string) bool {
	t.Helper()
	// audit lines are written in the background: wait a moment for them
	for i := 0; i < 40; i++ {
		var rows []userModel.Audit
		require.NoError(t, w.db.Where("action = ?", action).Find(&rows).Error)
		for _, r := range rows {
			if strings.Contains(r.Details, contains) {
				return true
			}
		}
		time.Sleep(25 * time.Millisecond)
	}
	return false
}

var admFlowIDs = []string{"adm-edit-operation", "adm-remove-roster", "adm-team-lead", "adm-edit-user", "adm-user-roles",
	"adm-reset-checkin-phone", "adm-shift-create", "adm-shift-reassign", "adm-shift-complete", "adm-who-is-on-roster"}

// ---------------------------------------------------------------- Admin only, hidden from the short menu

func TestSliceAFlowsAreAdminOnlyAndHiddenFromTheShortMenu(t *testing.T) {
	w := admWorld(t)
	for _, id := range admFlowIDs {
		fl := findFlow(id)
		require.NotNil(t, fl, id)
		require.Nil(t, fl.Who, id+" must be Admin only")
		// a team member asking for it by name is refused, and it is written down
		_, err := Message(w.kemi, model.Request{Flow: id})
		require.Error(t, err, id)
		// and even a direct call of the action by a non-Admin is refused (defence in depth)
		if fl.Execute != nil {
			_, err = fl.Execute(w.db, w.kemi, fields{})
			require.Error(t, err, id+" Execute must check the Admin role itself")
		}
		if fl.Lookup != nil {
			_, err = fl.Lookup(w.db, w.kemi, fields{})
			require.Error(t, err, id+" Lookup must check the Admin role itself")
		}
		if fl.Execute != nil {
			require.NotNil(t, fl.Verify, id+" needs a read-back")
		}
	}
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	r := send(t, admin, model.Response{}, "", "", false)
	require.Len(t, r.Menu, 30, "the Admin's short menu does not grow (the Secretariat entry points are gone: the Admin only receives)")
	for _, o := range r.Menu {
		require.False(t, strings.HasPrefix(o.Flow, "adm-"), o.Flow)
	}
	// a non-Admin typing the sentence is told it is not for their role
	r = send(t, w.kemi, model.Response{}, "suspend user tobi two", "", false)
	require.Contains(t, said(r), "cannot do that one for your role")
}

func TestSliceASentencesReachTheRightFlowWithoutStealingOldOnes(t *testing.T) {
	w := admWorld(t)
	cases := map[string]string{
		"change the venue of ops michael to Main Hall":    "adm-edit-operation",
		"rename the operation harvest night":              "adm-edit-operation",
		"change the date of harvest night to friday":      "adm-edit-operation",
		"take kemi off the roster of ops michael":         "adm-remove-roster",
		"remove tobi from the roster":                     "adm-remove-roster",
		"promote kemi":                                    "adm-team-lead",
		"stop sarah being team lead":                      "adm-team-lead",
		"suspend user tobi two":                           "adm-edit-user",
		"change phone number of kemi":                     "adm-edit-user",
		"give role to tobi":                               "adm-user-roles",
		"reset the check in phone of kemi":                "adm-reset-checkin-phone",
		"create a shift for kemi tomorrow":                "adm-shift-create",
		"reassign shift to sarah":                         "adm-shift-reassign",
		"mark the shift complete":                         "adm-shift-complete",
		"who is on the roster of ops michael":             "adm-who-is-on-roster",
		"put kemi on ops michael as access control team lead": "add-roster",
		"how many people are on the roster":               "roster-count",
		"who is on the roster":                            "roster-count",
		"reset password for kemi":                         "reset-password",
		"assign a gideon":                                 "assign-gideon",
		"add a new user":                                  "add-user",
		"reactivate the operation":                        "change-operation",
		"end ops michael":                                 "change-operation",
	}
	for text, want := range cases {
		r := send(t, w.admin, model.Response{}, text, "", false)
		require.Equal(t, want, r.Flow, text+" -> "+said(r))
	}
}

// ---------------------------------------------------------------- edit an operation

func TestEditOperationVenueFromOneSentenceWithReadBackAndAudit(t *testing.T) {
	w := admWorld(t)
	r := send(t, w.admin, model.Response{}, "change the venue of ops michael to Main Hall", "", false)
	require.Equal(t, "adm-edit-operation", r.Flow, said(r))
	require.Equal(t, "venue", r.Fields["what"])
	require.Equal(t, "Main Hall", r.Fields["new_venue"])
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "Change the venue of “Ops Michael” from v to Main Hall.")

	// a Yes without having been shown the summary does nothing (the safety guard still applies)
	r = send(t, w.admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "Done. The venue of “Ops Michael” is now Main Hall.")
	require.Contains(t, said(r), "Checked: “Ops Michael”: venue is Main Hall, and it is still running.")
	var op opModel.Operations
	require.NoError(t, w.db.First(&op, w.michael.ID).Error)
	require.Equal(t, "Main Hall", op.Venue)
	require.Equal(t, opModel.OperationStatusActive, op.Status, "status never changes in an edit")
	require.True(t, auditHas(t, w, "assistant", "Change an operation's name, venue, date or times"))
	require.True(t, auditHas(t, w, "operation", "admin updated operation"))
}

func TestEditOperationDateTimesAndEndDate(t *testing.T) {
	w := admWorld(t)
	f := map[string]string{"operation": numStr(w.harvest.ID), "what": "date"}
	r := send(t, w.admin, model.Response{Flow: "adm-edit-operation", Fields: f}, "2030-03-05", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "from 2 Feb 2030 to 5 Mar 2030")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "Checked: “Harvest Night”: date is 5 Mar 2030, and it is still scheduled.")

	// an end time before the start is refused with the Edit screen's own reason
	f = map[string]string{"operation": numStr(w.harvest.ID), "what": "end_time"}
	r = send(t, w.admin, model.Response{Flow: "adm-edit-operation", Fields: f}, "8am", "", false)
	require.False(t, r.NeedsConfirm)
	require.Contains(t, said(r), "end date/time cannot be before the start date/time")

	// a later end time is fine; a last day makes it a several-day operation; skipping clears it
	r = send(t, w.admin, model.Response{Flow: "adm-edit-operation", Fields: f}, "6 pm", "", false)
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "end time is 18:00")
	f = map[string]string{"operation": numStr(w.harvest.ID), "what": "end_date"}
	r = send(t, w.admin, model.Response{Flow: "adm-edit-operation", Fields: f}, "2030-03-07", "", false)
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "last day is 7 Mar 2030")
	r = send(t, w.admin, model.Response{Flow: "adm-edit-operation", Fields: map[string]string{"operation": numStr(w.harvest.ID), "what": "end_date"}}, "", model.Skip, false)
	require.Contains(t, summaryText(r), "to none (a one-day operation)")
	r = send(t, w.admin, r, "", "", true)
	var op opModel.Operations
	require.NoError(t, w.db.First(&op, w.harvest.ID).Error)
	require.Nil(t, op.EndDate)
	require.Equal(t, "18:00", op.EndTime)
	require.Equal(t, "09:00", op.StartTime, "only the asked detail changed")
}

func TestEditOperationRefusesEndedOperationsDuplicateNamesAndPastDates(t *testing.T) {
	w := admWorld(t)
	done := opModel.Operations{Name: "Old Event", Venue: "v", EventDate: "2020-01-01", CreatorId: w.admin.ID, Status: opModel.OperationStatusCompleted}
	require.NoError(t, w.db.Create(&done).Error)
	// an ended operation is not even offered, and a forced answer is rejected at the Yes
	r := send(t, w.admin, model.Response{Flow: "adm-edit-operation", Fields: map[string]string{}}, "", "", false)
	for _, o := range r.Ask.Options {
		require.NotEqual(t, numStr(done.ID), o.Value)
	}
	f := map[string]string{"operation": numStr(done.ID), "what": "venue", "new_venue": "Elsewhere"}
	r = send(t, w.admin, model.Response{Flow: "adm-edit-operation", Fields: f}, "", "", false)
	r = send(t, w.admin, r, "", "", true)
	require.NotNil(t, r.Ask, said(r))
	require.Contains(t, said(r), "One answer needs to change")
	require.NoError(t, w.db.First(&done, done.ID).Error)
	require.Equal(t, "v", done.Venue)

	// a name already used by another operation
	r = send(t, w.admin, model.Response{Flow: "adm-edit-operation", Fields: map[string]string{"operation": numStr(w.michael.ID), "what": "name"}}, "harvest night", "", false)
	require.Contains(t, said(r), "already exists")
	// the same name it already has
	r = send(t, w.admin, model.Response{Flow: "adm-edit-operation", Fields: map[string]string{"operation": numStr(w.michael.ID), "what": "venue"}}, "v", "", false)
	require.Contains(t, said(r), "already")
	// a date in the past
	r = send(t, w.admin, model.Response{Flow: "adm-edit-operation", Fields: map[string]string{"operation": numStr(w.harvest.ID), "what": "date"}}, "2020-05-05", "", false)
	require.Contains(t, said(r), "cannot be in the past")
	// a running operation cannot have its start moved
	r = send(t, w.admin, model.Response{Flow: "adm-edit-operation", Fields: map[string]string{"operation": numStr(w.michael.ID)}}, "", "", false)
	require.Equal(t, "what", r.Ask.Field)
	for _, o := range r.Ask.Options {
		require.NotEqual(t, "date", o.Value)
		require.NotEqual(t, "start_time", o.Value)
	}
}

// ---------------------------------------------------------------- remove from a roster

func TestRemoveFromRosterTellsThemAndChecksTheRecord(t *testing.T) {
	w := admWorld(t)
	r := send(t, w.admin, model.Response{}, "take kemi off the roster of ops michael", "", false)
	require.Equal(t, "adm-remove-roster", r.Flow, said(r))
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "Take Kemi One (k.one) off the roster of Ops Michael (Access Control).")
	require.Contains(t, summaryText(r), "They are told they were removed")
	r = send(t, w.admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "was taken off Access Control on Ops Michael")
	require.Contains(t, said(r), "Checked: Kemi One (k.one) is no longer on the roster of Ops Michael.")
	require.Empty(t, admRows(w.db, w.michael.ID, w.kemi.ID))
	require.True(t, auditHas(t, w, "roster_remove", "Kemi"))
	require.True(t, auditHas(t, w, "assistant", "Take a person off an operation's roster"))
}

func TestRemoveFromRosterAsksWhichTeamAndWarnsAboutALead(t *testing.T) {
	w := admWorld(t)
	require.NoError(t, w.db.Create(&srModel.SpecialRoleAssignment{UserID: w.sarah.ID, OperationID: w.michael.ID, Role: "crowd_control", AssignedByID: w.admin.ID}).Error)
	f := map[string]string{"operation": numStr(w.michael.ID), "person": numStr(w.sarah.ID)}
	r := send(t, w.admin, model.Response{Flow: "adm-remove-roster", Fields: f}, "", "", false)
	require.NotNil(t, r.Ask)
	require.Equal(t, "role", r.Ask.Field)
	require.Len(t, r.Ask.Options, 3, "two teams and 'all of these'")
	// a team she is not on is rejected
	r2 := send(t, w.admin, r, "", "traffic_unit", false)
	require.Contains(t, said(r2), "Please tap one of the choices")
	r = send(t, w.admin, r, "", "access_control", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "Warning: Sarah Lead (s.lead) is the team lead of Access Control; that team will have no lead afterwards.")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "Checked: Sarah Lead (s.lead) is no longer on Access Control")
	require.Len(t, admRows(w.db, w.michael.ID, w.sarah.ID), 1, "her other team is untouched")

	// not on the roster at all: warned, then refused
	f = map[string]string{"operation": numStr(w.harvest.ID), "person": numStr(w.tobi.ID)}
	r = send(t, w.admin, model.Response{Flow: "adm-remove-roster", Fields: f}, "", "", false)
	require.Contains(t, summaryText(r), "Warning: Tobi Two (t.two) is not on the roster of Harvest Night")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "I could not do that")
}

func TestRemoveFromAllTeamsReportsPartialHonestlyAsAFeature(t *testing.T) {
	w := admWorld(t)
	require.NoError(t, w.db.Create(&srModel.SpecialRoleAssignment{UserID: w.kemi.ID, OperationID: w.michael.ID, Role: "crowd_control", AssignedByID: w.admin.ID}).Error)
	f := map[string]string{"operation": numStr(w.michael.ID), "person": numStr(w.kemi.ID), "role": "all"}
	r := send(t, w.admin, model.Response{Flow: "adm-remove-roster", Fields: f}, "", "", false)
	require.Contains(t, summaryText(r), "Access Control and Crowd Control")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "Kemi One (k.one) was taken off Access Control on Ops Michael and Kemi One (k.one) was taken off Crowd Control")
	require.Empty(t, admRows(w.db, w.michael.ID, w.kemi.ID))
}

// ---------------------------------------------------------------- team lead

func TestMakeAndStopATeamLead(t *testing.T) {
	w := admWorld(t)
	f := map[string]string{"lead_action": "make", "operation": numStr(w.michael.ID), "person": numStr(w.kemi.ID)}
	r := send(t, w.admin, model.Response{Flow: "adm-team-lead", Fields: f}, "", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "Kemi One (k.one) becomes the team lead of Access Control on Ops Michael.")
	require.Contains(t, summaryText(r), "Warning: Sarah Lead is the current Access Control team lead and will stop being lead.")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "Done. Kemi One (k.one) is now the team lead")
	require.Contains(t, said(r), "Checked: Kemi One (k.one) is the one team lead of Access Control.")
	var sarah srModel.SpecialRoleAssignment
	require.NoError(t, w.db.Where("user_id = ? AND operation_id = ?", w.sarah.ID, w.michael.ID).First(&sarah).Error)
	require.False(t, sarah.IsLead)
	require.True(t, auditHas(t, w, "roster_lead_set", "Kemi"))

	f = map[string]string{"lead_action": "stop", "operation": numStr(w.michael.ID), "person": numStr(w.kemi.ID)}
	r = send(t, w.admin, model.Response{Flow: "adm-team-lead", Fields: f}, "", "", false)
	require.Contains(t, summaryText(r), "After this Access Control has no team lead until you choose one.")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "Checked: Kemi One (k.one) is no longer team lead of Access Control; that team now has no team lead.")

	// stopping someone who is not a lead is warned about, and refused
	r = send(t, w.admin, model.Response{Flow: "adm-team-lead", Fields: f}, "", "", false)
	require.Contains(t, summaryText(r), "is not the team lead")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "I could not do that")
}

// ---------------------------------------------------------------- edit a user

func TestEditUserPhoneEmailAndSuspendActivate(t *testing.T) {
	w := admWorld(t)
	f := map[string]string{"edit_action": "phone", "person": numStr(w.tobi.ID)}
	r := send(t, w.admin, model.Response{Flow: "adm-edit-user", Fields: f}, "not a number", "", false)
	require.Contains(t, said(r), "does not look like a phone number")
	r = send(t, w.admin, model.Response{Flow: "adm-edit-user", Fields: f}, "+234 803 111 2222", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "Change the phone number of Tobi Two (t.two) from 1 to +234 803 111 2222.")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "Checked: Tobi Two (t.two) now has the phone number +234 803 111 2222.")

	f = map[string]string{"edit_action": "email", "person": numStr(w.tobi.ID)}
	r = send(t, w.admin, model.Response{Flow: "adm-edit-user", Fields: f}, "nonsense", "", false)
	require.Contains(t, said(r), "email address")
	r = send(t, w.admin, model.Response{Flow: "adm-edit-user", Fields: f}, "tobi@example.com", "", false)
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "now has the email tobi@example.com")

	// suspend: the summary says it signs them out everywhere
	f = map[string]string{"edit_action": "suspend", "person": numStr(w.tobi.ID)}
	r = send(t, w.admin, model.Response{Flow: "adm-edit-user", Fields: f}, "", model.Skip, false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "signs them out everywhere")
	require.Contains(t, summaryText(r), "Warning: Tobi Two (t.two) is on the roster of 1 running or scheduled operation(s)")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "is suspended and has been signed out everywhere")
	require.Contains(t, said(r), "Checked: Tobi Two (t.two) shows as suspended.")
	var u userModel.Users
	require.NoError(t, w.db.First(&u, w.tobi.ID).Error)
	require.Equal(t, userModel.USER_STATUS_SUSPENDED, u.Status)
	require.Equal(t, "+234 803 111 2222", u.Contact)
	require.Equal(t, "Tobi", u.Firstname, "the name is never touched")

	// activate: the suspended person is offered by name
	r = send(t, w.admin, model.Response{Flow: "adm-edit-user", Fields: map[string]string{"edit_action": "activate"}}, "", "", false)
	require.Equal(t, "account", r.Ask.Field)
	require.Len(t, r.Ask.Options, 1)
	r = send(t, w.admin, r, "", numStr(w.tobi.ID), false)
	require.True(t, r.NeedsConfirm, said(r))
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "is active again")
	require.NoError(t, w.db.First(&u, w.tobi.ID).Error)
	require.Equal(t, userModel.USER_STATUS_ACTIVE, u.Status)
}

func TestEditUserSurfacesTheLockoutGuardPlainly(t *testing.T) {
	w := admWorld(t)
	f := map[string]string{"edit_action": "suspend", "person": numStr(w.admin.ID), "reason": model.Skip}
	r := send(t, w.admin, model.Response{Flow: "adm-edit-user", Fields: f}, "", "", false)
	require.Contains(t, summaryText(r), "That is your own account. You cannot suspend yourself")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "cannot suspend or deactivate your own account")
	var u userModel.Users
	require.NoError(t, w.db.First(&u, w.admin.ID).Error)
	require.Equal(t, userModel.USER_STATUS_ACTIVE, u.Status)
}

// ---------------------------------------------------------------- permanent roles

func TestGiveAndTakeAwayAPermanentRoleKeepsTheOthers(t *testing.T) {
	w := admWorld(t)
	boss := asstUser(t, w.db, "Bea", "Boss", "bea.boss", userModel.ROLE_ADMIN)
	inv := userModel.Roles{}
	require.NoError(t, w.db.Where("name = ?", string(userModel.ROLE_INVENTORY)).FirstOrCreate(&inv, userModel.Roles{Name: userModel.ROLE_INVENTORY}).Error)

	// the options never include Admin
	r := send(t, w.admin, model.Response{Flow: "adm-user-roles", Fields: map[string]string{"role_action": "grant", "person": numStr(boss.ID)}}, "", "", false)
	require.Equal(t, "role", r.Ask.Field)
	require.Len(t, r.Ask.Options, 8) // M&E, Inventory, Finance, Secretariat and the four Transport roles
	for _, o := range r.Ask.Options {
		require.NotEqual(t, "admin", o.Value)
	}
	r2 := send(t, w.admin, r, "", "admin", false)
	require.Contains(t, said(r2), "Please tap one of the choices")

	r = send(t, w.admin, r, "", "inventory", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "Give the Inventory (the Guardian) role to Bea Boss (bea.boss).")
	require.Contains(t, summaryText(r), "With it they can run the store")
	r = send(t, w.admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "Done. Bea Boss (bea.boss) now has the Inventory (the Guardian) role.")
	require.Contains(t, said(r), "Checked: Bea Boss (bea.boss) holds the Inventory")
	require.True(t, admHasRole(w.db, boss.ID, userModel.ROLE_INVENTORY))
	require.True(t, admHasRole(w.db, boss.ID, userModel.ROLE_ADMIN), "the Admin role she already had is kept")
	require.True(t, auditHas(t, w, "update_roles", "Bea"))

	// granting it again is warned about and refused
	f := map[string]string{"role_action": "grant", "person": numStr(boss.ID), "role": "inventory"}
	r = send(t, w.admin, model.Response{Flow: "adm-user-roles", Fields: f}, "", "", false)
	require.Contains(t, summaryText(r), "already holds")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "I could not do that")

	// taking it away offers only what she holds, leaves Admin alone
	r = send(t, w.admin, model.Response{Flow: "adm-user-roles", Fields: map[string]string{"role_action": "revoke", "person": numStr(boss.ID)}}, "", "", false)
	require.Len(t, r.Ask.Options, 1)
	r = send(t, w.admin, r, "", "inventory", false)
	require.Contains(t, summaryText(r), "They can no longer run the store")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "does not hold the Inventory (the Guardian) role any more")
	require.False(t, admHasRole(w.db, boss.ID, userModel.ROLE_INVENTORY))
	require.True(t, admHasRole(w.db, boss.ID, userModel.ROLE_ADMIN))
}

// ---------------------------------------------------------------- check-in phone

func TestResetCheckInPhone(t *testing.T) {
	w := admWorld(t)
	require.NoError(t, w.db.Create(&attendanceModel.UserDevice{UserId: w.kemi.ID, DeviceId: "abc", RegisteredAt: time.Now()}).Error)
	r := send(t, w.admin, model.Response{}, "reset the check in phone of kemi", "", false)
	require.Equal(t, "adm-reset-checkin-phone", r.Flow, said(r))
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "Their next secure check-in registers a new phone")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "Checked: Kemi One (k.one) has no registered check-in phone now.")
	require.EqualValues(t, 0, admRegisteredPhones(w.db, w.kemi.ID))
	require.True(t, auditHas(t, w, "attendance", "reset the registered phone of Kemi"))

	// nothing registered: warned
	r = send(t, w.admin, model.Response{Flow: "adm-reset-checkin-phone", Fields: map[string]string{"person": numStr(w.kemi.ID)}}, "", "", false)
	require.Contains(t, summaryText(r), "has no check-in phone registered")
}

// ---------------------------------------------------------------- shifts

func TestShiftCreateReassignAndComplete(t *testing.T) {
	w := admWorld(t)
	f := map[string]string{
		"operation": model.Skip, "person": numStr(w.kemi.ID), "person_b": numStr(w.tobi.ID), "person_c": model.Skip,
		"date": time.Now().In(timeutil.WAT).AddDate(0, 0, 1).Format("2006-01-02"), "start_time": "08:00", "end_date": model.Skip, "end_time": "16:00",
	}
	r := send(t, w.admin, model.Response{Flow: "adm-shift-create", Fields: f}, "", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "Create a shift for Kemi One (k.one) and Tobi Two (t.two)")
	require.Contains(t, summaryText(r), "08:00 to 16:00 (Nigerian time)")
	r = send(t, w.admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "Done. 2 shift(s) created")
	require.Contains(t, said(r), "Checked: Kemi One (k.one) has the shift")
	require.Contains(t, said(r), "Checked: Tobi Two (t.two) has the shift")
	var shifts []shiftModel.Shift
	require.NoError(t, w.db.Order("id").Find(&shifts).Error)
	require.Len(t, shifts, 2)
	require.True(t, auditHas(t, w, "assistant", "Create a shift for one or more people"))

	// the same time again clashes: warned up front, and nothing more is created
	r = send(t, w.admin, model.Response{Flow: "adm-shift-create", Fields: f}, "", "", false)
	require.Contains(t, summaryText(r), "already has a shift that overlaps")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "I could not do that")
	require.Contains(t, said(r), "Kemi One (k.one) already has a shift that overlaps; nothing was created")
	var n int64
	w.db.Model(&shiftModel.Shift{}).Count(&n)
	require.EqualValues(t, 2, n)

	// reassign Kemi's shift to Sarah
	var kemiShift shiftModel.Shift
	require.NoError(t, w.db.Where("assigned_personnel_id = ?", w.kemi.ID).First(&kemiShift).Error)
	r = send(t, w.admin, model.Response{Flow: "adm-shift-reassign", Fields: map[string]string{}}, "", "", false)
	require.Equal(t, "shift", r.Ask.Field)
	require.Len(t, r.Ask.Options, 2)
	r = send(t, w.admin, r, "", numStr(kemiShift.ID), false)
	require.Equal(t, "person", r.Ask.Field)
	r = send(t, w.admin, r, "", numStr(w.sarah.ID), false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "(now with Kemi One (k.one)) to Sarah Lead (s.lead)")
	require.Contains(t, summaryText(r), "Warning: Kemi One (k.one) is not told that the shift was taken from them")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "Checked: The shift")
	require.Contains(t, said(r), "is with Sarah Lead (s.lead)")
	require.NoError(t, w.db.First(&kemiShift, kemiShift.ID).Error)
	require.Equal(t, w.sarah.ID, *kemiShift.AssignedPersonnelId)

	// complete it
	r = send(t, w.admin, model.Response{Flow: "adm-shift-complete", Fields: map[string]string{"shift": numStr(kemiShift.ID)}}, "", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "Warning: This shift has not started yet.")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "Checked: The shift shows as completed.")
	require.NoError(t, w.db.First(&kemiShift, kemiShift.ID).Error)
	require.Equal(t, shiftModel.ShiftStatusCompleted, kemiShift.Status)

	// a completed shift is no longer offered, and cannot be given away
	r = send(t, w.admin, model.Response{Flow: "adm-shift-reassign", Fields: map[string]string{}}, "", "", false)
	require.Len(t, r.Ask.Options, 1)
	r = send(t, w.admin, model.Response{Flow: "adm-shift-reassign", Fields: map[string]string{"shift": numStr(kemiShift.ID), "person": numStr(w.tobi.ID)}}, "", "", false)
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "One answer needs to change")
}

func TestShiftCreateRejectsABadWindow(t *testing.T) {
	w := admWorld(t)
	base := map[string]string{"operation": model.Skip, "person": numStr(w.kemi.ID), "person_b": model.Skip, "date": "today", "start_time": "10:00", "end_date": model.Skip}
	r := send(t, w.admin, model.Response{Flow: "adm-shift-create", Fields: base}, "9am", "", false)
	require.Contains(t, said(r), "end time must be after the start time")
	r = send(t, w.admin, model.Response{Flow: "adm-shift-create", Fields: map[string]string{"operation": model.Skip, "person": numStr(w.kemi.ID), "person_b": model.Skip}}, "2020-01-01", "", false)
	require.Contains(t, said(r), "already passed")
	require.Equal(t, "date", r.Ask.Field)
}

// ---------------------------------------------------------------- who is on a roster

func TestWhoIsOnTheRosterListsNamesByTeam(t *testing.T) {
	w := admWorld(t)
	r := send(t, w.admin, model.Response{}, "who is on the roster of ops michael", "", false)
	require.Equal(t, "adm-who-is-on-roster", r.Flow, said(r))
	require.True(t, r.Done, said(r))
	text := said(r)
	require.Contains(t, text, "Ops Michael has 3 people on its roster:")
	require.Contains(t, text, "Access Control: Sarah Lead (lead), Kemi One")
	require.Contains(t, text, "Traffic Unit: Tobi Two")
	r = send(t, w.admin, model.Response{}, "list the roster of harvest night", "", false)
	require.Contains(t, said(r), "nobody on its roster yet")
}
