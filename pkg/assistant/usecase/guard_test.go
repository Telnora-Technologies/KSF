package usecase

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/assistant/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func newOpFields() map[string]string {
	return map[string]string{
		"name": "Ops Guard", "venue": "Main Hall", "date": time.Now().AddDate(0, 0, 3).Format("2006-01-02"),
		"end_date": model.Skip, "start_time": "08:00", "end_time": "17:00",
	}
}

func countOps(t *testing.T, name string) int64 {
	t.Helper()
	var n int64
	require.NoError(t, database.GetDB().Model(&opModel.Operations{}).Where("name = ?", name).Count(&n).Error)
	return n
}

func TestAYesThatSkippedTheSummaryOnlyBringsTheSummary(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	r := send(t, admin, model.Response{Flow: "create-operation", Fields: newOpFields()}, "", "", true)
	require.False(t, r.Done)
	require.True(t, r.NeedsConfirm, "the summary is shown instead")
	require.Zero(t, countOps(t, "Ops Guard"), "nothing was created")
	// Now that the summary was shown, the Yes counts.
	r = send(t, admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.EqualValues(t, 1, countOps(t, "Ops Guard"))
}

func TestChangingAnAnswerAfterTheSummaryNeedsANewSummary(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	r := send(t, admin, model.Response{Flow: "create-operation", Fields: newOpFields()}, "", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	// the app (or someone) swaps an answer after the summary was shown
	r.Fields["venue"] = "Somewhere Else"
	r = send(t, admin, r, "", "", true)
	require.False(t, r.Done, "the changed answers were never shown, so they are not carried out")
	require.True(t, r.NeedsConfirm)
	require.Zero(t, countOps(t, "Ops Guard"))
}

func TestTappingYesTwiceDoesItOnce(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	r := send(t, admin, model.Response{Flow: "create-operation", Fields: newOpFields()}, "", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	sent := r.Fields
	first := send(t, admin, model.Response{Flow: "create-operation", Fields: sent}, "", "", true)
	require.True(t, first.Done)
	require.Contains(t, said(first), "has been created")
	second := send(t, admin, model.Response{Flow: "create-operation", Fields: sent}, "", "", true)
	require.True(t, second.Done)
	require.Contains(t, said(second), "already done")
	require.EqualValues(t, 1, countOps(t, "Ops Guard"))
}

func TestDoingTheSameThingAgainNeedsAFreshSummary(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	opID := numStr(mkOp(t, db, admin, "Ops Bell", "active").ID)
	one := func() model.Response {
		r := send(t, admin, model.Response{Flow: "ask-routine-check", Fields: map[string]string{"operation": opID, "note": model.Skip}}, "", "", false)
		require.True(t, r.NeedsConfirm, said(r))
		return send(t, admin, r, "", "", true)
	}
	require.True(t, one().Done)
	// A deliberate repeat goes through the summary again and is allowed; only a blind replay is stopped.
	again := one()
	require.True(t, again.Done)
	require.NotContains(t, said(again), "already done")
}

func TestAFollowUpDoesNotSurviveLosingTheRole(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	mkOp(t, db, admin, "Ops Quiet", "active")
	r := send(t, admin, model.Response{}, "who has checked in today", "", false)
	require.Equal(t, "who-checked-in", r.Flow)
	// the same person, no longer an Admin, tries a short follow-up that would reuse the Admin look-up
	demoted := userModel.Users{ID: admin.ID, Firstname: "Ada", Lastname: "Admin", UserName: "ada"}
	r2 := send(t, demoted, model.Response{}, "and yesterday?", "", false)
	require.NotEqual(t, "who-checked-in", r2.Flow, "the Admin look-up must not be reused after the role is gone")
}

func TestAnActionThatStopsHalfWayIsDescribedHonestly(t *testing.T) {
	err := partial([]string{"Dante was added to Traffic Unit"}, errors.New("Surveillance is not allowed"))
	msgs := strings.Join(failureMessages(err), " | ")
	require.Contains(t, msgs, "only did part")
	require.Contains(t, msgs, "Dante was added to Traffic Unit")
	require.Contains(t, msgs, "Surveillance is not allowed")
	require.NotContains(t, msgs, "Nothing was changed")
	plain := strings.Join(failureMessages(errors.New("boom")), " | ")
	require.Contains(t, plain, "boom")
	require.NotContains(t, plain, "Nothing was changed")
}

func TestWhatTheAssistantDidIsReadBackFromTheRecord(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	r := send(t, admin, model.Response{Flow: "create-operation", Fields: newOpFields()}, "", "", false)
	r = send(t, admin, r, "", "", true)
	require.True(t, r.Done, said(r))
	require.Contains(t, said(r), "Checked: “Ops Guard” is saved as scheduled")
}

func TestUsedFailedAndRefusedTriesAreAllWrittenDown(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	member := asstUser(t, db, "Dan", "Member", "dan", userModel.ROLE_ACCESS_CONTROL)

	r := send(t, admin, model.Response{Flow: "create-operation", Fields: newOpFields()}, "", "", false)
	send(t, admin, r, "", "", true)
	_, err := Message(member, model.Request{Flow: "create-operation"})
	require.Error(t, err)

	has := func(action, contains string) bool {
		var n int64
		db.Model(&userModel.Audit{}).Where("action = ? AND details LIKE ?", action, "%"+contains+"%").Count(&n)
		return n > 0
	}
	require.Eventually(t, func() bool { return has("assistant", "Ops Guard") }, 2*time.Second, 20*time.Millisecond, "the audit line names what was asked")
	require.Eventually(t, func() bool { return has("assistant_refused", "Create an operation") }, 2*time.Second, 20*time.Millisecond)
}

func TestTooManyMessagesAreSlowedDown(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	var err error
	for i := 0; i < messagesPerMin+5 && err == nil; i++ {
		_, err = Message(admin, model.Request{})
	}
	require.Error(t, err)
	require.Contains(t, err.Error(), "very fast")
}

func TestOversizedTextIsCutDown(t *testing.T) {
	in := tidyRequest(model.Request{Answer: strings.Repeat("a", 5000), Choice: strings.Repeat("b", 5000), Flow: strings.Repeat("c", 500)})
	require.Len(t, in.Answer, maxAnswerBytes)
	require.Len(t, in.Choice, model.MaxValueBytes)
	require.Len(t, in.Flow, 60)
}

func mkOp(t *testing.T, db *gorm.DB, admin userModel.Users, name, status string) opModel.Operations {
	t.Helper()
	op := opModel.Operations{Name: name, Venue: "v", EventDate: "2030-01-01", CreatorId: admin.ID, Status: status}
	require.NoError(t, db.Create(&op).Error)
	return op
}
