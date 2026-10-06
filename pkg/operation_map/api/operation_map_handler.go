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
	base.HandleFunc("/find", FindPerson).Methods("GET")
	base.HandleFunc("/{id:[0-9]+}", GetOperationMap).Methods("GET")
	base.HandleFunc("/incident/{id:[0-9]+}/nearest", GetNearestResponders).Methods("GET")
	base.HandleFunc("/{id:[0-9]+}/trail/{user_id:[0-9]+}", GetTrail).Methods("GET")
}

// GetTrail returns one person's movement trail on one operation.
func GetTrail(w http.ResponseWriter, r *http.Request) {
	vars := mux.Vars(r)
	opID, err1 := strconv.ParseUint(vars["id"], 10, 64)
	userID, err2 := strconv.ParseUint(vars["user_id"], 10, 64)
	if err1 != nil || err2 != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid id", http.StatusBadRequest)
		return
	}
	minutes := 0 // 0 = since check-in
	if v := r.URL.Query().Get("minutes"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 0 || n > 24*60 {
			req.SendSuccessResponse(w, false, nil, "minutes must be between 0 and 1440", http.StatusBadRequest)
			return
		}
		minutes = n
	}
	data, err := usecase.GetTrail(req.GetLoggedInUser(r), uint(opID), uint(userID), minutes)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusForbidden)
		return
	}
	req.SendSuccessResponse(w, true, data, "Trail retrieved", http.StatusOK)
}
// FindPerson answers "where is ...?" - a name search limited to the people the
// asker may see on the map (see usecase.FindPerson).
func FindPerson(w http.ResponseWriter, r *http.Request) {
	data, err := usecase.FindPerson(req.GetLoggedInUser(r), r.URL.Query().Get("q"))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusForbidden)
		return
	}
	req.SendSuccessResponse(w, true, data, "Search done", http.StatusOK)
}
