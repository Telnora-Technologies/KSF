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
	baseRoute.HandleFunc("/{operation_id:[0-9]+}/archive", ArchiveOperation).Methods("PATCH")

	// Reading operations (list/search) is also needed by M&E — they assess
	// how operations went, so they need to see what operations exist, not
	// just Admin.
	readRoute := router.PathPrefix("/api/v1/operations").Subrouter()
	readRoute.Use(req.AuthMiddlewareAdminOrGideonOrMonitoring)
	readRoute.HandleFunc("", GetAllOperations).Methods("GET")
	readRoute.HandleFunc("/search", SearchOperations).Methods("GET")

	// Gideon specific routes
	baseRouteGideon := router.PathPrefix("/api/v1/gideon/operations").Subrouter()
	baseRouteGideon.Use(req.AuthMiddlewareAdminOrGideonOrUnitHead)
	baseRouteGideon.HandleFunc("", GetAllOperationsByGideonId).Methods("GET")
	baseRouteGideon.HandleFunc("/{operation_id:[0-9]+}", GetAllOperationsByGideonIdAndperationsId).Methods("GET")
	baseRouteGideon.HandleFunc("/{operation_id:[0-9]+}", AddOprationEventSummary).Methods("PATCH")
	baseRouteGideon.HandleFunc("/{operation_id:[0-9]+}/incidents", GetOperationIncidents).Methods("GET")
	baseRouteGideon.HandleFunc("/{operation_id:[0-9]+}/report", SendOperationReport).Methods("POST")
}
