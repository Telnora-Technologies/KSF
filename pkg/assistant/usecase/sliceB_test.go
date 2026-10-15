package usecase

import (
	"fmt"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	broadcastModel "github.com/ksf-service/pkg/Broadcast/model"
	"github.com/ksf-service/pkg/assistant/model"
	blModel "github.com/ksf-service/pkg/blacklist/model"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	lfModel "github.com/ksf-service/pkg/lost_and_found/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	ruleModel "github.com/ksf-service/pkg/rule_engine/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	tcModel "github.com/ksf-service/pkg/traffic_control/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

type sbWorld struct {
	lookupWorld
}

var sbDBSeq int

// newSBWorld is like newLookupWorld but on a database that allows several connections at once. Sending a
// broadcast (which the incident, blacklist and recall actions do behind the scenes) reads the database
// from inside its own transaction, which a one-connection test database cannot do (it waits for itself
// forever); the real MySQL server has no such limit.
func newSBWorld(t *testing.T) sbWorld {
	t.Helper()
	sbDBSeq++
	db, err := gorm.Open(sqlite.Open(fmt.Sprintf("file:%s/sliceb%d.db?_journal_mode=WAL&_busy_timeout=10000", filepath.ToSlash(t.TempDir()), sbDBSeq)), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(8)
	t.Cleanup(func() { time.Sleep(200 * time.Millisecond); _ = sqlDB.Close() })
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &userModel.Audit{},
		&opModel.OperationalZones{}, &opModel.Operations{}, &srModel.SpecialRoleAssignment{},
		&notificationsModel.Notification{}, &notificationsModel.PushToken{},
		&incidentModel.IncidentLocation{}, &incidentModel.Incident{},
		&broadcastModel.Broadcast{}, &broadcastModel.BroadcastTarget{},
		&tcModel.ParkingZone{}, &tcModel.ZoneOfficerAssignment{},
		&blModel.BlacklistEntry{}, &ruleModel.Trigger{}, &ruleModel.TriggerLog{}, &lfModel.LostFound{},
	))
	database.SetTestDB(db)
	memoryStore.Lock()
	memoryStore.byUser = map[convoKey]*convoMemory{}
	memoryStore.Unlock()
	resetGuards()

	w := lookupWorld{db: db}
	w.admin = asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	w.michael = opModel.Operations{Name: "Ops Michael", Venue: "v", EventDate: "2030-01-01", CreatorId: w.admin.ID, Status: "active"}
	require.NoError(t, db.Create(&w.michael).Error)
	w.sarah = asstUser(t, db, "Sarah", "Lead", "s.lead", userModel.ROLE_ACCESS_CONTROL)
	w.kemi = asstUser(t, db, "Kemi", "One", "k.one", userModel.ROLE_ACCESS_CONTROL)
	w.tobi = asstUser(t, db, "Tobi", "Two", "t.two", userModel.ROLE_TRAFFIC_UNIT)
	return sbWorld{w}
}

// inc makes an incident reported by `by` (not the Admin, so the Admin may hand it on).
func (w sbWorld) inc(t *testing.T, by uint, severity, status string, ago time.Duration) incidentModel.Incident {
	t.Helper()
	oid := w.michael.ID
	incidentSeq++
	in := incidentModel.Incident{IncidentCode: fmt.Sprintf("SB-%d", incidentSeq), Title: "Gate " + severity, Type: "access", Description: "something at the gate",
		Severity: severity, Status: status, CreatorId: by, OperationId: &oid}
	require.NoError(t, w.db.Create(&in).Error)
	require.NoError(t, w.db.Model(&incidentModel.Incident{}).Where("id = ?", in.ID).Update("created_at", time.Now().Add(-ago)).Error)
	return in
}

func idOf(n int) string { return fmt.Sprintf("%d", n) }

// ---------------------------------------------------------------- incidents

func TestSliceBOpenIncidentsNewestFirstWithFollowUps(t *testing.T) {
	w := newSBWorld(t)
	older := w.inc(t, w.kemi.ID, "critical", "Open", 5*time.Hour)
	newer := w.inc(t, w.kemi.ID, "minor", "In Progress", time.Hour)
	w.inc(t, w.kemi.ID, "high", "Closed", 30*time.Minute)
	require.NoError(t, w.db.Model(&incidentModel.Incident{}).Where("id = ?", older.ID).Update("assigned_to", w.sarah.ID).Error)

	r := send(t, w.admin, model.Response{}, "which incidents are open", "", false)
	require.Equal(t, "adm-incidents-open", r.Flow, said(r))
	require.True(t, r.Done, said(r))
	text := said(r)
	require.Contains(t, text, "2 open incident(s)")
	require.NotContains(t, text, "closed,", "a closed incident is not listed")
	require.Less(t, strings.Index(text, "#"+idOf(newer.ID)), strings.Index(text, "#"+idOf(older.ID)), "newest first")
	require.Contains(t, text, "nobody yet")
	require.Contains(t, text, "assigned to Sarah Lead")
	flows := map[string]string{}
	for _, o := range r.Menu {
		if o.Flow != "" && o.Fields != nil {
			flows[o.Flow] = o.Fields["incident"]
		}
	}
	for _, id := range []string{"adm-incident-note", "adm-incident-close", "adm-incident-reassign", "adm-incident-detail"} {
		require.Equal(t, idOf(newer.ID), flows[id], "follow-up %s offers the newest incident", id)
	}

	// a severity in the sentence narrows it
	r = send(t, w.admin, model.Response{}, "critical incidents", "", false)
	require.Equal(t, "adm-incidents-open", r.Flow, said(r))
	require.Contains(t, said(r), "1 critical open incident(s)")
	require.NotContains(t, said(r), "minor")

	// nothing to show
	require.NoError(t, w.db.Model(&incidentModel.Incident{}).Where("1 = 1").Update("status", "Closed").Error)
	r = send(t, w.admin, model.Response{Flow: "adm-incidents-open", Fields: map[string]string{"severity": "any", "operation": model.Skip}}, "", "", false)
	require.Contains(t, said(r), "There are no open incident(s)")
}

func TestSliceBIncidentDetail(t *testing.T) {
	w := newSBWorld(t)
	in := w.inc(t, w.kemi.ID, "high", "Open", 2*time.Hour)
	require.NoError(t, w.db.Model(&incidentModel.Incident{}).Where("id = ?", in.ID).Update("notes", "first\nsecond").Error)
	r := send(t, w.admin, model.Response{Flow: "adm-incident-detail", Fields: map[string]string{"incident": idOf(in.ID)}}, "", "", false)
	require.True(t, r.Done, said(r))
	text := said(r)
	require.Contains(t, text, "Reported by Kemi One")
	require.Contains(t, text, "Notes: 2 entry(ies). Latest: second")
	require.Contains(t, text, "Operation: Ops Michael")
	require.Contains(t, text, "Assigned to: nobody yet")

	// a sentence with the number goes straight to it, even for a closed incident
	require.NoError(t, w.db.Model(&incidentModel.Incident{}).Where("id = ?", in.ID).Update("status", "Closed").Error)
	r = send(t, w.admin, model.Response{}, fmt.Sprintf("show incident %d", in.ID), "", false)
	require.Equal(t, "adm-incident-detail", r.Flow, said(r))
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "closed incident cannot be reopened")
}

func TestSliceBAddANoteNeedsTheSummaryFirst(t *testing.T) {
	w := newSBWorld(t)
	in := w.inc(t, w.kemi.ID, "high", "Open", time.Hour)
	r := send(t, w.admin, model.Response{}, fmt.Sprintf("add a note to incident %d", in.ID), "", false)
	require.Equal(t, "adm-incident-note", r.Flow, said(r))
	require.Equal(t, "inote", r.Ask.Field)
	r = send(t, w.admin, r, "Guard posted at the gate", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "Add a note to incident #"+idOf(in.ID))
	require.Contains(t, summaryText(r), "Guard posted at the gate")

	var before incidentModel.Incident
	require.NoError(t, w.db.First(&before, in.ID).Error)
	require.Empty(t, before.Notes, "nothing is written until Yes")

	r = send(t, w.admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "Checked: the note is on incident #"+idOf(in.ID))
	var after incidentModel.Incident
	require.NoError(t, w.db.First(&after, in.ID).Error)
	require.Contains(t, after.Notes, "Guard posted at the gate")
}

func TestSliceBAYesWithoutASummaryDoesNothing(t *testing.T) {
	w := newSBWorld(t)
	in := w.inc(t, w.kemi.ID, "high", "Open", time.Hour)
	r := send(t, w.admin, model.Response{Flow: "adm-incident-note", Fields: map[string]string{"incident": idOf(in.ID), "inote": "sneaky"}}, "", "", true)
	require.True(t, r.NeedsConfirm, "a Yes that skips the summary is shown the summary instead")
	var after incidentModel.Incident
	require.NoError(t, w.db.First(&after, in.ID).Error)
	require.Empty(t, after.Notes)
}

func TestSliceBCloseAnIncidentWarnsItCannotBeReopened(t *testing.T) {
	w := newSBWorld(t)
	in := w.inc(t, w.kemi.ID, "critical", "Open", time.Hour)
	require.NoError(t, w.db.Model(&incidentModel.Incident{}).Where("id = ?", in.ID).Update("assigned_to", w.sarah.ID).Error)
	r := send(t, w.admin, model.Response{}, fmt.Sprintf("close incident %d", in.ID), "", false)
	require.Equal(t, "adm-incident-close", r.Flow, said(r))
	require.Equal(t, "resolution", r.Ask.Field)

	// a made-up way of ending is refused
	r2 := send(t, w.admin, r, "", "Won", false)
	require.Contains(t, said(r2), "Please tap one of the choices")
	r = send(t, w.admin, r, "", "Resolved", false)
	require.Equal(t, "notes", r.Ask.Field)
	r = send(t, w.admin, r, "Guard moved the crowd on", "", false)
	require.Equal(t, "action", r.Ask.Field)
	r = send(t, w.admin, r, "", model.Skip, false)
	require.True(t, r.NeedsConfirm, said(r))
	s := summaryText(r)
	require.Contains(t, s, "Warning: a closed incident cannot be reopened")
	require.Contains(t, s, "Warning: it is assigned to Sarah Lead")

	r = send(t, w.admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "cannot be reopened")
	require.Contains(t, said(r), "Checked: incident #"+idOf(in.ID)+" is Closed as Resolved")
	var after incidentModel.Incident
	require.NoError(t, w.db.First(&after, in.ID).Error)
	require.Equal(t, "Closed", after.Status)
	require.Equal(t, "Resolved", after.ResolutionType)
	require.Contains(t, after.Notes, "Guard moved the crowd on")

	// it is gone from the lists, and cannot be picked again
	r = send(t, w.admin, model.Response{Flow: "adm-incident-close", Fields: map[string]string{"incident": idOf(in.ID), "resolution": "Resolved", "notes": "again", "action": model.Skip}}, "", "", false)
	require.True(t, r.NeedsConfirm)
	r = send(t, w.admin, r, "", "", true)
	require.False(t, r.Done)
	require.Contains(t, said(r), "One answer needs to change")

	// and asking to reopen it is answered plainly
	r = send(t, w.admin, model.Response{}, "reopen the incident", "", false)
	require.Equal(t, "adm-incident-reopen", r.Flow, said(r))
	require.Contains(t, said(r), "cannot be reopened")
}

func TestSliceBReassignAnIncidentToATeam(t *testing.T) {
	w := newSBWorld(t)
	in := w.inc(t, w.kemi.ID, "high", "Open", time.Hour)
	r := send(t, w.admin, model.Response{Flow: "adm-incident-reassign", Fields: map[string]string{"incident": idOf(in.ID)}}, "", "", false)
	require.Equal(t, "team", r.Ask.Field)
	r = send(t, w.admin, r, "", "mars", false)
	require.Contains(t, said(r), "Please tap one of the choices")
	r = send(t, w.admin, r, "", "qrf", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "Hand incident #"+idOf(in.ID))
	require.Contains(t, summaryText(r), "You cannot accept it yourself")
	r = send(t, w.admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "Checked: incident #"+idOf(in.ID)+" is waiting in the qrf queue")
	var after incidentModel.Incident
	require.NoError(t, w.db.First(&after, in.ID).Error)
	require.True(t, after.EscalatedToQRF)
	require.Zero(t, after.AssignedTo)

	// another team (the first hand-over was still telling its team in the background)
	time.Sleep(500 * time.Millisecond)
	in2 := w.inc(t, w.kemi.ID, "high", "Open", time.Hour)
	r = send(t, w.admin, model.Response{Flow: "adm-incident-reassign", Fields: map[string]string{"incident": idOf(in2.ID), "team": "traffic"}}, "", "", false)
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "Checked: incident #"+idOf(in2.ID)+" is waiting in the traffic queue")
}

func TestSliceBReassignOfYourOwnReportIsExplainedPlainly(t *testing.T) {
	w := newSBWorld(t)
	own := w.inc(t, w.admin.ID, "high", "Open", time.Hour)
	r := send(t, w.admin, model.Response{Flow: "adm-incident-reassign", Fields: map[string]string{"incident": idOf(own.ID), "team": "traffic"}}, "", "", false)
	require.Contains(t, summaryText(r), "Warning: you reported this incident yourself")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "I could not do that")
	require.Contains(t, said(r), "you filed this incident yourself")
}

// ---------------------------------------------------------------- broadcasts

func (w sbWorld) broadcast(t *testing.T, title string, readBy ...uint) broadcastModel.Broadcast {
	t.Helper()
	b := broadcastModel.Broadcast{Title: title, Type: "text", Message: "m", CreatorId: w.admin.ID}
	require.NoError(t, w.db.Create(&b).Error)
	for _, u := range []userModel.Users{w.sarah, w.kemi, w.tobi} {
		read := false
		for _, r := range readBy {
			if r == u.ID {
				read = true
			}
		}
		bid := b.ID
		n := notificationsModel.Notification{UserId: u.ID, Type: "broadcast", Title: title, Body: "m", ReferenceType: "broadcast", ReferenceId: &bid, IsRead: read}
		require.NoError(t, w.db.Create(&n).Error)
	}
	return b
}

func TestSliceBRecallABroadcastNobodyHasRead(t *testing.T) {
	w := newSBWorld(t)
	unread := w.broadcast(t, "Gate B opens at 8")
	w.broadcast(t, "Already seen", w.kemi.ID)

	for _, sentence := range []string{"recall the broadcast", "delete the broadcast", "take back the message", "take back my message", "unsend the message"} {
		r := send(t, w.admin, model.Response{}, sentence, "", false)
		require.Equal(t, "adm-recall-broadcast", r.Flow, sentence+": "+said(r))
	}

	r := send(t, w.admin, model.Response{}, "recall the broadcast", "", false)
	require.Equal(t, "broadcast", r.Ask.Field)
	require.Len(t, r.Ask.Options, 1, "only the broadcast nobody has read is offered")
	require.Contains(t, r.Ask.Options[0].Label, "Gate B opens at 8")
	r = send(t, w.admin, r, "", r.Ask.Options[0].Value, false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "Take back the broadcast “Gate B opens at 8”")
	require.Contains(t, summaryText(r), "cannot be undone")

	r = send(t, w.admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "Checked: the broadcast is gone")
	var left int64
	w.db.Model(&broadcastModel.Broadcast{}).Where("id = ?", unread.ID).Count(&left)
	require.Zero(t, left)
	w.db.Model(&broadcastModel.Broadcast{}).Count(&left)
	require.Equal(t, int64(1), left, "the one that was read is untouched")
}

func TestSliceBRecallIsRefusedOnceSomeoneReadIt(t *testing.T) {
	w := newSBWorld(t)
	b := w.broadcast(t, "Oops wrong time")
	r := send(t, w.admin, model.Response{Flow: "adm-recall-broadcast", Fields: map[string]string{"broadcast": idOf(int(b.ID))}}, "", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	// somebody opens it between the summary and the Yes
	require.NoError(t, w.db.Model(&notificationsModel.Notification{}).Where("reference_id = ? AND user_id = ?", b.ID, w.tobi.ID).Update("is_read", true).Error)
	r = send(t, w.admin, r, "", "", true)
	// the list no longer offers it, so the answer is re-asked instead of acting
	require.False(t, r.Done, said(r))
	var left int64
	w.db.Model(&broadcastModel.Broadcast{}).Where("id = ?", b.ID).Count(&left)
	require.Equal(t, int64(1), left, "nothing was deleted")

	// the plain wording of the backend refusal
	fl := findFlow("adm-recall-broadcast")
	_, err := fl.Execute(w.db, w.admin, fields{"broadcast": idOf(int(b.ID))})
	require.Error(t, err)
	require.Contains(t, err.Error(), "at least one person has already read this message")
	require.Contains(t, err.Error(), "follow-up broadcast")
}

func TestSliceBRecallWithNothingToRecall(t *testing.T) {
	w := newSBWorld(t)
	r := send(t, w.admin, model.Response{}, "recall the broadcast", "", false)
	require.Equal(t, "broadcast", r.Ask.Field)
	require.Equal(t, "none", r.Ask.Options[0].Value)
	r = send(t, w.admin, r, "", "none", false)
	require.Contains(t, summaryText(r), "nothing to take back")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "I could not do that")
}

func TestSliceBBroadcastReceipts(t *testing.T) {
	w := newSBWorld(t)
	b := w.broadcast(t, "Briefing at 7", w.kemi.ID)
	r := send(t, w.admin, model.Response{}, "who read my broadcast", "", false)
	require.Equal(t, "adm-broadcast-receipts", r.Flow, said(r))
	r = send(t, w.admin, r, "", idOf(int(b.ID)), false)
	require.True(t, r.Done, said(r))
	text := said(r)
	require.Contains(t, text, "3 received it: 1 have read it, 2 have not.")
	require.Contains(t, text, "Not read yet:")
	require.Contains(t, text, "Sarah Lead")
	require.Contains(t, text, "Tobi Two")
	require.NotContains(t, text, "Not read yet: Kemi")
}

// ---------------------------------------------------------------- blacklist

func TestSliceBAddToTheBlacklistFromOneSentence(t *testing.T) {
	w := newSBWorld(t)
	r := send(t, w.admin, model.Response{}, "add John Okoro to the blacklist because he forced the gate", "", false)
	require.Equal(t, "adm-blacklist-add", r.Flow, said(r))
	require.Equal(t, "John Okoro", r.Fields["bname"])
	require.Equal(t, "he forced the gate", r.Fields["reason"])
	// type is taken as "person"; the rest are optional and skipped
	for r.Ask != nil {
		require.True(t, r.Ask.Optional, "only optional questions are left: %s", r.Ask.Field)
		r = send(t, w.admin, r, "", model.Skip, false)
	}
	require.True(t, r.NeedsConfirm, said(r))
	s := summaryText(r)
	require.Contains(t, s, "Add “John Okoro” to the blacklist as a person, threat Low.")
	require.Contains(t, s, "Reason: he forced the gate")
	require.Contains(t, s, "No photos or video")
	var n int64
	w.db.Model(&blModel.BlacklistEntry{}).Count(&n)
	require.Zero(t, n, "nothing is saved until Yes")

	r = send(t, w.admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "Checked: “John Okoro” is saved as an active person entry, threat Low.")
	var e blModel.BlacklistEntry
	require.NoError(t, w.db.First(&e).Error)
	require.True(t, e.IsActive)
	require.Equal(t, w.admin.ID, e.CreatorId)

	// the same name again is warned about
	r = send(t, w.admin, model.Response{Flow: "adm-blacklist-add", Fields: map[string]string{"bname": "john okoro", "btype": "person", "contact": model.Skip, "reason": "again", "threat": model.Skip, "idate": model.Skip}}, "", "", false)
	require.Contains(t, summaryText(r), "Warning: there is already an active entry")
}

func TestSliceBAddToTheBlacklistWithDetails(t *testing.T) {
	w := newSBWorld(t)
	r := send(t, w.admin, model.Response{Flow: "adm-blacklist-add", Fields: map[string]string{"bname": "KJA 123 AB", "btype": "vehicle", "contact": "0803", "reason": "blocked the exit", "threat": "High", "idate": "2026-10-01"}}, "", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "as a vehicle, threat High")
	require.Contains(t, summaryText(r), "Incident date: 1 Oct 2026")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "Checked:")
	var e blModel.BlacklistEntry
	require.NoError(t, w.db.First(&e).Error)
	require.Equal(t, "High", e.ThreatLevel)
	require.Equal(t, "2026-10-01", e.IncidentDate)
	require.Equal(t, "0803", e.Contact)

	// a made-up kind of entry is refused
	r = send(t, w.admin, model.Response{Flow: "adm-blacklist-add", Fields: map[string]string{"bname": "x"}}, "", "spaceship", false)
	require.Contains(t, said(r), "Please tap one of the choices")
}

func TestSliceBBlacklistLookupAndDeactivate(t *testing.T) {
	w := newSBWorld(t)
	active := blModel.BlacklistEntry{Name: "John Okoro", Contact: "0801", BlacklistType: "person", Reason: "forced the gate", ThreatLevel: "High", IncidentDate: "2026-09-30", IsActive: true, CreatorId: w.admin.ID, Notes: "first note"}
	require.NoError(t, w.db.Create(&active).Error)
	other := blModel.BlacklistEntry{Name: "Mary Eze", BlacklistType: "person", Reason: "theft", ThreatLevel: "Low", IsActive: true, CreatorId: w.admin.ID}
	require.NoError(t, w.db.Create(&other).Error)

	require.True(t, findFlow("adm-blacklist-lookup").Sensitive, "looking someone up is written to the audit log")
	r := send(t, w.admin, model.Response{}, "is john okoro on the blacklist", "", false)
	require.Equal(t, "adm-blacklist-lookup", r.Flow, said(r))
	require.True(t, r.Done, said(r))
	text := said(r)
	require.Contains(t, text, "John Okoro (person), ACTIVE (barred), threat High, contact 0801")
	require.Contains(t, text, "Reason: forced the gate")
	require.Contains(t, text, "Incident date: 30 Sep 2026")
	require.NotContains(t, text, "Mary Eze")
	r = send(t, w.admin, model.Response{}, "search the blacklist for zzzz", "", false)
	require.Contains(t, said(r), "is in the blacklist record book")

	// lift it
	r = send(t, w.admin, model.Response{}, "take john okoro off the blacklist", "", false)
	require.Equal(t, "adm-blacklist-deactivate", r.Flow, said(r))
	r = send(t, w.admin, model.Response{Flow: "adm-blacklist-deactivate", Fields: map[string]string{"state": "off"}}, "", idOf(int(active.ID)), false)
	require.Equal(t, "reason", r.Ask.Field)
	r = send(t, w.admin, r, "Apologised and paid the fine", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "Lift the ban on “John Okoro”")
	require.Contains(t, summaryText(r), "nothing is deleted")
	r = send(t, w.admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "every other detail is unchanged")
	var after blModel.BlacklistEntry
	require.NoError(t, w.db.First(&after, active.ID).Error)
	require.False(t, after.IsActive)
	require.Equal(t, "forced the gate", after.Reason)
	require.Equal(t, "High", after.ThreatLevel)
	require.Equal(t, "0801", after.Contact)
	require.Equal(t, "2026-09-30", after.IncidentDate)
	require.Contains(t, after.Notes, "first note")
	require.Contains(t, after.Notes, "Apologised and paid the fine")
	var n int64
	w.db.Model(&blModel.BlacklistEntry{}).Count(&n)
	require.Equal(t, int64(2), n, "nothing is deleted")

	// the lifted entry is listed as inactive, and can be made active again
	r = send(t, w.admin, model.Response{}, "is john okoro on the blacklist", "", false)
	require.Contains(t, said(r), "inactive (no longer barred)")
	r = send(t, w.admin, model.Response{Flow: "adm-blacklist-deactivate", Fields: map[string]string{"state": "on", "entry": idOf(int(active.ID)), "reason": "he came back"}}, "", "", false)
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "is now active")
	require.NoError(t, w.db.First(&after, active.ID).Error)
	require.True(t, after.IsActive)

	// an entry that is already in that state is not "changed"
	fl := findFlow("adm-blacklist-deactivate")
	_, err := fl.Execute(w.db, w.admin, fields{"state": "on", "entry": idOf(int(active.ID)), "reason": "x"})
	require.Error(t, err)
	require.Contains(t, err.Error(), "already active")
}

// ---------------------------------------------------------------- rules

func TestSliceBRulesListAndToggle(t *testing.T) {
	w := newSBWorld(t)
	on := ruleModel.Trigger{Name: "Blacklist name in a report", ConditionType: ruleModel.CONDITION_BLACKLIST_MATCH, EscalationTarget: "Admin", IsActive: true, CreatorID: w.admin.ID}
	require.NoError(t, w.db.Create(&on).Error)
	three := ruleModel.Trigger{Name: "Three incidents", ConditionType: ruleModel.CONDITION_INCIDENT_FREQUENCY, ThresholdValue: "3", EscalationTarget: "QRF", IsActive: true, CreatorID: w.admin.ID}
	require.NoError(t, w.db.Create(&three).Error)
	require.NoError(t, w.db.Model(&ruleModel.Trigger{}).Where("id = ?", three.ID).Update("is_active", false).Error)
	require.NoError(t, w.db.Create(&ruleModel.TriggerLog{TriggerID: on.ID, Details: "Name matched John Okoro"}).Error)

	r := send(t, w.admin, model.Response{}, "which rules are on", "", false)
	require.Equal(t, "adm-rules-list", r.Flow, said(r))
	text := said(r)
	require.Contains(t, text, "Blacklist name in a report: ON")
	require.Contains(t, text, "Three incidents: OFF")
	require.Contains(t, text, "threshold 3")
	require.Contains(t, text, "Alerts QRF")
	require.Contains(t, text, "Name matched John Okoro")

	r = send(t, w.admin, model.Response{}, "switch off the rule", "", false)
	require.Equal(t, "adm-rule-toggle", r.Flow, said(r))
	r = send(t, w.admin, model.Response{Flow: "adm-rule-toggle", Fields: map[string]string{"trigger": idOf(int(on.ID))}}, "", "off", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, summaryText(r), "Switch the rule “Blacklist name in a report” OFF.")
	r = send(t, w.admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "Checked: the rule “Blacklist name in a report” is off")
	var after ruleModel.Trigger
	require.NoError(t, w.db.First(&after, on.ID).Error)
	require.False(t, after.IsActive)
	require.Equal(t, "Blacklist name in a report", after.Name)
	require.Equal(t, ruleModel.CONDITION_BLACKLIST_MATCH, after.ConditionType)
	require.Equal(t, "Admin", after.EscalationTarget)
	var n int64
	w.db.Model(&ruleModel.Trigger{}).Count(&n)
	require.Equal(t, int64(2), n, "nothing is deleted")

	// switching to the state it already has is refused plainly
	r = send(t, w.admin, model.Response{Flow: "adm-rule-toggle", Fields: map[string]string{"trigger": idOf(int(on.ID)), "state": "off"}}, "", "", false)
	require.Contains(t, summaryText(r), "Warning: it is already off")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "already off")

	// a bad choice
	r = send(t, w.admin, model.Response{Flow: "adm-rule-toggle", Fields: map[string]string{"trigger": idOf(int(on.ID))}}, "", "sideways", false)
	require.Contains(t, said(r), "Please tap one of the choices")
}

// ---------------------------------------------------------------- look-ups

func TestSliceBZoneStatusForTheAdmin(t *testing.T) {
	w := newSBWorld(t)
	require.NoError(t, w.db.Create(&tcModel.ParkingZone{Name: "Zone A", Address: "gate", CreatorId: w.admin.ID, Capacity: 20, Occupied: 20, IsOpen: true}).Error)
	require.NoError(t, w.db.Create(&tcModel.ParkingZone{Name: "Zone B", Address: "back", CreatorId: w.admin.ID, Capacity: 30, Occupied: 5, IsOpen: true}).Error)
	closed := tcModel.ParkingZone{Name: "Zone C", Address: "x", CreatorId: w.admin.ID, Capacity: 10, IsOpen: true}
	require.NoError(t, w.db.Create(&closed).Error)
	require.NoError(t, w.db.Model(&tcModel.ParkingZone{}).Where("id = ?", closed.ID).Update("is_open", false).Error)

	r := send(t, w.admin, model.Response{}, "how full are the zones", "", false)
	require.Equal(t, "adm-zone-status", r.Flow, said(r))
	require.True(t, r.Done, said(r))
	text := said(r)
	require.Contains(t, text, "3 parking zone(s), 25 car(s) parked in all, 1 full or at capacity, 1 closed")
	require.Contains(t, text, "Zone A: 20 parked of 20, at capacity")
	require.Contains(t, text, "Zone B: 5 parked of 30, open, 25 spaces left")
	require.Contains(t, text, "Zone C: 0 parked of 10, CLOSED")
}

func TestSliceBAuditTrailFiltersAndCaps(t *testing.T) {
	w := newSBWorld(t)
	require.True(t, findFlow("adm-audit-trail").Sensitive)
	for i := 0; i < 20; i++ {
		require.NoError(t, w.db.Create(&userModel.Audit{Action: "assistant", UserId: w.kemi.ID, Details: fmt.Sprintf("kemi did thing %d", i)}).Error)
	}
	require.NoError(t, w.db.Create(&userModel.Audit{Action: "blacklist_add", UserId: w.admin.ID, Details: "added a blacklist entry"}).Error)
	old := userModel.Audit{Action: "assistant", UserId: w.kemi.ID, Details: "ancient thing"}
	require.NoError(t, w.db.Create(&old).Error)
	require.NoError(t, w.db.Model(&userModel.Audit{}).Where("id = ?", old.ID).Update("created_at", time.Now().AddDate(0, 0, -20)).Error)

	r := send(t, w.admin, model.Response{Flow: "adm-audit-trail", Fields: map[string]string{"person": model.Skip, "word": model.Skip, "period": "today"}}, "", "", false)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "21 audit entry(ies) today; the newest 15")
	require.Len(t, r.Messages, 17, "a heading, fifteen lines, and a note that there are more")
	require.NotContains(t, said(r), "ancient thing", "today only")

	// one person
	r = send(t, w.admin, model.Response{Flow: "adm-audit-trail", Fields: map[string]string{"person": numStr(w.admin.ID), "word": model.Skip, "period": "week"}}, "", "", false)
	require.Contains(t, said(r), "involving Ada Admin (ada)")
	require.Contains(t, said(r), "added a blacklist entry")
	require.NotContains(t, said(r), "kemi did thing")

	// a word, over the week; the 20 days old one is outside it
	r = send(t, w.admin, model.Response{Flow: "adm-audit-trail", Fields: map[string]string{"person": model.Skip, "word": "BLACKLIST", "period": "week"}}, "", "", false)
	require.Contains(t, said(r), "1 audit entry(ies)")
	r = send(t, w.admin, model.Response{Flow: "adm-audit-trail", Fields: map[string]string{"person": model.Skip, "word": "ancient", "period": "week"}}, "", "", false)
	require.Contains(t, said(r), "Nothing is recorded in the audit trail")

	// by sentence
	r = send(t, w.admin, model.Response{}, "audit trail this week mentioning blacklist", "", false)
	require.Equal(t, "adm-audit-trail", r.Flow, said(r))
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "added a blacklist entry")
}

func TestSliceBLostAndFound(t *testing.T) {
	w := newSBWorld(t)
	require.NoError(t, w.db.Create(&lfModel.LostFound{Type: "lost", Description: "black handbag", Address: lfModel.Address{Name: "Gate B"}, CreatorId: w.admin.ID}).Error)
	require.NoError(t, w.db.Create(&lfModel.LostFound{Type: "found", Description: "car keys", Address: lfModel.Address{Name: "Hall"}, CreatorId: w.admin.ID, ClaimerName: "Tolu A", ClaimerPhone: "080"}).Error)

	r := send(t, w.admin, model.Response{}, "lost and found", "", false)
	require.Equal(t, "adm-lost-found", r.Flow, said(r))
	require.True(t, r.Done, said(r))
	text := said(r)
	require.Contains(t, text, "2 item(s) logged, 1 already collected, 1 still waiting")
	require.Contains(t, text, "black handbag")
	require.Contains(t, text, "still waiting")
	require.Contains(t, text, "collected by Tolu A")
	require.NotContains(t, text, "080", "the claimer's phone is not shown")

	r = send(t, w.admin, model.Response{Flow: "adm-lost-found", Fields: map[string]string{"items": "waiting"}}, "", "", false)
	require.Contains(t, said(r), "black handbag")
	require.NotContains(t, said(r), "car keys")
}

// ---------------------------------------------------------------- who may use these

func TestSliceBNobodyButTheAdminMayUseThese(t *testing.T) {
	w := newSBWorld(t)
	member := asstUser(t, w.db, "Dan", "Member", "dan.m", userModel.ROLE_ACCESS_CONTROL)
	in := w.inc(t, w.kemi.ID, "high", "Open", time.Hour)
	b := w.broadcast(t, "Hello")
	ids := []string{}
	for _, fl := range flows {
		if strings.HasPrefix(fl.ID, "adm-") {
			ids = append(ids, fl.ID)
			require.Nil(t, fl.Who, "%s must be Admin only (Who left empty)", fl.ID)
		}
	}
	require.GreaterOrEqual(t, len(ids), 16)
	for _, id := range ids {
		_, err := Message(member, model.Request{Flow: id})
		require.Error(t, err, id)
		require.Contains(t, err.Error(), "not something your role can do", id)
		for _, o := range menu(w.db, member) {
			require.NotEqual(t, id, o.Flow, "%s must not be offered to a team member", id)
		}
	}
	// typed sentences do not reach them either
	for _, s := range []string{"close incident " + idOf(in.ID), "recall the broadcast", "add John to the blacklist", "switch off the rule"} {
		r, err := Message(member, model.Request{Answer: s})
		require.NoError(t, err)
		require.NotContains(t, r.Flow, "adm-", s)
	}
	// and the action itself checks again, even if the engine were bypassed
	f := fields{"incident": idOf(in.ID), "inote": "x", "resolution": "Resolved", "notes": "x", "team": "qrf", "broadcast": idOf(int(b.ID)),
		"bname": "x", "btype": "person", "reason": "x", "state": "off", "entry": "1", "trigger": "1"}
	for _, id := range ids {
		fl := findFlow(id)
		if fl.Execute != nil {
			_, err := fl.Execute(w.db, member, f)
			require.Error(t, err, id)
			require.Contains(t, err.Error(), "only an Admin", id)
		}
		if fl.Lookup != nil {
			_, err := fl.Lookup(w.db, member, f)
			require.Error(t, err, id)
		}
	}
	var after incidentModel.Incident
	require.NoError(t, w.db.First(&after, in.ID).Error)
	require.Equal(t, "Open", after.Status)
	require.Empty(t, after.Notes)
}

func TestSliceBEveryActionHasAVerifyAndASummary(t *testing.T) {
	for _, fl := range flows {
		if !strings.HasPrefix(fl.ID, "adm-") {
			continue
		}
		if fl.Lookup != nil {
			require.Nil(t, fl.Execute, fl.ID)
			continue
		}
		require.NotNil(t, fl.Verify, "%s changes things, so it must read the record back", fl.ID)
		require.NotNil(t, fl.Summary, fl.ID)
		require.NotNil(t, fl.Execute, fl.ID)
	}
}

func TestSliceBSentencesReachTheRightFlow(t *testing.T) {
	w := newSBWorld(t)
	in := w.inc(t, w.kemi.ID, "high", "Open", time.Hour)
	cases := map[string]string{
		"which incidents are open":                   "adm-incidents-open",
		"incident details for #" + idOf(in.ID):       "adm-incident-detail",
		"tell me about the incident #" + idOf(in.ID): "adm-incident-detail",
		"close the incident":                         "adm-incident-close",
		"reassign the incident to traffic":           "adm-incident-reassign",
		"recall the broadcast":                       "adm-recall-broadcast",
		"delete the broadcast":                       "adm-recall-broadcast",
		"take back the message":                      "adm-recall-broadcast",
		"who read my broadcast":                      "adm-broadcast-receipts",
		"is Paul Eze on the blacklist":               "adm-blacklist-lookup",
		"add Paul Eze to the blacklist":              "adm-blacklist-add",
		"remove him from the blacklist":              "adm-blacklist-deactivate",
		"list the rules":                             "adm-rules-list",
		"turn off the rule":                          "adm-rule-toggle",
		"parking zone status":                        "adm-zone-status",
		"audit trail for today":                      "adm-audit-trail",
		"lost and found items":                       "adm-lost-found",
		// sentences that belonged to other flows before are still theirs
		"send a broadcast to everyone saying hi": "send-broadcast",
		"incidents today":                        "incidents-summary",
		"recent activity":                        "recent-activity",
		"who is Kemi":                            "person-info",
	}
	for sentence, want := range cases {
		r := send(t, w.admin, model.Response{}, sentence, "", false)
		require.Equal(t, want, r.Flow, "“%s” -> %s", sentence, said(r))
	}
}
