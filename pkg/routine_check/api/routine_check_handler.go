package api

import (
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/routine_check/model"
	"github.com/ksf-service/pkg/routine_check/usecase"
	req "github.com/ksf-service/utils/http"
)

// Create files a routine check from the signed-in person.
func Create(w http.ResponseWriter, r *http.Request) {
	body := model.CreateRequest{}
	req.GetRequestBody(r, &body)
	view, err := usecase.Create(req.GetLoggedInUser(r), body)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, view, "Routine check sent", http.StatusCreated)
}

// List returns the routine checks the caller may see (?operation_id=&day=&status=).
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
	views, err := usecase.List(req.GetLoggedInUser(r), opID, r.URL.Query().Get("day"), r.URL.Query().Get("status"))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, views, "Routine checks retrieved", http.StatusOK)
}

// CreateRequest asks people for a routine check (team lead, Gideon or Admin).
func CreateRequest(w http.ResponseWriter, r *http.Request) {
	body := model.CreateRequestRequest{}
	req.GetRequestBody(r, &body)
	view, err := usecase.CreateRequest(req.GetLoggedInUser(r), body)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, view, "Routine check requested", http.StatusCreated)
}

// ListRequests returns the recent requests the caller may see (?operation_id=).
func ListRequests(w http.ResponseWriter, r *http.Request) {
	opID := uint(0)
	if v := r.URL.Query().Get("operation_id"); v != "" {
		n, err := strconv.ParseUint(v, 10, 64)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "Invalid operation_id", http.StatusBadRequest)
			return
		}
		opID = uint(n)
	}
	views, err := usecase.ListRequests(req.GetLoggedInUser(r), opID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, views, "Routine check requests retrieved", http.StatusOK)
}

// GetAskOptions says whether the caller may ask for routine checks, and whom.
func GetAskOptions(w http.ResponseWriter, r *http.Request) {
	options, err := usecase.GetAskOptions(req.GetLoggedInUser(r))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, options, "Ask options retrieved", http.StatusOK)
}

// Router registers the routine check endpoints. Every route needs sign-in; what
// a person may see is decided inside the usecase.
func Router(router *mux.Router) {
	base := router.PathPrefix("/api/v1/routine-checks").Subrouter()
	base.Use(req.AuthMiddleware)
	base.HandleFunc("", Create).Methods("POST")
	base.HandleFunc("", List).Methods("GET")
	base.HandleFunc("/requests", CreateRequest).Methods("POST")
	base.HandleFunc("/requests", ListRequests).Methods("GET")
	base.HandleFunc("/requests/options", GetAskOptions).Methods("GET")
}
