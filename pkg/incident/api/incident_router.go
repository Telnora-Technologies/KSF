package api

// IncidentHandler handles routing
import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/incident").Subrouter()
	//add auth middleware
	baseRoute.Use(req.AuthMiddleware)
	baseRoute.HandleFunc("", CreateIncident).Methods("POST")
	// Upload one captured photo/video/audio file up front, so its real URL
	// can be included when the report itself is filed right after.
	baseRoute.HandleFunc("/media", UploadIncidentMedia).Methods("POST")
	baseRoute.HandleFunc("", GetUserIncidents).Methods("GET")
	// "what am I leading right now" dashboard — every operation+role group
	// the caller is currently the team lead of, with membership and
	// incidents. Open to any authenticated user; only ever returns their
	// own leaderships.
	baseRoute.HandleFunc("/my-leadership", GetMyLeadershipDashboard).Methods("GET")
	baseRoute.HandleFunc("/my-teammates", GetMyTeammates).Methods("GET")
	// active operations the caller can file a report against (rostered on, or
	// commanded) — the app asks which one when there is more than one
	baseRoute.HandleFunc("/my-operations", GetMyActiveOperations).Methods("GET")
	// fetch incidents by creator user id
	baseRoute.HandleFunc("/{user_id:[0-9]+}", GetIncidentsByUserID).Methods("GET")
	// fetch incidents filed by anyone the caller currently leads - no id,
	// always "my own team"
	baseRoute.HandleFunc("/my-team", GetIncidentsByTeamLead).Methods("GET")
	baseRoute.HandleFunc("/status/{incident_id:[0-9]+}", UpdateIncidentStatus).Methods("PUT")
	baseRoute.HandleFunc("/details/{incident_id:[0-9]+}", UpdateIncidentDetails).Methods("PUT")
	// escalate incident to admin
	baseRoute.HandleFunc("/{incident_id:[0-9]+}/escalate-admin", EscalateIncidentToAdmin).Methods("POST")
	// escalate incident to QRF
	baseRoute.HandleFunc("/{incident_id:[0-9]+}/escalate-qrf", EscalateIncidentToQRF).Methods("POST")
	// reassign incident to a role's shared queue (qrf, access_control,
	// crowd_control, surveillance, traffic) — not a permanent Unit. Gideon
	// hands an incident to a function, not an organizational structure.
	baseRoute.HandleFunc("/{incident_id:[0-9]+}/reassign", ReassignIncident).Methods("POST")

	// Field-response routes — restricted to Admin/Gideon/QRF/access_control/
	// surveillance/crowd_control/traffic_unit (any holder of that role may
	// act on any incident in their shared queue, not just the one who
	// accepted it), not every authenticated user regardless of role. This
	// used to be QRF-only; extended to the other 4 roles once Gideon could
	// reassign an incident into any of their queues, not just QRF's.
	qrfRoute := router.PathPrefix("/api/v1/qrf").Subrouter()
	qrfRoute.Use(req.AuthMiddlewareAdminOrGideonOrFieldResponse)
	qrfRoute.HandleFunc("/incidents/assigned", GetQRFAssignedIncidents).Methods("GET")
	qrfRoute.HandleFunc("/incidents/queue", GetQRFEscalationQueue).Methods("GET")
	// per-role queue, e.g. /api/v1/qrf/incidents/queue/access_control
	qrfRoute.HandleFunc("/incidents/queue/{role}", GetRoleEscalationQueue).Methods("GET")
	qrfRoute.HandleFunc("/incidents/closed-today", GetClosedTodayIncidents).Methods("GET")
	qrfRoute.HandleFunc("/incident/{incident_id:[0-9]+}/accept", AcceptIncident).Methods("POST")
	qrfRoute.HandleFunc("/incident/{incident_id:[0-9]+}/release", ReleaseIncident).Methods("POST")
	qrfRoute.HandleFunc("/incident/{incident_id:[0-9]+}/enroute", MarkEnRoute).Methods("POST")
	qrfRoute.HandleFunc("/incident/{incident_id:[0-9]+}/onscene", MarkOnScene).Methods("POST")
	qrfRoute.HandleFunc("/incident/{incident_id:[0-9]+}/close", CloseIncident).Methods("POST")
	qrfRoute.HandleFunc("/incident/{incident_id:[0-9]+}/note", AddIncidentNote).Methods("POST")
	qrfRoute.HandleFunc("/incident/{incident_id:[0-9]+}/media", AttachIncidentMedia).Methods("POST")

	// Recurring risk patterns (rising zones, repeat subjects) — aggregate,
	// organisation-wide analysis, not a single-incident lookup, so it's scoped
	// to Admin/M&E only. Gideon is operation-only and sees only their own
	// operation's incidents (GET "" and /escalations), never the org-wide
	// rollups or exports.
	riskRoute := router.PathPrefix("/api/v1/incident").Subrouter()
	riskRoute.Use(req.AuthMiddlewareAdminOrMonitoring)
	riskRoute.HandleFunc("/risk-patterns", GetRecurringRiskPatterns).Methods("GET")
	// Admin-wide export — same tier as risk-patterns, deliberately distinct
	// from the self/unassigned-scoped "" GET above (GetUserIncidents).
	riskRoute.HandleFunc("/export", GetAllIncidentsForExport).Methods("GET")
	// Every team on every running operation plus the M&E team itself, names only -
	// the M&E / Admin "My Team" overview.
	riskRoute.HandleFunc("/oversight-teams", GetOversightTeams).Methods("GET")
	// B13b: single-incident lookup by id, for notification deep-linking.
	// Reuses the existing "/details/{id}" path (already used by the PUT
	// above) with a GET instead, so it can't collide with baseRoute's own
	// bare "/{user_id:[0-9]+}" GET route on the same prefix.
	riskRoute.HandleFunc("/details/{incident_id:[0-9]+}", GetIncidentByID).Methods("GET")

	// Escalated (critical-severity) incidents — previously sat on baseRoute
	// with no role restriction at all, so any authenticated user of any role
	// could see every critical incident system-wide. Admin/Gideon/M&E only
	// now; the usecase further scopes a Gideon's view to their own
	// operation(s), while Admin/M&E see every critical incident system-wide.
	escalationRoute := router.PathPrefix("/api/v1/incident").Subrouter()
	escalationRoute.Use(req.AuthMiddlewareAdminOrGideonOrMonitoring)
	escalationRoute.HandleFunc("/escalations", GetEscalations).Methods("GET")
}
