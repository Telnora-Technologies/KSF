package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// The blacklist is the organisation's record book of outsiders who must not be
// let in (not app users). Owner rule: EVERY role may SEE it; only Admin and
// Monitoring/M&E may add, edit or remove entries.
func Router(router *mux.Router) {
	// Reading the list and checking a name: any signed-in person.
	readRoute := router.PathPrefix("/api/v1/blacklist").Subrouter()
	readRoute.Use(req.AuthMiddleware)
	readRoute.HandleFunc("", ListBlacklist).Methods("GET")
	readRoute.HandleFunc("/check", IsBlacklisted).Methods("GET")

	// An entry's incident history is a list of STAFF reports, not the blacklist
	// itself: oversight tier only (Gideon read-only).
	historyRoute := router.PathPrefix("/api/v1/blacklist").Subrouter()
	historyRoute.Use(req.AuthMiddlewareAdminOrGideonOrMonitoring)
	historyRoute.HandleFunc("/{id:[0-9]+}/history", GetBlacklistIncidentHistory).Methods("GET")

	// Writes: Admin and Monitoring only. Gideon (and every other role) is read-only.
	writeRoute := router.PathPrefix("/api/v1/blacklist").Subrouter()
	writeRoute.Use(req.AuthMiddlewareAdminOrMonitoring)
	writeRoute.HandleFunc("", AddToBlacklist).Methods("POST")
	writeRoute.HandleFunc("/{id:[0-9]+}", UpdateBlacklistEntry).Methods("PUT")
	writeRoute.HandleFunc("/{id:[0-9]+}", RemoveFromBlacklist).Methods("DELETE")
}
