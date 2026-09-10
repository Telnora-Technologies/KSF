package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// Router registers self-service notification routes — every route here is
// scoped to the logged-in user's own notifications/push tokens.
func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/notifications").Subrouter()
	baseRoute.Use(req.AuthMiddleware)
	baseRoute.HandleFunc("", GetNotifications).Methods("GET")
	baseRoute.HandleFunc("/{id:[0-9]+}/read", MarkNotificationRead).Methods("PATCH")
	baseRoute.HandleFunc("/read-all", MarkAllRead).Methods("PATCH")
	baseRoute.HandleFunc("/push-token", RegisterPushToken).Methods("POST")
}
