package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// Router registers access control routes
func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/access_control").Subrouter()
	baseRoute.Use(req.AuthMiddleware)

	// Entry badge routes
	baseRoute.HandleFunc("/badges", CreateEntryBadge).Methods("POST")
	baseRoute.HandleFunc("/badges", GetAllEntryBadges).Methods("GET")
	baseRoute.HandleFunc("/badges/{id:[0-9]+}", GetEntryBadgeByID).Methods("GET")
	baseRoute.HandleFunc("/badges/badge-number/{badge_number}", GetEntryBadgeByBadgeNumber).Methods("GET")
	baseRoute.HandleFunc("/badges/{id:[0-9]+}", UpdateEntryBadge).Methods("PUT")
	baseRoute.HandleFunc("/badges/{id:[0-9]+}/revoke", RevokeEntryBadge).Methods("POST")
	baseRoute.HandleFunc("/badges/{id:[0-9]+}/activate", ActivateEntryBadge).Methods("POST")
	baseRoute.HandleFunc("/badges/expired", GetExpiredBadges).Methods("GET")

	// Badge activity routes
	baseRoute.HandleFunc("/badges/{id:[0-9]+}/report-lost", ReportBadgeLost).Methods("POST")
	baseRoute.HandleFunc("/badges/{id:[0-9]+}/reprint", ReprintBadge).Methods("POST")
	baseRoute.HandleFunc("/badges/{id:[0-9]+}/mark-printed", MarkBadgePrinted).Methods("POST")
	baseRoute.HandleFunc("/badges/activities", GetRecentBadgeActivities).Methods("GET")
	baseRoute.HandleFunc("/badges/{id:[0-9]+}/activities", GetBadgeActivitiesByBadgeID).Methods("GET")

	// VIP pass routes
	baseRoute.HandleFunc("/vip-passes", CreateVIPPass).Methods("POST")
	baseRoute.HandleFunc("/vip-passes", GetAllVIPPasses).Methods("GET")
	baseRoute.HandleFunc("/vip-passes/{id:[0-9]+}", GetVIPPassByID).Methods("GET")
	baseRoute.HandleFunc("/vip-passes/pass-number/{pass_number}", GetVIPPassByPassNumber).Methods("GET")
	baseRoute.HandleFunc("/vip-passes/{id:[0-9]+}", UpdateVIPPass).Methods("PUT")
	baseRoute.HandleFunc("/vip-passes/{id:[0-9]+}/revoke", RevokeVIPPass).Methods("POST")
	baseRoute.HandleFunc("/vip-passes/{id:[0-9]+}/activate", ActivateVIPPass).Methods("POST")
	baseRoute.HandleFunc("/vip-passes/{id:[0-9]+}/suspend", SuspendVIPPass).Methods("POST")
	baseRoute.HandleFunc("/vip-passes/expired", GetExpiredVIPPasses).Methods("GET")
	baseRoute.HandleFunc("/vip-passes/active", GetVIPPassesByAccessLevel).Methods("GET")

	// VIP pass activity routes
	baseRoute.HandleFunc("/vip-passes/{id:[0-9]+}/report-lost", ReportVIPPassLost).Methods("POST")
	baseRoute.HandleFunc("/vip-passes/{id:[0-9]+}/reprint", ReprintVIPPass).Methods("POST")
	baseRoute.HandleFunc("/vip-passes/{id:[0-9]+}/mark-printed", MarkVIPPassPrinted).Methods("POST")

	// VIP member routes — permanent directory + check-in/check-out log,
	// replacing the pass-number/expiry/lost-pass workflow above for the
	// simple "who's a VIP, are they on premises right now" use case.
	baseRoute.HandleFunc("/vip-members", CreateVipMember).Methods("POST")
	baseRoute.HandleFunc("/vip-members", GetAllVipMembers).Methods("GET")
	baseRoute.HandleFunc("/vip-members/{id:[0-9]+}", GetVipMemberByID).Methods("GET")
	baseRoute.HandleFunc("/vip-members/{id:[0-9]+}", UpdateVipMember).Methods("PUT")
	baseRoute.HandleFunc("/vip-members/{id:[0-9]+}", DeleteVipMember).Methods("DELETE")
	baseRoute.HandleFunc("/vip-members/{id:[0-9]+}/flag", FlagVipMember).Methods("POST")
	baseRoute.HandleFunc("/vip-members/{id:[0-9]+}/unflag", UnflagVipMember).Methods("POST")
	baseRoute.HandleFunc("/vip-members/{id:[0-9]+}/check-in", CheckInVipMember).Methods("POST")
	baseRoute.HandleFunc("/vip-members/{id:[0-9]+}/check-out", CheckOutVipMember).Methods("POST")
	baseRoute.HandleFunc("/vip-members/{id:[0-9]+}/visits", GetVipVisitHistory).Methods("GET")

	// VIP vehicle routes
	baseRoute.HandleFunc("/vip-vehicles", CreateVIPVehicle).Methods("POST")
	baseRoute.HandleFunc("/vip-vehicles", GetAllVIPVehicles).Methods("GET")
	baseRoute.HandleFunc("/vip-vehicles/search", SearchVIPVehicles).Methods("GET")
	baseRoute.HandleFunc("/vip-vehicles/on-premises", GetVehiclesOnPremises).Methods("GET")
	baseRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}", GetVIPVehicleByID).Methods("GET")
	baseRoute.HandleFunc("/vip-vehicles/plate/{plate_number}", GetVIPVehicleByPlate).Methods("GET")
	baseRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}", UpdateVIPVehicle).Methods("PUT")
	baseRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}", DeleteVIPVehicle).Methods("DELETE")
	baseRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}/entry", MarkVehicleEntry).Methods("POST")
	baseRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}/exit", MarkVehicleExit).Methods("POST")
	baseRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}/block", BlockVIPVehicle).Methods("POST")
	baseRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}/unblock", UnblockVIPVehicle).Methods("POST")
	baseRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}/activities", GetVehicleActivities).Methods("GET")
}
