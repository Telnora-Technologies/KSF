package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// Router registers lost and found routes.
// G7 investigation note (2026-09-25): checked whether this should be
// restricted like lost-pass-request was - it should NOT. This is a shared
// registry of items found on-site (like the Blacklist record book), not
// personal data: "claim" logs an OUTSIDER'S name/phone as having picked an
// item up, it doesn't act on behalf of the signed-in user. The Flutter app
// deliberately shows this to every role (ksf_mobile's more_tools_screen.dart
// has no role gate on it at all), so restricting the backend here would
// break real, intended use there - left as any authenticated user.
func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/lost_and_found").Subrouter()
	baseRoute.Use(req.AuthMiddleware)
	baseRoute.HandleFunc("", CreateLostFound).Methods("POST")
	baseRoute.HandleFunc("", ListLostFound).Methods("GET")
	baseRoute.HandleFunc("/{id}", GetLostFound).Methods("GET")
	baseRoute.HandleFunc("/{id}/claim", ClaimLostFound).Methods("POST")
}
