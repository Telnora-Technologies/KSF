package api

// OperationsHandler handles routing
import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/operations").Subrouter()
	//add auth middleware
	baseRoute.Use(req.AuthMiddlewareAdmin)
	baseRoute.HandleFunc("/zone/create", CreateOperationZone).Methods("POST")
	baseRoute.HandleFunc("/zone", GetAllZones).Methods("GET")
	baseRoute.HandleFunc("/zone/{zone_id:[0-9]+}", RestrictUnrestrictZone).Methods("PUT")
	baseRoute.HandleFunc("/zone/{zone_id:[0-9]+}", UpdateOperationZone).Methods("PATCH")
	baseRoute.HandleFunc("/zone/{zone_id:[0-9]+}", DeleteOperationZone).Methods("DELETE")
	baseRoute.HandleFunc("", CreateOperations).Methods("POST")
	baseRoute.HandleFunc("", AttachOperationToUser).Methods("PATCH")
	baseRoute.HandleFunc("/{operation_id:[0-9]+}", UpdateOperation).Methods("PUT")
	baseRoute.HandleFunc("/{operation_id:[0-9]+}", DeleteOperation).Methods("DELETE")
	// Permanent delete of an operation and everything recorded under it (Admin only):
	// the preview counts what would go, the delete needs the name typed back.
	baseRoute.HandleFunc("/{operation_id:[0-9]+}/purge-preview", PurgePreviewOperation).Methods("GET")
	baseRoute.HandleFunc("/{operation_id:[0-9]+}/purge", PurgeOperation).Methods("DELETE")
	baseRoute.HandleFunc("/{operation_id:[0-9]+}/archive", ArchiveOperation).Methods("PATCH")
	baseRoute.HandleFunc("/{operation_id:[0-9]+}/cancel", CancelOperation).Methods("PATCH")
	baseRoute.HandleFunc("/{operation_id:[0-9]+}/reactivate", ReactivateOperation).Methods("PATCH")
	baseRoute.HandleFunc("/{operation_id:[0-9]+}/end-now", EndOperationNow).Methods("PATCH")
	baseRoute.HandleFunc("/{operation_id:[0-9]+}/start-now", StartOperationNow).Methods("PATCH")

	// Reading operations (list/search) is also needed by M&E — they assess
	// how operations went, so they need to see what operations exist, not
	// just Admin. Gideon is operation-only and uses /gideon/operations (their
	// own operations) instead of the organisation-wide list.
	readRoute := router.PathPrefix("/api/v1/operations").Subrouter()
	readRoute.Use(req.AuthMiddlewareAdminOrMonitoring)
	readRoute.HandleFunc("", GetAllOperations).Methods("GET")
	readRoute.HandleFunc("/search", SearchOperations).Methods("GET")
	// Admin-wide export — same data/tier as the plain list above, but also
	// writes an audit line (see GetAllOperationsForExport).
	readRoute.HandleFunc("/export", GetAllOperationsForExport).Methods("GET")
	// C13b/C13c: an operation's own incidents, on the same Admin-or-Monitoring
	// tier as the rest of this subrouter - the identical handler already used
	// under /gideon/operations (that one is Gideon-or-Admin only, deliberately
	// not open to M&E). GetOperationIncidents's own usecase already authorizes
	// M&E org-wide; this just gives M&E an actual route that reaches it, so
	// M&E can review a report and use the blacklist-link action the same way
	// Admin does, without duplicating Admin's other, genuinely Admin/Gideon-
	// only actions (note/reassign/close) onto M&E.
	readRoute.HandleFunc("/{operation_id:[0-9]+}/incidents", GetOperationIncidents).Methods("GET")

	// Gideon specific routes
	baseRouteGideon := router.PathPrefix("/api/v1/gideon/operations").Subrouter()
	baseRouteGideon.Use(req.AuthMiddlewareAdminOrGideon)
	baseRouteGideon.HandleFunc("", GetAllOperationsByGideonId).Methods("GET")
	baseRouteGideon.HandleFunc("/{operation_id:[0-9]+}", GetAllOperationsByGideonIdAndperationsId).Methods("GET")
	baseRouteGideon.HandleFunc("/{operation_id:[0-9]+}/incidents", GetOperationIncidents).Methods("GET")
	baseRouteGideon.HandleFunc("/{operation_id:[0-9]+}/report", SendOperationReport).Methods("POST")

	// Saving an event summary is also part of Monitoring/M&E's own job
	// (assessing how an operation went) — its own subrouter, not lumped into
	// baseRouteGideon above, so M&E doesn't also gain the read/report routes
	// there that stay Gideon/Admin only.
	summaryRoute := router.PathPrefix("/api/v1/gideon/operations").Subrouter()
	summaryRoute.Use(req.AuthMiddlewareAdminOrGideonOrMonitoring)
	summaryRoute.HandleFunc("/{operation_id:[0-9]+}", AddOprationEventSummary).Methods("PATCH")
}
