package api

import (
	"net/http"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/operation_map/usecase"
	req "github.com/ksf-service/utils/http"
	"strconv"
)

// GetOperationMap returns one operation's map data for the signed-in person
// (what they may see is decided inside the usecase).
func GetOperationMap(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseUint(mux.Vars(r)["id"], 10, 64)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid operation id", http.StatusBadRequest)
		return
	}
	data, err := usecase.GetOperationMap(req.GetLoggedInUser(r), uint(id))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusForbidden)
		return
	}
	req.SendSuccessResponse(w, true, data, "Operation map retrieved", http.StatusOK)
}

// GetNearestResponders returns who is closest to one incident (the usecase
// decides who may ask).
func GetNearestResponders(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseUint(mux.Vars(r)["id"], 10, 64)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid incident id", http.StatusBadRequest)
		return
	}
	data, err := usecase.GetNearestResponders(req.GetLoggedInUser(r), uint(id))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusForbidden)
		return
	}
	req.SendSuccessResponse(w, true, data, "Nearest responders retrieved", http.StatusOK)
}

// Router registers the operation map endpoint. It needs sign-in; the usecase
// scopes the answer to Admin/M&E (everything), the operation's Gideon
// (everything) or a roster member (their own team).
func Router(router *mux.Router) {
	base := router.PathPrefix("/api/v1/operation-map").Subrouter()
	base.Use(req.AuthMiddleware)
	base.HandleFunc("/{id:[0-9]+}", GetOperationMap).Methods("GET")
	base.HandleFunc("/incident/{id:[0-9]+}/nearest", GetNearestResponders).Methods("GET")
}
