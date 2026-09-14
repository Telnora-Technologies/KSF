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

	// Crowd control's own incident actions and field-report flow — Admin,
	// Gideon, or Crowd Control only (mirrors the QRF-tier pattern in
	// pkg/incident/api, scoped to this role's own domain instead).
	ccRoute := router.PathPrefix("/api/v1/crowd_control").Subrouter()
	ccRoute.Use(req.AuthMiddlewareAdminOrGideonOrCrowdControl)
	ccRoute.HandleFunc("/incident/{incident_id:[0-9]+}/escalate-severity", EscalateSeverity).Methods("POST")
	ccRoute.HandleFunc("/incident/{incident_id:[0-9]+}/note", AddNote).Methods("POST")
	ccRoute.HandleFunc("/media", UploadMedia).Methods("POST")
	ccRoute.HandleFunc("/report", ReportAndNotify).Methods("POST")
}
