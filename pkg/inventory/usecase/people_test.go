package usecase

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/inventory/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func names(rows []PersonRow) []string {
	out := []string{}
	for _, r := range rows {
		out = append(out, r.Name)
	}
	return out
}

func stockUp(t *testing.T, w invWorld) {
	t.Helper()
	_, err := AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 20, Kind: "counted"})
	require.NoError(t, err)
	_, err = AddStock(w.g, AddStockRequest{Name: "Radio", Quantity: 4, Kind: "tracked"})
	require.NoError(t, err)
}

func TestPeopleDeskListsOnlyActivePeopleAndNothingPrivate(t *testing.T) {
	w := newInvWorld(t)
	stockUp(t, w)
	ghost := invUser(t, w.db, "ghost")
	require.NoError(t, w.db.Delete(&userModel.Users{}, ghost.ID).Error)
	sleeper := invUser(t, w.db, "sleeper")
	require.NoError(t, w.db.Model(&userModel.Users{}).Where("id = ?", sleeper.ID).Update("status", userModel.USER_STATUS_INACTIVE).Error)
	holder := invUser(t, w.db, "holder")
	_, err := Issue(w.g, IssueRequest{Name: "Vest", Quantity: 2, HolderType: model.HolderUser, HolderID: holder.ID})
	require.NoError(t, err)
	require.NoError(t, w.db.Model(&userModel.Users{}).Where("id = ?", holder.ID).Update("status", userModel.USER_STATUS_SUSPENDED).Error)

	rows, err := PeopleDesk(w.g, "", false)
	require.NoError(t, err)
	got := strings.Join(names(rows), "|")
	require.Contains(t, got, "mia T")
	require.Contains(t, got, "tom T")
	require.NotContains(t, got, "ghost", "a deleted account never appears")
	require.NotContains(t, got, "sleeper", "an inactive account with nothing in its hands is left out")
	require.Contains(t, got, "holder T", "a switched-off account that still holds equipment stays in sight")
	for _, r := range rows {
		if r.Name == "holder T" {
			require.True(t, r.Inactive)
			require.Equal(t, 2, r.Holding)
		}
	}

	// only these fields are ever sent: no contact, e-mail, password or user name
	raw, err := json.Marshal(rows)
	require.NoError(t, err)
	var generic []map[string]interface{}
	require.NoError(t, json.Unmarshal(raw, &generic))
	allowed := map[string]bool{"id": true, "name": true, "roles": true, "holding": true, "overdue": true, "waiting_confirm": true, "inactive": true}
	for _, row := range generic {
		for k := range row {
			require.True(t, allowed[k], "unexpected field %q in the people list", k)
		}
	}
	require.NotContains(t, strings.ToLower(string(raw)), "password")

	// a search matches the words of a name
	rows, err = PeopleDesk(w.g, "MIA t", false)
	require.NoError(t, err)
	require.Equal(t, []string{"mia T"}, names(rows))

	// roles come with the row
	rows, _ = PeopleDesk(w.g, "guardian", false)
	require.Len(t, rows, 1)
	require.Equal(t, []string{"inventory"}, rows[0].Roles)
}

func TestPeopleDeskHoldingTotalsAndTheHoldingToggle(t *testing.T) {
	w := newInvWorld(t)
	stockUp(t, w)
	past := time.Now().AddDate(0, 0, -3).Format("2006-01-02")
	_, err := Issue(w.g, IssueRequest{Name: "Vest", Quantity: 5, HolderType: model.HolderUser, HolderID: w.mia.ID, DueAt: past})
	require.NoError(t, err)
	_, err = Issue(w.g, IssueRequest{Name: "Radio", Quantity: 2, HolderType: model.HolderUser, HolderID: w.mia.ID})
	require.NoError(t, err)
	_, err = Issue(w.g, IssueRequest{Name: "Vest", Quantity: 1, HolderType: model.HolderUser, HolderID: w.tom.ID})
	require.NoError(t, err)

	rows, err := PeopleDesk(w.g, "", true)
	require.NoError(t, err)
	require.Equal(t, []string{"mia T", "tom T"}, names(rows), "only people holding something; the overdue one first")
	require.Equal(t, 7, rows[0].Holding)
	require.Equal(t, 5, rows[0].Overdue, "the vests are past their date, the radios have none")
	require.Equal(t, 7, rows[0].Waiting, "nothing confirmed yet")
	require.Equal(t, 1, rows[1].Holding)
	require.Equal(t, 0, rows[1].Overdue)

	// everyone else is in the full list with nothing held
	all, _ := PeopleDesk(w.g, "", false)
	require.Greater(t, len(all), 2)

	// mia confirms receiving: nothing waits for her any more
	pend, err := PendingHandovers(w.mia)
	require.NoError(t, err)
	require.NotEmpty(t, pend)
	for _, p := range pend {
		_, err = ConfirmHandover(w.mia, p.MoveID, "pin", nil, nil)
		require.NoError(t, err)
	}
	rows, _ = PeopleDesk(w.g, "mia", true)
	require.Equal(t, 0, rows[0].Waiting)
	require.Equal(t, 7, rows[0].Holding)

	// taking a thing back lowers the total; all back drops her off the holding list
	_, err = Return(w.g, ReturnRequest{Name: "Vest", Quantity: 5, HolderType: model.HolderUser, HolderID: w.mia.ID})
	require.NoError(t, err)
	_, err = Return(w.g, ReturnRequest{Name: "Radio", Quantity: 2, HolderType: model.HolderUser, HolderID: w.mia.ID})
	require.NoError(t, err)
	rows, _ = PeopleDesk(w.g, "", true)
	require.Equal(t, []string{"tom T"}, names(rows))
}

func vestsInStore(t *testing.T, w invWorld) int {
	t.Helper()
	var it model.Item
	require.NoError(t, w.db.Where("code = ?", "Vest").First(&it).Error)
	return onHandOf(w.db, it.ID)
}

func TestHandOutSeveralThingsInOneGo(t *testing.T) {
	w := newInvWorld(t)
	stockUp(t, w)
	due := time.Now().AddDate(0, 0, 5).Format("2006-01-02")
	res, err := HandOut(w.g, HandOutRequest{UserID: w.mia.ID, DueAt: due, OperationID: w.op.ID, Note: "gate duty", Lines: []HandOutLine{
		{Name: "Radio", Quantity: 2}, {Name: "Vest", Quantity: 3}}})
	require.NoError(t, err)
	require.Len(t, res.Moves, 3, "two numbered radios and one line of vests")
	require.Contains(t, res.Message, "Handed out")
	require.Contains(t, res.Message, "Radio 1")
	require.Contains(t, res.Message, "3 Vest")
	require.Contains(t, res.Message, "mia T")
	group := res.Moves[0].GroupID
	require.NotEmpty(t, group)
	for _, m := range res.Moves {
		require.Equal(t, group, m.GroupID, "one action, one group")
		require.Equal(t, w.op.ID, m.OperationID)
		require.NotNil(t, m.DueAt)
	}
	require.Equal(t, 17, vestsInStore(t, w))

	// one notice to the person, not one per line
	var n int64
	w.db.Model(&notificationsModel.Notification{}).Where("user_id = ?", w.mia.ID).Count(&n)
	require.EqualValues(t, 1, n)

	// the person's page shows all of it, waiting for their confirmation, tied to the operation
	pv, err := PersonDesk(w.g, w.mia.ID)
	require.NoError(t, err)
	require.Equal(t, 5, pv.HoldingCount)
	require.Equal(t, 5, pv.WaitingCount)
	require.Len(t, pv.Holding, 3)
	for _, h := range pv.Holding {
		require.False(t, h.Confirmed)
		require.Equal(t, "Ops Alpha", h.OperationName)
		require.NotNil(t, h.DueAt)
	}

	// one Undo takes the whole hand-out back
	_, err = Undo(w.g, res.Moves[0].ID)
	require.NoError(t, err)
	require.Equal(t, 20, vestsInStore(t, w))
	pv, _ = PersonDesk(w.g, w.mia.ID)
	require.Empty(t, pv.Holding)
}

func TestHandOutIsAllOrNothing(t *testing.T) {
	w := newInvWorld(t)
	stockUp(t, w)
	// the second line asks for more vests than the store has: the good first line must not happen either
	_, err := HandOut(w.g, HandOutRequest{UserID: w.mia.ID, Lines: []HandOutLine{
		{Name: "Radio", Quantity: 1}, {Name: "Vest", Quantity: 21}}})
	require.Error(t, err)
	require.Contains(t, err.Error(), "Nothing was handed out")
	require.Contains(t, err.Error(), "Line 2")
	require.Contains(t, err.Error(), "only 20")
	var moves int64
	w.db.Model(&model.Move{}).Where("kind = ?", model.MoveIssue).Count(&moves)
	require.EqualValues(t, 0, moves, "nothing was written")
	require.Equal(t, 20, vestsInStore(t, w))
	var n int64
	w.db.Model(&notificationsModel.Notification{}).Where("user_id = ?", w.mia.ID).Count(&n)
	require.EqualValues(t, 0, n, "and nobody was told")

	// an item that is not in the store stops it the same way
	_, err = HandOut(w.g, HandOutRequest{UserID: w.mia.ID, Lines: []HandOutLine{{Name: "Vest", Quantity: 1}, {Name: "Submarine", Quantity: 1}}})
	require.ErrorContains(t, err, "Submarine")
	w.db.Model(&model.Move{}).Where("kind = ?", model.MoveIssue).Count(&moves)
	require.EqualValues(t, 0, moves)

	// the same numbered radio twice cannot be handed out twice
	var r1 model.Item
	require.NoError(t, w.db.Where("code = ?", "Radio 1").First(&r1).Error)
	_, err = HandOut(w.g, HandOutRequest{UserID: w.mia.ID, Lines: []HandOutLine{{ItemID: r1.ID, Quantity: 1}, {ItemID: r1.ID, Quantity: 1}}})
	require.ErrorContains(t, err, "Line 2")
	w.db.Model(&model.Move{}).Where("kind = ?", model.MoveIssue).Count(&moves)
	require.EqualValues(t, 0, moves)

	// plain mistakes: no lines, a stranger, a switched-off account, an operation that is over
	_, err = HandOut(w.g, HandOutRequest{UserID: w.mia.ID})
	require.ErrorContains(t, err, "at least one")
	_, err = HandOut(w.g, HandOutRequest{UserID: 99999, Lines: []HandOutLine{{Name: "Vest", Quantity: 1}}})
	require.ErrorContains(t, err, "not found")
	sleeper := invUser(t, w.db, "sleeper")
	require.NoError(t, w.db.Model(&userModel.Users{}).Where("id = ?", sleeper.ID).Update("status", userModel.USER_STATUS_INACTIVE).Error)
	_, err = HandOut(w.g, HandOutRequest{UserID: sleeper.ID, Lines: []HandOutLine{{Name: "Vest", Quantity: 1}}})
	require.ErrorContains(t, err, "switched off")
	require.NoError(t, w.db.Table("operations").Where("id = ?", w.op.ID).Update("status", "completed").Error)
	_, err = HandOut(w.g, HandOutRequest{UserID: w.mia.ID, OperationID: w.op.ID, Lines: []HandOutLine{{Name: "Vest", Quantity: 1}}})
	require.ErrorContains(t, err, "not running")
	w.db.Model(&model.Move{}).Where("kind = ?", model.MoveIssue).Count(&moves)
	require.EqualValues(t, 0, moves)
	require.Equal(t, 20, vestsInStore(t, w))
}

func TestReturnFullPartialAndLostFromThePersonPage(t *testing.T) {
	w := newInvWorld(t)
	stockUp(t, w)
	_, err := HandOut(w.g, HandOutRequest{UserID: w.mia.ID, OperationID: w.op.ID, Lines: []HandOutLine{{Name: "Radio", Quantity: 2}, {Name: "Vest", Quantity: 6}}})
	require.NoError(t, err)

	pv, _ := PersonDesk(w.g, w.mia.ID)
	var vestLine, radioLine PersonHolding
	for _, h := range pv.Holding {
		if h.ItemName == "Vest" {
			vestLine = h
		} else if radioLine.ItemID == 0 {
			radioLine = h
		}
	}
	require.Equal(t, 6, vestLine.Quantity)
	require.Equal(t, model.KindTracked, radioLine.Kind)

	// part of the vests come back
	_, err = Return(w.g, ReturnRequest{ItemID: vestLine.ItemID, Quantity: 4, HolderType: model.HolderUser, HolderID: w.mia.ID, OperationID: vestLine.OperationID, Note: "two stayed"})
	require.NoError(t, err)
	pv, _ = PersonDesk(w.g, w.mia.ID)
	require.Equal(t, 4, pv.HoldingCount, "2 vests and 2 radios still out")
	for _, h := range pv.Holding {
		if h.ItemName == "Vest" {
			require.Equal(t, 2, h.Quantity)
			require.Equal(t, w.op.ID, h.OperationID, "the line stays under its operation")
		}
	}
	// more than she holds is refused in plain words
	_, err = Return(w.g, ReturnRequest{ItemID: vestLine.ItemID, Quantity: 3, HolderType: model.HolderUser, HolderID: w.mia.ID, OperationID: vestLine.OperationID})
	require.ErrorContains(t, err, "holds only 2")

	// a numbered radio comes back damaged; the other is lost
	_, err = Return(w.g, ReturnRequest{ItemID: radioLine.ItemID, Quantity: 1, HolderType: model.HolderUser, HolderID: w.mia.ID, OperationID: radioLine.OperationID, Condition: "damaged"})
	require.NoError(t, err)
	var other model.Item
	require.NoError(t, w.db.Where("code = ?", "Radio 2").First(&other).Error)
	_, err = MarkLost(w.g, ReturnRequest{ItemID: other.ID, Quantity: 1, HolderType: model.HolderUser, HolderID: w.mia.ID, OperationID: w.op.ID, Note: "left on a bus"})
	require.NoError(t, err)
	pv, _ = PersonDesk(w.g, w.mia.ID)
	require.Equal(t, 2, pv.HoldingCount, "only the 2 vests are left on her page: the lost radio is gone from it too")
	require.Len(t, pv.Holding, 1)

	// the rest of the vests, in full
	_, err = Return(w.g, ReturnRequest{ItemID: vestLine.ItemID, Quantity: 2, HolderType: model.HolderUser, HolderID: w.mia.ID, OperationID: vestLine.OperationID})
	require.NoError(t, err)
	pv, _ = PersonDesk(w.g, w.mia.ID)
	require.Empty(t, pv.Holding)
	require.Equal(t, 0, pv.HoldingCount)

	// "Earlier" lists what came back and what was lost, newest first, with the reason
	require.Len(t, pv.Earlier, 4)
	require.Equal(t, "returned", pv.Earlier[0].Outcome)
	outcomes := map[string]int{}
	var lostNote, damaged string
	for _, e := range pv.Earlier {
		outcomes[e.Outcome]++
		if e.Outcome == "lost" {
			lostNote = e.Note
		}
		if e.Condition != "" {
			damaged = e.ItemCode + ":" + e.Condition
		}
	}
	require.Equal(t, 3, outcomes["returned"])
	require.Equal(t, 1, outcomes["lost"])
	require.Equal(t, "left on a bus", lostNote)
	require.Equal(t, "Radio 1:damaged", damaged)

	// the books balance: 20 - 6 + 6 vests in the store, the lost radio is not in the store
	require.Equal(t, 20, vestsInStore(t, w))
}

func TestHandOutDeskIsForTheGuardianAndAdminOnly(t *testing.T) {
	w := newInvWorld(t)
	stockUp(t, w)
	_, err := PeopleDesk(w.outsider, "", false)
	require.ErrorContains(t, err, "only the Guardian")
	_, err = PeopleDesk(w.mia, "", false)
	require.Error(t, err)
	_, err = PersonDesk(w.outsider, w.mia.ID)
	require.Error(t, err)
	_, err = HandOutOptions(w.tom)
	require.Error(t, err)
	_, err = HandOut(w.outsider, HandOutRequest{UserID: w.mia.ID, Lines: []HandOutLine{{Name: "Vest", Quantity: 1}}})
	require.Error(t, err)
	var moves int64
	w.db.Model(&model.Move{}).Where("kind = ?", model.MoveIssue).Count(&moves)
	require.EqualValues(t, 0, moves)

	// the Admin can do all of it
	rows, err := PeopleDesk(w.admin, "", false)
	require.NoError(t, err)
	require.NotEmpty(t, rows)
	_, err = HandOut(w.admin, HandOutRequest{UserID: w.mia.ID, Lines: []HandOutLine{{Name: "Vest", Quantity: 1}}})
	require.NoError(t, err)
	pv, err := PersonDesk(w.admin, w.mia.ID)
	require.NoError(t, err)
	require.Equal(t, 1, pv.HoldingCount)
	_, err = PersonDesk(w.admin, 424242)
	require.ErrorContains(t, err, "not found")
}

func TestHandOutOptionsShowTheStoreAndWhichNumbersAreFree(t *testing.T) {
	w := newInvWorld(t)
	stockUp(t, w)
	_, err := HandOut(w.g, HandOutRequest{UserID: w.mia.ID, Lines: []HandOutLine{{Name: "Radio", Quantity: 1}}})
	require.NoError(t, err)
	// a damaged radio is not offered
	require.NoError(t, w.db.Model(&model.Item{}).Where("code = ?", "Radio 2").Update("condition", model.CondDamaged).Error)
	opts, err := HandOutOptions(w.g)
	require.NoError(t, err)
	var radio, vest *HandOutItem
	for i := range opts.Items {
		switch opts.Items[i].Name {
		case "Radio":
			radio = &opts.Items[i]
		case "Vest":
			vest = &opts.Items[i]
		}
	}
	require.NotNil(t, radio)
	require.NotNil(t, vest)
	require.Equal(t, 2, radio.InStore, "4 radios: 1 out, 1 damaged")
	require.Len(t, radio.Codes, 2)
	require.Equal(t, "Radio 3", radio.Codes[0].Code)
	require.Equal(t, 20, vest.InStore)
	require.NotZero(t, vest.ItemID)
	require.Len(t, opts.Operations, 1)
	require.Equal(t, "Ops Alpha", opts.Operations[0].Name)
}

func TestTakeEverythingBackInOneActionOrNotAtAll(t *testing.T) {
	w := newInvWorld(t)
	stockUp(t, w)
	_, err := HandOut(w.g, HandOutRequest{UserID: w.mia.ID, Lines: []HandOutLine{{Name: "Radio", Quantity: 2}, {Name: "Vest", Quantity: 6}}})
	require.NoError(t, err)
	pv, _ := PersonDesk(w.g, w.mia.ID)
	var lines []ReturnManyLine
	for _, h := range pv.Holding {
		lines = append(lines, ReturnManyLine{ItemID: h.ItemID, Quantity: h.Quantity, OperationID: h.OperationID})
	}

	// one line asks for more than she holds: nothing at all is taken back
	bad := append([]ReturnManyLine{}, lines...)
	bad[len(bad)-1].Quantity += 5
	_, err = ReturnMany(w.g, ReturnManyRequest{UserID: w.mia.ID, Lines: bad})
	require.ErrorContains(t, err, "Nothing was taken back")
	pv, _ = PersonDesk(w.g, w.mia.ID)
	require.Equal(t, 8, pv.HoldingCount)

	// the right lines: all back in one action, one Undo
	res, err := ReturnMany(w.g, ReturnManyRequest{UserID: w.mia.ID, Lines: lines, Note: "end of shift"})
	require.NoError(t, err)
	require.Contains(t, res.Message, "Took back")
	pv, _ = PersonDesk(w.g, w.mia.ID)
	require.Equal(t, 0, pv.HoldingCount)
	require.Equal(t, 20, vestsInStore(t, w))
	group := res.Moves[0].GroupID
	for _, m := range res.Moves {
		require.Equal(t, group, m.GroupID)
	}
	_, err = Undo(w.g, res.Moves[0].ID)
	require.NoError(t, err)
	pv, _ = PersonDesk(w.g, w.mia.ID)
	require.Equal(t, 8, pv.HoldingCount, "the undo put everything back in her hands")

	_, err = ReturnMany(w.g, ReturnManyRequest{UserID: w.mia.ID})
	require.ErrorContains(t, err, "at least one")
	_, err = ReturnMany(w.outsider, ReturnManyRequest{UserID: w.mia.ID, Lines: lines})
	require.Error(t, err)
	_, err = ReturnMany(w.admin, ReturnManyRequest{UserID: w.mia.ID, Lines: lines, Condition: "damaged"})
	require.NoError(t, err)
}

func TestCollectedInPersonIsReceivedAtOnce(t *testing.T) {
	w := newInvWorld(t)
	stockUp(t, w)
	res, err := HandOut(w.g, HandOutRequest{UserID: w.mia.ID, InPerson: true, Lines: []HandOutLine{{Name: "Radio", Quantity: 1}, {Name: "Vest", Quantity: 2}}})
	require.NoError(t, err)
	require.Contains(t, res.Message, "Collected in person")
	for _, m := range res.Moves {
		require.NotNil(t, m.ConfirmedAt)
		require.Equal(t, "in_person", m.ConfirmMethod)
	}
	// never pending for the person, and no notice was sent to them
	pend, err := PendingHandovers(w.mia)
	require.NoError(t, err)
	require.Empty(t, pend)
	var n int64
	w.db.Model(&notificationsModel.Notification{}).Where("user_id = ?", w.mia.ID).Count(&n)
	require.EqualValues(t, 0, n)
	// the person page shows it as received, recorded by the Guardian
	pv, _ := PersonDesk(w.g, w.mia.ID)
	require.Equal(t, 0, pv.WaitingCount)
	require.Len(t, pv.Holding, 2)
	for _, h := range pv.Holding {
		require.True(t, h.Confirmed)
		require.Equal(t, "in_person", h.ConfirmMethod)
		require.Equal(t, "guardian T", h.RecordedBy)
	}
	rows, _ := PeopleDesk(w.g, "mia", true)
	require.Equal(t, 0, rows[0].Waiting)
	// the Guardian's word is written to the audit trail
	require.Eventually(t, func() bool {
		var a int64
		w.db.Model(&userModel.Audit{}).Where("details LIKE ?", "%vouched%").Count(&a)
		return a >= 1
	}, 2*time.Second, 20*time.Millisecond)

	// the single-item issue can do the same
	_, err = Issue(w.g, IssueRequest{Name: "Vest", Quantity: 1, HolderType: model.HolderUser, HolderID: w.tom.ID, InPerson: true})
	require.NoError(t, err)
	pend, _ = PendingHandovers(w.tom)
	require.Empty(t, pend)

	// the normal path is unchanged: waiting for the person, a notice sent
	_, err = HandOut(w.g, HandOutRequest{UserID: w.tom.ID, Lines: []HandOutLine{{Name: "Vest", Quantity: 1}}})
	require.NoError(t, err)
	pend, _ = PendingHandovers(w.tom)
	require.Len(t, pend, 1)
	pv, _ = PersonDesk(w.g, w.tom.ID)
	require.Equal(t, 2, pv.WaitingCount, "the vest line (2) follows its latest hand-over, which waits")

	// only the Guardian or the Admin can record it
	_, err = HandOut(w.outsider, HandOutRequest{UserID: w.mia.ID, InPerson: true, Lines: []HandOutLine{{Name: "Vest", Quantity: 1}}})
	require.Error(t, err)
	_, err = Issue(w.mia, IssueRequest{Name: "Vest", Quantity: 1, HolderType: model.HolderUser, HolderID: w.mia.ID, InPerson: true})
	require.Error(t, err)
	_, err = HandOut(w.admin, HandOutRequest{UserID: w.mia.ID, InPerson: true, Lines: []HandOutLine{{Name: "Vest", Quantity: 1}}})
	require.NoError(t, err)
}
