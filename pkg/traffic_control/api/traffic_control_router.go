package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// Router registers traffic control routes
func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/traffic_control").Subrouter()
	baseRoute.Use(req.AuthMiddleware)
	baseRoute.HandleFunc("/plate/{number}", CheckNumberPlate).Methods("GET")
	// vehicles
	baseRoute.HandleFunc("/vehicles", CreateVehicle).Methods("POST")
	baseRoute.HandleFunc("/vehicles", GetAllVehicles).Methods("GET")
	baseRoute.HandleFunc("/vehicles/{vehicle_id:[0-9]+}/owner", UpdateVehicleOwner).Methods("PATCH")
	baseRoute.HandleFunc("/vehicles/{vehicle_id:[0-9]+}/status", UpdateVehicleStatus).Methods("PATCH")
	// vehicle activity
	baseRoute.HandleFunc("/vehicles/{vehicle_id:[0-9]+}/activity", RecordVehicleActivity).Methods("POST")
	baseRoute.HandleFunc("/vehicles/{vehicle_id:[0-9]+}/activity/statistics", GetVehicleActivityStatistics).Methods("GET")
	baseRoute.HandleFunc("/vehicles/{vehicle_id:[0-9]+}/activity/history", GetVehicleActivityHistory).Methods("GET")
	baseRoute.HandleFunc("/parking_zones", CreateParkingZone).Methods("POST")
	baseRoute.HandleFunc("/parking_zones", GetAllParkingZones).Methods("GET")
	baseRoute.HandleFunc("/parking_zones/{zone_id:[0-9]+}/capacity", GetZoneCapacity).Methods("GET")
	baseRoute.HandleFunc("/parking_zones/{zone_id:[0-9]+}/capacity", UpdateZoneCapacity).Methods("PATCH")
	baseRoute.HandleFunc("/parking_zones/{zone_id:[0-9]+}/open", SetZoneOpenClose).Methods("PATCH")
	baseRoute.HandleFunc("/assignments", CreateAssignment).Methods("POST")
	baseRoute.HandleFunc("/assignments/{id}", MarkAssignmentExit).Methods("PUT")
}
