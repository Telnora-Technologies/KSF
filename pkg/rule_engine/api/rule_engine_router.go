package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/rules").Subrouter()
	// Admin and M&E manage rules. Gideon is an operation-only role and has no
	// access to system-wide rule configuration.
	baseRoute.Use(req.AuthMiddlewareAdminOrMonitoring)

	baseRoute.HandleFunc("/triggers", CreateTrigger).Methods("POST")
	baseRoute.HandleFunc("/triggers", ListTriggers).Methods("GET")
	baseRoute.HandleFunc("/triggers/{id:[0-9]+}", UpdateTrigger).Methods("PUT")
	baseRoute.HandleFunc("/triggers/{id:[0-9]+}", DeleteTrigger).Methods("DELETE")
	baseRoute.HandleFunc("/logs", GetTriggerLogs).Methods("GET")
}
