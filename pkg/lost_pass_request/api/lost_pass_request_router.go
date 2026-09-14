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

	// Get my lost pass requests
	baseRoute.HandleFunc("/my-requests", GetMyLostPassRequests).Methods("GET")

	// Get a specific lost pass request by ID
	baseRoute.HandleFunc("/{id}", GetLostPassRequest).Methods("GET")

	// Gideon-only routes (approve, reject, resolve, and the org-wide list —
	// previously on baseRoute with plain AuthMiddleware, so any of the 10
	// roles could browse every unit's lost-pass requests, not just the
	// reviewer tier that can actually act on them).
	gideonRoute := baseRoute.PathPrefix("").Subrouter()
	gideonRoute.Use(req.AuthMiddlewareAdminOrGideonOrUnitHead)
	gideonRoute.HandleFunc("", ListLostPassRequests).Methods("GET")
	gideonRoute.HandleFunc("/{id}/approve", ApproveLostPassRequest).Methods("POST")
	gideonRoute.HandleFunc("/{id}/reject", RejectLostPassRequest).Methods("POST")
	gideonRoute.HandleFunc("/{id}/resolve", ResolveLostPassRequest).Methods("POST")
}
