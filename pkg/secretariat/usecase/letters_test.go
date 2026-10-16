package usecase

import (
	"fmt"
	"strings"
	"testing"

	"github.com/ksf-service/pkg/secretariat/model"
	"github.com/stretchr/testify/require"
)

func sendLetter(t *testing.T, w secWorld, in DocIn) DocView {
	t.Helper()
	d, err := DraftDocument(w.sec, in)
	require.NoError(t, err)
	s, _, err := SubmitDocument(w.sec, d.ID)
	require.NoError(t, err)
	return s
}

func TestLetterToNamedPeopleReachesOnlyThemAndNotTheSender(t *testing.T) {
	w := newSecWorld(t)
	aud := fmt.Sprintf("user:%d,%d,%d", w.mia.ID, w.admin.ID, w.sec.ID)
	before := len(notesFor(w.db, w.tom.ID))
	s := sendLetter(t, w, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "Your posting", To: "Mia T", Body: "You are posted to Lekki.", Audience: aud})
	require.Equal(t, 2, s.RecipientCount, "the sender is left out")

	items, total, err := MyLetters(w.mia, false, 1, 30)
	require.NoError(t, err)
	require.Equal(t, 1, total)
	require.Equal(t, "Your posting", items[0].Subject)
	require.Equal(t, "secretary T", items[0].From)
	require.False(t, items[0].Read)
	require.Contains(t, items[0].RefCode, "/OUT/")
	_, atot, _ := MyLetters(w.admin, false, 1, 30)
	require.Equal(t, 1, atot, "the Admin receives it like anyone")
	_, ttot, _ := MyLetters(w.tom, false, 1, 30)
	require.Zero(t, ttot, "someone who was not named sees nothing")
	_, stot, _ := MyLetters(w.sec, false, 1, 30)
	require.Zero(t, stot, "the sender is not a recipient")
	require.Equal(t, before, len(notesFor(w.db, w.tom.ID)), "nobody else is told")

	// the notification only says a letter arrived
	ns := notesFor(w.db, w.mia.ID)
	require.Len(t, ns, 1)
	require.Equal(t, "You have a letter: Your posting", ns[0].Title)
	require.Equal(t, "sec_document", ns[0].ReferenceType)
	require.NotContains(t, ns[0].Body, "Lekki")
	require.NotContains(t, strings.ToLower(ns[0].Body), "posted")
}

func TestReadMarksAndUnreadCountInSummary(t *testing.T) {
	w := newSecWorld(t)
	a := sendLetter(t, w, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "One", To: "Mia", Body: "First.", Audience: fmt.Sprintf("user:%d", w.mia.ID)})
	sendLetter(t, w, DocIn{Kind: model.KindMemo, Template: "blank", Subject: "Two", To: "Mia", Body: "Second.", Audience: fmt.Sprintf("user:%d", w.mia.ID)})
	require.Equal(t, 2, Summary(w.mia).LettersUnread)
	items, _, _ := MyLetters(w.mia, true, 1, 30)
	require.Len(t, items, 2)

	d, err := GetMyLetter(w.mia, a.ID)
	require.NoError(t, err)
	require.Equal(t, "First.", d.Body)
	require.True(t, d.Read)
	require.Equal(t, 1, Summary(w.mia).LettersUnread, "opening marks it read")
	unread, _, _ := MyLetters(w.mia, true, 1, 30)
	require.Len(t, unread, 1)
	require.Equal(t, "Two", unread[0].Subject)
	require.NoError(t, MarkLetterRead(w.mia, unread[0].ID))
	require.Zero(t, Summary(w.mia).LettersUnread)
	// someone it was not sent to cannot mark it
	require.ErrorIs(t, MarkLetterRead(w.tom, a.ID), ErrLetterNotFound)
}

func TestNotAddressedToMeIsNotFound(t *testing.T) {
	w := newSecWorld(t)
	a := sendLetter(t, w, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "Private", To: "Mia", Body: "Hello.", Audience: fmt.Sprintf("user:%d", w.mia.ID)})
	_, err := GetMyLetter(w.tom, a.ID)
	require.ErrorIs(t, err, ErrLetterNotFound)
	_, err = GetMyLetter(w.admin, a.ID)
	require.ErrorIs(t, err, ErrLetterNotFound)
	_, err = GetMyLetter(w.mia, 9999)
	require.ErrorIs(t, err, ErrLetterNotFound)
}

func TestDraftsAndLegacyLettersAreInvisible(t *testing.T) {
	w := newSecWorld(t)
	d, err := DraftDocument(w.sec, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "Not yet", To: "Mia", Body: "Soon.", Audience: fmt.Sprintf("user:%d", w.mia.ID)})
	require.NoError(t, err)
	_, total, _ := MyLetters(w.mia, false, 1, 30)
	require.Zero(t, total, "a draft is not delivered")
	_, err = GetMyLetter(w.mia, d.ID)
	require.Error(t, err)
	// a legacy sealed letter without recipients never appears
	sendLetter(t, w, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "Old", To: "Police", Body: "Dear Sir."})
	_, total, _ = MyLetters(w.mia, false, 1, 30)
	require.Zero(t, total)
	require.Zero(t, Summary(w.mia).LettersUnread)
}

func TestConfidentialLetterNeedsNamedPeopleAndSkipsTheAdmin(t *testing.T) {
	w := newSecWorld(t)
	_, err := DraftDocument(w.sec, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "Secret", To: "x", Body: "b", Audience: "all", Confidence: "restricted"})
	require.ErrorContains(t, err, "named people")
	s := sendLetter(t, w, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "Secret", To: "Mia", Body: "For Mia only.", Audience: fmt.Sprintf("user:%d", w.mia.ID), Confidence: "restricted"})
	_, atot, _ := MyLetters(w.admin, false, 1, 30)
	require.Zero(t, atot, "the Admin is not named")
	_, err = GetMyLetter(w.admin, s.ID)
	require.ErrorIs(t, err, ErrLetterNotFound)
	_, mtot, _ := MyLetters(w.mia, false, 1, 30)
	require.Equal(t, 1, mtot)
}

func TestAudienceRoleEveryoneAndBadChoices(t *testing.T) {
	w := newSecWorld(t)
	sendLetter(t, w, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "To Gideons", To: "Gideons", Body: "Note.", Audience: "role:gideon"})
	_, gt, _ := MyLetters(w.gideon, false, 1, 30)
	require.Equal(t, 1, gt)
	_, mt, _ := MyLetters(w.mia, false, 1, 30)
	require.Zero(t, mt)
	sendLetter(t, w, DocIn{Kind: model.KindMemo, Template: "blank", Subject: "To all", To: "All", Body: "Note.", Audience: "all"})
	_, mt, _ = MyLetters(w.mia, false, 1, 30)
	require.Equal(t, 1, mt)
	_, st, _ := MyLetters(w.sec, false, 1, 30)
	require.Zero(t, st)

	_, err := DraftDocument(w.sec, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "Bad", Body: "b", Audience: "user:99999"})
	require.Error(t, err)
	_, err = DraftDocument(w.sec, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "Bad", Body: "b", Audience: "user:abc"})
	require.Error(t, err)
	_, err = DraftDocument(w.sec, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "Bad", Body: "b", Audience: "role:nobody"})
	require.Error(t, err)

	// the Secretary can take people off a draft again
	d, _ := DraftDocument(w.sec, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "Edit", Body: "b", Audience: "all"})
	u, err := UpdateDocument(w.sec, d.ID, DocIn{Audience: "none"})
	require.NoError(t, err)
	require.Empty(t, u.Audience)

	p, err := AudiencePreview(w.sec, fmt.Sprintf("user:%d,%d,%d", w.mia.ID, w.tom.ID, w.sec.ID))
	require.NoError(t, err)
	require.Equal(t, 2, p.Count)
	_, err = AudiencePreview(w.admin, "all")
	require.ErrorContains(t, err, "Only the Secretary")
}

func TestCircularAppearsInTheCombinedList(t *testing.T) {
	w := newSecWorld(t)
	c := sendLetter(t, w, DocIn{Template: "circular", Subject: "Parade", Body: "All hands on parade.", Audience: "all"})
	items, total, _ := MyLetters(w.mia, false, 1, 30)
	require.Equal(t, 1, total)
	require.Equal(t, model.KindCircular, items[0].Kind)
	require.Equal(t, 1, Summary(w.mia).LettersUnread)
	d, err := GetMyLetter(w.mia, c.ID)
	require.NoError(t, err)
	require.Contains(t, d.Body, "parade")
	ns, _ := MyNotices(w.mia)
	require.Empty(t, ns, "a circular is listed under letters only, never twice")
	var nr model.NoticeRecipient
	require.NoError(t, w.db.Where("notice_id = ? AND user_id = ?", c.NoticeID, w.mia.ID).First(&nr).Error)
	require.NotNil(t, nr.ReadAt, "opening the circular also marks its notice read")
	require.Zero(t, Summary(w.mia).LettersUnread)
	// a circular to named people works too
	sendLetter(t, w, DocIn{Template: "circular", Subject: "Few", Body: "Few only.", Audience: fmt.Sprintf("user:%d", w.tom.ID)})
	_, tt, _ := MyLetters(w.tom, false, 1, 30)
	require.Equal(t, 2, tt)
	_, mt, _ := MyLetters(w.mia, false, 1, 30)
	require.Equal(t, 1, mt)
}

func TestPreviewIsShortAndPaging(t *testing.T) {
	w := newSecWorld(t)
	sendLetter(t, w, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "Long", To: "Mia", Body: strings.Repeat("word ", 100), Audience: fmt.Sprintf("user:%d", w.mia.ID)})
	sendLetter(t, w, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "Newer", To: "Mia", Body: "x", Audience: fmt.Sprintf("user:%d", w.mia.ID)})
	items, total, _ := MyLetters(w.mia, false, 1, 1)
	require.Equal(t, 2, total)
	require.Len(t, items, 1)
	require.Equal(t, "Newer", items[0].Subject, "newest first")
	items, _, _ = MyLetters(w.mia, false, 2, 1)
	require.LessOrEqual(t, len([]rune(items[0].Preview)), 140)
}

func TestCircularNotificationOpensTheLetterAndPlainNoticeStaysANotice(t *testing.T) {
	w := newSecWorld(t)
	c := sendLetter(t, w, DocIn{Template: "circular", Subject: "Parade", Body: "All hands on parade.", Audience: fmt.Sprintf("user:%d", w.mia.ID)})
	ns := notesFor(w.db, w.mia.ID)
	require.Len(t, ns, 1)
	require.Equal(t, "sec_document", ns[0].ReferenceType, "a circular tap opens the letter")
	require.NotNil(t, ns[0].ReferenceId)
	require.Equal(t, c.ID, *ns[0].ReferenceId, "the id is the document id, not the notice id")
	require.Equal(t, "Notice: Parade", ns[0].Title)
	require.Contains(t, ns[0].Body, "parade")

	// opening the letter by that id marks it read, and the card counts it once
	require.Equal(t, 1, Summary(w.mia).LettersUnread)
	require.Zero(t, Summary(w.mia).UnreadNotices, "a circular is never counted as a plain notice")
	_, err := GetMyLetter(w.mia, *ns[0].ReferenceId)
	require.NoError(t, err)
	require.Zero(t, Summary(w.mia).LettersUnread)

	// a plain notice keeps its own type and the notice id
	before := len(notesFor(w.db, w.tom.ID))
	nv, _, err := SendNotice(w.sec, "Water cut", "No water Monday.", fmt.Sprintf("user:%d", w.tom.ID))
	require.NoError(t, err)
	tn := notesFor(w.db, w.tom.ID)
	require.Len(t, tn, before+1)
	last := tn[len(tn)-1]
	require.Equal(t, "sec_notice", last.ReferenceType)
	require.NotNil(t, last.ReferenceId)
	require.Equal(t, nv.ID, *last.ReferenceId)
}

func TestConfidentialCircularNotificationIsGenericButOpensTheLetter(t *testing.T) {
	w := newSecWorld(t)
	c := sendLetter(t, w, DocIn{Template: "circular", Subject: "Private matter", Body: "Secret text.", Audience: fmt.Sprintf("user:%d", w.mia.ID), Confidence: "restricted"})
	ns := notesFor(w.db, w.mia.ID)
	require.Len(t, ns, 1)
	require.Equal(t, "You have a confidential notice", ns[0].Title)
	require.Empty(t, ns[0].Body)
	require.Equal(t, "sec_document", ns[0].ReferenceType)
	require.NotNil(t, ns[0].ReferenceId)
	require.Equal(t, c.ID, *ns[0].ReferenceId)
	require.NotContains(t, ns[0].Title, "Private")
}
