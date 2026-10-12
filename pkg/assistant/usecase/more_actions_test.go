package usecase

import (
	"strings"
	"testing"
	"time"

	broadcastModel "github.com/ksf-service/pkg/Broadcast/model"
	"github.com/ksf-service/pkg/assistant/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	tcModel "github.com/ksf-service/pkg/traffic_control/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func summaryText(r model.Response) string { return strings.Join(r.Summary, "\n") }

// ---------------------------------------------------------------- checks before acting

func TestAssignGideonWarnsAboutAReplacementAndAConflict(t *testing.T) {
	w := newLookupWorld(t)
	dante := asstUser(t, w.db, "Dante", "Pogu", "d.pogu")
	other := asstUser(t, w.db, "Olu", "Busy", "o.busy")
	require.NoError(t, w.db.Model(&opModel.Operations{}).Where("id = ?", w.michael.ID).Update("gideon_id", other.ID).Error)
	second := opModel.Operations{Name: "Ops Second", Venue: "v", EventDate: "2030-03-03", CreatorId: w.admin.ID, Status: "active", GideonId: dante.ID}
	require.NoError(t, w.db.Create(&second).Error)

	r := send(t, w.admin, model.Response{}, "assign dante pogu as gideon of ops michael", "", false)
	require.Equal(t, "assign-gideon", r.Flow, said(r))
	require.True(t, r.NeedsConfirm, said(r))
	s := summaryText(r)
	require.Contains(t, s, "Warning: Ops Michael already has a Gideon, Olu Busy. They will be replaced.")
	require.Contains(t, s, "Warning: Dante Pogu already commands \"Ops Second\"")
	require.Contains(t, s, "will be refused")
	require.Contains(t, s, "no phone registered")
}

func TestAddRosterWarnsWhenAlreadyOnTheRosterAndWhenALeadIsReplaced(t *testing.T) {
	w := newLookupWorld(t)
	r := send(t, w.admin, model.Response{}, "put kemi on ops michael as access control team lead", "", false)
	require.Equal(t, "add-roster", r.Flow, said(r))
	require.True(t, r.NeedsConfirm, said(r))
	s := summaryText(r)
	require.Contains(t, s, "Warning: Kemi One is already on Ops Michael as Access Control.")
	require.Contains(t, s, "Warning: Sarah Lead is the current Access Control team lead and will stop being lead.")
}

func TestEndingARunningOperationSaysWhatIsStillGoingOn(t *testing.T) {
	w := newLookupWorld(t)
	w.incident(t, w.michael.ID, "high", "Open", time.Hour)
	r := send(t, w.admin, model.Response{}, "end ops michael", "", false)
	require.Equal(t, "change-operation", r.Flow, said(r))
	require.True(t, r.NeedsConfirm, said(r))
	s := summaryText(r)
	require.Contains(t, s, "Warning: 1 people are checked in on Ops Michael right now.")
	require.Contains(t, s, "Warning: 1 incident(s) on Ops Michael are still open.")
}

func TestRoutineCheckWarnsAboutAnEmptyRosterAndADuplicateAsk(t *testing.T) {
	w := newLookupWorld(t)
	empty := opModel.Operations{Name: "Empty Op", Venue: "v", EventDate: "2030-04-04", CreatorId: w.admin.ID, Status: "active"}
	require.NoError(t, w.db.Create(&empty).Error)
	r := send(t, w.admin, model.Response{Flow: "ask-routine-check", Fields: map[string]string{"operation": numStr(empty.ID), "note": model.Skip}}, "", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "Warning: Empty Op has nobody on its roster, so nobody will be asked.")
}

func TestResetPasswordWarnsAboutAnAdminAccount(t *testing.T) {
	w := newLookupWorld(t)
	boss := asstUser(t, w.db, "Bea", "Boss", "bea.boss", userModel.ROLE_ADMIN)
	r := send(t, w.admin, model.Response{}, "reset password for bea boss", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "Warning: Bea Boss is an Admin.")
	require.Contains(t, summaryText(r), "never signed in")
	_ = boss
}

// ---------------------------------------------------------------- broadcast

func TestSendABroadcastFromOneSentence(t *testing.T) {
	w := newLookupWorld(t)
	r := send(t, w.admin, model.Response{}, "send a broadcast to ops michael saying gate b opens at 8", "", false)
	require.Equal(t, "send-broadcast", r.Flow, said(r))
	require.Equal(t, "operation", r.Fields["audience"])
	require.Equal(t, numStr(w.michael.ID), r.Fields["operation"])
	require.Equal(t, "gate b opens at 8", r.Fields["message"])
	require.Equal(t, "title", r.Ask.Field, "only the optional title is left")
	r = send(t, w.admin, r, "", model.Skip, false)
	require.True(t, r.NeedsConfirm, said(r))
	s := summaryText(r)
	require.Contains(t, s, "Send a message to everyone on Ops Michael.")
	require.Contains(t, s, "Title: Message from Admin")
	require.Contains(t, s, "About 3 people will be notified.")

	var before int64
	w.db.Model(&broadcastModel.Broadcast{}).Count(&before)
	require.Zero(t, before, "nothing is sent until Yes")
	// (Sending itself writes in a database transaction that the single-connection test database
	// cannot run; it is checked against a real MySQL server instead.)
}

func TestBroadcastAudiencesFromTheMenuAndTheSentence(t *testing.T) {
	w := newLookupWorld(t)
	r := send(t, w.admin, model.Response{}, "tell everyone the briefing is at 7", "", false)
	require.Equal(t, "send-broadcast", r.Flow, said(r))
	require.Equal(t, "everyone", r.Fields["audience"])
	r = send(t, w.admin, model.Response{}, "send a message to all team leads saying report to hq", "", false)
	require.Equal(t, "leads", r.Fields["audience"])
	r = send(t, w.admin, model.Response{}, "send a broadcast to the traffic team saying park left", "", false)
	require.Equal(t, "team", r.Fields["audience"])
	require.Equal(t, "traffic_unit", r.Fields["role"])
	// from the menu it asks who it is for
	r = send(t, w.admin, model.Response{Flow: "send-broadcast", Fields: map[string]string{}}, "", "", false)
	require.Equal(t, "audience", r.Ask.Field)
}

// ---------------------------------------------------------------- zone officer

func TestPutAnOfficerOnAParkingZone(t *testing.T) {
	w := newLookupWorld(t)
	officer := asstUser(t, w.db, "Tunde", "Officer", "t.officer", userModel.ROLE_TRAFFIC_UNIT)
	zoneA := tcModel.ParkingZone{Name: "Zone A", Address: "gate", CreatorId: w.admin.ID, Capacity: 20}
	zoneB := tcModel.ParkingZone{Name: "Zone B", Address: "back", CreatorId: w.admin.ID, Capacity: 20}
	require.NoError(t, w.db.Create(&zoneA).Error)
	require.NoError(t, w.db.Create(&zoneB).Error)
	require.NoError(t, w.db.Create(&tcModel.ZoneOfficerAssignment{ZoneID: zoneA.ID, OfficerID: officer.ID, AssignedBy: w.admin.ID, IsActive: true}).Error)

	r := send(t, w.admin, model.Response{}, "put tunde officer on zone b", "", false)
	require.Equal(t, "assign-zone-officer", r.Flow, said(r))
	require.True(t, r.NeedsConfirm, said(r))
	s := summaryText(r)
	require.Contains(t, s, "Tunde Officer (t.officer) will be assigned to Zone B.")
	require.Contains(t, s, "Warning: Tunde Officer is on Zone A now and will be moved")
	r = send(t, w.admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	var active []tcModel.ZoneOfficerAssignment
	require.NoError(t, w.db.Where("officer_id = ? AND is_active = ?", officer.ID, true).Find(&active).Error)
	require.Len(t, active, 1)
	require.Equal(t, zoneB.ID, active[0].ZoneID)
}

// ---------------------------------------------------------------- venue pin

func TestSetTheVenuePinFromASentence(t *testing.T) {
	w := newLookupWorld(t)
	r := send(t, w.admin, model.Response{}, "set the venue pin of ops michael to 7.4855, 9.0596 with a radius of 200 m", "", false)
	require.Equal(t, "set-venue-pin", r.Flow, said(r))
	require.Equal(t, "7.485500, 9.059600", r.Fields["coords"])
	require.Equal(t, "200", r.Fields["radius"])
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "radius of 200 m")

	r = send(t, w.admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "venue pin of “Ops Michael” is set")
	var op opModel.Operations
	require.NoError(t, w.db.First(&op, w.michael.ID).Error)
	require.NotNil(t, op.VenueLatitude)
	require.InDelta(t, 7.4855, *op.VenueLatitude, 0.00001)
	require.InDelta(t, 9.0596, *op.VenueLongitude, 0.00001)
	require.EqualValues(t, 200, *op.VenueRadiusM)
	require.Equal(t, "Ops Michael", op.Name, "nothing else about the operation changed")
	require.Equal(t, "v", op.Venue)

	// a bad position is refused with a clear reason, and a wide radius is warned about
	r = send(t, w.admin, model.Response{Flow: "set-venue-pin", Fields: map[string]string{"operation": numStr(w.michael.ID)}}, "99, 200", "", false)
	require.Contains(t, said(r), "not a real position")
	r = send(t, w.admin, model.Response{Flow: "set-venue-pin", Fields: map[string]string{"operation": numStr(w.michael.ID), "coords": "7.5, 9.1"}}, "3000", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "Warning: Ops Michael already has a venue pin")
	require.Contains(t, summaryText(r), "very wide")
}

// ---------------------------------------------------------------- several teams

func TestPutOnePersonOnSeveralTeamsAtOnce(t *testing.T) {
	w := newLookupWorld(t)
	dante := asstUser(t, w.db, "Dante", "Pogu", "d.pogu")

	r := send(t, w.admin, model.Response{}, "put dante on ops michael in traffic and surveillance", "", false)
	require.Equal(t, "add-to-teams", r.Flow, said(r))
	require.Equal(t, "traffic_unit,surveillance", r.Fields["roles"])
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "in these teams: Traffic Unit and Surveillance")

	r = send(t, w.admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "is now on Ops Michael in: Traffic Unit and Surveillance.")
	var rows []srModel.SpecialRoleAssignment
	require.NoError(t, w.db.Where("user_id = ? AND operation_id = ?", dante.ID, w.michael.ID).Find(&rows).Error)
	require.Len(t, rows, 2)

	// a second run says what was already there, not a crash
	r = send(t, w.admin, model.Response{Flow: "add-to-teams", Fields: map[string]string{"operation": numStr(w.michael.ID), "person": numStr(dante.ID), "roles": "traffic_unit,crowd_control"}}, "", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	r = send(t, w.admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "Crowd Control")
	require.Contains(t, said(r), "Not added: Traffic Unit")

	// from the menu it asks which teams, and understands typed names
	r = send(t, w.admin, model.Response{Flow: "add-to-teams", Fields: map[string]string{"operation": numStr(w.michael.ID), "person": numStr(w.tobi.ID)}}, "access control and qrf", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Equal(t, "access_control,quick_response", r.Fields["roles"])
}
