package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// Router registers crowd control routes
func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/crowd_control").Subrouter()
	// attach auth if required (kept consistent with other modules)
	baseRoute.Use(req.AuthMiddleware)

	// minimal placeholder endpoint
	baseRoute.HandleFunc("", Health).Methods("GET")
}
