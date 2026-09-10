package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// Router registers AI assistance routes
func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/ai").Subrouter()
	baseRoute.Use(req.AuthMiddleware)

	// Query endpoint
	baseRoute.HandleFunc("/query", ProcessQuery).Methods("POST")

	// Query history endpoint
	baseRoute.HandleFunc("/history", GetQueryHistory).Methods("GET")
}
