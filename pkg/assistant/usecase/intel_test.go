package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	secUsecase "github.com/ksf-service/pkg/secretariat/usecase"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func notesForUser(db *gorm.DB, id uint) []notificationsModel.Notification {
	var ns []notificationsModel.Notification
	db.Where("user_id = ?", id).Find(&ns)
	return ns
}

// The owner's own examples, and others a person might say, must reach the right task for the right role.
func TestEverydayParaphrasesReachTheRightTask(t *testing.T) {
	w := newSecAsstWorld(t)
	secretary := map[string]string{
		"What is still pending?":                     "sec-open-actions",
		"What haven't we finished?":                  "sec-open-actions",
		"Show outstanding work":                      "sec-open-actions",
		"Which tasks are still open?":                "sec-open-actions",
		"Which tasks are still outstanding?":         "sec-open-actions",
		"show me what is overdue":                    "sec-open-actions",
		"what is late":                               "sec-open-actions",
		"Who hasn't completed their work?":           "sec-who-behind",
		"who is behind on their actions":             "sec-who-behind",
		"which people have overdue tasks":            "sec-who-behind",
		"Remind those who haven't replied.":          "sec-chase-replies",
		"chase the people who have not answered":     "sec-chase-replies",
		"remind everyone who hasn't read the notice": "sec-chase-replies",
		"Give this task to Mia for Friday.":          "sec-add-action",
		"ask Mia to confirm the radios by Friday":    "sec-add-action",
		"What did we decide last time?":              "sec-last-meeting",
		"What did we agree at the last meeting?":     "sec-last-meeting",
		"what happened at the previous meeting":      "sec-last-meeting",
		"Prepare me for tomorrow's meeting.":         "sec-meeting-brief",
		"brief me for the meeting":                   "sec-meeting-brief",
		"which letters are still unanswered":         "sec-waiting",
		"what did we decide about the Lekki gate":    "sec-find",
	}
	for sentence, want := range secretary {
		fl := pickFlow(w.db, w.sec, sentence)
		require.NotNil(t, fl, sentence)
		require.Equal(t, want, fl.ID, sentence)
	}
	// ordinary people get their own version of "what is pending", and never the Secretary's flows
	for _, s := range []string{"What is still pending?", "what haven't I finished", "show my outstanding work"} {
		fl := pickFlow(w.db, w.mia, s)
		require.NotNil(t, fl, s)
		require.Equal(t, "sec-my-actions", fl.ID, s)
	}
	for _, s := range []string{"Who hasn't completed their work?", "Prepare me for tomorrow's meeting", "Remind those who haven't replied", "Give this task to Mia for Friday"} {
		fl := pickFlow(w.db, w.gideon, s)
		if fl != nil {
			require.False(t, strings.HasPrefix(fl.ID, "sec-") && fl.ID != "sec-my-actions" && fl.ID != "sec-last-meeting" && fl.ID != "sec-find" && fl.ID != "sec-my-invites", "a Gideon must not reach %s for %q", fl.ID, s)
		}
	}
	// the Admin's own words are not stolen
	for _, s := range []string{"which operations are open", "give out 10 vests to Mia", "who has not checked in today", "show open incidents"} {
		fl := pickFlow(w.db, w.admin, s)
		if fl != nil {
			require.NotContains(t, []string{"sec-open-actions", "sec-add-action", "sec-who-behind"}, fl.ID, s)
		}
	}
}

func TestGiveThisTaskReadsThePersonAndTheDay(t *testing.T) {
	w := newSecAsstWorld(t)
	r := say(t, w.sec, "Give this task to Mia for Friday.")
	require.Equal(t, "sec-add-action", r.Flow, said(r))
	require.Equal(t, idText(w.mia.ID), r.Fields["person"])
	want, _ := secUsecase.ParseDue("friday", time.Now())
	require.Equal(t, want, r.Fields["due"])
	require.NotNil(t, r.Ask)
	require.Equal(t, "text", r.Ask.Field, "only the task itself is asked")
	r = send(t, w.sec, r, "confirm the radios", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	yes(t, w.sec, r)
	var a secModel.Action
	require.NoError(t, w.db.Where("owner_id = ?", w.mia.ID).First(&a).Error)
	require.Equal(t, "confirm the radios", a.Text)
	require.Equal(t, want, a.DueDate)

	// "ask Tom to ... by tomorrow" reads the task as well
	r = say(t, w.sec, "ask Tom to print the passes by tomorrow")
	require.Equal(t, "sec-add-action", r.Flow, said(r))
	require.Equal(t, idText(w.tom.ID), r.Fields["person"])
	require.Equal(t, "print the passes", r.Fields["text"])
	require.True(t, r.NeedsConfirm, said(r))
}

// priorMeeting files a held meeting with a decision and an open action, the way the minutes builder would.
func priorMeeting(t *testing.T, w secW, title string) secModel.Meeting {
	m := secModel.Meeting{Title: title, StartsAt: time.Now().AddDate(0, 0, -7), Status: secModel.MeetHeld, CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&m).Error)
	require.NoError(t, w.db.Create(&secModel.MeetingPerson{MeetingID: m.ID, UserID: w.mia.ID, Reply: secModel.ReplyComing, Present: true}).Error)
	min := secModel.Minute{MeetingID: m.ID, RefCode: "KSF/MIN/2026/0099", Title: title, Body: "decided use the Lekki gate", Status: secModel.StatusFiled, CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&min).Error)
	require.NoError(t, w.db.Create(&secModel.Decision{MinuteID: min.ID, MeetingID: m.ID, Text: "use the Lekki gate"}).Error)
	require.NoError(t, w.db.Create(&secModel.Action{MeetingID: m.ID, MinuteID: min.ID, Text: "confirm radios", OwnerID: w.mia.ID, DueDate: "2020-01-01", Status: secModel.ActionOpen, CreatedBy: w.sec.ID}).Error)
	return m
}

func TestPrepareMeBuildsTheBriefFromTheRecords(t *testing.T) {
	w := newSecAsstWorld(t)
	priorMeeting(t, w, "Ops Rising planning")
	require.NoError(t, w.db.Create(&secModel.RegisterEntry{Direction: "in", RefCode: "KSF/IN/2026/0001", Party: "Police", Subject: "Ops Rising parade permit",
		DateOn: "2026-10-01", Status: secModel.RegWith, ReplyDue: "2020-01-01", CreatedBy: w.sec.ID}).Error)
	tomorrow := time.Now().In(timeutilWAT()).AddDate(0, 0, 1).Format("2006-01-02") + " 10:00"
	_, _, err := secUsecase.CreateMeeting(w.sec, secUsecase.MeetingIn{Title: "Ops Rising planning", StartsAt: tomorrow, Venue: "Hall", PeopleIDs: []uint{w.mia.ID, w.tom.ID}, Force: true})
	require.NoError(t, err)

	r := say(t, w.sec, "Prepare me for tomorrow's meeting.")
	require.Equal(t, "sec-meeting-brief", r.Flow, said(r))
	all := said(r)
	require.Contains(t, all, "Ops Rising planning")
	require.Contains(t, all, "Last time", "the previous meeting with the same name")
	require.Contains(t, all, "Decided: use the Lekki gate")
	require.Contains(t, all, "Still open: confirm radios", "carried from last time")
	require.Contains(t, all, "Not answered yet: Mia Obi, Tom Ade", "who has not replied")
	require.Contains(t, all, "To prepare:")
	require.Contains(t, all, "overdue", "an overdue action from last time is worth raising")
	require.Contains(t, all, "KSF/IN/2026/0001", "a related letter with an overdue reply")
	require.Contains(t, all, "Operation: Ops Rising", "the operation named in the title")

	// the brief offers to chase only the people who have not answered
	found := false
	for _, o := range r.Menu {
		if o.Flow == "sec-chase-replies" && o.Fields["kind"] == "meeting" {
			found = true
		}
	}
	require.True(t, found)
	// nobody else can ask for it
	_, err = Message(w.gideon, model.Request{Flow: "sec-meeting-brief"})
	require.Error(t, err)
}

func TestLastMeetingAnswersFromTheFiledMinutes(t *testing.T) {
	w := newSecAsstWorld(t)
	priorMeeting(t, w, "Ops Rising planning")
	r := say(t, w.sec, "What did we decide last time?")
	require.Equal(t, "sec-last-meeting", r.Flow, said(r))
	require.Contains(t, said(r), "Decided: use the Lekki gate")
	require.Contains(t, said(r), "Present: Mia Obi")
	require.Contains(t, said(r), "Still open: Mia Obi: confirm radios")
	// a topic that matches nothing is said honestly
	r = say(t, w.sec, "what did we agree at the last meeting about parking")
	require.Contains(t, said(r), "no filed minutes")
	// someone who was not at the meeting cannot read it through the Assistant either
	tom := w.tom
	r = say(t, tom, "What did we decide last time?")
	require.Contains(t, said(r), "no filed minutes", "not invited, not shown")
	mia := w.mia
	r = say(t, mia, "What did we decide last time?")
	require.Contains(t, said(r), "Decided: use the Lekki gate", "she was there")
}

func TestWhoIsBehindRanksLateWorkFirst(t *testing.T) {
	w := newSecAsstWorld(t)
	require.NoError(t, w.db.Create(&secModel.Action{Text: "late job", OwnerID: w.mia.ID, DueDate: "2020-01-01", Status: secModel.ActionOpen, CreatedBy: w.sec.ID}).Error)
	require.NoError(t, w.db.Create(&secModel.Action{Text: "a", OwnerID: w.tom.ID, DueDate: "2099-01-01", Status: secModel.ActionOpen, CreatedBy: w.sec.ID}).Error)
	require.NoError(t, w.db.Create(&secModel.Action{Text: "b", OwnerID: w.tom.ID, DueDate: "2099-01-01", Status: secModel.ActionOpen, CreatedBy: w.sec.ID}).Error)
	require.NoError(t, w.db.Create(&secModel.Action{Text: "nobody's", OwnerID: 0, Status: secModel.ActionOpen, CreatedBy: w.sec.ID}).Error)
	r := say(t, w.sec, "Who hasn't completed their work?")
	require.Equal(t, "sec-who-behind", r.Flow, said(r))
	all := said(r)
	require.Contains(t, all, "Mia Obi: 1 open, 1 late")
	require.Contains(t, all, "Tom Ade: 2 open")
	require.Less(t, strings.Index(all, "Mia Obi"), strings.Index(all, "Tom Ade"), "the person with late work comes first")
	require.Contains(t, all, "1 action(s) have no owner")
}

func TestRemindThoseWhoHaveNotRepliedOnlyReachesThem(t *testing.T) {
	w := newSecAsstWorld(t)
	tomorrow := time.Now().In(timeutilWAT()).AddDate(0, 0, 1).Format("2006-01-02") + " 10:00"
	v, _, err := secUsecase.CreateMeeting(w.sec, secUsecase.MeetingIn{Title: "Briefing", StartsAt: tomorrow, PeopleIDs: []uint{w.mia.ID, w.tom.ID}, Force: true})
	require.NoError(t, err)
	_, err = secUsecase.Reply(w.mia, v.ID, "coming", "")
	require.NoError(t, err)
	before := len(notesForUser(w.db, w.tom.ID))
	beforeMia := len(notesForUser(w.db, w.mia.ID))

	r := say(t, w.sec, "Remind those who haven't replied to the meeting.")
	require.Equal(t, "sec-chase-replies", r.Flow, said(r))
	require.True(t, r.NeedsConfirm, "one upcoming meeting is chosen for me: "+said(r))
	require.Contains(t, strings.Join(r.Summary, " "), "Tom Ade")
	require.NotContains(t, strings.Join(r.Summary, " "), "mia T", "she has answered")
	r = yes(t, w.sec, r)
	require.Contains(t, said(r), "I reminded 1 people")
	require.Equal(t, before+1, len(notesForUser(w.db, w.tom.ID)))
	require.Equal(t, beforeMia, len(notesForUser(w.db, w.mia.ID)), "not the one who replied")

	// with no clue which kind of reply, it asks instead of guessing
	r = say(t, w.sec, "Remind those who haven't replied.")
	require.Equal(t, "sec-chase-replies", r.Flow)
	require.NotNil(t, r.Ask)
	require.Equal(t, "kind", r.Ask.Field, "it asks which kind of reply")
	require.Len(t, r.Ask.Options, 3)
}
