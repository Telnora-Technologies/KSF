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

	// Review routes (approve, reject, resolve, list) — open to any
	// authenticated user at the route level, but scoped inside the usecase
	// (GetLostPassRequestList/authorizeLostPassAction, both via
	// userUsecase.VisibleUserIds/AuthorizeActingOnUser) to Admin/Gideon
	// (unrestricted), a Unit Head's own unit, or a Team Lead's own
	// currently-led team. Previously plain AuthMiddleware with no usecase
	// scoping at all let any of the 10 roles browse every unit's requests.
	gideonRoute := baseRoute.PathPrefix("").Subrouter()
	gideonRoute.Use(req.AuthMiddleware)
	gideonRoute.HandleFunc("", ListLostPassRequests).Methods("GET")
	gideonRoute.HandleFunc("/{id}/approve", ApproveLostPassRequest).Methods("POST")
	gideonRoute.HandleFunc("/{id}/reject", RejectLostPassRequest).Methods("POST")
	gideonRoute.HandleFunc("/{id}/resolve", ResolveLostPassRequest).Methods("POST")
}
