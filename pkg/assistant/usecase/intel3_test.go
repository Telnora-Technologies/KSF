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

func TestTheSecretaryTakesAttendanceByTalkingToTheAssistant(t *testing.T) {
	w := newSecAsstWorld(t)
	require.NoError(t, w.db.Create(&secModel.RollCall{}).Error) // an unrelated empty row must not confuse the options
	w.db.Where("1 = 1").Delete(&secModel.RollCall{})

	// the operation is found from its name, and the roll call starts from the roster
	r := say(t, w.sec, "take attendance for Ops Rising")
	require.Equal(t, "sec-roll-start", r.Flow, said(r))
	require.Equal(t, "operation", r.Fields["kind"])
	require.True(t, r.NeedsConfirm, "kind and operation were both understood from the sentence: "+said(r))
	require.Contains(t, strings.Join(r.Summary, " "), "Open a roll call for Ops Rising")
	require.Contains(t, strings.Join(r.Summary, " "), "never change the operation's check-in records")
	r = yes(t, w.sec, r)
	require.Contains(t, said(r), "is open with")

	// marking by one sentence: the only open roll call is chosen for me
	r = say(t, w.sec, "mark Mia Obi and Pastor Dave present")
	require.Equal(t, "sec-roll-mark", r.Flow, said(r))
	require.Equal(t, "present", r.Fields["status"])
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, strings.Join(r.Summary, " "), "No account found for: Pastor Dave")
	r = yes(t, w.sec, r)
	require.Contains(t, said(r), "Now:")

	var rc secModel.RollCall
	require.NoError(t, w.db.First(&rc).Error)
	v, err := secUsecase.GetRollCall(w.sec, rc.ID)
	require.NoError(t, err)
	st := map[string]string{}
	for _, e := range v.Entries {
		st[e.Name] = e.Status
	}
	require.Equal(t, "present", st["Mia Obi"])
	require.Equal(t, "present", st["Pastor Dave"])

	// closing warns about the people not marked, then records them as absent
	r = say(t, w.sec, "close the roll call")
	require.Equal(t, "sec-roll-close", r.Flow, said(r))
	require.True(t, r.NeedsConfirm)
	require.Contains(t, strings.Join(r.Summary, " "), "will be recorded as absent")
	r = yes(t, w.sec, r)
	require.Contains(t, said(r), "Closed")

	// asking afterwards
	r = say(t, w.sec, "who attended Ops Rising")
	require.Equal(t, "sec-attendance-of", r.Flow, said(r))
	require.Contains(t, said(r), "Ops Rising")
	r = say(t, w.sec, "attendance of Mia Obi")
	require.Equal(t, "sec-attendance-of", r.Flow, said(r))
	require.Contains(t, said(r), "Mia Obi")

	// a Gideon cannot do any of it
	for _, s := range []string{"take attendance for Ops Rising", "mark Mia present", "close the roll call"} {
		fl := pickFlow(w.db, w.gideon, s)
		if fl != nil {
			require.False(t, strings.HasPrefix(fl.ID, "sec-roll"), "a Gideon must not reach %s for %q", fl.ID, s)
		}
	}
}

func TestAMeetingRollCallIsKeptApartFromOperations(t *testing.T) {
	w := newSecAsstWorld(t)
	start := time.Now().In(timeutilWAT()).AddDate(0, 0, 1).Format("2006-01-02") + " 10:00"
	_, _, err := secUsecase.CreateMeeting(w.sec, secUsecase.MeetingIn{Title: "Weekly briefing", StartsAt: start, PeopleIDs: []uint{w.mia.ID, w.tom.ID}, Force: true})
	require.NoError(t, err)

	r := say(t, w.sec, "take attendance for the weekly briefing meeting")
	require.Equal(t, "sec-roll-start", r.Flow, said(r))
	require.Equal(t, "meeting", r.Fields["kind"])
	require.Contains(t, strings.Join(r.Summary, " "), "A meeting is not an operation")
	r = yes(t, w.sec, r)
	var rc secModel.RollCall
	require.NoError(t, w.db.Where("kind = ?", secModel.RollMeeting).First(&rc).Error)
	require.Zero(t, rc.OperationID)

	// "Why?" explains the difference
	r = say(t, w.sec, "take attendance")
	r = send(t, w.sec, r, "why", "", false)
	require.Contains(t, said(r), "Why I am asking")
	require.Contains(t, said(r), "not an operation")

	// a gathering that is neither: asked for its name, then the people are added as it goes
	r = say(t, w.sec, "start a roll call")
	r = send(t, w.sec, r, "", "other", false)
	require.Equal(t, "title", r.Ask.Field)
	r = send(t, w.sec, r, "Sunday service", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	r = yes(t, w.sec, r)
	require.Contains(t, said(r), "Sunday service")
	// and an ordinary person cannot be reached through the Assistant either
	_, err = Message(w.mia, model.Request{Flow: "sec-roll-start"})
	require.Error(t, err)
}
