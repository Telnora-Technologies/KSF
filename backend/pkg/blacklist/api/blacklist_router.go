package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/blacklist").Subrouter()
	baseRoute.Use(req.AuthMiddlewareAdminOrGideonOrMonitoring)
	baseRoute.HandleFunc("", AddToBlacklist).Methods("POST")
	baseRoute.HandleFunc("", ListBlacklist).Methods("GET")
	baseRoute.HandleFunc("/check", IsBlacklisted).Methods("GET")
	baseRoute.HandleFunc("/{id:[0-9]+}", UpdateBlacklistEntry).Methods("PUT")
	baseRoute.HandleFunc("/{id:[0-9]+}/history", GetBlacklistIncidentHistory).Methods("GET")
	baseRoute.HandleFunc("/{id:[0-9]+}", RemoveFromBlacklist).Methods("DELETE")
}
