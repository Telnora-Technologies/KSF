package usecase

// Equipment requests. A Gideon or a team lead asks for what an operation needs; the Guardian approves (the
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
}

// canAskFor: the Admin, the operation's Gideon, or a team lead on the operation.
func canAskFor(db *gorm.DB, actor userModel.Users, opID uint) bool {
	if userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return true
	}
	var n int64
	db.Table("operations").Where("id = ? AND gideon_id = ?", opID, actor.ID).Count(&n)
	if n > 0 {
		return true
	}
	db.Table("special_role_assignments").Where("operation_id = ? AND user_id = ? AND is_lead = ?", opID, actor.ID, true).Count(&n)
	return n > 0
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
		return RequestView{}, errors.New("only the operation's Gideon or a team lead on it can ask for equipment")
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
	notifyUsers(guardianIDs(db), "Equipment request", fmt.Sprintf("%s asked for equipment for %s. Open Requests to decide.", who, op.Name), "inventory_request", req.ID)
	audit(actor, fmt.Sprintf("inventory: asked for equipment for %s (request #%d)", op.Name, req.ID))
	return requestView(db, req), nil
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
	return v
}

// ListRequests: the Guardian and Admin see every request; a Gideon or team lead sees the ones they made.
func ListRequests(actor userModel.Users, status string) ([]RequestView, error) {
	db := dbh()
	q := db.Model(&model.Request{}).Order("id DESC").Limit(100)
	if !IsGuardian(actor) {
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
		out = append(out, requestView(db, r))
	}
	return out, nil
}

type DecideResult struct {
	Request RequestView `json:"request"`
	Message string      `json:"message"`
	Issued  []string    `json:"issued"`
	Short   []string    `json:"short"`
}

// DecideRequest refuses a request, or approves it: what is in the store is issued to the operation at once;
// what is not available is listed back as still to come.
func DecideRequest(actor userModel.Users, id uint, approve bool, note string) (DecideResult, error) {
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
			moves, _, _, err := issueTx(tx, actor, IssueRequest{Name: l.Name, Quantity: give, HolderType: model.HolderOperation, HolderID: req.OperationID,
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
	res.Message = "Approved. Issued to the operation: " + strings.Join(res.Issued, ", ") + "."
	if len(res.Short) > 0 {
		res.Message += " Not available yet: " + strings.Join(res.Short, "; ") + "."
	}
	notifyUsers([]uint{req.RequesterID}, "Equipment request approved", res.Message, "inventory_request", req.ID)
	audit(actor, fmt.Sprintf("inventory: approved request #%d. %s", req.ID, res.Message))
	res.Request = requestView(db, req)
	return res, nil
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
