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

	// Owner-PII routes: a plate check and the full vehicle registry both
	// return the owner's name/contact/photo — restricted to the same
	// Admin/Traffic Unit set as the write routes below, matching the only
	// frontend consumer (frontend/src/features/traffic_unit). This used to
	// sit behind plain AuthMiddleware, letting any authenticated user in the
	// app (any role, any unit) harvest every registered owner's PII.
	ownerReadRoute := router.PathPrefix("/api/v1/traffic_control").Subrouter()
	ownerReadRoute.Use(req.AuthMiddlewareAdminOrTrafficUnit)
	ownerReadRoute.HandleFunc("/plate/{number}", CheckNumberPlate).Methods("GET")
	ownerReadRoute.HandleFunc("/vehicles", GetAllVehicles).Methods("GET")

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
	writeRoute.HandleFunc("/assignments", CreateAssignment).Methods("POST")
	writeRoute.HandleFunc("/assignments/{id}", MarkAssignmentExit).Methods("PUT")
}
