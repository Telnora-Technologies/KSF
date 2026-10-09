package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// Router registers traffic control routes
func Router(router *mux.Router) {
	// Read routes: any authenticated user may look up vehicle activity/zone
	// info that doesn't carry owner PII.
	readRoute := router.PathPrefix("/api/v1/traffic_control").Subrouter()
	readRoute.Use(req.AuthMiddleware)
	readRoute.HandleFunc("/vehicles/{vehicle_id:[0-9]+}/activity/statistics", GetVehicleActivityStatistics).Methods("GET")
	readRoute.HandleFunc("/vehicles/{vehicle_id:[0-9]+}/activity/history", GetVehicleActivityHistory).Methods("GET")
	readRoute.HandleFunc("/parking_zones", GetAllParkingZones).Methods("GET")
	readRoute.HandleFunc("/parking_zones/{zone_id:[0-9]+}/capacity", GetZoneCapacity).Methods("GET")
	readRoute.HandleFunc("/officers/my-zone", GetMyZoneAssignment).Methods("GET")

	// Owner-PII routes: a plate check and the full vehicle registry both
	// return the owner's name/contact/photo — restricted to the same
	// Admin/Traffic Unit set as the write routes below, matching the only
	// frontend consumer (frontend/src/features/traffic_unit). This used to
	// sit behind plain AuthMiddleware, letting any authenticated user in the
	// app (any role, any unit) harvest every registered owner's PII.
	//
	// The zone-officer-roster routes carry the same class of leak (officer
	// contact/live-location/photo, not just a name) and were missed in that
	// original pass - any authenticated user of any role could list every
	// Traffic Unit officer's PII via /officers/eligible or see a zone's
	// assigned officers' PII via /parking_zones/{id}/officers. Moved here to
	// match.
	ownerReadRoute := router.PathPrefix("/api/v1/traffic_control").Subrouter()
	ownerReadRoute.Use(req.AuthMiddlewareAdminOrTrafficUnit)
	ownerReadRoute.HandleFunc("/plate/{number}", CheckNumberPlate).Methods("GET")
	ownerReadRoute.HandleFunc("/vehicles", GetAllVehicles).Methods("GET")
	ownerReadRoute.HandleFunc("/parking_zones/{zone_id:[0-9]+}/officers", GetZoneOfficers).Methods("GET")
	ownerReadRoute.HandleFunc("/officers/eligible", GetEligibleZoneOfficers).Methods("GET")
	ownerReadRoute.HandleFunc("/parking_zones/{zone_id:[0-9]+}/history", GetZoneHistory).Methods("GET")

	// Write routes: creating/editing a vehicle record, changing its status,
	// or controlling a parking zone (capacity, open/close) is restricted to
	// Admin or Traffic Unit — this router previously used plain AuthMiddleware
	// for every route, letting any authenticated user clear a vehicle for
	// access or shut down a parking zone.
	writeRoute := router.PathPrefix("/api/v1/traffic_control").Subrouter()
	writeRoute.Use(req.AuthMiddlewareAdminOrTrafficUnit)
	writeRoute.HandleFunc("/vehicles", CreateVehicle).Methods("POST")
	writeRoute.HandleFunc("/vehicles/{vehicle_id:[0-9]+}/owner", UpdateVehicleOwner).Methods("PATCH")
	writeRoute.HandleFunc("/vehicles/{vehicle_id:[0-9]+}/status", UpdateVehicleStatus).Methods("PATCH")
	writeRoute.HandleFunc("/vehicles/{vehicle_id:[0-9]+}/activity", RecordVehicleActivity).Methods("POST")
	writeRoute.HandleFunc("/parking_zones", CreateParkingZone).Methods("POST")
	writeRoute.HandleFunc("/parking_zones/{zone_id:[0-9]+}/capacity", UpdateZoneCapacity).Methods("PATCH")
	writeRoute.HandleFunc("/parking_zones/{zone_id:[0-9]+}/open", SetZoneOpenClose).Methods("PATCH")
	// The officers on a zone (or the lead / Admin) keep its count up to date, mark it full
	// (alerting traffic, the Gideons and Admin, never M&E) and reopen it. The usecase checks
	// the caller is on THAT zone, the Traffic Team Lead or Admin.
	writeRoute.HandleFunc("/parking_zones/{zone_id:[0-9]+}/count", UpdateZoneCount).Methods("POST")
	writeRoute.HandleFunc("/parking_zones/{zone_id:[0-9]+}/full", MarkZoneFull).Methods("POST")
	writeRoute.HandleFunc("/parking_zones/{zone_id:[0-9]+}/reopen", ReopenZone).Methods("POST")
	// Zone officer assignment: authorizeZoneManagement (in the usecase) further
	// narrows this from "any Traffic Unit member" to "Admin or the Traffic
	// Team Lead" - kept at this broad router gate, like zone creation above,
	// rather than a separate middleware, so the refusal comes from one place.
	writeRoute.HandleFunc("/parking_zones/{zone_id:[0-9]+}/officers", AssignZoneOfficer).Methods("POST")
	writeRoute.HandleFunc("/parking_zones/{zone_id:[0-9]+}/officers/{officer_id:[0-9]+}", RemoveZoneOfficer).Methods("DELETE")
	writeRoute.HandleFunc("/assignments", CreateAssignment).Methods("POST")
	writeRoute.HandleFunc("/assignments/{id}", MarkAssignmentExit).Methods("PUT")
}
