package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// Router registers lost and found routes
func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/lost_and_found").Subrouter()
	baseRoute.Use(req.AuthMiddleware)
	baseRoute.HandleFunc("", CreateLostFound).Methods("POST")
	baseRoute.HandleFunc("", ListLostFound).Methods("GET")
	baseRoute.HandleFunc("/{id}", GetLostFound).Methods("GET")
	baseRoute.HandleFunc("/{id}/claim", ClaimLostFound).Methods("POST")
}
