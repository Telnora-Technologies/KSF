package api

import (
	"net/http"

	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/presence/usecase"
	req "github.com/ksf-service/utils/http"
)

// Heartbeat: the signed-in person's app is open right now.
func Heartbeat(w http.ResponseWriter, r *http.Request) {
	actor := req.GetLoggedInUser(r)
	if err := usecase.Beat(actor.ID); err != nil {
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, nil, "ok", http.StatusOK)
}

// Online: the ids of everyone whose app is open right now.
func Online(w http.ResponseWriter, r *http.Request) {
	ids, err := usecase.OnlineIDs()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	req.SendSuccessResponse(w, true, ids, "Online people retrieved", http.StatusOK)
}

// Router registers the presence endpoints. Both need sign-in.
func Router(router *mux.Router) {
	base := router.PathPrefix("/api/v1/presence").Subrouter()
	base.Use(req.AuthMiddleware)
	base.HandleFunc("/heartbeat", Heartbeat).Methods("POST")
	base.HandleFunc("/online", Online).Methods("GET")
}
