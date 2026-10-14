package usecase

import (
	"strings"
	"testing"
	"time"

	opModel "github.com/ksf-service/pkg/operations/model"
	"github.com/ksf-service/pkg/secretariat/model"
	"github.com/stretchr/testify/require"
)

func mkAction(t *testing.T, w secWorld, text string, owner uint, due string) model.Action {
	a := model.Action{Text: text, OwnerID: owner, DueDate: due, Status: model.ActionOpen, CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&a).Error)
	return a
}

func TestAnActionThatWaitsIsNotChasedTheOneHoldingItUpIs(t *testing.T) {
	w := newSecWorld(t)
	now := time.Date(2026, 10, 12, 10, 0, 0, 0, WAT)
	a := mkAction(t, w, "deliver the radios", w.tom.ID, "2099-01-01")
	b := mkAction(t, w, "lay the cable", w.mia.ID, "2026-10-09") // three days late, but waiting for a
	v, err := SetDependency(w.sec, b.ID, a.ID)
	require.NoError(t, err)
	require.True(t, v.Blocked)
	require.Contains(t, v.NextStep, "Chase that first")

	r := RunChaseAt(now)
	require.Equal(t, 1, r.Chased)
	mia, tom := notesFor(w.db, w.mia.ID), notesFor(w.db, w.tom.ID)
	require.Empty(t, mia, "Mia is waiting, so she is not chased")
	require.Len(t, tom, 1, "Tom, who is holding it up, is told someone is waiting")
	require.Contains(t, tom[0].Body, "cannot start")
	require.Equal(t, 1, r.AdminTold, "the Secretary is told it is badly overdue and why")
	require.Empty(t, notesFor(w.db, w.admin.ID), "nothing about it goes to the Admin")
	require.Empty(t, notesFor(w.db, w.gideon.ID))

	_, err = MarkDone(w.tom, a.ID, "")
	require.NoError(t, err)
	mia = notesFor(w.db, w.mia.ID)
	require.Len(t, mia, 1)
	require.Contains(t, mia[0].Title, "You can start now")
	var after model.Action
	w.db.First(&after, b.ID)
	require.Zero(t, after.BlockedByID, "the dependency clears itself")
}

func TestDependenciesCannotMakeACircle(t *testing.T) {
	w := newSecWorld(t)
	a := mkAction(t, w, "a", w.tom.ID, "")
	b := mkAction(t, w, "b", w.mia.ID, "")
	c := mkAction(t, w, "c", w.mia.ID, "")
	_, err := SetDependency(w.sec, a.ID, a.ID)
	require.Error(t, err)
	_, err = SetDependency(w.sec, a.ID, b.ID)
	require.NoError(t, err)
	_, err = SetDependency(w.sec, b.ID, c.ID)
	require.NoError(t, err)
	_, err = SetDependency(w.sec, c.ID, a.ID)
	require.ErrorContains(t, err, "circle")
	_, err = SetDependency(w.gideon, b.ID, 0)
	require.Error(t, err, "a Gideon has no say")
}

func TestPrioritiesRankByLatenessAndWhatTheyHoldUp(t *testing.T) {
	w := newSecWorld(t)
	late := mkAction(t, w, "deliver the radios", w.tom.ID, "2020-01-01")
	for _, n := range []string{"lay the cable", "test the link"} {
		x := mkAction(t, w, n, w.mia.ID, "2099-01-01")
		_, err := SetDependency(w.sec, x.ID, late.ID)
		require.NoError(t, err)
	}
	mkAction(t, w, "mild", w.mia.ID, time.Now().In(WAT).AddDate(0, 0, -1).Format("2006-01-02"))
	old := model.Document{Kind: model.KindLetter, Subject: "Venue change", Body: "x", Status: model.DocDraft, CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&old).Error)
	require.NoError(t, w.db.Model(&model.Document{}).Where("id = ?", old.ID).Update("created_at", time.Now().AddDate(0, 0, -5)).Error)

	ps, err := Priorities(w.sec)
	require.NoError(t, err)
	require.NotEmpty(t, ps)
	require.Contains(t, ps[0].Title, "deliver the radios", "the action holding two others up, and very late, is first")
	require.Contains(t, ps[0].Why, "2 other action(s) cannot start until it is done")
	for i := 1; i < len(ps); i++ {
		require.GreaterOrEqual(t, ps[i-1].Score, ps[i].Score, "highest first")
	}
	var letter bool
	for _, p := range ps {
		if strings.Contains(p.Title, "Venue change") {
			letter = true
			require.Empty(t, p.Flow, "a written but unsent letter is a plain reminder")
		}
	}
	require.True(t, letter)
	_, err = Priorities(w.gideon)
	require.Error(t, err)

	// the Admin is not a Secretariat user: no priorities, and nothing the Admin alone acts on is mixed in
	_, err = Priorities(w.admin)
	require.Error(t, err)
	require.NoError(t, w.db.Create(&opModel.Operations{Name: "Dawn Op", Venue: "v", EventDate: time.Now().In(WAT).Format("2006-01-02"), StartTime: "00:00", EndTime: "23:59", CreatorId: w.admin.ID, Status: "active"}).Error)
	sp, _ := Priorities(w.sec)
	for _, p := range sp {
		require.NotContains(t, p.Title, "has no Gideon", "not for the Secretary")
	}
}

func TestPatternsFindWhatKeepsSlipping(t *testing.T) {
	w := newSecWorld(t)
	recent := func(d int) string { return time.Now().In(WAT).AddDate(0, 0, -d).Format("2006-01-02") }
	mkAction(t, w, "one", w.tom.ID, recent(10))
	mkAction(t, w, "two", w.tom.ID, recent(8))
	mkAction(t, w, "three", w.tom.ID, recent(5))
	ok := mkAction(t, w, "four", w.tom.ID, recent(3))
	_, err := MarkDone(w.tom, ok.ID, "") // done today, after its date: also late
	require.NoError(t, err)

	moved := mkAction(t, w, "confirm the permit", w.mia.ID, "2099-01-01")
	_, err = Reassign(w.sec, moved.ID, 0, "2099-02-01")
	require.NoError(t, err)
	_, err = Reassign(w.sec, moved.ID, 0, "2099-03-01")
	require.NoError(t, err)
	w.db.Model(&model.Action{}).Where("id = ?", moved.ID).Update("carried_count", 2)

	hold := mkAction(t, w, "holder", w.tom.ID, "")
	for _, n := range []string{"x", "y"} {
		x := mkAction(t, w, n, w.mia.ID, "")
		_, err := SetDependency(w.sec, x.ID, hold.ID)
		require.NoError(t, err)
	}
	// Mia has not answered three of her last five invitations
	for i := 1; i <= 4; i++ {
		m := model.Meeting{Title: "Old " + string(rune('A'+i)), StartsAt: time.Now().AddDate(0, 0, -i*7), Status: model.MeetHeld, CreatedBy: w.sec.ID}
		require.NoError(t, w.db.Create(&m).Error)
		reply := model.ReplyPending
		if i == 4 {
			reply = model.ReplyComing
		}
		require.NoError(t, w.db.Create(&model.MeetingPerson{MeetingID: m.ID, UserID: w.mia.ID, Reply: reply}).Error)
	}

	ps, err := Patterns(w.sec)
	require.NoError(t, err)
	all := ""
	for _, p := range ps {
		all += p.Text + "\n"
	}
	require.Contains(t, all, "tom T was late or has missed 4 of 4 deadlines")
	require.Contains(t, all, "“confirm the permit” (mia T) has had its date moved 2 times")
	require.Contains(t, all, "carried to 2 meeting agendas")
	require.Contains(t, all, "mia T did not answer 3 of the last 4 invitations")
	require.Contains(t, all, "tom T's open work is holding up 2 other actions")
	_, err = Patterns(w.gideon)
	require.Error(t, err)

	// the weekly digest goes out once, on Monday morning, to the Secretary only
	monday := time.Date(2026, 10, 12, 9, 0, 0, 0, WAT)
	require.Equal(t, time.Monday, monday.Weekday())
	require.Greater(t, weeklyDigest(monday), 0)
	require.Zero(t, weeklyDigest(monday.Add(time.Hour)), "only once that day")
	require.Zero(t, weeklyDigest(monday.AddDate(0, 0, 1)), "only on Monday")
	require.NotEmpty(t, notesFor(w.db, w.sec.ID))
	require.Empty(t, notesFor(w.db, w.admin.ID), "the Admin gets no Secretariat digest")
	require.Empty(t, notesFor(w.db, w.gideon.ID))
}

func TestAMatterGathersEverythingAboutOneSubject(t *testing.T) {
	w := newSecWorld(t)
	m := model.Meeting{Title: "Lekki gate briefing", StartsAt: time.Now().AddDate(0, 0, -5), Status: model.MeetHeld, CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&m).Error)
	min := model.Minute{MeetingID: m.ID, RefCode: "KSF/MIN/2026/0050", Title: m.Title, Body: "x", Status: model.StatusFiled, CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&min).Error)
	require.NoError(t, w.db.Create(&model.Decision{MinuteID: min.ID, MeetingID: m.ID, Text: "use the north gate"}).Error)
	mkAction(t, w, "confirm Lekki gate keys", w.mia.ID, "2099-01-01")
	require.NoError(t, w.db.Create(&model.RegisterEntry{Direction: "in", RefCode: "KSF/IN/2026/0007", Party: "Estate office", Subject: "Lekki gate access", Status: model.RegWith, CreatedBy: w.sec.ID}).Error)
	unrelated := mkAction(t, w, "print parade programme", w.tom.ID, "")

	mv, msg, err := CreateMatter(w.sec, "Lekki gate arrangements", "", 0)
	require.NoError(t, err)
	require.Contains(t, msg, "3 existing record(s)", "the meeting, the action and the letter")
	_, _, err = CreateMatter(w.sec, "lekki gate arrangements", "", 0)
	require.ErrorContains(t, err, "already")
	_, _, err = CreateMatter(w.gideon, "Anything at all", "", 0)
	require.Error(t, err)

	// a new record about it joins by itself; an unrelated one does not
	a2, err := AddAction(w.sec, ActionIn{Text: "buy a padlock for the Lekki gate", OwnerID: w.tom.ID})
	require.NoError(t, err)
	var got model.Action
	w.db.First(&got, a2.ID)
	require.Equal(t, mv.ID, got.MatterID)
	got = model.Action{}
	w.db.First(&got, unrelated.ID)
	require.Zero(t, got.MatterID)

	v, err := GetMatter(w.sec, mv.ID)
	require.NoError(t, err)
	text := strings.Join(v.Lines, "\n")
	require.Contains(t, text, "Meeting held: Lekki gate briefing")
	require.Contains(t, text, "Decided: use the north gate")
	require.Contains(t, text, "Action: confirm Lekki gate keys")
	require.Contains(t, text, "Action: buy a padlock")
	require.Contains(t, text, "KSF/IN/2026/0007")
	require.NotContains(t, text, "parade")
	require.Equal(t, 2, v.OpenCount)

	by, found, err := MatterByWords(w.sec, "gate")
	require.NoError(t, err)
	require.True(t, found)
	require.Equal(t, mv.ID, by.ID)
	require.NoError(t, LinkRecord(w.sec, mv.ID, "action", unrelated.ID))
	require.NoError(t, LinkRecord(w.sec, 0, "action", unrelated.ID))
	require.NoError(t, CloseMatter(w.sec, mv.ID, "done"))
	// a closed matter no longer collects new records
	a3, _ := AddAction(w.sec, ActionIn{Text: "another Lekki gate arrangements job", OwnerID: w.tom.ID})
	got = model.Action{}
	w.db.First(&got, a3.ID)
	require.Zero(t, got.MatterID)
}

func TestSendingBriefSaysWhatToCheckBeforeSending(t *testing.T) {
	w := newSecWorld(t)
	require.NoError(t, w.db.Create(&model.RegisterEntry{Direction: "in", RefCode: "KSF/IN/2026/0001", Party: "Police", Subject: "Parade permit request", Status: model.RegWith, CreatedBy: w.sec.ID, CreatedAt: time.Now()}).Error)
	d, err := DraftDocument(w.sec, DocIn{Template: "reminder", To: "", Subject: "Parade permit", Vars: map[string]string{"subject": "the parade permit"}})
	require.NoError(t, err)
	b, err := ApprovalBrief(w.sec, d.ID)
	require.NoError(t, err)
	all := strings.Join(b.Lines, "\n") + "\n" + strings.Join(b.Flags, "\n")
	require.Contains(t, all, "Written by secretary T")
	require.Contains(t, all, "blanks in square brackets")
	require.Contains(t, all, "Nobody is named as the addressee")
	require.Contains(t, all, "KSF/IN/2026/0001", "a related letter is shown")
	_, err = ApprovalBrief(w.gideon, d.ID)
	require.Error(t, err)
}
