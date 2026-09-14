package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// Router registers access control routes
func Router(router *mux.Router) {
	// Read routes: any authenticated user may look up badges/passes/vehicles.
	readRoute := router.PathPrefix("/api/v1/access_control").Subrouter()
	readRoute.Use(req.AuthMiddleware)

	readRoute.HandleFunc("/badges", GetAllEntryBadges).Methods("GET")
	readRoute.HandleFunc("/badges/{id:[0-9]+}", GetEntryBadgeByID).Methods("GET")
	readRoute.HandleFunc("/badges/badge-number/{badge_number}", GetEntryBadgeByBadgeNumber).Methods("GET")
	readRoute.HandleFunc("/badges/expired", GetExpiredBadges).Methods("GET")
	readRoute.HandleFunc("/badges/activities", GetRecentBadgeActivities).Methods("GET")
	readRoute.HandleFunc("/badges/{id:[0-9]+}/activities", GetBadgeActivitiesByBadgeID).Methods("GET")
	readRoute.HandleFunc("/vip-passes", GetAllVIPPasses).Methods("GET")
	readRoute.HandleFunc("/vip-passes/{id:[0-9]+}", GetVIPPassByID).Methods("GET")
	readRoute.HandleFunc("/vip-passes/pass-number/{pass_number}", GetVIPPassByPassNumber).Methods("GET")
	readRoute.HandleFunc("/vip-passes/expired", GetExpiredVIPPasses).Methods("GET")
	readRoute.HandleFunc("/vip-passes/active", GetVIPPassesByAccessLevel).Methods("GET")
	readRoute.HandleFunc("/vip-members", GetAllVipMembers).Methods("GET")
	readRoute.HandleFunc("/vip-members/{id:[0-9]+}", GetVipMemberByID).Methods("GET")
	readRoute.HandleFunc("/vip-members/{id:[0-9]+}/visits", GetVipVisitHistory).Methods("GET")
	readRoute.HandleFunc("/vip-vehicles", GetAllVIPVehicles).Methods("GET")
	readRoute.HandleFunc("/vip-vehicles/search", SearchVIPVehicles).Methods("GET")
	readRoute.HandleFunc("/vip-vehicles/on-premises", GetVehiclesOnPremises).Methods("GET")
	readRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}", GetVIPVehicleByID).Methods("GET")
	readRoute.HandleFunc("/vip-vehicles/plate/{plate_number}", GetVIPVehicleByPlate).Methods("GET")
	readRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}/activities", GetVehicleActivities).Methods("GET")

	// Write routes: creating, editing, revoking, or otherwise changing a
	// badge/pass/vehicle's access status is restricted to Admin or Access
	// Control — this router previously used plain AuthMiddleware for
	// everything, letting any authenticated user of any role revoke a badge,
	// suspend a VIP pass, or unblock a vehicle.
	writeRoute := router.PathPrefix("/api/v1/access_control").Subrouter()
	writeRoute.Use(req.AuthMiddlewareAdminOrAccessControl)

	writeRoute.HandleFunc("/badges", CreateEntryBadge).Methods("POST")
	writeRoute.HandleFunc("/badges/{id:[0-9]+}", UpdateEntryBadge).Methods("PUT")
	writeRoute.HandleFunc("/badges/{id:[0-9]+}/revoke", RevokeEntryBadge).Methods("POST")
	writeRoute.HandleFunc("/badges/{id:[0-9]+}/activate", ActivateEntryBadge).Methods("POST")
	writeRoute.HandleFunc("/badges/{id:[0-9]+}/report-lost", ReportBadgeLost).Methods("POST")
	writeRoute.HandleFunc("/badges/{id:[0-9]+}/reprint", ReprintBadge).Methods("POST")
	writeRoute.HandleFunc("/badges/{id:[0-9]+}/mark-printed", MarkBadgePrinted).Methods("POST")

	writeRoute.HandleFunc("/vip-passes", CreateVIPPass).Methods("POST")
	writeRoute.HandleFunc("/vip-passes/{id:[0-9]+}", UpdateVIPPass).Methods("PUT")
	writeRoute.HandleFunc("/vip-passes/{id:[0-9]+}/revoke", RevokeVIPPass).Methods("POST")
	writeRoute.HandleFunc("/vip-passes/{id:[0-9]+}/activate", ActivateVIPPass).Methods("POST")
	writeRoute.HandleFunc("/vip-passes/{id:[0-9]+}/suspend", SuspendVIPPass).Methods("POST")
	writeRoute.HandleFunc("/vip-passes/{id:[0-9]+}/report-lost", ReportVIPPassLost).Methods("POST")
	writeRoute.HandleFunc("/vip-passes/{id:[0-9]+}/reprint", ReprintVIPPass).Methods("POST")
	writeRoute.HandleFunc("/vip-passes/{id:[0-9]+}/mark-printed", MarkVIPPassPrinted).Methods("POST")

	writeRoute.HandleFunc("/vip-members", CreateVipMember).Methods("POST")
	writeRoute.HandleFunc("/vip-members/{id:[0-9]+}", UpdateVipMember).Methods("PUT")
	writeRoute.HandleFunc("/vip-members/{id:[0-9]+}", DeleteVipMember).Methods("DELETE")
	writeRoute.HandleFunc("/vip-members/{id:[0-9]+}/flag", FlagVipMember).Methods("POST")
	writeRoute.HandleFunc("/vip-members/{id:[0-9]+}/unflag", UnflagVipMember).Methods("POST")
	writeRoute.HandleFunc("/vip-members/{id:[0-9]+}/check-in", CheckInVipMember).Methods("POST")
	writeRoute.HandleFunc("/vip-members/{id:[0-9]+}/check-out", CheckOutVipMember).Methods("POST")

	writeRoute.HandleFunc("/vip-vehicles", CreateVIPVehicle).Methods("POST")
	writeRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}", UpdateVIPVehicle).Methods("PUT")
	writeRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}", DeleteVIPVehicle).Methods("DELETE")
	writeRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}/entry", MarkVehicleEntry).Methods("POST")
	writeRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}/exit", MarkVehicleExit).Methods("POST")
	writeRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}/block", BlockVIPVehicle).Methods("POST")
	writeRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}/unblock", UnblockVIPVehicle).Methods("POST")
}
