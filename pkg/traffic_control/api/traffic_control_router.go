package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// Router registers traffic control routes
func Router(router *mux.Router) {
	// Read routes: any authenticated user may look up vehicles/zones.
	readRoute := router.PathPrefix("/api/v1/traffic_control").Subrouter()
	readRoute.Use(req.AuthMiddleware)
	readRoute.HandleFunc("/plate/{number}", CheckNumberPlate).Methods("GET")
	readRoute.HandleFunc("/vehicles", GetAllVehicles).Methods("GET")
	readRoute.HandleFunc("/vehicles/{vehicle_id:[0-9]+}/activity/statistics", GetVehicleActivityStatistics).Methods("GET")
	readRoute.HandleFunc("/vehicles/{vehicle_id:[0-9]+}/activity/history", GetVehicleActivityHistory).Methods("GET")
	readRoute.HandleFunc("/parking_zones", GetAllParkingZones).Methods("GET")
	readRoute.HandleFunc("/parking_zones/{zone_id:[0-9]+}/capacity", GetZoneCapacity).Methods("GET")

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
