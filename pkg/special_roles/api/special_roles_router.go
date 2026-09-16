package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

func Router(router *mux.Router) {
	// Writes (assigning/removing roster entries, setting/unsetting a team
	// lead) are Admin-only — Gideon no longer manages roster assignments,
	// even for operations they're assigned to.
	writeRoute := router.PathPrefix("/api/v1/special-roles").Subrouter()
	writeRoute.Use(req.AuthMiddlewareAdmin)
	writeRoute.HandleFunc("/assignments", CreateSpecialRoleAssignment).Methods("POST")
	writeRoute.HandleFunc("/assignments/{id:[0-9]+}", DeleteSpecialRoleAssignment).Methods("DELETE")
	writeRoute.HandleFunc("/assignments/{id:[0-9]+}/lead", SetSpecialRoleAssignmentLead).Methods("PATCH")
	writeRoute.HandleFunc("/assignments/{id:[0-9]+}/lead", UnsetSpecialRoleAssignmentLead).Methods("DELETE")

	// Reading the roster (who served on an operation, and as what) is also
	// needed by M&E for assessment — they don't manage assignments, only
	// need to see them.
	readRoute := router.PathPrefix("/api/v1/special-roles").Subrouter()
	readRoute.Use(req.AuthMiddlewareAdminOrGideonOrMonitoring)
	readRoute.HandleFunc("/assignments", ListSpecialRoleAssignments).Methods("GET")
}
