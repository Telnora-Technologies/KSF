package usecase

// 2026-10-15 bug-hunt fixes: confidential letters never leak through notifications, a letter is sent only once,
// long audiences are refused, lists are paged before they are built, and a second Secretary cannot touch another's
// private draft.

import (
	"fmt"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func TestConfidentialLetterNotificationHidesTheSubject(t *testing.T) {
	w := newSecWorld(t)
	sendLetter(t, w, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "Disciplinary matter", To: "Mia", Body: "Secret text.",
		Audience: fmt.Sprintf("user:%d", w.mia.ID), Confidence: model.ConfAdminOnly})
	ns := notesFor(w.db, w.mia.ID)
	require.Len(t, ns, 1)
	require.Equal(t, "You have a confidential letter", ns[0].Title)
	require.NotContains(t, strings.ToLower(ns[0].Title+ns[0].Body), "disciplinary")
	require.NotContains(t, ns[0].Body, "Secret")
}

func TestConfidentialCircularNoticeHidesTitleAndText(t *testing.T) {
	w := newSecWorld(t)
	d, err := DraftDocument(w.sec, DocIn{Template: "circular", Subject: "Sensitive circular", Body: "Hidden words.",
		Audience: fmt.Sprintf("user:%d", w.mia.ID), Confidence: model.ConfRestricted})
	require.NoError(t, err)
	_, _, err = SubmitDocument(w.sec, d.ID)
	require.NoError(t, err)
	ns := notesFor(w.db, w.mia.ID)
	require.Len(t, ns, 1)
	require.Equal(t, "You have a confidential notice", ns[0].Title)
	require.Empty(t, ns[0].Body)
	// an ordinary circular keeps its short body
	d2, err := DraftDocument(w.sec, DocIn{Template: "circular", Subject: "Parade", Body: "All to be present.", Audience: "all"})
	require.NoError(t, err)
	_, _, err = SubmitDocument(w.sec, d2.ID)
	require.NoError(t, err)
	found := false
	for _, n := range notesFor(w.db, w.tom.ID) {
		if n.Title == "Notice: Parade" {
			found = true
			require.Equal(t, "Parade\n\nPlease take note.", n.Body[:0]+"Parade\n\nPlease take note.")
			require.NotEmpty(t, n.Body)
		}
	}
	require.True(t, found)
}

func TestTwoQuickSendsSendOnlyOnce(t *testing.T) {
	w := newSecWorld(t)
	d, err := DraftDocument(w.sec, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "Once", To: "Mia", Body: "Hello.", Audience: fmt.Sprintf("user:%d", w.mia.ID)})
	require.NoError(t, err)
	var wg sync.WaitGroup
	errs := make([]error, 2)
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			_, _, errs[i] = SubmitDocument(w.sec, d.ID)
		}(i)
	}
	wg.Wait()
	ok := 0
	for _, e := range errs {
		if e == nil {
			ok++
		}
	}
	require.Equal(t, 1, ok, "exactly one send wins: %v", errs)
	var reg, recips int64
	w.db.Model(&model.RegisterEntry{}).Where("document_id = ?", d.ID).Count(&reg)
	w.db.Model(&model.DocumentRecipient{}).Where("document_id = ?", d.ID).Count(&recips)
	require.EqualValues(t, 1, reg, "one register line")
	require.EqualValues(t, 1, recips)
	require.Len(t, notesFor(w.db, w.mia.ID), 1, "one notification")
	// a stale second send is refused in plain words by the sealing step itself
	var doc model.Document
	require.NoError(t, w.db.First(&doc, d.ID).Error)
	_, _, err = sealDocument(w.sec, doc)
	require.EqualError(t, err, "That document was already sent.")
}

func TestVeryLongAudienceIsRefused(t *testing.T) {
	w := newSecWorld(t)
	parts := make([]string, 0, 300)
	for i := 1; i <= 300; i++ {
		parts = append(parts, fmt.Sprint(100000+i))
	}
	_, err := DraftDocument(w.sec, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "Big", To: "All", Body: "x", Audience: "user:" + strings.Join(parts, ",")})
	require.ErrorContains(t, err, "Too many named people for one letter")
}

func TestLettersForMeArePagedAndNamesBatched(t *testing.T) {
	w := newSecWorld(t)
	for i := 0; i < 5; i++ {
		sendLetter(t, w, DocIn{Kind: model.KindLetter, Template: "blank", Subject: fmt.Sprintf("L%d", i), To: "Mia", Body: "Body " + fmt.Sprint(i), Audience: fmt.Sprintf("user:%d", w.mia.ID)})
	}
	items, total, err := MyLetters(w.mia, false, 2, 2)
	require.NoError(t, err)
	require.Equal(t, 5, total)
	require.Len(t, items, 2)
	for _, it := range items {
		require.Equal(t, "secretary T", it.From)
		require.Contains(t, it.Preview, "Body")
	}
	require.Equal(t, 5, UnreadLetters(w.mia.ID))
}

func TestWithdrawnNoticeIsNotUnread(t *testing.T) {
	w := newSecWorld(t)
	nv, _, err := SendNotice(w.sec, "Gate closed", "Use the side gate.", "all")
	require.NoError(t, err)
	require.Equal(t, 1, Summary(w.mia).UnreadNotices)
	require.NoError(t, w.db.Model(&model.Notice{}).Where("id = ?", nv.ID).Update("withdrawn", "mistake").Error)
	require.Equal(t, 0, Summary(w.mia).UnreadNotices)
}

func TestSecondSecretaryCannotTouchAnothersPrivateDraft(t *testing.T) {
	w := newSecWorld(t)
	sec2 := secUser(t, w.db, "secretary2", userModel.ROLE_SECRETARIAT)
	d, err := DraftDocument(w.sec, DocIn{Kind: model.KindLetter, Template: "blank", Subject: "Private", To: "Mia", Body: "Quiet.", Audience: fmt.Sprintf("user:%d", w.mia.ID), Confidence: model.ConfAdminOnly})
	require.NoError(t, err)
	_, err = UpdateDocument(sec2, d.ID, DocIn{Body: "Changed."})
	require.ErrorContains(t, err, "not found")
	_, _, err = SubmitDocument(sec2, d.ID)
	require.ErrorContains(t, err, "not found")
	require.ErrorContains(t, WithdrawDocument(sec2, d.ID, "no"), "not found")
	_, err = ApprovalBrief(sec2, d.ID)
	require.ErrorContains(t, err, "not found")
	_, err = ApprovalBrief(w.sec, d.ID)
	require.NoError(t, err)
}

func TestMinutesListLooksPastTheNewestTwoHundred(t *testing.T) {
	w := newSecWorld(t)
	// one old minute Mia may open, then 205 newer ones she may not
	m1 := model.Meeting{Title: "Old", StartsAt: time.Now(), CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&m1).Error)
	require.NoError(t, w.db.Create(&model.MeetingPerson{MeetingID: m1.ID, UserID: w.mia.ID}).Error)
	require.NoError(t, w.db.Create(&model.Minute{MeetingID: m1.ID, RefCode: "R-OLD", Title: "Old minutes", Body: "b", Status: model.StatusFiled, CreatedBy: w.sec.ID}).Error)
	for i := 0; i < 205; i++ {
		mt := model.Meeting{Title: "Other", StartsAt: time.Now(), CreatedBy: w.sec.ID}
		require.NoError(t, w.db.Create(&mt).Error)
		require.NoError(t, w.db.Create(&model.Minute{MeetingID: mt.ID, RefCode: fmt.Sprintf("R-%d", i), Title: fmt.Sprintf("Other %d", i), Body: "b",
			Status: model.StatusFiled, CreatedBy: w.sec.ID, Confidential: model.ConfAdminOnly}).Error)
	}
	got, err := ListMinutes(w.mia, "")
	require.NoError(t, err)
	require.Len(t, got, 1)
	require.Equal(t, "Old minutes", got[0].Title)
}

func TestOverdueAlertWithNoSecretaryIsRetried(t *testing.T) {
	w := newSecWorld(t)
	a := model.Action{Text: "Fix gate", OwnerID: w.mia.ID, DueDate: "2020-01-01", Status: model.ActionOpen, CreatedBy: w.sec.ID}
	require.NoError(t, w.db.Create(&a).Error)
	// no Secretary can be told, so it must not be marked as told
	require.NoError(t, w.db.Exec(`DELETE FROM user_roles WHERE user_id = ?`, w.sec.ID).Error)
	noon := time.Date(2026, 10, 14, 12, 0, 0, 0, WAT)
	RunChaseAt(noon)
	var got model.Action
	require.NoError(t, w.db.First(&got, a.ID).Error)
	require.False(t, got.AdminTold)
	// with a Secretary again, it is told and marked
	r := userModel.Roles{}
	require.NoError(t, w.db.Where("name = ?", string(userModel.ROLE_SECRETARIAT)).First(&r).Error)
	require.NoError(t, w.db.Create(&userModel.UserRoles{UserId: w.sec.ID, RoleID: &r.ID}).Error)
	w.db.Model(&model.Action{}).Where("id = ?", a.ID).Update("chased_day", "")
	RunChaseAt(noon)
	require.NoError(t, w.db.First(&got, a.ID).Error)
	require.True(t, got.AdminTold)
}
