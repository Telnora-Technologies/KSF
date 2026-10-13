package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	invModel "github.com/ksf-service/pkg/inventory/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// scDo starts a flow by name and answers its questions in order (a button for a choice or a person, typed text
// otherwise). It returns the reply after the last answer (normally the summary).
func scDo(t *testing.T, who userModel.Users, flow string, answers ...string) model.Response {
	t.Helper()
	r, err := Message(who, model.Request{Flow: flow})
	require.NoError(t, err)
	for _, a := range answers {
		require.NotNil(t, r.Ask, "no question left for %q: %s", a, said(r))
		switch {
		case a == model.Skip:
			r = send(t, who, r, "", model.Skip, false)
		case r.Ask.Kind == model.KindChoice || r.Ask.Kind == model.KindPerson:
			r = send(t, who, r, "", a, false)
		default:
			r = send(t, who, r, a, "", false)
		}
	}
	return r
}

// scGo answers the questions, checks a summary was shown, says Yes and returns the final reply.
func scGo(t *testing.T, who userModel.Users, flow string, answers ...string) model.Response {
	t.Helper()
	r := scDo(t, who, flow, answers...)
	require.True(t, r.NeedsConfirm, said(r))
	return send(t, who, r, "", "", true)
}

func scNotifs(db *gorm.DB, userID uint, titlePrefix string) int64 {
	var n int64
	db.Model(&notificationsModel.Notification{}).Where("user_id = ? AND title LIKE ?", userID, titlePrefix+"%").Count(&n)
	return n
}

func scMeetingWith(t *testing.T, w secW, title string, at time.Time, people ...userModel.Users) secModel.Meeting {
	m := secModel.Meeting{Title: title, StartsAt: at, Status: secModel.MeetPlanned, CreatedBy: w.sec.ID, Venue: "Hall"}
	require.NoError(t, w.db.Create(&m).Error)
	for i, p := range people {
		reply := secModel.ReplyPending
		if i == 0 {
			reply = secModel.ReplyComing
		}
		require.NoError(t, w.db.Create(&secModel.MeetingPerson{MeetingID: m.ID, UserID: p.ID, Reply: reply}).Error)
	}
	return m
}

func scAct(t *testing.T, w secW, text string, owner userModel.Users) secModel.Action {
	a := secModel.Action{Text: text, OwnerID: owner.ID, Status: secModel.ActionOpen, CreatedBy: w.sec.ID, DueDate: "2030-01-01"}
	require.NoError(t, w.db.Create(&a).Error)
	return a
}

func scRegEntry(t *testing.T, w secW, ref, party, subject string) secModel.RegisterEntry {
	e := secModel.RegisterEntry{Direction: secModel.DirIn, RefCode: ref, Party: party, Subject: subject, Status: secModel.RegReceived, CreatedBy: w.sec.ID, DateOn: "2026-10-01"}
	require.NoError(t, w.db.Create(&e).Error)
	return e
}

// ---------------------------------------------------------------- who may use them

func TestSliceCFlowsAreForTheSecretaryAndAdminOnlyAndNeverAGideonOrAPlainUser(t *testing.T) {
	w := newSecAsstWorld(t)
	for _, fl := range flows {
		if !strings.HasPrefix(fl.ID, "sec2-") {
			continue
		}
		_, err := Message(w.mia, model.Request{Flow: fl.ID})
		require.Error(t, err, "a plain user must not reach %s", fl.ID)
		_, err = Message(w.gideon, model.Request{Flow: fl.ID})
		require.Error(t, err, "a Gideon must not act as Secretary in %s", fl.ID)
		_, err = Message(w.admin, model.Request{Flow: fl.ID})
		require.NoError(t, err, "the Admin can use %s", fl.ID)
		_, err = Message(w.sec, model.Request{Flow: fl.ID})
		if fl.ID == "sec2-admin-desk" {
			require.Error(t, err, "the Secretary answers to the Admin: the Admin's desk is not hers")
		} else {
			require.NoError(t, err, "the Secretary can use %s", fl.ID)
		}
	}
}

func TestSliceCInventoryFlowsAreForTheGuardianAndAdminOnly(t *testing.T) {
	w := newInvAsstWorld(t)
	for _, id := range []string{"inv2-edit-item", "inv2-count-item", "inv2-requests", "inv2-kits"} {
		for _, who := range []userModel.Users{w.mia, w.gideon, w.lead} {
			_, err := Message(who, model.Request{Flow: id})
			require.Error(t, err, "%s must be closed to %s", id, who.UserName)
		}
		_, err := Message(w.g, model.Request{Flow: id})
		require.NoError(t, err)
		_, err = Message(w.admin, model.Request{Flow: id})
		require.NoError(t, err)
	}
	// undoing anyone's move is the Admin's alone
	_, err := Message(w.g, model.Request{Flow: "inv2-undo-any"})
	require.Error(t, err)
	_, err = Message(w.admin, model.Request{Flow: "inv2-undo-any"})
	require.NoError(t, err)
}

func TestSliceCChoicesThatAreNotOnTheListAreRefused(t *testing.T) {
	w := newSecAsstWorld(t)
	for _, id := range []string{"sec2-cancel-meeting", "sec2-mark-held", "sec2-reassign-action", "sec2-withdraw-action", "sec2-withdraw-minute",
		"sec2-update-register", "sec2-withdraw-register", "sec2-matter-link", "sec2-matter-close", "sec2-library-revise",
		"sec2-submit-document", "sec2-withdraw-document", "sec2-roll-reopen", "sec2-roll-mark-all"} {
		r, err := Message(w.sec, model.Request{Flow: id})
		require.NoError(t, err)
		require.NotNil(t, r.Ask, id)
		require.Equal(t, model.KindChoice, r.Ask.Kind, id)
		r = send(t, w.sec, r, "", "99999", false)
		require.Contains(t, said(r), "tap one of the choices", id)
		require.False(t, r.NeedsConfirm, id)
	}
}

// ---------------------------------------------------------------- Secretariat

func TestCancelAMeetingTellsTheInvitedAndKeepsTheReason(t *testing.T) {
	w := newSecAsstWorld(t)
	m := scMeetingWith(t, w, "Gate planning", time.Now().Add(48*time.Hour), w.mia, w.tom)
	r := scDo(t, w.sec, "sec2-cancel-meeting", idText(m.ID), "venue is flooded")
	sum := strings.Join(r.Summary, " ")
	require.Contains(t, sum, "Gate planning")
	require.Contains(t, sum, "2 invited people")
	require.Contains(t, sum, "notice")
	// no Yes yet: nothing changed
	var cur secModel.Meeting
	w.db.First(&cur, m.ID)
	require.Equal(t, secModel.MeetPlanned, cur.Status)
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "cancelled")
	require.Contains(t, said(r), "Checked: ")
	w.db.First(&cur, m.ID)
	require.Equal(t, secModel.MeetCancelled, cur.Status)
	require.Equal(t, "venue is flooded", cur.CancelReason)
	require.EqualValues(t, 1, scNotifs(w.db, w.mia.ID, "Meeting cancelled"))
	require.EqualValues(t, 1, scNotifs(w.db, w.tom.ID, "Meeting cancelled"))
	// it cannot be offered a second time
	r2, err := Message(w.sec, model.Request{Flow: "sec2-cancel-meeting"})
	require.NoError(t, err)
	require.Empty(t, r2.Ask.Options)
}

func TestCancelAMeetingByASentence(t *testing.T) {
	w := newSecAsstWorld(t)
	scMeetingWith(t, w, "Gate planning", time.Now().Add(48*time.Hour), w.mia)
	r := say(t, w.sec, "cancel the meeting")
	require.Equal(t, "sec2-cancel-meeting", r.Flow, said(r))
	r = say(t, w.admin, "cancel the meeting")
	require.Equal(t, "sec2-cancel-meeting", r.Flow, said(r))
}

func TestMarkAMeetingHeldRecordsOnlyThoseInvited(t *testing.T) {
	w := newSecAsstWorld(t)
	m := scMeetingWith(t, w, "Weekly briefing", time.Now().Add(-2*time.Hour), w.mia, w.tom)
	r := scDo(t, w.sec, "sec2-mark-held", idText(m.ID), "typed", "Mia, Stranger Danger")
	sum := strings.Join(r.Summary, " ")
	require.Contains(t, sum, "1 person")
	require.Contains(t, sum, "not on the invitation")
	require.Contains(t, sum, "Stranger Danger")
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "marked as held")
	require.Contains(t, said(r), "Checked: ")
	var cur secModel.Meeting
	w.db.First(&cur, m.ID)
	require.Equal(t, secModel.MeetHeld, cur.Status)
	var present int64
	w.db.Model(&secModel.MeetingPerson{}).Where("meeting_id = ? AND present = ?", m.ID, true).Count(&present)
	require.EqualValues(t, 1, present)

	// "everyone invited" and "nobody"
	m2 := scMeetingWith(t, w, "Second briefing", time.Now().Add(-time.Hour), w.mia, w.tom)
	r = scGo(t, w.sec, "sec2-mark-held", idText(m2.ID), "all")
	require.Contains(t, said(r), "2 people present")
	m3 := scMeetingWith(t, w, "Third briefing", time.Now().Add(-time.Hour), w.mia, w.tom)
	r = scGo(t, w.sec, "sec2-mark-held", idText(m3.ID), "none")
	require.Contains(t, said(r), "0 people present")
	// a held meeting is no longer offered
	r2, err := Message(w.sec, model.Request{Flow: "sec2-mark-held"})
	require.NoError(t, err)
	require.Empty(t, r2.Ask.Options)
}

func TestReassignAnActionMovesItAndTellsTheNewOwner(t *testing.T) {
	w := newSecAsstWorld(t)
	a := scAct(t, w, "confirm the radios", w.mia)
	r := scDo(t, w.sec, "sec2-reassign-action", idText(a.ID), idText(w.tom.ID), "2031-02-03")
	sum := strings.Join(r.Summary, " ")
	require.Contains(t, sum, "from Mia Obi (mia.obi) to Tom Ade (tom.ade)")
	require.Contains(t, sum, "postponement")
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "now with")
	require.Contains(t, said(r), "Checked: ")
	var cur secModel.Action
	w.db.First(&cur, a.ID)
	require.Equal(t, w.tom.ID, cur.OwnerID)
	require.Equal(t, "2031-02-03", cur.DueDate)
	require.EqualValues(t, 1, scNotifs(w.db, w.tom.ID, "Action given to you"))

	// same owner and no new date: the summary says nothing would change, and the server refuses
	r = scDo(t, w.sec, "sec2-reassign-action", idText(a.ID), idText(w.tom.ID), model.Skip)
	require.Contains(t, strings.Join(r.Summary, " "), "nothing would change")
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "I could not do that")

	// a person who does not exist is refused
	r2, err := Message(w.sec, model.Request{Flow: "sec2-reassign-action", Fields: map[string]string{"action": idText(a.ID)}})
	require.NoError(t, err)
	r2 = send(t, w.sec, r2, "", "99999", false)
	require.Contains(t, said(r2), "could not find that person")
	r3 := say(t, w.sec, "reassign an action")
	require.Equal(t, "sec2-reassign-action", r3.Flow)
}

func TestWithdrawAnActionNeedsAReasonAndKeepsTheRecord(t *testing.T) {
	w := newSecAsstWorld(t)
	a := scAct(t, w, "book the hall", w.mia)
	b := scAct(t, w, "print the passes", w.tom)
	require.NoError(t, w.db.Model(&secModel.Action{}).Where("id = ?", b.ID).Update("blocked_by_id", a.ID).Error)
	r := scDo(t, w.sec, "sec2-withdraw-action", idText(a.ID))
	require.NotNil(t, r.Ask)
	require.Equal(t, "reason", r.Ask.Field, "a reason is always asked")
	r = send(t, w.sec, r, "   ", "", false)
	require.Equal(t, "reason", r.Ask.Field, "an empty reason is not accepted")
	require.False(t, r.NeedsConfirm)
	r = send(t, w.sec, r, "given to another team", "", false)
	sum := strings.Join(r.Summary, " ")
	require.Contains(t, sum, "not sent a notice")
	require.Contains(t, sum, "1 other action were waiting")
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "withdrawn")
	require.Contains(t, said(r), "Checked: ")
	var cur secModel.Action
	w.db.First(&cur, a.ID)
	require.Equal(t, secModel.ActionWithdrawn, cur.Status)
	require.Equal(t, "given to another team", cur.Withdrawn)
	var cnt int64
	w.db.Model(&secModel.Action{}).Where("id = ?", a.ID).Count(&cnt)
	require.EqualValues(t, 1, cnt, "the action is still in the record")
	var waiting secModel.Action
	w.db.First(&waiting, b.ID)
	require.Zero(t, waiting.BlockedByID)
}

func TestWithdrawMinutesByASentenceNotTakenForWritingMinutes(t *testing.T) {
	w := newSecAsstWorld(t)
	m := secModel.Minute{RefCode: "KSF/MIN/2026/0001", Title: "Gate talk", Body: "x", Status: secModel.StatusFiled, CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&m).Error)
	r := say(t, w.sec, "withdraw the minutes")
	require.Equal(t, "sec2-withdraw-minute", r.Flow, said(r))
	r = send(t, w.sec, r, "", idText(m.ID), false)
	r = send(t, w.sec, r, "wrong meeting", "", false)
	require.Contains(t, strings.Join(r.Summary, " "), "NOT withdrawn")
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "withdrawn")
	require.Contains(t, said(r), "Checked: KSF/MIN/2026/0001 is recorded as withdrawn")
	var cur secModel.Minute
	w.db.First(&cur, m.ID)
	require.Equal(t, secModel.StatusWithdrawn, cur.Status)
	require.Equal(t, "wrong meeting", cur.Withdrawn)
	// "write the minutes" is still the old flow
	r = say(t, w.sec, "write the minutes")
	require.Equal(t, "sec-minutes", r.Flow)
}

func TestUpdateTheRegisterPassAnswerCloseAndRemind(t *testing.T) {
	w := newSecAsstWorld(t)
	e := scRegEntry(t, w, "KSF/IN/2026/0001", "Lagos Police", "Parade permit")
	// pass it on
	r := scDo(t, w.sec, "sec2-update-register", idText(e.ID), "with", idText(w.mia.ID), "2031-05-01", model.Skip)
	require.Contains(t, strings.Join(r.Summary, " "), "Pass KSF/IN/2026/0001")
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "is now with")
	require.Contains(t, said(r), "Checked: KSF/IN/2026/0001 is with Mia")
	var cur secModel.RegisterEntry
	w.db.First(&cur, e.ID)
	require.Equal(t, w.mia.ID, cur.WithUserID)
	require.Equal(t, "2031-05-01", cur.ReplyDue)
	require.EqualValues(t, 1, scNotifs(w.db, w.mia.ID, "A letter was passed to you"))
	// remind
	r = scGo(t, w.sec, "sec2-update-register", idText(e.ID), "remind")
	require.Contains(t, said(r), "reminded")
	require.EqualValues(t, 1, scNotifs(w.db, w.mia.ID, "Reminder: a letter waits"))
	// answered, then closed
	r = scGo(t, w.sec, "sec2-update-register", idText(e.ID), "answered", "replied by phone")
	require.Contains(t, said(r), "marked as answered")
	require.Contains(t, said(r), "Checked: ")
	r = scGo(t, w.sec, "sec2-update-register", idText(e.ID), "closed", model.Skip)
	w.db.First(&cur, e.ID)
	require.Equal(t, secModel.RegClosed, cur.Status)
	// reminding about a letter that is with nobody is said plainly
	e2 := scRegEntry(t, w, "KSF/IN/2026/0002", "Mayor", "Invitation")
	r = scDo(t, w.sec, "sec2-update-register", idText(e2.ID), "remind")
	require.Contains(t, strings.Join(r.Summary, " "), "not with anyone")
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "I could not do that")
}

func TestWithdrawARegisterEntryKeepsItInTheBook(t *testing.T) {
	w := newSecAsstWorld(t)
	e := scRegEntry(t, w, "KSF/IN/2026/0003", "Lagos Police", "Parade permit")
	r := say(t, w.sec, "withdraw the incoming letter from the register")
	require.Equal(t, "sec2-withdraw-register", r.Flow, said(r))
	r = scGo(t, w.sec, "sec2-withdraw-register", idText(e.ID), "logged twice")
	require.Contains(t, said(r), "withdrawn")
	require.Contains(t, said(r), "Checked: ")
	var cur secModel.RegisterEntry
	w.db.First(&cur, e.ID)
	require.Equal(t, "logged twice", cur.Withdrawn)
	// not offered again
	r2, _ := Message(w.sec, model.Request{Flow: "sec2-withdraw-register"})
	require.Empty(t, r2.Ask.Options)
}

func TestLinkARecordToAMatterAndCloseTheMatter(t *testing.T) {
	w := newSecAsstWorld(t)
	mat := secModel.Matter{Title: "Lekki gate", Status: secModel.MatterOpen, CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&mat).Error)
	a := scAct(t, w, "confirm the radios", w.mia)
	r := scDo(t, w.sec, "sec2-matter-link", "action", idText(a.ID), idText(mat.ID))
	require.Contains(t, strings.Join(r.Summary, " "), "Link the action to the matter “Lekki gate”")
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "linked")
	require.Contains(t, said(r), "Checked: The record is linked to the matter “Lekki gate”")
	var cur secModel.Action
	w.db.First(&cur, a.ID)
	require.Equal(t, mat.ID, cur.MatterID)
	// unlink
	r = scGo(t, w.sec, "sec2-matter-link", "action", idText(a.ID), "0")
	require.Contains(t, said(r), "no longer linked")
	w.db.First(&cur, a.ID)
	require.Zero(t, cur.MatterID)
	// a letter in the register
	e := scRegEntry(t, w, "KSF/IN/2026/0004", "Mayor", "Gate")
	scGo(t, w.sec, "sec2-matter-link", "register", idText(e.ID), idText(mat.ID))
	var re secModel.RegisterEntry
	w.db.First(&re, e.ID)
	require.Equal(t, mat.ID, re.MatterID)

	// close it
	r = scGo(t, w.sec, "sec2-matter-close", idText(mat.ID), "settled")
	require.Contains(t, said(r), "closed")
	require.Contains(t, said(r), "Checked: ")
	var m secModel.Matter
	w.db.First(&m, mat.ID)
	require.Equal(t, secModel.MatterClosed, m.Status)
	require.Equal(t, "settled", m.ClosedNote)
}

func TestLibraryAddAndReviseKeepTheOldVersion(t *testing.T) {
	w := newSecAsstWorld(t)
	r := scGo(t, w.sec, "sec2-library-add", "Dress code", "Procedures", "Wear the vest at all times.")
	require.Contains(t, said(r), "version 1")
	require.Contains(t, said(r), "Checked: ")
	var it secModel.LibraryItem
	require.NoError(t, w.db.Where("title = ?", "Dress code").First(&it).Error)
	// a second one with the same title is flagged
	r = scDo(t, w.sec, "sec2-library-add", "dress code", model.Skip, "Another text")
	require.Contains(t, strings.Join(r.Summary, " "), "already exists")

	r = scDo(t, w.sec, "sec2-library-revise", idText(it.ID), "Wear the vest and the badge at all times.")
	require.Contains(t, strings.Join(r.Summary, " "), "version 2")
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "version 2")
	require.Contains(t, said(r), "Checked: ")
	var old, cur secModel.LibraryItem
	w.db.First(&old, it.ID)
	require.False(t, old.Active, "the old version is kept, not deleted")
	require.NoError(t, w.db.Where("title = ? AND active = ?", "Dress code", true).First(&cur).Error)
	require.Equal(t, 2, cur.Version)
	// a missing text is refused
	r = scDo(t, w.sec, "sec2-library-add", "Empty one", model.Skip)
	r = send(t, w.sec, r, "  ", "", false)
	require.Equal(t, "body", r.Ask.Field, "an empty text is not accepted")
	require.False(t, r.NeedsConfirm)
}

func TestSubmitADraftGoesToTheAdminAndTheAdminsOwnIsSealed(t *testing.T) {
	w := newSecAsstWorld(t)
	d := secModel.Document{Kind: secModel.KindLetter, Subject: "Parade request", Body: "Dear Sir, we request a parade.", Status: secModel.DocDraft, CreatedBy: w.sec.ID, To: "Police"}
	require.NoError(t, w.db.Create(&d).Error)
	r := scDo(t, w.sec, "sec2-submit-document", idText(d.ID))
	require.Contains(t, strings.Join(r.Summary, " "), "Only the Admin can approve it")
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "Sent to the Admin for approval")
	require.Contains(t, said(r), "Checked: The letter is now waiting for the Admin's approval")
	var cur secModel.Document
	w.db.First(&cur, d.ID)
	require.Equal(t, secModel.DocAwaiting, cur.Status)
	require.EqualValues(t, 1, scNotifs(w.db, w.admin.ID, "A letter waits for your approval"))

	// a draft with blanks is warned about and refused
	d2 := secModel.Document{Kind: secModel.KindLetter, Subject: "Blank one", Body: "Dear [name]", Status: secModel.DocDraft, CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&d2).Error)
	r = scDo(t, w.sec, "sec2-submit-document", idText(d2.ID))
	require.Contains(t, strings.Join(r.Summary, " "), "blanks")
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "I could not do that")

	// the Admin's own submit seals at once, and the summary warns of it
	d3 := secModel.Document{Kind: secModel.KindLetter, Subject: "Admin letter", Body: "Dear Sir.", Status: secModel.DocDraft, CreatedBy: w.admin.ID}
	require.NoError(t, w.db.Create(&d3).Error)
	r = scDo(t, w.admin, "sec2-submit-document", idText(d3.ID))
	require.Contains(t, strings.Join(r.Summary, " "), "numbered and sent at once")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "Checked: The letter is sealed as KSF/")
}

func TestWithdrawALetterWithAReason(t *testing.T) {
	w := newSecAsstWorld(t)
	d := secModel.Document{Kind: secModel.KindLetter, Subject: "Parade request", Body: "Dear Sir.", Status: secModel.DocAwaiting, CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&d).Error)
	sealed := secModel.Document{Kind: secModel.KindLetter, Subject: "Already sent", Body: "x", Status: secModel.DocSealed, CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&sealed).Error)
	r := say(t, w.sec, "withdraw the draft letter")
	require.Equal(t, "sec2-withdraw-document", r.Flow, said(r))
	require.Len(t, r.Ask.Options, 1, "a sealed letter is not on the list")
	r = send(t, w.sec, r, "", idText(d.ID), false)
	r = send(t, w.sec, r, "sent to the wrong office", "", false)
	require.Contains(t, strings.Join(r.Summary, " "), "no longer be waiting")
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "Checked: The letter is recorded as withdrawn")
	var cur secModel.Document
	w.db.First(&cur, d.ID)
	require.Equal(t, secModel.DocWithdrawn, cur.Status)
}

func TestRollCallReopenRemoveAndMarkEveryone(t *testing.T) {
	w := newSecAsstWorld(t)
	rc := secModel.RollCall{Kind: secModel.RollOther, Title: "Sunday service", Day: time.Now().Format("2006-01-02"), Status: secModel.RollOpen, TakenBy: w.sec.ID}
	require.NoError(t, w.db.Create(&rc).Error)
	e1 := secModel.RollCallEntry{RollCallID: rc.ID, UserID: w.mia.ID, Status: secModel.AttUnmarked, Source: "secretary"}
	e2 := secModel.RollCallEntry{RollCallID: rc.ID, UserID: w.tom.ID, Status: secModel.AttAbsent, Source: "secretary"}
	phone := secModel.RollCallEntry{RollCallID: rc.ID, UserID: w.gideon.ID, Status: secModel.AttPresent, Source: "checkin"}
	require.NoError(t, w.db.Create(&e1).Error)
	require.NoError(t, w.db.Create(&e2).Error)
	require.NoError(t, w.db.Create(&phone).Error)

	// mark only the unmarked
	r := say(t, w.sec, "mark everyone present")
	require.Equal(t, "sec2-roll-mark-all", r.Flow, said(r))
	r = scDo(t, w.sec, "sec2-roll-mark-all", idText(rc.ID), "present", "unmarked")
	require.Contains(t, strings.Join(r.Summary, " "), "Mark the 1 people not marked yet")
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "Checked: Nobody is left unmarked")
	var got secModel.RollCallEntry
	w.db.First(&got, e1.ID)
	require.Equal(t, secModel.AttPresent, got.Status)
	var got2 secModel.RollCallEntry
	w.db.First(&got2, e2.ID)
	require.Equal(t, secModel.AttAbsent, got2.Status, "a mark already made is kept")
	// everyone: the warning says marks are replaced
	r = scDo(t, w.sec, "sec2-roll-mark-all", idText(rc.ID), "late", "everyone")
	require.Contains(t, strings.Join(r.Summary, " "), "already marked")
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "Checked: Everyone on the list shows as late")

	// a phone check-in cannot be taken off the list
	r = scDo(t, w.sec, "sec2-roll-remove", idText(rc.ID))
	require.NotNil(t, r.Ask)
	for _, o := range r.Ask.Options {
		require.NotEqual(t, idText(phone.ID), o.Value)
	}
	require.Len(t, r.Ask.Options, 2)
	r = send(t, w.sec, r, "", idText(e2.ID), false)
	require.Equal(t, "reason", r.Ask.Field)
	r = send(t, w.sec, r, "he was added by mistake", "", false)
	require.Contains(t, strings.Join(r.Summary, " "), "Tom Ade")
	require.Contains(t, strings.Join(r.Summary, " "), "withdrawn, not deleted")
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "Checked: They are marked as removed")
	require.Contains(t, said(r), "2 people remain")
	var kept secModel.RollCallEntry
	require.NoError(t, w.db.First(&kept, e2.ID).Error, "the row is still there: nothing is deleted")
	require.NotNil(t, kept.RemovedAt)

	// close it, then reopen with a reason
	scGo(t, w.sec, "sec-roll-close", idText(rc.ID))
	w.db.First(&rc, rc.ID)
	require.Equal(t, secModel.RollClosed, rc.Status)
	r = scDo(t, w.sec, "sec2-roll-reopen", idText(rc.ID))
	require.Equal(t, "reason", r.Ask.Field)
	r = send(t, w.sec, r, "Mia was marked by mistake", "", false)
	r = send(t, w.sec, r, "", "", true)
	require.Contains(t, said(r), "open again")
	require.Contains(t, said(r), "Checked: ")
	w.db.First(&rc, rc.ID)
	require.Equal(t, secModel.RollOpen, rc.Status)
	r = say(t, w.sec, "reopen the roll call")
	require.Equal(t, "sec2-roll-reopen", r.Flow)
}

func TestTheAdminSeesTheSecretariatAtAGlance(t *testing.T) {
	w := newSecAsstWorld(t)
	scAct(t, w, "old job", w.mia)
	require.NoError(t, w.db.Model(&secModel.Action{}).Where("text = ?", "old job").Update("due_date", "2020-01-01").Error)
	d := secModel.Document{Kind: secModel.KindLetter, Subject: "Parade request", Body: "Dear Sir.", Status: secModel.DocAwaiting, CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&d).Error)
	scRegEntry(t, w, "KSF/IN/2026/0005", "Mayor", "Invitation")
	scMeetingWith(t, w, "Today meeting", time.Now().Add(time.Minute), w.mia)
	r := say(t, w.admin, "how is the secretariat")
	require.Equal(t, "sec2-admin-desk", r.Flow, said(r))
	out := said(r)
	require.Contains(t, out, "Letters waiting for your approval: 1")
	require.Contains(t, out, "Actions overdue: 1")
	require.Contains(t, out, "Meetings today:")
	require.Contains(t, out, "unanswered: 1")
	found := false
	for _, o := range r.Menu {
		if o.Flow == "sec-approve" {
			found = true
		}
	}
	require.True(t, found, "a button to approve the letters")
	// the Secretary does not get the Admin's desk by a sentence either
	r = say(t, w.sec, "how is the secretariat")
	require.NotEqual(t, "sec2-admin-desk", r.Flow)
}

func TestSliceCSentencesFindTheirFlows(t *testing.T) {
	w := newSecAsstWorld(t)
	for sentence, want := range map[string]string{
		"mark the meeting as held":              "sec2-mark-held",
		"withdraw an action":                    "sec2-withdraw-action",
		"update the register":                   "sec2-update-register",
		"link this meeting to a matter":         "sec2-matter-link",
		"close the matter":                      "sec2-matter-close",
		"add this to the library":               "sec2-library-add",
		"revise the library document":           "sec2-library-revise",
		"submit the draft for approval":         "sec2-submit-document",
		"remove someone from the roll call":     "sec2-roll-remove",
		"withdraw the letter":                   "sec2-withdraw-document",
		"move the action to Mia":                "sec2-reassign-action",
		"I want to cancel a meeting":            "sec2-cancel-meeting",
		"withdraw the minutes of the last time": "sec2-withdraw-minute",
	} {
		r := say(t, w.sec, sentence)
		require.Equal(t, want, r.Flow, "%q -> %s", sentence, said(r))
	}
	// the older sentences still go where they went
	for sentence, want := range map[string]string{
		"write the minutes":        "sec-minutes",
		"plan a meeting":           "sec-plan-meeting",
		"take attendance":          "sec-roll-start",
		"mark Mia present":         "sec-roll-mark",
		"close the roll call":      "sec-roll-close",
		"open a matter":            "sec-matter-start",
		"what actions are open":    "sec-open-actions",
		"give an action to Mia":    "sec-add-action",
		"log a letter we received": "sec-log-letter",
	} {
		r := say(t, w.sec, sentence)
		require.Equal(t, want, r.Flow, "%q -> %s", sentence, said(r))
	}
	r0 := say(t, w.admin, "approve the letter")
	require.Equal(t, "sec-approve", r0.Flow, said(r0))
	// a plain user typing one of them is not given the Secretary's flow
	r := say(t, w.mia, "cancel the meeting")
	require.NotContains(t, r.Flow, "sec2-")
	r = say(t, w.gideon, "withdraw the minutes")
	require.NotContains(t, r.Flow, "sec2-")
}

// ---------------------------------------------------------------- Inventory

func scStoreItem(t *testing.T, w invW, code, name, kind string, qty int) invModel.Item {
	it := invModel.Item{Code: code, Name: name, Kind: kind, Condition: invModel.CondGood, Active: true}
	require.NoError(t, w.db.Create(&it).Error)
	if qty != 0 {
		require.NoError(t, w.db.Create(&invModel.Move{ItemID: it.ID, Kind: invModel.MoveReceive, Quantity: qty, StoreDelta: qty, ActorID: w.g.ID, CreatedAt: time.Now().Add(-time.Hour)}).Error)
	}
	return it
}

func TestEditAnItemsDetailsAndNothingElse(t *testing.T) {
	w := newInvAsstWorld(t)
	vest := scStoreItem(t, w, "Vest", "Vest", invModel.KindCounted, 50)
	// min level
	r := scDo(t, w.g, "inv2-edit-item", "vest", "min_level", "20")
	require.Contains(t, strings.Join(r.Summary, " "), "warning level of Vest from “0” to “20”")
	r = send(t, w.g, r, "", "", true)
	require.Contains(t, said(r), "updated")
	require.Contains(t, said(r), "Checked: The warning level of Vest is now “20”")
	var cur invModel.Item
	w.db.First(&cur, vest.ID)
	require.Equal(t, 20, cur.MinLevel)
	require.Equal(t, 50, stock(t, w, "Vest"), "the stock is untouched")
	// a number is checked
	r = scDo(t, w.g, "inv2-edit-item", "Vest", "min_level")
	r = send(t, w.g, r, "lots", "", false)
	require.Contains(t, said(r), "whole number")
	// a new storage place is said to be new
	r = scDo(t, w.g, "inv2-edit-item", "Vest", "location", "Shelf B")
	require.Contains(t, strings.Join(r.Summary, " "), "new storage place")
	r = send(t, w.g, r, "", "", true)
	require.Contains(t, said(r), "Checked: ")
	// a counted item cannot be given a serial number or a condition: those are not offered
	r = scDo(t, w.g, "inv2-edit-item", "Vest")
	for _, o := range r.Ask.Options {
		require.NotContains(t, []string{"serial", "condition", "serviced"}, o.Value)
	}
	// a tracked item: condition, then serviced
	scStoreItem(t, w, "Radio 1", "Radio", invModel.KindTracked, 1)
	r = scDo(t, w.g, "inv2-edit-item", "Radio 1", "condition", "needs_service")
	r = send(t, w.g, r, "", "", true)
	require.Contains(t, said(r), "Checked: The condition of Radio 1 is now “needs service”")
	r = scGo(t, w.g, "inv2-edit-item", "Radio 1", "serviced")
	require.Contains(t, said(r), "serviced and in good condition")
	// by a sentence, with the item named
	r = say(t, w.g, "change the minimum level of vests")
	require.Equal(t, "inv2-edit-item", r.Flow, said(r))
	require.Equal(t, "Vest", r.Fields["item"])
	// an item that is not in the store is refused
	r = scDo(t, w.g, "inv2-edit-item", "unicorn")
	require.Contains(t, said(r), "I do not have an item called")
	// a plain user cannot
	_, err := Message(w.mia, model.Request{Flow: "inv2-edit-item", Fields: map[string]string{"item": "Vest", "what": "min_level", "value": "1"}, Confirm: true})
	require.Error(t, err)
}

func TestCountOneItemWithAReasonAndReadItBack(t *testing.T) {
	w := newInvAsstWorld(t)
	scStoreItem(t, w, "Vest", "Vest", invModel.KindCounted, 50)
	r := scDo(t, w.g, "inv2-count-item", "Vest", "47")
	require.Equal(t, "reason", r.Ask.Field)
	r = send(t, w.g, r, "some were damaged", "", false)
	sum := strings.Join(r.Summary, " ")
	require.Contains(t, sum, "the books say 50, you counted 47, so I record -3")
	r = send(t, w.g, r, "", "", true)
	require.Contains(t, said(r), "47 Vest")
	require.Contains(t, said(r), "Checked: The books now show 47 Vest")
	require.Equal(t, 47, stock(t, w, "Vest"))
	var mv invModel.Move
	require.NoError(t, w.db.Where("kind = ?", invModel.MoveAdjust).First(&mv).Error)
	require.Equal(t, "some were damaged", mv.Note)
	// the same count again: nothing to change
	r = scDo(t, w.g, "inv2-count-item", "Vest", "47", "recount")
	require.Contains(t, strings.Join(r.Summary, " "), "Nothing would change")
	// a big difference is warned about
	r = scDo(t, w.g, "inv2-count-item", "Vest", "5", "lost a box")
	require.Contains(t, strings.Join(r.Summary, " "), "count once more")
	// a bad number is refused
	r = scDo(t, w.g, "inv2-count-item", "Vest")
	r = send(t, w.g, r, "many", "", false)
	require.Contains(t, said(r), "Please give the number counted")
	// by a sentence
	r = say(t, w.g, "I counted 12 vests")
	require.Equal(t, "inv2-count-item", r.Flow, said(r))
	require.Equal(t, "12", r.Fields["counted"])
	// the Admin can too; a plain user cannot
	r = scGo(t, w.admin, "inv2-count-item", "Vest", "46", "admin check")
	require.Contains(t, said(r), "46 Vest")
	_, err := Message(w.mia, model.Request{Flow: "inv2-count-item"})
	require.Error(t, err)
}

func TestTheAdminCanUndoAnyoneMoveButOnlyRecentOnes(t *testing.T) {
	w := newInvAsstWorld(t)
	it := scStoreItem(t, w, "Vest", "Vest", invModel.KindCounted, 50)
	issue := invModel.Move{ItemID: it.ID, Kind: invModel.MoveIssue, Quantity: 5, StoreDelta: -5, HolderDelta: 5, HolderType: invModel.HolderUser, HolderID: w.mia.ID, ActorID: w.g.ID, CreatedAt: time.Now().Add(-2 * time.Minute)}
	require.NoError(t, w.db.Create(&issue).Error)
	old := invModel.Move{ItemID: it.ID, Kind: invModel.MoveIssue, Quantity: 1, StoreDelta: -1, HolderDelta: 1, HolderType: invModel.HolderUser, HolderID: w.mia.ID, ActorID: w.g.ID, CreatedAt: time.Now().Add(-30 * time.Minute)}
	require.NoError(t, w.db.Create(&old).Error)
	require.Equal(t, 44, stock(t, w, "Vest"))

	r := say(t, w.admin, "undo someone elses move")
	require.Equal(t, "inv2-undo-any", r.Flow, said(r))
	require.Len(t, r.Ask.Options, 1, "the old move is out of the 10 minutes and the receive is old too")
	require.Contains(t, r.Ask.Options[0].Label, "Issued 5 Vest")
	r = send(t, w.admin, r, "", idText(issue.ID), false)
	require.Contains(t, strings.Join(r.Summary, " "), "opposite effect")
	r = send(t, w.admin, r, "", "", true)
	require.Contains(t, said(r), "undone")
	require.Contains(t, said(r), "Checked: The move is marked as undone")
	require.Equal(t, 49, stock(t, w, "Vest"))
	// a move outside the window is not a choice, even if the id is forged
	r = send(t, w.admin, model.Response{Flow: "inv2-undo-any", Fields: map[string]string{"move": idText(old.ID)}}, "", "", true)
	require.True(t, r.NeedsConfirm || strings.Contains(said(r), "choice"), said(r))
	require.Equal(t, 49, stock(t, w, "Vest"))
	// the Guardian does not get this flow
	_, err := Message(w.g, model.Request{Flow: "inv2-undo-any"})
	require.Error(t, err)
}

func TestEquipmentRequestsLookUpWithAButtonToDecide(t *testing.T) {
	w := newInvAsstWorld(t)
	scStoreItem(t, w, "Vest", "Vest", invModel.KindCounted, 3)
	req := invModel.Request{OperationID: w.op.ID, RequesterID: w.gideon.ID, Status: invModel.ReqRequested, Note: "for the gate"}
	require.NoError(t, w.db.Create(&req).Error)
	require.NoError(t, w.db.Create(&invModel.RequestLine{RequestID: req.ID, Name: "Vest", Quantity: 10}).Error)
	r := say(t, w.g, "show the equipment requests")
	require.Equal(t, "inv2-requests", r.Flow, said(r))
	out := said(r)
	require.Contains(t, out, "Gid Eon")
	require.Contains(t, out, "10 Vest (only 3 in the store)")
	require.Contains(t, out, "Ops Rising")
	require.Contains(t, out, "for the gate")
	var btn *model.Option
	for i, o := range r.Menu {
		if o.Flow == "inv-decide" && btn == nil {
			btn = &r.Menu[i]
		}
	}
	require.NotNil(t, btn, "a button to decide it")
	require.Equal(t, idText(req.ID), btn.Fields["request"])
	next, err := Message(w.g, model.Request{Flow: btn.Flow, Fields: btn.Fields})
	require.NoError(t, err)
	require.Equal(t, "decision", next.Ask.Field, "the request is already chosen")
	// nothing waiting
	w.db.Model(&invModel.Request{}).Where("id = ?", req.ID).Update("status", invModel.ReqRefused)
	r = say(t, w.admin, "list the requests")
	require.Equal(t, "inv2-requests", r.Flow)
	require.Contains(t, said(r), "No equipment request is waiting")
}

func TestKitsLookUpShowsWhatIsInEach(t *testing.T) {
	w := newInvAsstWorld(t)
	r := say(t, w.g, "what kits do we have")
	require.Equal(t, "inv2-kits", r.Flow, said(r))
	require.Contains(t, said(r), "no kit yet")
	scStoreItem(t, w, "Vest", "Vest", invModel.KindCounted, 10)
	scStoreItem(t, w, "Torch", "Torch", invModel.KindCounted, 10)
	kit := invModel.Kit{Name: "Access Control kit", Role: "access_control"}
	require.NoError(t, w.db.Create(&kit).Error)
	require.NoError(t, w.db.Create(&invModel.KitLine{KitID: kit.ID, Name: "Vest", Quantity: 1}).Error)
	require.NoError(t, w.db.Create(&invModel.KitLine{KitID: kit.ID, Name: "Torch", Quantity: 2}).Error)
	r = say(t, w.g, "show the kits")
	require.Equal(t, "inv2-kits", r.Flow, said(r))
	require.Contains(t, said(r), "Access Control kit")
	require.Contains(t, said(r), "1 Vest, 2 Torch")
	var btn *model.Option
	for i, o := range r.Menu {
		if o.Flow == "inv-kit-issue" && btn == nil {
			btn = &r.Menu[i]
		}
	}
	require.NotNil(t, btn)
	require.Equal(t, "Access Control kit", btn.Fields["kit"])
	// the older sentence still issues a kit
	r = say(t, w.g, "issue the kit")
	require.Equal(t, "inv-kit-issue", r.Flow, said(r))
}
