package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// Router registers lost pass request routes
func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/lost-pass-request").Subrouter()
	baseRoute.Use(req.AuthMiddleware)

	// Create a new lost pass request
	baseRoute.HandleFunc("", CreateLostPassRequest).Methods("POST")

	// List all lost pass requests with filters (supports status, pass_type, pass_number, page, limit)
	baseRoute.HandleFunc("", ListLostPassRequests).Methods("GET")

	// Get my lost pass requests
	baseRoute.HandleFunc("/my-requests", GetMyLostPassRequests).Methods("GET")

	// Get a specific lost pass request by ID
	baseRoute.HandleFunc("/{id}", GetLostPassRequest).Methods("GET")

	// Gideon-only routes (approve, reject, resolve)
	gideonRoute := baseRoute.PathPrefix("").Subrouter()
	gideonRoute.Use(req.AuthMiddlewareAdminOrGideonOrUnitHead)
	gideonRoute.HandleFunc("/{id}/approve", ApproveLostPassRequest).Methods("POST")
	gideonRoute.HandleFunc("/{id}/reject", RejectLostPassRequest).Methods("POST")
	gideonRoute.HandleFunc("/{id}/resolve", ResolveLostPassRequest).Methods("POST")
}
