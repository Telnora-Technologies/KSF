package api

import (
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/attendance/model"
	"github.com/ksf-service/pkg/attendance/usecase"
	req "github.com/ksf-service/utils/http"
)

// CheckIn records the signed-in person arriving, with time and location.
func CheckIn(w http.ResponseWriter, r *http.Request) {
	body := model.CheckRequest{}
	req.GetRequestBody(r, &body)
	view, err := usecase.CheckIn(req.GetLoggedInUser(r), body)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, view, "Checked in", http.StatusCreated)
}

// CheckOut records the signed-in person leaving, with time and location.
func CheckOut(w http.ResponseWriter, r *http.Request) {
	body := model.CheckRequest{}
	req.GetRequestBody(r, &body)
	view, err := usecase.CheckOut(req.GetLoggedInUser(r), body)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, view, "Checked out", http.StatusOK)
}

// GetMyStatus feeds the Check In card.
func GetMyStatus(w http.ResponseWriter, r *http.Request) {
	status, err := usecase.GetMyStatus(req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, status, "Attendance status retrieved", http.StatusOK)
}

// List returns the check-ins the caller may see (?operation_id=&day=YYYY-MM-DD).
func List(w http.ResponseWriter, r *http.Request) {
	opID := uint(0)
	if v := r.URL.Query().Get("operation_id"); v != "" {
		n, err := strconv.ParseUint(v, 10, 64)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "Invalid operation_id", http.StatusBadRequest)
			return
		}
		opID = uint(n)
	}
	views, err := usecase.List(req.GetLoggedInUser(r), opID, r.URL.Query().Get("day"))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, views, "Attendance retrieved", http.StatusOK)
}

// ResetDevice clears a person's registered phone (Admin only), e.g. after they get a new phone.
func ResetDevice(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseUint(mux.Vars(r)["id"], 10, 64)
	if err != nil || id == 0 {
		req.SendSuccessResponse(w, false, nil, "Invalid user id", http.StatusBadRequest)
		return
	}
	msg, err := usecase.ResetDeviceWithMessage(req.GetLoggedInUser(r), uint(id))
	switch {
	case usecase.IsNotAdmin(err):
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusForbidden)
	case usecase.IsNotFound(err):
		req.SendSuccessResponse(w, false, nil, "Not found", http.StatusNotFound)
	case err != nil:
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
	default:
		req.SendSuccessResponse(w, true, nil, msg, http.StatusOK)
	}
}

// GetDevice tells the Admin whether a person has a registered check-in phone (Admin only).
func GetDevice(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseUint(mux.Vars(r)["id"], 10, 64)
	if err != nil || id == 0 {
		req.SendSuccessResponse(w, false, nil, "Invalid user id", http.StatusBadRequest)
		return
	}
	st, err := usecase.GetDeviceStatus(req.GetLoggedInUser(r), uint(id))
	switch {
	case usecase.IsNotAdmin(err):
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusForbidden)
	case usecase.IsNotFound(err):
		req.SendSuccessResponse(w, false, nil, "Not found", http.StatusNotFound)
	case err != nil:
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
	default:
		req.SendSuccessResponse(w, true, st, "Check-in phone status retrieved", http.StatusOK)
	}
}

// Router registers the attendance endpoints. Every route needs sign-in; what a
// person may see is decided inside the usecase.
func Router(router *mux.Router) {
	base := router.PathPrefix("/api/v1/attendance").Subrouter()
	base.Use(req.AuthMiddleware)
	base.HandleFunc("/check-in", CheckIn).Methods("POST")
	base.HandleFunc("/check-out", CheckOut).Methods("POST")
	base.HandleFunc("/me", GetMyStatus).Methods("GET")
	base.HandleFunc("/devices/{id}/reset", ResetDevice).Methods("POST")
	base.HandleFunc("/devices/{id}", GetDevice).Methods("GET")
	base.HandleFunc("", List).Methods("GET")
}
