package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// Router registers performance routes
func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/performance").Subrouter()
	baseRoute.Use(req.AuthMiddleware)

	// Member performance routes
	baseRoute.HandleFunc("/members/{id:[0-9]+}", GetMemberPerformance).Methods("GET")
}
