package api

// HTTP for the protected Finance seat: the Seat screen's calls (holders only, from any phone, because a holder on a
// new phone must be able to reach the "enter your seat code" step) and the Admin's proposal calls (no Finance data).
// The seat code travels only in the request body, is never logged and is never sent back.

import (
	"net/http"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/finance/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	req "github.com/ksf-service/utils/http"
)

func deviceOf(r *http.Request) string { return r.Header.Get(userModel.FinanceDeviceHeader) }

// GetSeat: GET /api/v1/finance/seat
func GetSeat(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.GetSeatStatus(req.GetLoggedInUser(r), deviceOf(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "Seat retrieved")
}

type codeBody struct {
	SeatCode string `json:"seat_code"`
	OldCode  string `json:"old_code"`
	NewCode  string `json:"new_code"`
	UserID   uint   `json:"user_id"`
	Reason   string `json:"reason"`
}

// SetSeatCode: POST /api/v1/finance/seat/code (first time; also registers this phone)
func SetSeatCode(w http.ResponseWriter, r *http.Request) {
	var b codeBody
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.SetSeatCode(req.GetLoggedInUser(r), b.SeatCode, deviceOf(r))
	if err != nil {
		fail(w, err)
		return
	}
	created(w, v, "Your seat code is set. This phone is now your Finance phone.")
}

// ChangeSeatCode: PUT /api/v1/finance/seat/code
func ChangeSeatCode(w http.ResponseWriter, r *http.Request) {
	var b codeBody
	if !body(w, r, &b) {
		return
	}
	if err := usecase.ChangeSeatCode(req.GetLoggedInUser(r), b.OldCode, b.NewCode); err != nil {
		fail(w, err)
		return
	}
	ok(w, nil, "Your seat code is changed.")
}

// RegisterDevice: POST /api/v1/finance/device/register
func RegisterDevice(w http.ResponseWriter, r *http.Request) {
	var b codeBody
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.RegisterDevice(req.GetLoggedInUser(r), b.SeatCode, deviceOf(r))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, "This phone is now your Finance phone.")
}

// Handover: POST /api/v1/finance/seat/handover
func Handover(w http.ResponseWriter, r *http.Request) {
	var b codeBody
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.StepDown(req.GetLoggedInUser(r), b.SeatCode)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, v.Message)
}

// RemoveOther: POST /api/v1/finance/seat/remove-other
func RemoveOther(w http.ResponseWriter, r *http.Request) {
	var b codeBody
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.RemoveOtherHolder(req.GetLoggedInUser(r), b.UserID, b.SeatCode, b.Reason)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, v.Message)
}

// TestAlertEmail: POST /api/v1/finance/seat/test-alert (holders only). Sends one plain test email at once and answers
// in plain words, with a stable data.result code. Nothing secret is ever in the answer.
func TestAlertEmail(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.SendTestEmail(req.GetLoggedInUser(r))
	if err != nil {
		fail(w, err)
		return
	}
	req.SendSuccessResponse(w, v.Result == usecase.TestEmailSent, v, v.Message, v.StatusCode())
}

// ApproveProposal: POST /api/v1/finance/seat/proposals/{id}/approve
func ApproveProposal(w http.ResponseWriter, r *http.Request) {
	var b codeBody
	if !body(w, r, &b) {
		return
	}
	v, err := usecase.ApproveProposal(req.GetLoggedInUser(r), idParam(r, "id"), b.SeatCode)
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, v.Message)
}

// RefuseProposal: POST /api/v1/finance/seat/proposals/{id}/refuse
func RefuseProposal(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.RefuseProposal(req.GetLoggedInUser(r), idParam(r, "id"))
	if err != nil {
		fail(w, err)
		return
	}
	ok(w, v, v.Message)
}

// ---- the Admin's side (no Finance data)

type proposeBody struct {
	UserID uint   `json:"user_id"`
	Action string `json:"action"` // add or remove
	Reason string `json:"reason"`
}

func adminFail(w http.ResponseWriter, err error) {
	// The Admin gets the plain sentence, never anything about the books.
	fail(w, err)
}

// AdminPropose: POST /api/v1/admin/finance-seat/proposals
func AdminPropose(w http.ResponseWriter, r *http.Request) {
	var b proposeBody
	if !body(w, r, &b) {
		return
	}
	if b.Action != "add" && b.Action != "remove" {
		req.SendSuccessResponse(w, false, nil, "Choose add or remove.", http.StatusBadRequest)
		return
	}
	msg, err := usecase.ProposeFromAdmin(req.GetLoggedInUser(r), b.UserID, b.Action == "add", b.Reason)
	if err != nil {
		adminFail(w, err)
		return
	}
	created(w, nil, msg)
}

// AdminWaiting: GET /api/v1/admin/finance-seat/proposals
func AdminWaiting(w http.ResponseWriter, r *http.Request) {
	v, err := usecase.AdminSeatWaiting(req.GetLoggedInUser(r))
	if err != nil {
		adminFail(w, err)
		return
	}
	ok(w, v, "OK")
}

// AdminWithdraw: POST /api/v1/admin/finance-seat/proposals/{id}/withdraw
func AdminWithdraw(w http.ResponseWriter, r *http.Request) {
	if err := usecase.WithdrawProposal(req.GetLoggedInUser(r), idParam(r, "id")); err != nil {
		adminFail(w, err)
		return
	}
	ok(w, nil, "Your request was taken back.")
}

// SeatRouterWith registers the holders' seat routes. They sit BEFORE the main Finance group so they are matched
// first; they need the Finance role but not the registered phone.
func SeatRouterWith(router *mux.Router, seatAuth mux.MiddlewareFunc) {
	s := router.PathPrefix("/api/v1/finance/seat").Subrouter()
	s.Use(seatAuth)
	s.HandleFunc("", GetSeat).Methods("GET")
	s.HandleFunc("/code", SetSeatCode).Methods("POST")
	s.HandleFunc("/code", ChangeSeatCode).Methods("PUT")
	s.HandleFunc("/handover", Handover).Methods("POST")
	s.HandleFunc("/remove-other", RemoveOther).Methods("POST")
	s.HandleFunc("/test-alert", TestAlertEmail).Methods("POST")
	s.HandleFunc("/proposals/{id:[0-9]+}/approve", ApproveProposal).Methods("POST")
	s.HandleFunc("/proposals/{id:[0-9]+}/refuse", RefuseProposal).Methods("POST")
	d := router.PathPrefix("/api/v1/finance/device").Subrouter()
	d.Use(seatAuth)
	d.HandleFunc("/register", RegisterDevice).Methods("POST")
}

// AdminRouterWith registers the Admin's proposal routes.
func AdminRouterWith(router *mux.Router, adminAuth mux.MiddlewareFunc) {
	a := router.PathPrefix("/api/v1/admin/finance-seat").Subrouter()
	a.Use(adminAuth)
	a.HandleFunc("/proposals", AdminPropose).Methods("POST")
	a.HandleFunc("/proposals", AdminWaiting).Methods("GET")
	a.HandleFunc("/proposals/{id:[0-9]+}/withdraw", AdminWithdraw).Methods("POST")
}
