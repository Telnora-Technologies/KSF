package api

import (
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/inventory/usecase"
	req "github.com/ksf-service/utils/http"
)

func fail(w http.ResponseWriter, err error) {
	req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
}

func ok(w http.ResponseWriter, data interface{}, msg string) {
	req.SendSuccessResponse(w, true, data, msg, http.StatusOK)
}

func idParam(r *http.Request, key string) (uint, bool) {
	n, err := strconv.ParseUint(mux.Vars(r)[key], 10, 64)
	return uint(n), err == nil && n > 0
}

func body(w http.ResponseWriter, r *http.Request, into interface{}) bool {
	if err := req.GetRequestBody(r, into); err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid request body", http.StatusBadRequest)
		return false
	}
	return true
}

// ---- items and stock (Guardian / Admin)

func ListItems(w http.ResponseWriter, r *http.Request) {
	items, err := usecase.ListItems(req.GetLoggedInUser(r), r.URL.Query().Get("search"), r.URL.Query().Get("category"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, items, "Items retrieved")
}

func AddStock(w http.ResponseWriter, r *http.Request) {
	var b usecase.AddStockRequest
	if !body(w, r, &b) {
		return
	}
	res, err := usecase.AddStock(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, res, res.Message, http.StatusCreated)
}

func UpdateItem(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	var b usecase.UpdateItemRequest
	if !good || !body(w, r, &b) {
		return
	}
	v, err := usecase.UpdateItem(req.GetLoggedInUser(r), id, b)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Item updated")
}

func WriteOff(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	var b struct {
		Quantity int    `json:"quantity"`
		Note     string `json:"note"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	res, err := usecase.WriteOff(req.GetLoggedInUser(r), id, "", b.Quantity, b.Note)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, res, res.Message)
}

func Count(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	var b struct {
		Counted int    `json:"counted"`
		Note    string `json:"note"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	m, err := usecase.Adjust(req.GetLoggedInUser(r), id, b.Counted, b.Note)
	if err != nil {
		fail(w, err)
		return
	}
	msg := "The count matches the records."
	if m != nil {
		msg = "The records were corrected to the count."
	}
	ok(w, m, msg)
}

func History(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	if !good {
		return
	}
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	h, err := usecase.History(req.GetLoggedInUser(r), id, limit)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, h, "History retrieved")
}

// ---- issue, return, lost, undo

func Issue(w http.ResponseWriter, r *http.Request) {
	var b usecase.IssueRequest
	if !body(w, r, &b) {
		return
	}
	res, err := usecase.Issue(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, res, res.Message, http.StatusCreated)
}

func Return(w http.ResponseWriter, r *http.Request) {
	var b usecase.ReturnRequest
	if !body(w, r, &b) {
		return
	}
	res, err := usecase.Return(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, res, res.Message)
}

func MarkLost(w http.ResponseWriter, r *http.Request) {
	var b usecase.ReturnRequest
	if !body(w, r, &b) {
		return
	}
	res, err := usecase.MarkLost(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, res, res.Message)
}

func Undo(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	if !good {
		return
	}
	res, err := usecase.Undo(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, res, res.Message)
}

// ---- who holds what, the morning view

func Holders(w http.ResponseWriter, r *http.Request) {
	op, _ := strconv.ParseUint(r.URL.Query().Get("operation_id"), 10, 64)
	hs, err := usecase.Holders(req.GetLoggedInUser(r), r.URL.Query().Get("name"), uint(op))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, hs, "Holders retrieved")
}

func Attention(w http.ResponseWriter, r *http.Request) {
	a, err := usecase.AttentionNow(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, a, "Attention retrieved")
}

// ---- the Hand-out desk: work from a person

func People(w http.ResponseWriter, r *http.Request) {
	rows, err := usecase.PeopleDesk(req.GetLoggedInUser(r), r.URL.Query().Get("search"), r.URL.Query().Get("holding") == "1")
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, rows, "People retrieved")
}

func Person(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	if !good {
		return
	}
	v, err := usecase.PersonDesk(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Person retrieved")
}

func HandOutOptions(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.HandOutOptions(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Hand-out options retrieved")
}

// HandOut gives several things to one person in one action (all of it or none of it).
func HandOut(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	var b usecase.HandOutRequest
	if !good || !body(w, r, &b) {
		return
	}
	b.UserID = id
	res, err := usecase.HandOut(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, res, res.Message, http.StatusCreated)
}

// ReturnMany takes several things back from one person in one action (all of it or none of it).
func ReturnMany(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	var b usecase.ReturnManyRequest
	if !good || !body(w, r, &b) {
		return
	}
	b.UserID = id
	res, err := usecase.ReturnMany(req.GetLoggedInUser(r), b)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, res, res.Message)
}

// ---- requests

func CreateRequest(w http.ResponseWriter, r *http.Request) {
	var b struct {
		OperationID uint             `json:"operation_id"`
		Lines       []usecase.LineIn `json:"lines"`
		Note        string           `json:"note"`
	}
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.CreateRequest(req.GetLoggedInUser(r), b.OperationID, b.Lines, b.Note)
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, true, v, "Request sent to the Guardian", http.StatusCreated)
}

func ListRequests(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.ListRequests(req.GetLoggedInUser(r), r.URL.Query().Get("status"), r.URL.Query().Get("mine") == "1")
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Requests retrieved")
}

// AskOptions is what the "Request equipment" form needs: the operations the caller may ask for and the names of
// the things the store keeps (names only, no counts or codes).
func AskOptions(w http.ResponseWriter, r *http.Request) {
	ok(w, map[string]interface{}{
		"operations": usecase.AskableOperations(req.GetLoggedInUser(r)),
		"items":      usecase.StoreItemNames(),
	}, "Request options retrieved")
}

func DecideRequest(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	var b struct {
		Approve         bool   `json:"approve"`
		Note            string `json:"note"`
		HandToRequester bool   `json:"hand_to_requester"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	res, err := usecase.DecideRequest(req.GetLoggedInUser(r), id, b.Approve, b.Note, b.HandToRequester)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, res, res.Message)
}

func MarkReceived(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	var b struct {
		Note string `json:"note"`
	}
	if !good {
		return
	}
	if r.ContentLength != 0 && !body(w, r, &b) {
		return
	}
	v, err := usecase.MarkReceived(req.GetLoggedInUser(r), id, b.Note)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Thank you. The Guardian has been told.")
}

func OperationHoldings(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	if !good {
		return
	}
	hs, err := usecase.OperationHoldings(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, hs, "Holdings retrieved")
}

// ---- kits and rules

func ListKits(w http.ResponseWriter, r *http.Request) {
	ks, err := usecase.ListKits(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, ks, "Kits retrieved")
}

func SaveKit(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Name  string           `json:"name"`
		Role  string           `json:"role"`
		Lines []usecase.LineIn `json:"lines"`
	}
	if !body(w, r, &b) {
		return
	}
	k, err := usecase.SaveKit(req.GetLoggedInUser(r), b.Name, b.Role, b.Lines)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, k, "Kit saved")
}

type kitTarget struct {
	Kit         string `json:"kit"`
	OperationID uint   `json:"operation_id"`
	UserIDs     []uint `json:"user_ids"`
	DueAt       string `json:"due_at"`
}

func PlanKit(w http.ResponseWriter, r *http.Request) {
	var b kitTarget
	if !body(w, r, &b) {
		return
	}
	p, err := usecase.PlanKit(req.GetLoggedInUser(r), b.Kit, b.OperationID, b.UserIDs)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, p, "Plan ready")
}

func IssueKit(w http.ResponseWriter, r *http.Request) {
	var b kitTarget
	if !body(w, r, &b) {
		return
	}
	res, err := usecase.IssueKit(req.GetLoggedInUser(r), b.Kit, b.OperationID, b.UserIDs, b.DueAt)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, res, res.Message)
}

func SaveNeedRule(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Name      string `json:"name"`
		Quantity  int    `json:"quantity"`
		PerPeople int    `json:"per_people"`
	}
	if !body(w, r, &b) {
		return
	}
	rule, err := usecase.SaveNeedRule(req.GetLoggedInUser(r), b.Name, b.Quantity, b.PerPeople)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, rule, "Rule saved")
}

// ---- smart

func Readiness(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	if !good {
		return
	}
	v, err := usecase.ReadinessFor(req.GetLoggedInUser(r), id)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, v.Summary)
}

func CollectBack(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	var b struct {
		Chase bool `json:"chase"`
	}
	if !good {
		return
	}
	_ = req.GetRequestBody(r, &b)
	v, err := usecase.CollectBack(req.GetLoggedInUser(r), id, b.Chase)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, v.Message)
}

func Forecast(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.Forecast(req.GetLoggedInUser(r), r.URL.Query().Get("name"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, v.Message)
}

func Patterns(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.Patterns(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Patterns retrieved")
}

func WhereIs(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.WhereIs(req.GetLoggedInUser(r), r.URL.Query().Get("name"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Found")
}

type countBody struct {
	Counts   []usecase.CountIn `json:"counts"`
	Location string            `json:"location"`
	Note     string            `json:"note"`
}

func StockTakeCompare(w http.ResponseWriter, r *http.Request) {
	var b countBody
	if !body(w, r, &b) {
		return
	}
	d, err := usecase.CompareCount(req.GetLoggedInUser(r), b.Counts)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, d, "Compared")
}

func StockTakeApply(w http.ResponseWriter, r *http.Request) {
	var b countBody
	if !body(w, r, &b) {
		return
	}
	msg, err := usecase.ApplyStockTake(req.GetLoggedInUser(r), b.Counts, b.Location, b.Note)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, nil, msg)
}

// ---- handover (the receiver, any signed-in person)

func Pending(w http.ResponseWriter, r *http.Request) {
	p, err := usecase.PendingHandovers(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, p, "Pending handovers retrieved")
}

func ConfirmHandover(w http.ResponseWriter, r *http.Request) {
	id, good := idParam(r, "id")
	var b struct {
		Method    string   `json:"unlock_method"`
		Latitude  *float64 `json:"latitude"`
		Longitude *float64 `json:"longitude"`
	}
	if !good || !body(w, r, &b) {
		return
	}
	msg, err := usecase.ConfirmHandover(req.GetLoggedInUser(r), id, b.Method, b.Latitude, b.Longitude)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, nil, msg)
}

// Router registers the Inventory endpoints. Two tiers: the Guardian (Inventory role) and the Admin keep and
// issue stock; a few routes are open to any signed-in person, and the usecase checks who may use them (a
// Gideon or team lead asking for equipment or reading their operation's holdings, the receiver confirming).
func Router(router *mux.Router) {
	g := router.PathPrefix("/api/v1/inventory").Subrouter()
	g.Use(req.AuthMiddlewareAdminOrInventory)
	g.HandleFunc("/items", ListItems).Methods("GET")
	g.HandleFunc("/stock", AddStock).Methods("POST")
	g.HandleFunc("/items/{id:[0-9]+}", UpdateItem).Methods("PATCH")
	g.HandleFunc("/items/{id:[0-9]+}/writeoff", WriteOff).Methods("POST")
	g.HandleFunc("/items/{id:[0-9]+}/count", Count).Methods("POST")
	g.HandleFunc("/items/{id:[0-9]+}/set-count", SetCount).Methods("POST")
	g.HandleFunc("/items/{id:[0-9]+}/retire", RetireItem).Methods("POST")
	g.HandleFunc("/items/{id:[0-9]+}/restore", RestoreItem).Methods("POST")
	g.HandleFunc("/items/{id:[0-9]+}/purchases", Purchases).Methods("GET")
	g.HandleFunc("/items/retired", ListRetired).Methods("GET")
	g.HandleFunc("/items/{id:[0-9]+}/history", History).Methods("GET")
	g.HandleFunc("/issue", Issue).Methods("POST")
	g.HandleFunc("/return", Return).Methods("POST")
	g.HandleFunc("/lost", MarkLost).Methods("POST")
	g.HandleFunc("/moves/{id:[0-9]+}/undo", Undo).Methods("POST")
	g.HandleFunc("/holders", Holders).Methods("GET")
	g.HandleFunc("/people", People).Methods("GET")
	g.HandleFunc("/people/{id:[0-9]+}", Person).Methods("GET")
	g.HandleFunc("/people/{id:[0-9]+}/handout", HandOut).Methods("POST")
	g.HandleFunc("/people/{id:[0-9]+}/return", ReturnMany).Methods("POST")
	g.HandleFunc("/handout-options", HandOutOptions).Methods("GET")
	g.HandleFunc("/attention", Attention).Methods("GET")
	g.HandleFunc("/requests/{id:[0-9]+}/decide", DecideRequest).Methods("POST")
	g.HandleFunc("/kits", ListKits).Methods("GET")
	g.HandleFunc("/kits", SaveKit).Methods("POST")
	g.HandleFunc("/kits/plan", PlanKit).Methods("POST")
	g.HandleFunc("/kits/issue", IssueKit).Methods("POST")
	g.HandleFunc("/need-rules", SaveNeedRule).Methods("POST")
	g.HandleFunc("/collect-back/{id:[0-9]+}", CollectBack).Methods("POST")
	g.HandleFunc("/forecast", Forecast).Methods("GET")
	g.HandleFunc("/patterns", Patterns).Methods("GET")
	g.HandleFunc("/where", WhereIs).Methods("GET")
	g.HandleFunc("/stock-take/compare", StockTakeCompare).Methods("POST")
	g.HandleFunc("/stock-take/apply", StockTakeApply).Methods("POST")

	open := router.PathPrefix("/api/v1/inventory").Subrouter()
	open.Use(req.AuthMiddleware)
	// Asking follows the role the person is acting as (X-Acting-Role): a Guardian who is also a field officer can ask
	// as the field officer, never as the Guardian. No header = all roles together, as before.
	open.Handle("/requests", req.ActingRoleMiddleware(http.HandlerFunc(CreateRequest))).Methods("POST")
	open.HandleFunc("/requests", ListRequests).Methods("GET")
	open.HandleFunc("/requests/{id:[0-9]+}/received", MarkReceived).Methods("POST")
	open.Handle("/request-options", req.ActingRoleMiddleware(http.HandlerFunc(AskOptions))).Methods("GET")
	open.HandleFunc("/operations/{id:[0-9]+}/holdings", OperationHoldings).Methods("GET")
	open.HandleFunc("/readiness/{id:[0-9]+}", Readiness).Methods("GET")
	open.HandleFunc("/pending", Pending).Methods("GET")
	open.HandleFunc("/handover/{id:[0-9]+}/confirm", ConfirmHandover).Methods("POST")
}
