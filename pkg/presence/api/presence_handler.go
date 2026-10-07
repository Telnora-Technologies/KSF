package api

import (
	"net/http"
	"strconv"

	"github.com/gorilla/mux"
	chatUsecase "github.com/ksf-service/pkg/chat/usecase"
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

// Online: the ids of the people whose app is open right now AND whom the caller
// may see (the same people the chat directory offers; Admin and M&E see all).
// Before, every signed-in person got the online ids of the whole organisation.
func Online(w http.ResponseWriter, r *http.Request) {
	actor := req.GetLoggedInUser(r)
	ids, err := usecase.OnlineIDs()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	visible, scoped, err := chatUsecase.VisibleUserIds(actor)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	if scoped {
		allowed := map[uint]bool{actor.ID: true}
		for _, id := range visible {
			allowed[id] = true
		}
		filtered := make([]uint, 0, len(ids))
		for _, id := range ids {
			if allowed[id] {
				filtered = append(filtered, id)
			}
		}
		ids = filtered
	}
	req.SendSuccessResponse(w, true, ids, "Online people retrieved", http.StatusOK)
}

// LastActive: when each person the caller may see was last active, as a map of
// user id -> unix seconds. Same visibility rule as Online.
func LastActive(w http.ResponseWriter, r *http.Request) {
	actor := req.GetLoggedInUser(r)
	all, err := usecase.LastActive()
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	visible, scoped, err := chatUsecase.VisibleUserIds(actor)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "something went wrong, please try again", http.StatusInternalServerError)
		return
	}
	if scoped {
		allowed := map[uint]bool{actor.ID: true}
		for _, id := range visible {
			allowed[id] = true
		}
		for id := range all {
			if !allowed[id] {
				delete(all, id)
			}
		}
	}
	out := make(map[string]int64, len(all))
	for id, ts := range all {
		out[strconv.FormatUint(uint64(id), 10)] = ts
	}
	req.SendSuccessResponse(w, true, out, "Last active times retrieved", http.StatusOK)
}

// Router registers the presence endpoints. All need sign-in.
func Router(router *mux.Router) {
	base := router.PathPrefix("/api/v1/presence").Subrouter()
	base.Use(req.AuthMiddleware)
	base.HandleFunc("/heartbeat", Heartbeat).Methods("POST")
	base.HandleFunc("/online", Online).Methods("GET")
	base.HandleFunc("/last-active", LastActive).Methods("GET")
}
