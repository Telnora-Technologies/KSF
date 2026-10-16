package usecase

import (
	"fmt"
	"testing"
	"time"

	"github.com/ksf-service/pkg/inventory/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

// askWorld: Ops Alpha (running, Gideon tom) with Sarah (Access Control lead), Kemi (Access Control member),
// Quin (QRF member) and Mona (M&E on the roster); Harvest Night (coming up) and Old Mission (finished).
type askWorld struct {
	invWorld
	sarah, kemi, quin, mona, secretary userModel.Users
	scheduled, finished                opModel.Operations
}

func newAskWorld(t *testing.T) askWorld {
	w := askWorld{invWorld: newInvWorld(t)}
	w.sarah = invUser(t, w.db, "sarah", userModel.ROLE_ACCESS_CONTROL)
	w.kemi = invUser(t, w.db, "kemi", userModel.ROLE_ACCESS_CONTROL)
	w.quin = invUser(t, w.db, "quin", userModel.ROLE_QUICK_RESPONSE)
	w.mona = invUser(t, w.db, "mona", userModel.ROLE_MONITORING)
	w.secretary = invUser(t, w.db, "sade", userModel.ROLE_SECRETARIAT)
	w.scheduled = opModel.Operations{Name: "Harvest Night", Venue: "v", EventDate: "2030-02-02", StartTime: "09:00", EndTime: "17:00", CreatorId: w.admin.ID, Status: "scheduled", GideonId: w.tom.ID}
	w.finished = opModel.Operations{Name: "Old Mission", Venue: "v", EventDate: "2020-01-01", StartTime: "09:00", EndTime: "17:00", CreatorId: w.admin.ID, Status: "completed", GideonId: w.tom.ID}
	require.NoError(t, w.db.Create(&w.scheduled).Error)
	require.NoError(t, w.db.Create(&w.finished).Error)
	for _, op := range []uint{w.op.ID, w.scheduled.ID, w.finished.ID} {
		for _, a := range []srModel.SpecialRoleAssignment{
			{UserID: w.sarah.ID, OperationID: op, Role: "access_control", IsLead: true, AssignedByID: w.admin.ID},
			{UserID: w.kemi.ID, OperationID: op, Role: "access_control", AssignedByID: w.admin.ID},
			{UserID: w.quin.ID, OperationID: op, Role: "quick_response", AssignedByID: w.admin.ID},
			{UserID: w.mona.ID, OperationID: op, Role: "monitoring_evaluation", AssignedByID: w.admin.ID},
		} {
			require.NoError(t, w.db.Create(&a).Error)
		}
	}
	_, err := AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 50, Kind: "counted"})
	require.NoError(t, err)
	_, err = AddStock(w.g, AddStockRequest{Name: "Radio", Quantity: 5, Kind: "counted"})
	require.NoError(t, err)
	return w
}

func vests(n int) []LineIn { return []LineIn{{Name: "Vest", Quantity: n}} }

func notesFor(w askWorld, u userModel.Users) int64 {
	var n int64
	w.db.Model(&notificationsModel.Notification{}).Where("user_id = ?", u.ID).Count(&n)
	return n
}

func TestWhoMayAskForEquipment(t *testing.T) {
	w := newAskWorld(t)
	allowed := map[string]userModel.Users{"a field officer on the roster": w.kemi, "a QRF officer on the roster": w.quin,
		"a team lead": w.sarah, "the Gideon": w.tom, "the Admin": w.admin}
	for who, u := range allowed {
		_, err := CreateRequest(u, w.op.ID, vests(2), "")
		require.NoError(t, err, who)
	}
	refused := map[string]userModel.Users{"an officer not on the operation": w.outsider, "M&E on the roster": w.mona,
		"M&E not on the roster": invUser(t, w.db, "mo2", userModel.ROLE_MONITORING), "the Secretary": w.secretary,
		"the Guardian": w.g, "a person with no role": w.mia}
	for who, u := range refused {
		_, err := CreateRequest(u, w.op.ID, vests(2), "")
		require.ErrorContains(t, err, "you can ask for equipment for an operation you are on", who)
	}
}

func TestAskingNeedsARunningOrComingUpOperation(t *testing.T) {
	w := newAskWorld(t)
	_, err := CreateRequest(w.kemi, w.scheduled.ID, vests(1), "")
	require.NoError(t, err, "an operation that is coming up is fine")
	_, err = CreateRequest(w.kemi, w.finished.ID, vests(1), "")
	require.ErrorContains(t, err, "not running or coming up")
	_, err = CreateRequest(w.admin, w.finished.ID, vests(1), "")
	require.ErrorContains(t, err, "not running or coming up", "even the Admin cannot ask for a finished operation")
	_, err = CreateRequest(w.kemi, w.op.ID, []LineIn{{Name: "Helicopter", Quantity: 1}}, "")
	require.ErrorContains(t, err, "no item called")
	_, err = CreateRequest(w.kemi, w.op.ID, vests(0), "")
	require.Error(t, err)
	_, err = CreateRequest(w.kemi, w.op.ID, vests(100001), "")
	require.Error(t, err)
}

func TestRequestNotifications(t *testing.T) {
	w := newAskWorld(t)
	// a field officer asks: the Guardian, the team lead and the Gideon hear; the officer does not
	_, err := CreateRequest(w.kemi, w.op.ID, []LineIn{{Name: "Vest", Quantity: 10}, {Name: "Radio", Quantity: 2}}, "for the gate")
	require.NoError(t, err)
	require.EqualValues(t, 1, notesFor(w, w.g))
	require.EqualValues(t, 1, notesFor(w, w.sarah), "the team lead gets the quiet note")
	require.EqualValues(t, 1, notesFor(w, w.tom), "the Gideon gets the quiet note")
	require.EqualValues(t, 0, notesFor(w, w.kemi), "never the requester")
	require.EqualValues(t, 0, notesFor(w, w.quin), "not the rest of the team")
	var fyi notificationsModel.Notification
	require.NoError(t, w.db.Where("user_id = ?", w.tom.ID).First(&fyi).Error)
	require.Contains(t, fyi.Body, "kemi T asked for equipment")
	require.Contains(t, fyi.Body, "10 Vest, 2 Radio")
	require.Contains(t, fyi.Body, "Nothing is needed from you")

	// the QRF officer has no QRF lead: only the Gideon hears (Access Control's lead is not their lead)
	_, err = CreateRequest(w.quin, w.op.ID, vests(1), "")
	require.NoError(t, err)
	require.EqualValues(t, 1, notesFor(w, w.sarah), "Sarah leads Access Control, not QRF")
	require.EqualValues(t, 2, notesFor(w, w.tom))

	// a team lead asks: only the Gideon hears, the lead does not
	_, err = CreateRequest(w.sarah, w.op.ID, vests(1), "")
	require.NoError(t, err)
	require.EqualValues(t, 1, notesFor(w, w.sarah))
	require.EqualValues(t, 3, notesFor(w, w.tom))

	// the Gideon asks: nobody but the Guardian is told
	before := notesFor(w, w.sarah)
	_, err = CreateRequest(w.tom, w.op.ID, vests(1), "")
	require.NoError(t, err)
	require.EqualValues(t, 3, notesFor(w, w.tom), "not the requester")
	require.Equal(t, before, notesFor(w, w.sarah))
	require.EqualValues(t, 4, notesFor(w, w.g))
}

func TestNobodyIsToldTwice(t *testing.T) {
	w := newAskWorld(t)
	// the Gideon is also the Access Control team lead of Kemi's team
	require.NoError(t, w.db.Create(&srModel.SpecialRoleAssignment{UserID: w.tom.ID, OperationID: w.op.ID, Role: "access_control", IsLead: true, AssignedByID: w.admin.ID}).Error)
	_, err := CreateRequest(w.kemi, w.op.ID, vests(1), "")
	require.NoError(t, err)
	require.EqualValues(t, 1, notesFor(w, w.tom), "one note, not two")
	// if the Guardian is also the Gideon, they get only the real request, not a second quiet note
	require.NoError(t, w.db.Model(&opModel.Operations{}).Where("id = ?", w.op.ID).Update("gideon_id", w.g.ID).Error)
	before := notesFor(w, w.g)
	_, err = CreateRequest(w.kemi, w.op.ID, vests(1), "")
	require.NoError(t, err)
	require.Equal(t, before+1, notesFor(w, w.g))
}

func TestMyRequestsAreOnlyMine(t *testing.T) {
	w := newAskWorld(t)
	_, err := CreateRequest(w.kemi, w.op.ID, vests(1), "")
	require.NoError(t, err)
	_, err = CreateRequest(w.quin, w.op.ID, vests(2), "")
	require.NoError(t, err)
	_, err = CreateRequest(w.admin, w.op.ID, vests(3), "")
	require.NoError(t, err)

	mine, err := ListRequests(w.kemi, "")
	require.NoError(t, err)
	require.Len(t, mine, 1)
	require.Equal(t, w.kemi.ID, mine[0].RequesterID)
	require.Zero(t, mine[0].Lines[0].Available, "a field officer is not shown how much the store holds")
	// a person who never asked sees nothing
	none, _ := ListRequests(w.sarah, "")
	require.Len(t, none, 0)
	// the Guardian sees them all; with mine only their own
	all, _ := ListRequests(w.g, "")
	require.Len(t, all, 3)
	own, _ := ListRequests(w.g, "", true)
	require.Len(t, own, 0)
	adminOwn, _ := ListRequests(w.admin, "", true)
	require.Len(t, adminOwn, 1)
}

func TestRequesterIsToldTheDecision(t *testing.T) {
	w := newAskWorld(t)
	r1, _ := CreateRequest(w.kemi, w.op.ID, vests(5), "")
	r2, _ := CreateRequest(w.kemi, w.op.ID, vests(5), "")
	require.EqualValues(t, 0, notesFor(w, w.kemi))
	res, err := DecideRequest(w.g, r1.ID, true, "")
	require.NoError(t, err)
	require.Equal(t, model.ReqIssued, res.Request.Status)
	_, err = DecideRequest(w.g, r2.ID, false, "Not this time")
	require.NoError(t, err)
	require.EqualValues(t, 2, notesFor(w, w.kemi))
	mine, _ := ListRequests(w.kemi, "")
	var refused RequestView
	for _, m := range mine {
		if m.ID == r2.ID {
			refused = m
		}
	}
	require.Equal(t, model.ReqRefused, refused.Status)
	require.Equal(t, "Not this time", refused.DecisionNote)
}

func TestAskOptions(t *testing.T) {
	w := newAskWorld(t)
	require.Len(t, AskableOperations(w.kemi), 2, "the running and the coming-up one, not the finished one")
	require.Len(t, AskableOperations(w.outsider), 0)
	require.Len(t, AskableOperations(w.mona), 0)
	require.Len(t, AskableOperations(w.g), 0)
	require.Len(t, AskableOperations(w.admin), 2)
	require.Equal(t, []string{"Radio", "Vest"}, StoreItemNames())
}

// A Guardian who is also rostered as a field officer can ask for equipment as that field officer (never as the
// Guardian). 2026-10-16: holding the Inventory role used to hide the Request equipment card from every other role.
func TestAGuardianWhoIsAlsoRosteredCanAskAsTheFieldOfficer(t *testing.T) {
	w := newAskWorld(t)
	require.NoError(t, w.db.Create(&srModel.SpecialRoleAssignment{UserID: w.g.ID, OperationID: w.op.ID, Role: "surveillance", AssignedByID: w.admin.ID}).Error)
	require.Len(t, AskableOperations(w.g), 1, "all roles together: the one operation they are rostered on")

	fieldHat := w.g
	fieldHat.NarrowToActingRole(userModel.ROLE_SURVEILLANCE)
	require.Len(t, AskableOperations(fieldHat), 1, "as the field officer: the one operation they are rostered on")
	_, err := CreateRequest(fieldHat, w.op.ID, vests(1), "")
	require.NoError(t, err)

	guardianHat := w.g
	guardianHat.NarrowToActingRole(userModel.ROLE_INVENTORY)
	require.Len(t, AskableOperations(guardianHat), 0, "as the Guardian: never")
	_, err = CreateRequest(guardianHat, w.op.ID, vests(1), "")
	require.Error(t, err)
}

// ---- the Guardian's "also hand these to the person" tick-box (2026-10-16)

func itemIDOf(w askWorld, name string) uint {
	var it model.Item
	w.db.Where("name = ?", name).First(&it)
	return it.ID
}

func lastNote(w askWorld, u userModel.Users) notificationsModel.Notification {
	var n notificationsModel.Notification
	w.db.Where("user_id = ?", u.ID).Order("id DESC").First(&n)
	return n
}

func TestApprovalWithTheBoxOffLeavesItWithTheOperation(t *testing.T) {
	w := newAskWorld(t)
	rq, _ := CreateRequest(w.kemi, w.op.ID, []LineIn{{Name: "Vest", Quantity: 5}, {Name: "Radio", Quantity: 2}}, "")
	res, err := DecideRequest(w.g, rq.ID, true, "")
	require.NoError(t, err)
	require.Contains(t, res.Message, "Issued to the operation: 5 Vest, 2 Radio")
	require.False(t, res.Request.HandedToRequester)
	vest := itemIDOf(w, "Vest")
	require.Equal(t, 5, heldBy(w.db, vest, model.HolderOperation, w.op.ID))
	require.Equal(t, 0, heldBy(w.db, vest, model.HolderUser, w.kemi.ID))
	pending, _ := PendingHandovers(w.kemi)
	require.Len(t, pending, 0, "nothing for the person to confirm")
	n := lastNote(w, w.kemi)
	require.Equal(t, "Approved. The items are with Ops Alpha: 5 Vest, 2 Radio. The Guardian will hand them to people.", n.Body)
	// the same answer when asked for again through the view
	mine, _ := ListRequests(w.kemi, "")
	require.False(t, mine[0].HandedToRequester)
}

func TestApprovalWithTheBoxOnHandsItToThePerson(t *testing.T) {
	w := newAskWorld(t)
	rq, _ := CreateRequest(w.kemi, w.op.ID, []LineIn{{Name: "Vest", Quantity: 5}, {Name: "Radio", Quantity: 2}}, "")
	res, err := DecideRequest(w.g, rq.ID, true, "", true)
	require.NoError(t, err)
	require.Contains(t, res.Message, "Handed to kemi T: 5 Vest, 2 Radio")
	require.True(t, res.Request.HandedToRequester)
	vest := itemIDOf(w, "Vest")
	require.Equal(t, 5, heldBy(w.db, vest, model.HolderUser, w.kemi.ID))
	require.Equal(t, 0, heldBy(w.db, vest, model.HolderOperation, w.op.ID), "the operation does not also keep them")
	require.Equal(t, 45, availableByName(w.db, "Vest"), "stock counted once")
	require.Equal(t, 3, availableByName(w.db, "Radio"))
	var moves []model.Move
	w.db.Where("note = ?", "request #"+fmt.Sprint(rq.ID)).Find(&moves)
	require.Len(t, moves, 2)
	require.Equal(t, moves[0].GroupID, moves[1].GroupID, "one confirm covers the whole handover")
	for _, m := range moves {
		require.Equal(t, w.op.ID, m.OperationID, "the operation is still recorded")
		require.Equal(t, model.MoveIssue, m.Kind)
	}
	pending, _ := PendingHandovers(w.kemi)
	require.Len(t, pending, 1)
	require.Contains(t, pending[0].Text, "5 Vest")
	require.Contains(t, pending[0].Text, "2 Radio")
	require.Equal(t, "Approved: 5 Vest, 2 Radio. Please open your home screen and confirm that you received your equipment.", lastNote(w, w.kemi).Body)

	before := notesFor(w, w.g)
	msg, err := ConfirmHandover(w.kemi, pending[0].MoveID, "pin", nil, nil)
	require.NoError(t, err)
	require.Contains(t, msg, "confirmed")
	after, _ := PendingHandovers(w.kemi)
	require.Len(t, after, 0)
	require.Equal(t, before+1, notesFor(w, w.g), "the Guardian is told")
	mine, _ := ListRequests(w.kemi, "")
	require.True(t, mine[0].HandedToRequester)
	var unconfirmed int64
	w.db.Model(&model.Move{}).Where("note = ? AND confirmed_at IS NULL", "request #"+fmt.Sprint(rq.ID)).Count(&unconfirmed)
	require.EqualValues(t, 0, unconfirmed, "one confirm covered the whole handover")
}

func TestBoxOnWithShortStockHandsOnlyWhatWasThere(t *testing.T) {
	w := newAskWorld(t)
	rq, _ := CreateRequest(w.kemi, w.op.ID, []LineIn{{Name: "Radio", Quantity: 8}, {Name: "Vest", Quantity: 1}}, "")
	res, err := DecideRequest(w.g, rq.ID, true, "", true)
	require.NoError(t, err)
	require.Equal(t, []string{"5 Radio", "1 Vest"}, res.Issued)
	require.Equal(t, 5, heldBy(w.db, itemIDOf(w, "Radio"), model.HolderUser, w.kemi.ID), "never more than was in the store")
	require.Equal(t, 0, availableByName(w.db, "Radio"))
	require.Contains(t, lastNote(w, w.kemi).Body, "Still to come: 3 more Radio still to come")
	require.Equal(t, 0, heldBy(w.db, itemIDOf(w, "Radio"), model.HolderOperation, w.op.ID))
}

func TestBoxOnForASwitchedOffPersonStillApprovesToTheOperation(t *testing.T) {
	w := newAskWorld(t)
	rq, _ := CreateRequest(w.kemi, w.op.ID, vests(4), "")
	require.NoError(t, w.db.Model(&userModel.Users{}).Where("id = ?", w.kemi.ID).Update("status", "inactive").Error)
	res, err := DecideRequest(w.g, rq.ID, true, "", true)
	require.NoError(t, err)
	require.Contains(t, res.Message, "account is switched off")
	require.False(t, res.Request.HandedToRequester)
	require.Equal(t, 4, heldBy(w.db, itemIDOf(w, "Vest"), model.HolderOperation, w.op.ID))
	require.Contains(t, lastNote(w, w.kemi).Body, "The items are with Ops Alpha")
}

func TestBoxIsIgnoredOnARefusalAndOnlyTheGuardianDecides(t *testing.T) {
	w := newAskWorld(t)
	rq, _ := CreateRequest(w.kemi, w.op.ID, vests(4), "")
	_, err := DecideRequest(w.kemi, rq.ID, true, "", true)
	require.Error(t, err, "the person cannot approve their own request")
	_, err = DecideRequest(w.tom, rq.ID, true, "", true)
	require.Error(t, err)
	res, err := DecideRequest(w.g, rq.ID, false, "No", true)
	require.NoError(t, err)
	require.Equal(t, model.ReqRefused, res.Request.Status)
	require.False(t, res.Request.HandedToRequester)
	require.Equal(t, 50, availableByName(w.db, "Vest"))
	pending, _ := PendingHandovers(w.kemi)
	require.Len(t, pending, 0)
	require.Contains(t, lastNote(w, w.kemi).Body, "refused")
	// the Admin may decide too
	rq2, _ := CreateRequest(w.kemi, w.op.ID, vests(1), "")
	_, err = DecideRequest(w.admin, rq2.ID, true, "", true)
	require.NoError(t, err)
}

func TestRequesterConfirmsTheEquipmentArrived(t *testing.T) {
	w := newAskWorld(t)
	rq, _ := CreateRequest(w.kemi, w.op.ID, vests(3), "")

	// waiting: nothing to receive yet
	_, err := MarkReceived(w.kemi, rq.ID, "")
	require.ErrorContains(t, err, "still waiting for the Guardian")

	_, err = DecideRequest(w.g, rq.ID, true, "")
	require.NoError(t, err)
	mine, _ := ListRequests(w.kemi, "")
	require.False(t, mine[0].Received)

	// the Guardian, the Admin and other people cannot say it for the requester
	for _, u := range []userModel.Users{w.g, w.admin, w.sarah, w.tom, w.quin} {
		_, err = MarkReceived(u, rq.ID, "")
		require.ErrorContains(t, err, "only the person who asked")
	}

	before := notesFor(w, w.g)
	v, err := MarkReceived(w.kemi, rq.ID, "  all there  ")
	require.NoError(t, err)
	require.True(t, v.Received)
	require.NotNil(t, v.ReceivedAt)
	require.Equal(t, "all there", v.ReceivedNote)
	require.Equal(t, before+1, notesFor(w, w.g), "the Guardian is told")
	n := lastNote(w, w.g)
	require.Contains(t, n.Body, "kemi T says the equipment for Ops Alpha arrived")
	require.Contains(t, n.Body, "all there")

	require.Eventually(t, func() bool { // the audit line is written in the background
		var logs int64
		w.db.Model(&userModel.Audit{}).Where("details LIKE ?", fmt.Sprintf("%%the equipment for Ops Alpha arrived (request #%d)%%", rq.ID)).Count(&logs)
		return logs == 1
	}, 2*time.Second, 20*time.Millisecond, "one audit line")

	// the views show it
	mine, _ = ListRequests(w.kemi, "")
	require.True(t, mine[0].Received)
	require.NotNil(t, mine[0].ReceivedAt)
	all, _ := ListRequests(w.g, "")
	require.True(t, all[0].Received)

	// one time only
	_, err = MarkReceived(w.kemi, rq.ID, "")
	require.EqualError(t, err, "You already said you received it.")
	require.Equal(t, before+1, notesFor(w, w.g), "no second notification")
}

func TestCannotConfirmArrivalOfARefusedOrHandedRequest(t *testing.T) {
	w := newAskWorld(t)
	refused, _ := CreateRequest(w.kemi, w.op.ID, vests(1), "")
	_, err := DecideRequest(w.g, refused.ID, false, "No")
	require.NoError(t, err)
	_, err = MarkReceived(w.kemi, refused.ID, "")
	require.ErrorContains(t, err, "was refused")

	handed, _ := CreateRequest(w.kemi, w.op.ID, vests(2), "")
	_, err = DecideRequest(w.g, handed.ID, true, "", true)
	require.NoError(t, err)
	_, err = MarkReceived(w.kemi, handed.ID, "")
	require.EqualError(t, err, "This was handed to you. Confirm it on your home screen.")

	_, err = MarkReceived(w.kemi, 99999, "")
	require.ErrorContains(t, err, "not found")
}

func TestPartlyApprovedRequestCanBeConfirmed(t *testing.T) {
	w := newAskWorld(t)
	rq, _ := CreateRequest(w.kemi, w.op.ID, []LineIn{{Name: "Radio", Quantity: 8}}, "")
	res, err := DecideRequest(w.g, rq.ID, true, "")
	require.NoError(t, err)
	require.NotEmpty(t, res.Short)
	_, err = MarkReceived(w.kemi, rq.ID, "")
	require.NoError(t, err)
}
