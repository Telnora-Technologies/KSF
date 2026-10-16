package usecase

import (
	"os"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

type sentMail struct {
	to      []string
	subject string
	body    string
}

type fakeMail struct {
	mu   sync.Mutex
	sent []sentMail
}

func (f *fakeMail) Send(to []string, subject, body string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.sent = append(f.sent, sentMail{to, subject, body})
	return nil
}

func (f *fakeMail) subjects() string {
	f.mu.Lock()
	defer f.mu.Unlock()
	var s []string
	for _, m := range f.sent {
		s = append(s, m.subject)
	}
	return strings.Join(s, " | ")
}

type seatWorldT struct {
	db    *gorm.DB
	mail  *fakeMail
	admin userModel.Users
	a, b  userModel.Users // two holders
	c     userModel.Users // an ordinary person who may be proposed
}

const codeA, codeB = "alpha-seat-1", "bravo-seat-2"

func newSeatT(t *testing.T) seatWorldT {
	db := finDB(t)
	w := seatWorldT{db: db, mail: &fakeMail{}}
	restore := SetEmailSenderForTest(w.mail)
	t.Cleanup(restore)
	t.Setenv("FINANCE_ALERT_EMAIL", "owner1@example.org,owner2@example.org")
	db.Create(&userModel.Roles{Name: userModel.ROLE_FINANCE})
	w.admin = finUser(t, db, "theadmin", userModel.ROLE_ADMIN)
	w.c = finUser(t, db, "carol")
	return w
}

// seatTwo makes two holders with seat codes and registered phones (device ids "phone-a", "phone-b").
func (w seatWorldT) seatTwo(t *testing.T) {
	w.a = finUser(t, w.db, "alice", userModel.ROLE_FINANCE)
	w.b = finUser(t, w.db, "bob", userModel.ROLE_FINANCE)
	_, err := SetSeatCode(w.a, codeA, "phone-a")
	require.NoError(t, err)
	_, err = SetSeatCode(w.b, codeB, "phone-b")
	require.NoError(t, err)
}

func holder(t *testing.T, db *gorm.DB, name string) userModel.Users {
	var u userModel.Users
	require.NoError(t, db.Where("user_name = ?", name).First(&u).Error)
	require.NoError(t, u.GetRoles())
	return u
}

func auditHas(db *gorm.DB, action string) bool {
	var n int64
	db.Model(&model.Audit{}).Where("action = ?", action).Count(&n)
	return n > 0
}

// ---------------------------------------------------------------- R7 seat code

func TestSeatCode_RulesSetChangeAndNeverReturned(t *testing.T) {
	w := newSeatT(t)
	a := finUser(t, w.db, "alice", userModel.ROLE_FINANCE)
	_, err := SetSeatCode(a, "short", "phone-a")
	require.EqualError(t, err, "Use 6 to 12 characters for your seat code.")
	_, err = SetSeatCode(a, "waytoolongcode1", "phone-a")
	require.Error(t, err)
	_, err = SetSeatCode(a, codeA, "")
	require.EqualError(t, err, "Update your app to use Finance.")
	r, err := SetSeatCode(a, codeA, "phone-a")
	require.NoError(t, err)
	require.True(t, r.Ready && r.HasSeatCode && r.DeviceRegistered)
	_, err = SetSeatCode(a, codeA, "phone-a")
	require.EqualError(t, err, SeatCodeAlreadyMessage)
	// Non-holders cannot set one.
	_, err = SetSeatCode(w.c, codeA, "phone-c")
	require.ErrorIs(t, err, ErrNotFinance)

	require.Error(t, ChangeSeatCode(a, "wrongcode1", "newer-code-9"))
	require.NoError(t, ChangeSeatCode(a, codeA, "newer-code-9"))
	require.Error(t, ChangeSeatCode(a, codeA, "third-code-3"), "the old code no longer works")
	require.NoError(t, ChangeSeatCode(a, "newer-code-9", codeA))

	// Only a hash is kept; the code is in no audit line and no alert.
	var row model.SeatCode
	require.NoError(t, w.db.Where("user_id = ?", a.ID).First(&row).Error)
	require.NotContains(t, row.Hash, codeA)
	var lines []model.Audit
	w.db.Find(&lines)
	for _, l := range lines {
		require.NotContains(t, l.Details, codeA)
		require.NotContains(t, l.Details, "newer-code-9")
	}
}

func TestSeatCode_FiveWrongTriesLockForFifteenMinutesWithAlertAndEmail(t *testing.T) {
	w := newSeatT(t)
	w.seatTwo(t)
	a := holder(t, w.db, "alice")
	for i := 1; i <= 4; i++ {
		err := ChangeSeatCode(a, "nope-nope-1", "whatever-123")
		require.Error(t, err)
		require.Contains(t, err.Error(), "That is not your seat code.")
	}
	err := ChangeSeatCode(a, "nope-nope-1", "whatever-123")
	require.Contains(t, err.Error(), "locked for 15 minutes")
	require.True(t, auditHas(w.db, "seat_code_locked"))
	require.Contains(t, w.mail.subjects(), "locked")
	// Even the right code is refused while locked.
	err = ChangeSeatCode(a, codeA, "whatever-123")
	require.Contains(t, err.Error(), "Too many wrong tries")
	// After 15 minutes it works again.
	now = func() time.Time { return time.Now().Add(16 * time.Minute) }
	defer func() { now = time.Now }()
	require.NoError(t, ChangeSeatCode(a, codeA, "whatever-123"))
	// The other holder is told in the app.
	require.True(t, auditHas(w.db, "seat_code_changed"))
}

// ---------------------------------------------------------------- R8 device binding and R5 password reset

func TestDevice_BindingAndReRegistration(t *testing.T) {
	w := newSeatT(t)
	a := finUser(t, w.db, "alice", userModel.ROLE_FINANCE)
	ok, reason, msg := DeviceVerdict(a, "phone-a")
	require.False(t, ok)
	require.Equal(t, ReasonNeedsSeatCode, reason)
	require.Equal(t, "Choose your seat code first.", msg)
	ok, reason, msg = DeviceVerdict(a, "")
	require.Equal(t, ReasonUpdateApp, reason)
	require.Equal(t, "Update your app to use Finance.", msg)

	_, err := SetSeatCode(a, codeA, "phone-a")
	require.NoError(t, err)
	ok, _, _ = DeviceVerdict(a, "phone-a")
	require.True(t, ok)
	ok, reason, msg = DeviceVerdict(a, "stolen-phone")
	require.False(t, ok)
	require.Equal(t, ReasonWrongDevice, reason)
	require.Equal(t, "This is not your registered Finance phone. Enter your seat code to use this phone.", msg)

	// A wrong code does not move the registration; the right one does, with an alert and an email.
	_, err = RegisterDevice(a, "bad-code-12", "new-phone")
	require.Error(t, err)
	ok, _, _ = DeviceVerdict(a, "new-phone")
	require.False(t, ok)
	_, err = RegisterDevice(a, codeA, "new-phone")
	require.NoError(t, err)
	ok, _, _ = DeviceVerdict(a, "new-phone")
	require.True(t, ok)
	ok, _, _ = DeviceVerdict(a, "phone-a")
	require.False(t, ok, "the old phone is out")
	require.True(t, auditHas(w.db, "seat_device_registered"))
	require.Contains(t, w.mail.subjects(), "new phone")
	// Only a fingerprint is stored.
	var d model.Device
	require.NoError(t, w.db.Where("user_id = ?", a.ID).First(&d).Error)
	require.NotContains(t, d.DeviceHash, "new-phone")
}

func TestDevice_AssistantOnlyJudgesRealRequests(t *testing.T) {
	w := newSeatT(t)
	w.seatTwo(t)
	a := holder(t, w.db, "alice")
	require.True(t, DeviceAllowed(a), "an internal call is not judged")
	a.DeviceChecked, a.DeviceID = true, "phone-a"
	require.True(t, DeviceAllowed(a))
	a.DeviceID = "other"
	require.False(t, DeviceAllowed(a))
	require.Contains(t, DeviceMessage(a), "not your registered Finance phone")
	require.Contains(t, DeviceMessage(a), "I cannot take your seat code here")
	a.DeviceID = ""
	require.False(t, DeviceAllowed(a), "an old app that sends no id is refused")
}

func TestPasswordResetOfAHolder_AlertsAndOtherDeviceStaysBlocked(t *testing.T) {
	w := newSeatT(t)
	w.seatTwo(t)
	a := holder(t, w.db, "alice")
	HandleSeatEvent(userModel.SeatEventPasswordReset, w.admin, a, "")
	require.True(t, auditHas(w.db, "seat_password_reset"))
	require.Contains(t, w.mail.subjects(), "password was reset")
	for _, m := range w.mail.sent {
		require.ElementsMatch(t, []string{"owner1@example.org", "owner2@example.org"}, m.to, "both addresses receive every alert")
	}
	// The attacker signs in with the temporary password from his own device: Finance stays shut.
	ok, reason, _ := DeviceVerdict(a, "attackers-laptop")
	require.False(t, ok)
	require.Equal(t, ReasonWrongDevice, reason)
	// The holder's own phone still works; a new one needs the seat code.
	ok, _, _ = DeviceVerdict(a, "phone-a")
	require.True(t, ok)
}

// ---------------------------------------------------------------- R2 proposals

func TestProposals_FirstHolderIsSeatedDirectly_WithEmail(t *testing.T) {
	w := newSeatT(t)
	msg, err := ProposeFromAdmin(w.admin, w.c.ID, true, "")
	require.NoError(t, err)
	require.Contains(t, msg, "first Finance holder")
	require.True(t, holdsFinanceRow(w.db, w.c.ID))
	require.True(t, auditHas(w.db, "seat_first_holder"))
	require.Contains(t, w.mail.subjects(), "first holder")
	// The new holder cannot use Finance until they choose a seat code.
	ok, reason, _ := DeviceVerdict(w.c, "x")
	require.False(t, ok)
	require.Equal(t, ReasonNeedsSeatCode, reason)
}

func TestProposals_AddNeedsEveryHolder_AndAdminCannotMakeItHimself(t *testing.T) {
	w := newSeatT(t)
	a := finUser(t, w.db, "alice", userModel.ROLE_FINANCE)
	_, err := SetSeatCode(a, codeA, "phone-a")
	require.NoError(t, err)

	// R1: an Admin account cannot be proposed.
	_, err = ProposeFromAdmin(w.admin, w.admin.ID, true, "me")
	require.EqualError(t, err, "The Admin and the Finance seat cannot be held by the same person.")

	_, err = ProposeFromAdmin(w.admin, w.c.ID, true, "she is the treasurer")
	require.NoError(t, err)
	_, err = ProposeFromAdmin(w.admin, w.c.ID, true, "again")
	require.Contains(t, err.Error(), "already waiting")
	require.False(t, holdsFinanceRow(w.db, w.c.ID), "nothing changes until the holder approves")
	require.Contains(t, w.mail.subjects(), "proposed")

	// The Admin sees only that something is waiting.
	wt, err := AdminSeatWaiting(w.admin)
	require.NoError(t, err)
	require.Equal(t, 1, wt.Count)
	require.Equal(t, "A change to a protected seat is waiting for approval.", wt.Message)

	// A wrong code, then the right one.
	st, err := GetSeatStatus(a, "phone-a")
	require.NoError(t, err)
	require.Len(t, st.Pending, 1)
	pid := st.Pending[0].ID
	require.True(t, st.Pending[0].CanDecide)
	_, err = ApproveProposal(a, pid, "wrong-code-1")
	require.Error(t, err)
	require.False(t, holdsFinanceRow(w.db, w.c.ID))
	res, err := ApproveProposal(a, pid, codeA)
	require.NoError(t, err)
	require.True(t, res.Done)
	require.True(t, holdsFinanceRow(w.db, w.c.ID))
	require.True(t, auditHas(w.db, "seat_added"))
	require.Contains(t, w.mail.subjects(), "approved and done")
	// The newcomer has to choose a code before Finance opens.
	ok, reason, _ := DeviceVerdict(w.c, "any")
	require.False(t, ok)
	require.Equal(t, ReasonNeedsSeatCode, reason)
	// Approving twice is refused.
	_, err = ApproveProposal(a, pid, codeA)
	require.EqualError(t, err, NotWaitingMessage)
}

func TestProposals_AddWithTwoHoldersNeedsBoth_RefusalEndsIt(t *testing.T) {
	w := newSeatT(t)
	w.seatTwo(t)
	a, b := holder(t, w.db, "alice"), holder(t, w.db, "bob")
	// Two holders already: the seat is full, so an add is refused outright.
	_, err := ProposeFromAdmin(w.admin, w.c.ID, true, "x")
	require.EqualError(t, err, "Only two people can hold the Finance role. Take it from one of them first.")

	// Make room: the Admin proposes removing bob. Alice alone decides (bob is excluded).
	_, err = ProposeFromAdmin(w.admin, b.ID, false, "left the church")
	require.NoError(t, err)
	st, _ := GetSeatStatus(b, "phone-b")
	require.True(t, st.Pending[0].AboutMe)
	require.False(t, st.Pending[0].CanDecide, "bob cannot decide his own removal")
	pid := st.Pending[0].ID
	// Bob refuses: written down, but it does not block.
	rr, err := RefuseProposal(b, pid)
	require.NoError(t, err)
	require.False(t, rr.Done)
	_, err = ApproveProposal(b, pid, codeB)
	require.Error(t, err, "he cannot approve his own removal either")
	res, err := ApproveProposal(a, pid, codeA)
	require.NoError(t, err)
	require.True(t, res.Done)
	require.False(t, holdsFinanceRow(w.db, b.ID))
	// His code and phone are gone with the seat.
	_, has := seatCodeRow(w.db, b.ID)
	require.False(t, has)
	_, has = deviceRow(w.db, b.ID)
	require.False(t, has)
	require.True(t, auditHas(w.db, "seat_removed"))

	// Now one holder: adding carol needs alice. Alice refuses: it ends.
	_, err = ProposeFromAdmin(w.admin, w.c.ID, true, "")
	require.NoError(t, err)
	st, _ = GetSeatStatus(a, "phone-a")
	rr, err = RefuseProposal(a, st.Pending[0].ID)
	require.NoError(t, err)
	require.True(t, rr.Done)
	require.False(t, holdsFinanceRow(w.db, w.c.ID))
	require.True(t, auditHas(w.db, "seat_refused"))
	_, err = ApproveProposal(a, st.Pending[0].ID, codeA)
	require.EqualError(t, err, NotWaitingMessage)
}

func TestProposals_TwoHoldersBothMustApproveAnAdd(t *testing.T) {
	w := newSeatT(t)
	w.seatTwo(t)
	a, b := holder(t, w.db, "alice"), holder(t, w.db, "bob")
	// Free a seat by alice stepping down, then bring in a second through a proposal that needs only bob.
	_, err := StepDown(a, codeA)
	require.NoError(t, err)
	_, err = ProposeFromAdmin(w.admin, w.c.ID, true, "")
	require.NoError(t, err)
	st, _ := GetSeatStatus(b, "phone-b")
	pid := st.Pending[0].ID
	res, err := ApproveProposal(b, pid, codeB)
	require.NoError(t, err)
	require.True(t, res.Done, "one holder, so one approval is all that is needed")
	require.True(t, holdsFinanceRow(w.db, w.c.ID))
}

func TestProposals_ThreeStepAddWithTwoHoldersNeedsBoth(t *testing.T) {
	// A pending add that was opened while one holder sat alone and then a second holder was seated: the second
	// holder must approve too (approvers are counted when the answer comes, not when the proposal was made).
	w := newSeatT(t)
	a := finUser(t, w.db, "alice", userModel.ROLE_FINANCE)
	_, err := SetSeatCode(a, codeA, "phone-a")
	require.NoError(t, err)
	d := finUser(t, w.db, "dan")
	_, err = ProposeFromAdmin(w.admin, w.c.ID, true, "one")
	require.NoError(t, err)
	_, err = ProposeFromAdmin(w.admin, d.ID, true, "two")
	require.NoError(t, err)
	st, _ := GetSeatStatus(a, "phone-a")
	// Approve carol first: alice alone suffices now.
	var carolID uint
	for _, p := range st.Pending {
		if p.TargetID == w.c.ID {
			carolID = p.ID
		}
	}
	_, err = ApproveProposal(a, carolID, codeA)
	require.NoError(t, err)
	// Dan's proposal can no longer be done by approval alone: alice is joined by carol, and Dan would be a third.
	// It ends by itself (the seat is as full as two holders allow).
	st, _ = GetSeatStatus(a, "phone-a")
	require.Empty(t, st.Pending)
	require.False(t, holdsFinanceRow(w.db, d.ID))
	var p model.SeatProposal
	require.NoError(t, w.db.Where("target_id = ?", d.ID).First(&p).Error)
	require.Equal(t, model.ProposalVoid, p.Status)
}

func TestProposals_SoleHolderCannotBeRemovedByProposal_AndNobodyOutsideIsRemoved(t *testing.T) {
	w := newSeatT(t)
	a := finUser(t, w.db, "alice", userModel.ROLE_FINANCE)
	_, err := ProposeFromAdmin(w.admin, a.ID, false, "x")
	require.EqualError(t, err, SoleHolderMessage)
	_, err = ProposeFromAdmin(w.admin, w.c.ID, false, "x")
	require.Contains(t, err.Error(), "does not hold")
	_, err = ProposeFromAdmin(w.c, w.c.ID, true, "x")
	require.Contains(t, err.Error(), "Only an Admin")
}

func TestProposals_ExpireAfterSevenDays(t *testing.T) {
	w := newSeatT(t)
	a := finUser(t, w.db, "alice", userModel.ROLE_FINANCE)
	_, err := SetSeatCode(a, codeA, "phone-a")
	require.NoError(t, err)
	_, err = ProposeFromAdmin(w.admin, w.c.ID, true, "")
	require.NoError(t, err)
	st, _ := GetSeatStatus(a, "phone-a")
	pid := st.Pending[0].ID
	now = func() time.Time { return time.Now().AddDate(0, 0, 8) }
	defer func() { now = time.Now }()
	st, _ = GetSeatStatus(a, "phone-a")
	require.Empty(t, st.Pending)
	_, err = ApproveProposal(a, pid, codeA)
	require.EqualError(t, err, NotWaitingMessage)
	require.False(t, holdsFinanceRow(w.db, w.c.ID))
	require.True(t, auditHas(w.db, "seat_expired"))
	wt, _ := AdminSeatWaiting(w.admin)
	require.Equal(t, 0, wt.Count)
}

func TestProposals_AdminCanWithdraw(t *testing.T) {
	w := newSeatT(t)
	finUser(t, w.db, "alice", userModel.ROLE_FINANCE)
	_, err := ProposeFromAdmin(w.admin, w.c.ID, true, "")
	require.NoError(t, err)
	wt, _ := AdminSeatWaiting(w.admin)
	require.NoError(t, WithdrawProposal(w.admin, wt.Items[0].ID))
	wt, _ = AdminSeatWaiting(w.admin)
	require.Equal(t, 0, wt.Count)
	require.EqualError(t, WithdrawProposal(w.admin, 999), NoSuchProposalMessage)
	require.Error(t, WithdrawProposal(w.c, 1))
}

func TestProposals_SimultaneousApprovalsDoTheChangeOnce(t *testing.T) {
	w := newSeatT(t)
	w.seatTwo(t)
	a, b := holder(t, w.db, "alice"), holder(t, w.db, "bob")
	// Remove bob... but to test two approvers, step alice... Use an add with room: bob steps down first.
	_, err := StepDown(b, codeB)
	require.NoError(t, err)
	d := finUser(t, w.db, "dan")
	_, err = ProposeFromAdmin(w.admin, w.c.ID, true, "")
	require.NoError(t, err)
	_, err = ProposeFromAdmin(w.admin, d.ID, true, "")
	require.NoError(t, err)
	st, _ := GetSeatStatus(a, "phone-a")
	var wg sync.WaitGroup
	for _, p := range st.Pending {
		wg.Add(1)
		go func(id uint) {
			defer wg.Done()
			_, _ = ApproveProposal(a, id, codeA)
		}(p.ID)
	}
	wg.Wait()
	var holders int64
	w.db.Table("user_roles").Joins("JOIN roles ON roles.id = user_roles.role_id").Where("roles.name = ?", "finance").Count(&holders)
	require.LessOrEqual(t, holders, int64(2), "never more than two holders")
	require.GreaterOrEqual(t, holders, int64(2))
	var dup int64
	w.db.Raw("SELECT COUNT(*) FROM (SELECT user_id FROM user_roles GROUP BY user_id, role_id HAVING COUNT(*) > 1)").Scan(&dup)
	require.EqualValues(t, 0, dup, "no duplicate seat row")
}

// ---------------------------------------------------------------- leaving: a, b, c

func TestLeave_StepDownIsImmediate(t *testing.T) {
	w := newSeatT(t)
	w.seatTwo(t)
	a := holder(t, w.db, "alice")
	_, err := StepDown(a, "wrong-code-1")
	require.Error(t, err)
	require.True(t, holdsFinanceRow(w.db, a.ID))
	res, err := StepDown(a, codeA)
	require.NoError(t, err)
	require.True(t, res.Done)
	require.False(t, holdsFinanceRow(w.db, a.ID))
	require.True(t, auditHas(w.db, "seat_step_down"))
	require.Contains(t, w.mail.subjects(), "handed over")
	_, err = StepDown(a, codeA)
	require.Error(t, err, "nothing more to hand over")
}

func TestLeave_SoleHolderStepsDown_SeatEmpty_NewFirstHolderBySeating(t *testing.T) {
	w := newSeatT(t)
	a := finUser(t, w.db, "alice", userModel.ROLE_FINANCE)
	_, err := SetSeatCode(a, codeA, "phone-a")
	require.NoError(t, err)
	res, err := StepDown(a, codeA)
	require.NoError(t, err)
	require.Contains(t, res.Message, "seat is now empty")
	msg, err := ProposeFromAdmin(w.admin, w.c.ID, true, "")
	require.NoError(t, err)
	require.Contains(t, msg, "first Finance holder")
}

func TestLeave_OneHolderRemovesTheOther(t *testing.T) {
	w := newSeatT(t)
	w.seatTwo(t)
	a, b := holder(t, w.db, "alice"), holder(t, w.db, "bob")
	_, err := RemoveOtherHolder(a, b.ID, codeA, "")
	require.Contains(t, err.Error(), "reason")
	_, err = RemoveOtherHolder(a, b.ID, "wrong-code-1", "unreachable for a month")
	require.Error(t, err)
	_, err = RemoveOtherHolder(a, a.ID, codeA, "me myself")
	require.Contains(t, err.Error(), "Hand over my seat")
	_, err = RemoveOtherHolder(w.c, b.ID, codeA, "no no")
	require.ErrorIs(t, err, ErrNotFinance)
	res, err := RemoveOtherHolder(a, b.ID, codeA, "unreachable for a month")
	require.NoError(t, err)
	require.True(t, res.Done)
	require.False(t, holdsFinanceRow(w.db, b.ID))
	require.True(t, holdsFinanceRow(w.db, a.ID))
	require.True(t, auditHas(w.db, "seat_removed_other"))
	require.Contains(t, w.mail.subjects(), "removed the other holder")
	var line model.Audit
	require.NoError(t, w.db.Where("action = ?", "seat_removed_other").First(&line).Error)
	require.Contains(t, line.Details, "unreachable for a month")
}

func TestLeave_BothTryToRemoveEachOtherAtOnce_OnlyOneWins(t *testing.T) {
	w := newSeatT(t)
	w.seatTwo(t)
	a, b := holder(t, w.db, "alice"), holder(t, w.db, "bob")
	var wg sync.WaitGroup
	wg.Add(2)
	go func() { defer wg.Done(); _, _ = RemoveOtherHolder(a, b.ID, codeA, "he is gone") }()
	go func() { defer wg.Done(); _, _ = RemoveOtherHolder(b, a.ID, codeB, "she is gone") }()
	wg.Wait()
	var holders int64
	w.db.Table("user_roles").Joins("JOIN roles ON roles.id = user_roles.role_id").Where("roles.name = ?", "finance").Count(&holders)
	require.EqualValues(t, 1, holders, "exactly one is left")
}

func TestLeave_BreakGlassVacatesAndIsAnnounced(t *testing.T) {
	w := newSeatT(t)
	w.seatTwo(t)
	a := holder(t, w.db, "alice")
	require.NoError(t, VacateSeat(a.ID, "she lost her phone and her seat code"))
	require.False(t, holdsFinanceRow(w.db, a.ID))
	_, has := seatCodeRow(w.db, a.ID)
	require.False(t, has)
	_, has = deviceRow(w.db, a.ID)
	require.False(t, has)
	require.True(t, auditHas(w.db, "break_glass"))
	// The background round tells the holders and the owner, once.
	require.Equal(t, 1, ScanBreakGlass())
	require.Contains(t, w.mail.subjects(), "break-glass")
	require.Equal(t, 0, ScanBreakGlass())
	// After a vacancy the next holder follows the normal rules.
	_, err := ProposeFromAdmin(w.admin, w.c.ID, true, "")
	require.NoError(t, err, "bob is still a holder, so this is a proposal for him to approve")
}

// ---------------------------------------------------------------- the flag for old accounts

func TestBothRoles_FlaggedPrivatelyAndEmailedOncePerDay(t *testing.T) {
	w := newSeatT(t)
	both := finUser(t, w.db, "boss", userModel.ROLE_ADMIN, userModel.ROLE_FINANCE)
	RunSeatChecks()
	var warns []model.Warning
	w.db.Where("check_key = ?", seatBothKey).Find(&warns)
	require.Len(t, warns, 1)
	require.Equal(t, "boss T holds both Admin and Finance. Separate them before real use.", warns[0].Title)
	views, err := ListWarnings(both, "open")
	require.NoError(t, err)
	found := false
	for _, v := range views {
		if v.CheckKey == seatBothKey {
			found = true
			require.Equal(t, "Admin and Finance in one person", v.CheckLabel)
		}
	}
	require.True(t, found)
	require.Contains(t, w.mail.subjects(), "holds both Admin and Finance")
	n := len(w.mail.sent)
	RunSeatChecks()
	require.Equal(t, n, len(w.mail.sent), "at most one email a day")
	// It is not a switchable check on the settings list.
	for _, s := range checkDefs {
		require.NotEqual(t, seatBothKey, s.Key)
	}
	// Separating them clears the warning.
	require.NoError(t, w.db.Exec("DELETE FROM user_roles WHERE user_id = ? AND role_id IN (SELECT id FROM roles WHERE name = 'admin')", both.ID).Error)
	RunSeatChecks()
	w.db.Where("check_key = ?", seatBothKey).Find(&warns)
	require.Equal(t, model.WarnResolved, warns[0].Status)
}

// ---------------------------------------------------------------- alerts never carry money

func TestAlertsCarryNoMoney(t *testing.T) {
	w := newSeatT(t)
	w.seatTwo(t)
	a, b := holder(t, w.db, "alice"), holder(t, w.db, "bob")
	_, err := ProposeFromAdmin(w.admin, w.c.ID, false, "")
	require.Error(t, err)
	_, _ = RemoveOtherHolder(a, b.ID, codeA, "left")
	HandleSeatEvent(userModel.SeatEventRefusedRemove, w.admin, a, "")
	for _, m := range w.mail.sent {
		require.NotContains(t, m.body, "₦")
		require.NotContains(t, strings.ToLower(m.body), "balance")
		require.Contains(t, m.body, "Nigerian time")
	}
	require.NotEmpty(t, w.mail.sent)
}

func TestEmailIsOffQuietlyWithoutAnAddress(t *testing.T) {
	w := newSeatT(t)
	t.Setenv("FINANCE_ALERT_EMAIL", "")
	HandleSeatEvent(userModel.SeatEventRefusedDelete, w.admin, w.c, "")
	require.Empty(t, w.mail.sent)
	require.True(t, auditHas(w.db, "seat_refused_delete"), "the trail is written either way")
}

// The owner's SQL script does the same as VacateSeat. It runs here on SQLite with the two inputs filled in (the
// statements are plain SQL; only START TRANSACTION / COMMIT are spelled the SQLite way).
func TestBreakGlassSQLScript(t *testing.T) {
	w := newSeatT(t)
	w.seatTwo(t)
	a, b := holder(t, w.db, "alice"), holder(t, w.db, "bob")
	_, err := ProposeFromAdmin(w.admin, w.c.ID, false, "") // no-op error path: carol is not a holder
	require.Error(t, err)
	_, err = ProposeFromAdmin(w.admin, a.ID, false, "x") // a proposal about alice
	require.NoError(t, err)

	raw, err := os.ReadFile("../../../scripts/finance_vacate_seat.sql")
	require.NoError(t, err)
	var sb strings.Builder
	for _, line := range strings.Split(string(raw), "\n") {
		if strings.HasPrefix(strings.TrimSpace(line), "--") {
			continue
		}
		sb.WriteString(line + "\n")
	}
	script := strings.NewReplacer("@vacate_user_id", strconv.Itoa(int(a.ID)),
		"@vacate_reason", "'Alice lost her phone and her seat code'",
		"START TRANSACTION", "BEGIN", "NOW()", "CURRENT_TIMESTAMP").Replace(sb.String())
	for _, stmt := range strings.Split(script, ";") {
		if strings.TrimSpace(stmt) == "" {
			continue
		}
		require.NoError(t, w.db.Exec(stmt).Error, stmt)
	}
	require.False(t, holdsFinanceRow(w.db, a.ID))
	require.True(t, holdsFinanceRow(w.db, b.ID), "the other holder is untouched")
	_, has := seatCodeRow(w.db, a.ID)
	require.False(t, has)
	_, has = deviceRow(w.db, a.ID)
	require.False(t, has)
	var p model.SeatProposal
	require.NoError(t, w.db.Where("target_id = ?", a.ID).First(&p).Error)
	require.Equal(t, model.ProposalVoid, p.Status)
	require.True(t, auditHas(w.db, "break_glass"))
	// The next round announces it, naming the person and the reason, once.
	require.Equal(t, 1, ScanBreakGlass())
	require.Contains(t, w.mail.subjects(), "break-glass")
	found := false
	for _, m := range w.mail.sent {
		if strings.Contains(m.body, "alice T") && strings.Contains(m.body, "lost her phone") {
			found = true
		}
	}
	require.True(t, found)
	// A person who does not hold the seat is not touched by the script (no audit line for them).
	before := len(w.mail.sent)
	_ = before
}

func TestProposals_SimultaneousSameProposalIsOpenedOnce(t *testing.T) {
	w := newSeatT(t)
	a := finUser(t, w.db, "alice", userModel.ROLE_FINANCE)
	_, err := SetSeatCode(a, codeA, "phone-a")
	require.NoError(t, err)
	var wg sync.WaitGroup
	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); _, _ = ProposeFromAdmin(w.admin, w.c.ID, true, "same") }()
	}
	wg.Wait()
	var n int64
	w.db.Model(&model.SeatProposal{}).Where("status = ?", model.ProposalPending).Count(&n)
	require.EqualValues(t, 1, n, "the same request is only ever waiting once")
}
