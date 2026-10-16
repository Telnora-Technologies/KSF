package usecase

// Equipment requests. A Gideon, a team lead or any field officer on the operation asks for what it needs; the Guardian approves (the
// things in stock are issued to the operation at once) or refuses. The Admin can ask and decide too.

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/pkg/inventory/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"gorm.io/gorm"
)

type LineIn struct {
	Name     string `json:"name"`
	Quantity int    `json:"quantity"`
}

type RequestLineView struct {
	Name      string `json:"name"`
	Quantity  int    `json:"quantity"`
	Available int    `json:"available"` // in the store and in good order right now
}

type RequestView struct {
	model.Request
	OperationName string            `json:"operation_name"`
	RequesterName string            `json:"requester_name"`
	Lines         []RequestLineView `json:"lines"`
	// HandedToRequester: the approved things were given straight to the person who asked (they confirm them on
	// their home screen), not left with the operation. Worked out from the ledger, so it is always what really happened.
	HandedToRequester bool `json:"handed_to_requester"`
	// Received: the requester pressed "I received it" (only for things left with the operation).
	Received bool `json:"received"`
}

// askingRosterRoles are the field roles whose people may ask for equipment (M&E, the Secretary and the
// Guardian do not ask).
var askingRosterRoles = []string{
	string(userModel.ROLE_ACCESS_CONTROL),
	string(userModel.ROLE_QUICK_RESPONSE),
	string(userModel.ROLE_CROWD_CONTROL),
	string(userModel.ROLE_SURVEILLANCE),
	string(userModel.ROLE_TRAFFIC_UNIT),
}

// canAskFor: the Admin may ask for any operation. Otherwise a person may ask for an operation they command
// (Gideon), lead a team on, or are on the roster of in a field role (Access Control, QRF, Crowd Control,
// Surveillance, Traffic). The Guardian decides requests, so the Guardian does not make them.
func canAskFor(db *gorm.DB, actor userModel.Users, opID uint) bool {
	if userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return true
	}
	// The Guardian role itself never asks (the Inventory hat is not a roster hat, so RosterApplies is false below). A
	// person who is the Guardian AND is rostered on an operation can ask when acting as that field role
	// (2026-10-16: holding Inventory used to hide the card from every other role they held).
	// Wearing a hat (Assistant, Guide, Tutor): only the Gideon hat and the field-role hats can ask, each for its own place.
	if !actor.RosterApplies() {
		return false
	}
	var n int64
	if actor.GideonApplies() {
		db.Table("operations").Where("id = ? AND gideon_id = ?", opID, actor.ID).Count(&n)
		if n > 0 {
			return true
		}
	}
	q := db.Table("special_role_assignments").Where("operation_id = ? AND user_id = ? AND (is_lead = ? OR role IN ?)", opID, actor.ID, true, askingRosterRoles).
		Where("role <> ?", string(userModel.ROLE_MONITORING))
	if actor.ActingRole != "" {
		q = q.Where("role = ?", string(actor.ActingRole))
	}
	q.Count(&n)
	return n > 0
}

// AskOperation is an operation the person may ask for equipment for.
type AskOperation struct {
	ID     uint   `json:"id"`
	Name   string `json:"name"`
	Status string `json:"status"`
}

// AskableOperations are the running or coming-up operations the person may ask for equipment for (all of them
// for the Admin; none for the Guardian, who decides).
func AskableOperations(actor userModel.Users) []AskOperation {
	db := dbh()
	out := []AskOperation{}
	var ops []AskOperation
	db.Table("operations").Select("id, name, status").Where("status IN ?",[]string{"active", "scheduled"}).Order("id").Scan(&ops)
	for _, o := range ops {
		if canAskFor(db, actor, o.ID) {
			out = append(out, o)
		}
	}
	return out
}

// StoreItemNames are the names of the things the store keeps (names only, no counts or codes), so anyone who may
// ask for equipment can pick from them.
func StoreItemNames() []string {
	db := dbh()
	var names []string
	db.Model(&model.Item{}).Where("active = ?", true).Distinct().Order("name").Pluck("name", &names)
	seen := map[string]bool{}
	out := []string{}
	for _, n := range names {
		k := strings.ToLower(n)
		if n == "" || seen[k] {
			continue
		}
		seen[k] = true
		out = append(out, n)
	}
	return out
}

// interestedPeople are who get a quiet "for your information" about a request: the operation's Gideon and the
// team lead(s) of the requester's team. Never the requester, and never the Guardian (who has the real
// notification).
func interestedPeople(db *gorm.DB, requesterID, opID uint, skip []uint) []uint {
	var ids []uint
	var gid uint
	db.Table("operations").Select("gideon_id").Where("id = ?", opID).Scan(&gid)
	if gid > 0 {
		ids = append(ids, gid)
	}
	var roles []string
	db.Table("special_role_assignments").Where("operation_id = ? AND user_id = ?", opID, requesterID).Pluck("role", &roles)
	var iAmLead int64
	db.Table("special_role_assignments").Where("operation_id = ? AND user_id = ? AND is_lead = ?", opID, requesterID, true).Count(&iAmLead)
	if len(roles) > 0 && iAmLead == 0 {
		var leads []uint
		db.Table("special_role_assignments").Where("operation_id = ? AND is_lead = ? AND role IN ?", opID, true, roles).Pluck("user_id", &leads)
		ids = append(ids, leads...)
	}
	seen := map[uint]bool{requesterID: true}
	for _, s := range skip {
		seen[s] = true
	}
	out := []uint{}
	for _, id := range ids {
		if id == 0 || seen[id] {
			continue
		}
		seen[id] = true
		out = append(out, id)
	}
	return out
}

// availableByName is how many of a named thing could be issued right now: the counted amount in the store, or
// the numbered single items that are in the store and in good order.
func availableByName(db *gorm.DB, name string) int {
	var items []model.Item
	db.Where("LOWER(name) = ? AND active = ?", strings.ToLower(name), true).Find(&items)
	total := 0
	for _, it := range items {
		have := onHandOf(db, it.ID)
		if it.Kind == model.KindTracked {
			if it.Condition != model.CondGood || (it.ServiceEveryDays > 0 && it.LastServicedAt != nil && time.Now().After(it.LastServicedAt.AddDate(0, 0, it.ServiceEveryDays))) {
				continue
			}
			if have > 0 {
				total++
			}
			continue
		}
		if have > 0 {
			total += have
		}
	}
	return total
}

func nameKnown(db *gorm.DB, name string) bool {
	var n int64
	db.Model(&model.Item{}).Where("LOWER(name) = ? AND active = ?", strings.ToLower(trim(name, 80)), true).Count(&n)
	return n > 0
}

func guardianIDs(db *gorm.DB) []uint {
	var ids []uint
	db.Raw(`SELECT DISTINCT ur.user_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id AND r.name = ?
		JOIN users u ON u.id = ur.user_id AND u.deleted_at IS NULL`, string(userModel.ROLE_INVENTORY)).Scan(&ids)
	return ids
}

func notifyUsers(ids []uint, title, body, refType string, refID uint) {
	rid := refID
	for _, id := range ids {
		_, _ = notificationsUsecase.CreateNotification(id, notificationsModel.NotifOperationalUpdate, title, body, refType, &rid)
	}
}

// CreateRequest asks the Guardian for equipment for an operation.
func CreateRequest(actor userModel.Users, opID uint, lines []LineIn, note string) (RequestView, error) {
	db := dbh()
	if !canAskFor(db, actor, opID) {
		return RequestView{}, errors.New("you can ask for equipment for an operation you are on. This one is not yours")
	}
	var op struct{ Name, Status string }
	db.Table("operations").Select("name, status").Where("id = ?", opID).Scan(&op)
	if op.Name == "" || (op.Status != "active" && op.Status != "scheduled") {
		return RequestView{}, errors.New("that operation is not running or coming up")
	}
	if len(lines) == 0 {
		return RequestView{}, errors.New("say what you need")
	}
	merged := map[string]int{}
	var order []string
	for _, l := range lines {
		n := trim(l.Name, 80)
		if n == "" || l.Quantity < 1 || l.Quantity > 100000 {
			return RequestView{}, errors.New("each thing needs a name and a quantity of at least 1")
		}
		if !nameKnown(db, n) {
			return RequestView{}, fmt.Errorf("the store has no item called %q", n)
		}
		key := strings.ToLower(n)
		if _, ok := merged[key]; !ok {
			order = append(order, n)
		}
		merged[key] += l.Quantity
	}
	req := model.Request{OperationID: opID, RequesterID: actor.ID, Status: model.ReqRequested, Note: trim(note, 255)}
	err := db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&req).Error; err != nil {
			return err
		}
		for _, n := range order {
			if err := tx.Create(&model.RequestLine{RequestID: req.ID, Name: n, Quantity: merged[strings.ToLower(n)]}).Error; err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return RequestView{}, errors.New("could not save the request")
	}
	who := strings.TrimSpace(actor.Firstname + " " + actor.Lastname)
	guardians := guardianIDs(db)
	notifyUsers(guardians, "Equipment request", fmt.Sprintf("%s asked for equipment for %s. Open Requests to decide.", who, op.Name), "inventory_request", req.ID)
	var asked []string
	for _, n := range order {
		asked = append(asked, fmt.Sprintf("%d %s", merged[strings.ToLower(n)], n))
	}
	notifyUsers(interestedPeople(db, actor.ID, opID, guardians), "Equipment asked for",
		fmt.Sprintf("%s asked for equipment for %s: %s. The Guardian will decide. Nothing is needed from you.", who, op.Name, strings.Join(asked, ", ")), "inventory_request", req.ID)
	audit(actor, fmt.Sprintf("inventory: asked for equipment for %s (request #%d)", op.Name, req.ID))
	return requestView(db, req), nil
}

// withoutStock hides how much is in the store: only the Guardian and the Admin need that.
func withoutStock(v RequestView) RequestView {
	for i := range v.Lines {
		v.Lines[i].Available = 0
	}
	return v
}

func requestView(db *gorm.DB, r model.Request) RequestView {
	v := RequestView{Request: r}
	db.Table("operations").Select("name").Where("id = ?", r.OperationID).Scan(&v.OperationName)
	v.RequesterName = personName(db, r.RequesterID)
	var lines []model.RequestLine
	db.Where("request_id = ?", r.ID).Order("id").Find(&lines)
	for _, l := range lines {
		v.Lines = append(v.Lines, RequestLineView{Name: l.Name, Quantity: l.Quantity, Available: availableByName(db, l.Name)})
	}
	if v.Lines == nil {
		v.Lines = []RequestLineView{}
	}
	if r.Status == model.ReqIssued {
		var n int64
		db.Model(&model.Move{}).Where("kind = ? AND holder_type = ? AND holder_id = ? AND note = ? AND undone_by IS NULL",
			model.MoveIssue, model.HolderUser, r.RequesterID, "request #"+fmt.Sprint(r.ID)).Count(&n)
		v.HandedToRequester = n > 0
	}
	v.Received = r.ReceivedAt != nil
	return v
}

// ListRequests: the Guardian and Admin see every request; anyone else sees only the ones they made. With
// mineOnly the Guardian and Admin also get just their own (for the "My requests" list).
func ListRequests(actor userModel.Users, status string, mineOnly ...bool) ([]RequestView, error) {
	db := dbh()
	q := db.Model(&model.Request{}).Order("id DESC").Limit(100)
	if !IsGuardian(actor) || (len(mineOnly) > 0 && mineOnly[0]) {
		q = q.Where("requester_id = ?", actor.ID)
	}
	if status != "" {
		q = q.Where("status = ?", status)
	}
	var rows []model.Request
	if err := q.Find(&rows).Error; err != nil {
		return nil, errors.New("could not load the requests")
	}
	out := make([]RequestView, 0, len(rows))
	for _, r := range rows {
		v := requestView(db, r)
		if !IsGuardian(actor) {
			v = withoutStock(v)
		}
		out = append(out, v)
	}
	return out, nil
}

type DecideResult struct {
	Request RequestView `json:"request"`
	Message string      `json:"message"`
	Issued  []string    `json:"issued"`
	Short   []string    `json:"short"`
}

// DecideRequest refuses a request, or approves it: what is in the store is issued at once; what is not available
// is listed back as still to come. Normally it is issued to the operation. With handToRequester (the Guardian's
// tick-box, off unless asked, ignored on a refusal) it is issued straight to the person who asked, with the
// operation recorded on the move: the person holds it (and sees the "Confirm your equipment" card), the operation
// does not also hold it, and nothing is counted twice. If that person cannot hold equipment (switched off or
// deleted) the request is still approved the normal way and the message says so.
func DecideRequest(actor userModel.Users, id uint, approve bool, note string, handToRequester ...bool) (DecideResult, error) {
	if err := requireGuardian(actor); err != nil {
		return DecideResult{}, err
	}
	db := dbh()
	var req model.Request
	if err := db.First(&req, id).Error; err != nil {
		return DecideResult{}, errors.New("that request was not found")
	}
	if req.Status != model.ReqRequested {
		return DecideResult{}, errors.New("that request has already been decided")
	}
	now := time.Now()
	var res DecideResult
	if !approve {
		req.Status, req.DecidedByID, req.DecidedAt, req.DecisionNote = model.ReqRefused, actor.ID, &now, trim(note, 255)
		db.Save(&req)
		res.Message = "The request was refused."
		notifyUsers([]uint{req.RequesterID}, "Equipment request refused", "Your equipment request was refused. "+trim(note, 200), "inventory_request", req.ID)
		audit(actor, fmt.Sprintf("inventory: refused request #%d", req.ID))
		res.Request = requestView(db, req)
		return res, nil
	}
	var lines []model.RequestLine
	db.Where("request_id = ?", req.ID).Order("id").Find(&lines)
	toPerson := len(handToRequester) > 0 && handToRequester[0]
	cannotHand := ""
	if toPerson {
		var who struct {
			ID     uint
			Status string
		}
		db.Table("users").Select("id, status").Where("id = ? AND deleted_at IS NULL", req.RequesterID).Scan(&who)
		if who.ID == 0 || (who.Status != "" && who.Status != userModel.USER_STATUS_ACTIVE) {
			toPerson = false
			cannotHand = "It could not be handed to " + personName(db, req.RequesterID) + " because their account is switched off, so it stays with the operation."
		}
	}
	holderType, holderID := model.HolderOperation, req.OperationID
	if toPerson {
		holderType, holderID = model.HolderUser, req.RequesterID
	}
	group := newGroup()
	var allMoves []model.Move
	err := db.Transaction(func(tx *gorm.DB) error {
		for _, l := range lines {
			avail := availableByName(tx, l.Name)
			give := l.Quantity
			if avail < give {
				give = avail
			}
			if give < 1 {
				res.Short = append(res.Short, fmt.Sprintf("%d %s (none available)", l.Quantity, l.Name))
				continue
			}
			moves, _, _, err := issueTx(tx, actor, IssueRequest{Name: l.Name, Quantity: give, HolderType: holderType, HolderID: holderID,
				OperationID: req.OperationID, Note: "request #" + fmt.Sprint(req.ID), GroupID: group})
			if err != nil {
				return err
			}
			allMoves = append(allMoves, moves...)
			res.Issued = append(res.Issued, fmt.Sprintf("%d %s", give, l.Name))
			if give < l.Quantity {
				res.Short = append(res.Short, fmt.Sprintf("%d more %s still to come", l.Quantity-give, l.Name))
			}
		}
		if len(allMoves) == 0 {
			return errors.New("nothing on this request is available in the store right now")
		}
		req.Status, req.DecidedByID, req.DecidedAt, req.DecisionNote = model.ReqIssued, actor.ID, &now, trim(note, 255)
		return tx.Save(&req).Error
	})
	if err != nil {
		return DecideResult{}, err
	}
	opName := holderName(db, model.HolderOperation, req.OperationID)
	given := strings.Join(res.Issued, ", ")
	if toPerson {
		res.Message = "Approved. Handed to " + personName(db, req.RequesterID) + ": " + given + ". They are asked to confirm they received it."
	} else {
		res.Message = "Approved. Issued to the operation: " + given + "."
	}
	if len(res.Short) > 0 {
		res.Message += " Not available yet: " + strings.Join(res.Short, "; ") + "."
	}
	if cannotHand != "" {
		res.Message += " " + cannotHand
	}
	var told string
	if toPerson {
		told = "Approved: " + given + ". Please open your home screen and confirm that you received your equipment."
	} else {
		told = "Approved. The items are with " + opName + ": " + given + ". The Guardian will hand them to people."
	}
	if len(res.Short) > 0 {
		told += " Still to come: " + strings.Join(res.Short, "; ") + "."
	}
	notifyUsers([]uint{req.RequesterID}, "Equipment request approved", told, "inventory_request", req.ID)
	audit(actor, fmt.Sprintf("inventory: approved request #%d. %s", req.ID, res.Message))
	res.Request = requestView(db, req)
	return res, nil
}

// MarkReceived: the person who asked says the equipment left with the operation arrived. Only the requester, only
// once, only on an approved request that was not handed to them as a person (that one is confirmed with the
// fingerprint or PIN card). The Guardian is told.
func MarkReceived(actor userModel.Users, id uint, note string) (RequestView, error) {
	db := dbh()
	var req model.Request
	if err := db.First(&req, id).Error; err != nil {
		return RequestView{}, errors.New("that request was not found")
	}
	if req.RequesterID != actor.ID {
		return RequestView{}, errors.New("only the person who asked can say it arrived")
	}
	switch req.Status {
	case model.ReqRequested:
		return RequestView{}, errors.New("This request is still waiting for the Guardian.")
	case model.ReqRefused:
		return RequestView{}, errors.New("This request was refused, so there is nothing to receive.")
	}
	if requestView(db, req).HandedToRequester {
		return RequestView{}, errors.New("This was handed to you. Confirm it on your home screen.")
	}
	if req.ReceivedAt != nil {
		return RequestView{}, errors.New("You already said you received it.")
	}
	now := time.Now()
	req.ReceivedAt, req.ReceivedNote = &now, trim(note, 255)
	// only the first tap wins, even if two arrive together
	tx := db.Model(&model.Request{}).Where("id = ? AND received_at IS NULL", req.ID).Updates(map[string]interface{}{"received_at": now, "received_note": req.ReceivedNote})
	if tx.Error != nil {
		return RequestView{}, errors.New("could not save that")
	}
	if tx.RowsAffected == 0 {
		return RequestView{}, errors.New("You already said you received it.")
	}
	opName := holderName(db, model.HolderOperation, req.OperationID)
	who := personName(db, actor.ID)
	body := fmt.Sprintf("%s says the equipment for %s arrived.", who, opName)
	if req.ReceivedNote != "" {
		body += " " + req.ReceivedNote
	}
	notifyUsers(guardianIDs(db), "Equipment arrived", body, "inventory_request", req.ID)
	audit(actor, fmt.Sprintf("inventory: confirmed the equipment for %s arrived (request #%d)", opName, req.ID))
	return withoutStock(requestView(db, req)), nil
}

// OperationHoldings is what an operation holds (issued to it or to its people), for its Gideon and the Guardian.
func OperationHoldings(actor userModel.Users, opID uint) ([]Holder, error) {
	db := dbh()
	if !IsGuardian(actor) {
		var n int64
		db.Table("operations").Where("id = ? AND gideon_id = ?", opID, actor.ID).Count(&n)
		if n == 0 {
			return nil, errors.New("you can only see what is held on an operation you command")
		}
	}
	return holdersFor(db, "", opID)
}
