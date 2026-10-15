package usecase

import (
	"testing"
	"time"

	"github.com/ksf-service/pkg/inventory/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

func rosterOn(t *testing.T, w invWorld, u userModel.Users, role string, lead bool) {
	require.NoError(t, w.db.Create(&srModel.SpecialRoleAssignment{UserID: u.ID, OperationID: w.op.ID, Role: srModel.SpecialRole(role), AssignedByID: w.admin.ID, IsLead: lead}).Error)
}

func notifCount(w invWorld, u userModel.Users) int64 {
	var n int64
	w.db.Model(&notificationsModel.Notification{}).Where("user_id = ?", u.ID).Count(&n)
	return n
}

func TestRequestsFromTheOperationAreDecidedByTheGuardian(t *testing.T) {
	w := newInvWorld(t)
	_, err := AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 30, Kind: "counted"})
	require.NoError(t, err)
	_, err = AddStock(w.g, AddStockRequest{Name: "Radio", Quantity: 2, Kind: "tracked"})
	require.NoError(t, err)

	// a plain person cannot ask; the Gideon (Tom) can
	_, err = CreateRequest(w.mia, w.op.ID, []LineIn{{"Vest", 5}}, "")
	require.ErrorContains(t, err, "you can ask for equipment for an operation you are on")
	_, err = CreateRequest(w.tom, w.op.ID, []LineIn{{"Submarine", 1}}, "")
	require.ErrorContains(t, err, "no item called")
	rq, err := CreateRequest(w.tom, w.op.ID, []LineIn{{"Vest", 20}, {"Radio", 5}}, "for the gate team")
	require.NoError(t, err)
	require.Equal(t, 2, rq.Lines[1].Available, "the request shows what the store can give")
	require.EqualValues(t, 1, notifCount(w, w.g), "the Guardian is told")

	// the requester sees only their own, the Guardian sees all
	mine, _ := ListRequests(w.tom, "")
	require.Len(t, mine, 1)
	other, _ := ListRequests(w.mia, "")
	require.Len(t, other, 0)

	// only the Guardian decides
	_, err = DecideRequest(w.tom, rq.ID, true, "")
	require.Error(t, err)
	res, err := DecideRequest(w.g, rq.ID, true, "")
	require.NoError(t, err)
	require.Contains(t, res.Message, "20 Vest")
	require.Contains(t, res.Message, "2 Radio")
	require.Contains(t, res.Message, "3 more Radio still to come")
	hs, _ := OperationHoldings(w.tom, w.op.ID)
	require.Len(t, hs, 3, "20 vests and two radios are now with the operation")
	_, err = DecideRequest(w.g, rq.ID, false, "")
	require.ErrorContains(t, err, "already been decided")
	require.EqualValues(t, 1, notifCount(w, w.tom), "the Gideon is told the outcome")
}

func TestKitsSizeThemselvesToTheRoster(t *testing.T) {
	w := newInvWorld(t)
	rosterOn(t, w, w.mia, "access_control", false)
	rosterOn(t, w, w.tom, "traffic_unit", false)
	rosterOn(t, w, w.outsider, "access_control", true)
	for _, a := range []AddStockRequest{{Name: "Vest", Quantity: 10, Kind: "counted"}, {Name: "Radio", Quantity: 2, Kind: "tracked"}, {Name: "Torch", Quantity: 10, Kind: "counted"}} {
		_, err := AddStock(w.g, a)
		require.NoError(t, err)
	}
	_, err := SaveKit(w.g, "Access Control kit", "access_control", []LineIn{{"Vest", 1}, {"Radio", 1}, {"Torch", 1}})
	require.NoError(t, err)
	plan, err := PlanKit(w.g, "access control kit", w.op.ID, nil)
	require.NoError(t, err)
	require.Equal(t, 2, plan.People, "only the Access Control members of the roster get it")
	require.Empty(t, plan.Short)

	res, err := IssueKit(w.g, "Access Control kit", w.op.ID, nil, "")
	require.NoError(t, err)
	require.Contains(t, res.Message, "2 people")
	items, _ := ListItems(w.g, "", "")
	byName := map[string]ItemView{}
	for _, i := range items {
		if i.Kind == model.KindCounted {
			byName[i.Name] = i
		}
	}
	require.Equal(t, 8, byName["Vest"].OnHand)
	require.Equal(t, 8, byName["Torch"].OnHand)
	// both radios are out; one undo reverses the whole kit
	require.EqualValues(t, 1, notifCount(w, w.mia), "one notice to confirm, not one per item")
	_, err = Undo(w.g, res.Moves[0].ID)
	require.NoError(t, err)
	items, _ = ListItems(w.g, "", "")
	for _, i := range items {
		require.Equal(t, 0, i.Out, "everything of the kit is back after one undo")
	}

	// short stock: nothing at all is issued
	_, err = AddStock(w.g, AddStockRequest{Name: "Whistle", Quantity: 1, Kind: "counted"})
	require.NoError(t, err)
	_, err = SaveKit(w.g, "Whistle kit", "", []LineIn{{"Whistle", 1}})
	require.NoError(t, err)
	_, err = IssueKit(w.g, "Whistle kit", w.op.ID, nil, "")
	require.ErrorContains(t, err, "Whistle: need 3, only 1 available")
	items, _ = ListItems(w.g, "whistle", "")
	require.Equal(t, 1, items[0].OnHand)
}

func TestReadinessUsesRulesAndPastOperations(t *testing.T) {
	w := newInvWorld(t)
	rosterOn(t, w, w.mia, "access_control", false)
	rosterOn(t, w, w.outsider, "access_control", false)
	for _, a := range []AddStockRequest{{Name: "Vest", Quantity: 3, Kind: "counted"}, {Name: "Radio", Quantity: 1, Kind: "tracked"}} {
		_, err := AddStock(w.g, a)
		require.NoError(t, err)
	}
	// 3 people on the operation (two on the roster and Tom the Gideon)
	_, err := SaveNeedRule(w.g, "Radio", 1, 2)
	require.NoError(t, err)
	r, err := ReadinessFor(w.g, w.op.ID)
	require.NoError(t, err)
	require.Equal(t, 3, r.People)
	require.False(t, r.Ready)
	var radio ReadyLine
	for _, l := range r.Lines {
		if l.Name == "Radio" {
			radio = l
		}
	}
	require.Equal(t, 2, radio.Need, "1 radio per 2 people for 3 people")
	require.Equal(t, 1, radio.Short)
	require.Contains(t, r.Summary, "short of: 1 Radio")

	// history: a finished operation of 2 people used 4 vests = 2 each; so 3 people need 6, the store has 3
	old := w.op
	old.ID, old.Name, old.Status = 0, "Old Op", "completed"
	require.NoError(t, w.db.Create(&old).Error)
	require.NoError(t, w.db.Create(&srModel.SpecialRoleAssignment{UserID: w.mia.ID, OperationID: old.ID, Role: "access_control", AssignedByID: w.admin.ID}).Error)
	require.NoError(t, w.db.Create(&srModel.SpecialRoleAssignment{UserID: w.outsider.ID, OperationID: old.ID, Role: "access_control", AssignedByID: w.admin.ID}).Error)
	var vest model.Item
	require.NoError(t, w.db.Where("code = ?", "Vest").First(&vest).Error)
	require.NoError(t, w.db.Create(&model.Move{ItemID: vest.ID, Kind: model.MoveIssue, Quantity: 4, HolderDelta: 4, HolderType: "user", HolderID: w.mia.ID, OperationID: old.ID, ActorID: w.g.ID, CreatedAt: time.Now()}).Error)
	r, err = ReadinessFor(w.g, w.op.ID)
	require.NoError(t, err)
	for _, l := range r.Lines {
		if l.Name == "Vest" {
			require.Equal(t, "history", l.Source)
			require.Equal(t, 6, l.Need)
			require.Equal(t, 3, l.Short)
		}
	}
	// the Gideon may check his own operation, nobody else
	_, err = ReadinessFor(w.tom, w.op.ID)
	require.NoError(t, err)
	_, err = ReadinessFor(w.mia, w.op.ID)
	require.Error(t, err)
}

func TestCollectBackChaseAndEscalation(t *testing.T) {
	w := newInvWorld(t)
	lead := invUser(t, w.db, "lead")
	rosterOn(t, w, lead, "access_control", true)
	rosterOn(t, w, w.mia, "access_control", false)
	_, err := AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 10, Kind: "counted"})
	require.NoError(t, err)
	_, err = Issue(w.g, IssueRequest{Name: "Vest", Quantity: 3, HolderType: "user", HolderID: w.mia.ID, OperationID: w.op.ID,
		DueAt: time.Now().AddDate(0, 0, -1).Format("2006-01-02")})
	require.NoError(t, err)
	_, err = Issue(w.g, IssueRequest{Name: "Vest", Quantity: 2, HolderType: "operation", HolderID: w.op.ID, OperationID: w.op.ID})
	require.NoError(t, err)
	_, err = Return(w.g, ReturnRequest{Name: "Vest", Quantity: 1, HolderType: "user", HolderID: w.mia.ID})
	require.NoError(t, err)

	st, err := CollectBack(w.tom, w.op.ID, false)
	require.NoError(t, err)
	require.Equal(t, 5, st.Issued)
	require.Equal(t, 1, st.Back)
	require.Equal(t, 4, st.Out)
	require.Contains(t, st.Message, "1 of 5 items")
	_, err = CollectBack(w.tom, w.op.ID, true)
	require.Error(t, err, "only the Guardian chases")

	before := notifCount(w, w.mia)
	res, err := CollectBack(w.g, w.op.ID, true)
	require.NoError(t, err)
	require.Equal(t, 1, res.Escalated, "Mia's overdue vests are also told to her team lead")
	require.Equal(t, before+1, notifCount(w, w.mia))
	require.EqualValues(t, 1, notifCount(w, lead))
	require.EqualValues(t, 1, notifCount(w, w.tom), "the Gideon is told what the operation still holds")
}

func TestGuidedStockTakeExplainsDifferences(t *testing.T) {
	w := newInvWorld(t)
	_, err := AddStock(w.g, AddStockRequest{Name: "Cone", Quantity: 20, Kind: "counted"})
	require.NoError(t, err)
	_, err = Issue(w.g, IssueRequest{Name: "Cone", Quantity: 5, HolderType: "user", HolderID: w.mia.ID})
	require.NoError(t, err)
	diffs, err := CompareCount(w.g, []CountIn{{"cone", 13}})
	require.NoError(t, err)
	require.Equal(t, 15, diffs[0].Expected)
	require.Equal(t, -2, diffs[0].Difference)
	require.Contains(t, diffs[0].Explain, "5 with mia T")
	msg, err := ApplyStockTake(w.g, []CountIn{{"Cone", 13}}, "Main store", "monthly")
	require.NoError(t, err)
	require.Contains(t, msg, "corrected for 1 item")
	items, _ := ListItems(w.g, "", "")
	require.Equal(t, 13, items[0].OnHand)
	msg, _ = ApplyStockTake(w.g, []CountIn{{"Cone", 13}}, "", "")
	require.Contains(t, msg, "matches the records")
}

func TestForecastPatternsAndWhereIs(t *testing.T) {
	w := newInvWorld(t)
	_, err := AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 40, Kind: "counted"})
	require.NoError(t, err)
	var vest model.Item
	require.NoError(t, w.db.Where("code = ?", "Vest").First(&vest).Error)
	// two past operations used 30 and 10 vests: 20 each; 40 left is two more operations
	for _, n := range []int{30, 10} {
		op := w.op
		op.ID, op.Name = 0, "Past "+time.Now().Format("150405.000000")+string(rune(65+n%26))
		require.NoError(t, w.db.Create(&op).Error)
		require.NoError(t, w.db.Create(&model.Move{ItemID: vest.ID, Kind: model.MoveIssue, Quantity: n, HolderDelta: n, HolderType: "user", HolderID: w.mia.ID, OperationID: op.ID, ActorID: w.g.ID, CreatedAt: time.Now().AddDate(0, 0, -20)}).Error)
	}
	f, err := Forecast(w.g, "vest")
	require.NoError(t, err)
	require.InDelta(t, 20.0, f.PerOperation, 0.01)
	require.Contains(t, f.Message, "about 20 each time (2 operations)")
	_, err = Forecast(w.g, "submarine")
	require.Error(t, err)

	// find it through the person: radio 1 is with Mia, who shared a location 3 minutes ago, at the venue
	_, err = AddStock(w.g, AddStockRequest{Name: "Radio", Quantity: 1, Kind: "tracked"})
	require.NoError(t, err)
	lat, lng, rad := 6.5, 3.3, uint(150)
	require.NoError(t, w.db.Model(&w.op).Updates(map[string]interface{}{"venue_latitude": lat, "venue_longitude": lng, "venue_radius_m": rad}).Error)
	loc := userModel.CurrentLocation{Latitude: 6.5002, Longitude: 3.3001, UpdatedAt: time.Now().Add(-3 * time.Minute)}
	require.NoError(t, w.db.Create(&loc).Error)
	require.NoError(t, w.db.Model(&userModel.Users{}).Where("id = ?", w.mia.ID).Update("current_location_id", loc.ID).Error)
	_, err = Issue(w.g, IssueRequest{Name: "Radio 1", Quantity: 1, HolderType: "user", HolderID: w.mia.ID, OperationID: w.op.ID})
	require.NoError(t, err)
	where, err := WhereIs(w.g, "radio 1")
	require.NoError(t, err)
	require.Contains(t, where[0].Message, "Radio 1 is with mia T, last seen 3 minutes ago, at the venue")
}

func TestOnlyTheReceiverConfirmsAHandover(t *testing.T) {
	w := newInvWorld(t)
	_, err := AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 5, Kind: "counted"})
	require.NoError(t, err)
	iss, err := Issue(w.g, IssueRequest{Name: "Vest", Quantity: 2, HolderType: "user", HolderID: w.mia.ID})
	require.NoError(t, err)
	p, _ := PendingHandovers(w.mia)
	require.Len(t, p, 1)
	require.Contains(t, p[0].Text, "2 Vest")
	other, _ := PendingHandovers(w.tom)
	require.Len(t, other, 0)

	_, err = ConfirmHandover(w.tom, iss.Moves[0].ID, "pin", nil, nil)
	require.ErrorContains(t, err, "only the person it was issued to")
	_, err = ConfirmHandover(w.mia, iss.Moves[0].ID, "none", nil, nil)
	require.ErrorContains(t, err, "fingerprint or your phone PIN")
	_, err = ConfirmHandover(w.mia, iss.Moves[0].ID, "biometric", nil, nil)
	require.NoError(t, err)
	_, err = ConfirmHandover(w.mia, iss.Moves[0].ID, "biometric", nil, nil)
	require.ErrorContains(t, err, "already confirmed")
	p, _ = PendingHandovers(w.mia)
	require.Len(t, p, 0)
	require.EqualValues(t, 1, notifCount(w, w.g), "the Guardian is told it was confirmed")
}

// A handover that was partly given back asks the person to confirm only what they still hold.
func TestPartlyReturnedHandoverShowsWhatIsLeft(t *testing.T) {
	w := newInvWorld(t)
	_, err := AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 10, Kind: "counted"})
	require.NoError(t, err)
	_, err = Issue(w.g, IssueRequest{Name: "Vest", Quantity: 6, HolderType: "user", HolderID: w.mia.ID})
	require.NoError(t, err)
	p, _ := PendingHandovers(w.mia)
	require.Len(t, p, 1)
	require.Contains(t, p[0].Text, "6 Vest")

	_, err = Return(w.g, ReturnRequest{Name: "Vest", Quantity: 2, HolderType: model.HolderUser, HolderID: w.mia.ID})
	require.NoError(t, err)
	p, _ = PendingHandovers(w.mia)
	require.Len(t, p, 1)
	require.Contains(t, p[0].Text, "4 Vest", "only the 4 still held are asked about")
	require.NotContains(t, p[0].Text, "6 Vest")
}

func TestGuardianIsToldWhenAnOperationEndsWithEquipmentStillOut(t *testing.T) {
	w := newInvWorld(t)
	_, err := AddStock(w.g, AddStockRequest{Name: "Vest", Quantity: 10, Kind: "counted"})
	require.NoError(t, err)
	OperationEnded(w.op.ID)
	require.EqualValues(t, 0, notifCount(w, w.g), "nothing is out, so nothing to say")
	_, err = Issue(w.g, IssueRequest{Name: "Vest", Quantity: 3, HolderType: "operation", HolderID: w.op.ID, OperationID: w.op.ID})
	require.NoError(t, err)
	OperationEnded(w.op.ID)
	require.EqualValues(t, 1, notifCount(w, w.g))
}
