package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

type secW struct {
	db                           *gorm.DB
	admin, sec, gideon, mia, tom userModel.Users
}

func newSecAsstWorld(t *testing.T) secW {
	db := asstDB(t)
	w := secW{db: db}
	w.admin = asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	w.sec = asstUser(t, db, "Sade", "Secretary", "sade", userModel.ROLE_SECRETARIAT)
	w.gideon = asstUser(t, db, "Gid", "Eon", "gid", userModel.ROLE_GIDEON)
	w.mia = asstUser(t, db, "Mia", "Obi", "mia.obi")
	w.tom = asstUser(t, db, "Tom", "Ade", "tom.ade")
	today := time.Now().Format("2006-01-02")
	op := opModel.Operations{Name: "Ops Rising", Venue: "Lekki Hall", EventDate: today, StartTime: "00:00", EndTime: "23:59", CreatorId: w.admin.ID, Status: "active", GideonId: w.gideon.ID}
	require.NoError(t, db.Create(&op).Error)
	return w
}

func TestSecretaryWritesMinutesInOneSentenceAndOwnersAreGivenTheirActions(t *testing.T) {
	w := newSecAsstWorld(t)
	r := say(t, w.sec, "write the minutes")
	require.Equal(t, "sec-minutes", r.Flow, said(r))
	require.NotNil(t, r.Ask)
	r = send(t, w.sec, r, "Rising Sun planning", "", false) // the title
	require.Equal(t, "lines", r.Ask.Field)
	r = send(t, w.sec, r, "present: Mia // decided: use the Lekki gate // action: Mia - confirm radios - friday", "", false)
	require.Contains(t, strings.Join(r.Summary, " "), "1 decision(s) and 1 action(s)")
	r = yes(t, w.sec, r)
	require.Contains(t, said(r), "Filed as KSF/MIN/")

	var n int64
	w.db.Model(&secModel.Action{}).Where("owner_id = ?", w.mia.ID).Count(&n)
	require.Equal(t, int64(1), n)
	r = say(t, w.mia, "what are my actions")
	require.Equal(t, "sec-my-actions", r.Flow, said(r))
	require.Contains(t, said(r), "confirm radios")
}

func TestNobodyApprovesLettersAndOnlyTheSecretaryDoesThePaperwork(t *testing.T) {
	w := newSecAsstWorld(t)
	// the Secretary drafts and submits a letter
	r := say(t, w.sec, "draft a letter")
	require.Equal(t, "sec-draft-letter", r.Flow, said(r))
	r = send(t, w.sec, r, "", "blank", false)
	r = send(t, w.sec, r, "Office of the Mayor", "", false)
	r = yes(t, w.sec, r)
	require.Contains(t, said(r), "A draft is saved")

	// a Gideon cannot write minutes or draft letters
	for _, s := range []string{"write the minutes", "draft a letter to the police"} {
		g := say(t, w.gideon, s)
		require.NotContains(t, g.Flow, "sec-", s)
	}
	// the Admin is not a Secretariat user: one plain refusal
	for _, s := range []string{"write the minutes", "draft a letter to the police"} {
		a := say(t, w.admin, s)
		require.Equal(t, "sec-refused", a.Flow, s)
	}
	_, err := Message(w.gideon, model.Request{Flow: "sec-minutes"})
	require.Error(t, err, "a Gideon cannot reach the Secretary's flows by name either")

	// there is no approval flow for anyone any more
	_, err = Message(w.sec, model.Request{Flow: "sec-approve"})
	require.Error(t, err)
	_, err = Message(w.admin, model.Request{Flow: "sec-approve"})
	require.Error(t, err)
	// and the Admin cannot reach the Secretary's flows by name either
	_, err = Message(w.admin, model.Request{Flow: "sec-draft-letter"})
	require.Error(t, err)
}

func TestDeskOpeningForTheSecretaryAndPersonalLinesForEveryone(t *testing.T) {
	w := newSecAsstWorld(t)
	require.NoError(t, w.db.Create(&secModel.Action{Text: "book the hall", OwnerID: w.mia.ID, DueDate: "2020-01-01", Status: secModel.ActionOpen, CreatedBy: w.sec.ID}).Error)
	// the Secretary sees the overdue action on the desk
	r, err := Message(w.sec, model.Request{})
	require.NoError(t, err)
	require.Contains(t, said(r), "overdue")
	// Mia is told about her own action, with a button
	r, err = Message(w.mia, model.Request{})
	require.NoError(t, err)
	require.Contains(t, said(r), "1 open action")
	found := false
	for _, o := range r.Menu {
		if o.Flow == "sec-my-actions" {
			found = true
		}
	}
	require.True(t, found)
	// the Admin only receives from the Secretariat: an overdue meeting action is NOT in the Admin's briefing
	r, err = Message(w.admin, model.Request{})
	require.NoError(t, err)
	require.NotContains(t, said(r), "overdue")
	require.NotContains(t, said(r), "given out in meetings")
}

func TestAskTheRecordsFromTheAssistant(t *testing.T) {
	w := newSecAsstWorld(t)
	r := say(t, w.sec, "write the minutes")
	r = send(t, w.sec, r, "Gate talk", "", false)
	r = send(t, w.sec, r, "decided: use the Lekki gate for Rising Sun", "", false)
	yes(t, w.sec, r)
	r = say(t, w.sec, "what did we decide about the Lekkii gate")
	require.Equal(t, "sec-find", r.Flow, said(r))
	require.Contains(t, said(r), "Lekki gate")
}
