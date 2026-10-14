package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	secUsecase "github.com/ksf-service/pkg/secretariat/usecase"
	"github.com/stretchr/testify/require"
)

func TestAssistantMovesAMeetingAndTellsThePeople(t *testing.T) {
	w := newSecAsstWorld(t)
	m := scMeetingWith(t, w, "Gate planning", time.Now().Add(48*time.Hour), w.mia, w.tom)
	day := time.Now().In(secUsecase.WAT).AddDate(0, 0, 5).Format("2006-01-02")
	r := scDo(t, w.sec, "sec2-edit-meeting", idText(m.ID), "time", day, "14:00")
	sum := strings.Join(r.Summary, " ")
	require.Contains(t, sum, "Move “Gate planning”")
	require.Contains(t, sum, "2 invited people")
	require.Contains(t, sum, "say again")
	var cur secModel.Meeting
	w.db.First(&cur, m.ID)
	require.True(t, cur.StartsAt.Equal(m.StartsAt), "nothing changes before Yes")
	before := scNotifs(w.db, w.mia.ID, "Meeting moved")
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "Done.")
	require.Contains(t, said(r), "2 people were told")
	require.Contains(t, said(r), "Checked: “Gate planning” is now")
	require.Equal(t, before+1, scNotifs(w.db, w.mia.ID, "Meeting moved"))
	w.db.First(&cur, m.ID)
	require.Equal(t, 1, cur.Reschedules)
}

func TestAssistantRenamesAndChangesWhoIsInvited(t *testing.T) {
	w := newSecAsstWorld(t)
	m := scMeetingWith(t, w, "Gate planning", time.Now().Add(48*time.Hour), w.mia, w.tom)

	r := scGo(t, w.sec, "sec2-edit-meeting", idText(m.ID), "title", "Gate and parking planning")
	require.Contains(t, said(r), "Checked: The meeting is now called “Gate and parking planning”")

	var tomLine secModel.MeetingPerson
	require.NoError(t, w.db.Where("meeting_id = ? AND user_id = ?", m.ID, w.tom.ID).First(&tomLine).Error)
	r = scDo(t, w.sec, "sec2-edit-meeting", idText(m.ID), "remove", idText(tomLine.ID))
	require.Contains(t, strings.Join(r.Summary, " "), "Take Tom Ade")
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "Checked: They are no longer on the meeting")
	require.Equal(t, int64(1), scNotifs(w.db, w.tom.ID, "You are no longer invited"))

	r = scGo(t, w.sec, "sec2-edit-meeting", idText(m.ID), "add", "Gideon, Chief Visitor")
	require.Contains(t, said(r), "Checked: They are on the meeting")
	var n int64
	w.db.Model(&secModel.MeetingPerson{}).Where("meeting_id = ?", m.ID).Count(&n)
	require.EqualValues(t, 3, n)
}

func TestAssistantEditMeetingIsForTheSecretaryOnly(t *testing.T) {
	w := newSecAsstWorld(t)
	scMeetingWith(t, w, "Gate planning", time.Now().Add(48*time.Hour), w.mia)
	_, err := Message(w.gideon, model.Request{Flow: "sec2-edit-meeting"})
	require.Error(t, err)
	_, err = Message(w.mia, model.Request{Flow: "sec2-edit-meeting"})
	require.Error(t, err)
	_, err = Message(w.admin, model.Request{Flow: "sec2-edit-meeting"})
	require.Error(t, err, "the Admin is not a Secretariat user")
	r, err := Message(w.sec, model.Request{Flow: "sec2-edit-meeting"})
	require.NoError(t, err)
	r = send(t, w.sec, r, "", "99999", false)
	require.Contains(t, said(r), "tap one of the choices")
}

func TestRegisterLookUpSaysPhotoAttached(t *testing.T) {
	w := newSecAsstWorld(t)
	u := "https://files.example/l.jpg"
	e := secModel.RegisterEntry{Direction: secModel.DirIn, RefCode: "KSF/IN/2026/0001", Party: "Ministry", Subject: "Permit", Status: secModel.RegReceived, CreatedBy: w.sec.ID, PhotoURL: &u}
	require.NoError(t, w.db.Create(&e).Error)
	r := scDo(t, w.sec, "sec-waiting")
	require.Contains(t, said(r), "(photo attached)")
}
