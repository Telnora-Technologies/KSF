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
	writeRoute.HandleFunc("/bulk", BulkAddToBlacklist).Methods("POST")
	writeRoute.HandleFunc("/bulk/{job_id:[0-9]+}", GetBulkBlacklistImportJobStatus).Methods("GET")

	// Outsider (OtherUsers) search/create for the add/edit screens' pickers —
	// same Admin-or-Monitoring gate as the rest of this write route, since the
	// Admin-only /admin/other-user route isn't reachable by M&E.
	writeRoute.HandleFunc("/other-users/search", SearchBlacklistOtherUsers).Methods("GET")
	writeRoute.HandleFunc("/other-users", CreateBlacklistOtherUser).Methods("POST")

	// C13b: links a filed incident report to the person a blacklist entry is
	// actually about, so that entry's own /history (above) has something real
	// to find. Same Admin-or-Monitoring gate - only the roles who can write to
	// the blacklist itself may decide a report is about one of its entries.
	writeRoute.HandleFunc("/incidents/{incident_id:[0-9]+}/link", LinkIncidentToBlacklistEntry).Methods("PUT")
}
