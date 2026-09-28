package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// Router registers access control routes
func Router(router *mux.Router) {
	// Overview reads: the top-level lists only. Previously reachable by any
	// authenticated user of any role; now Access Control's own tier, plus
	// Admin/Gideon (org-wide by design everywhere else in the app) and
	// Surveillance/Monitoring (their whole operational purpose is org-wide
	// oversight — surveillance's dashboard already has a real, working
	// dependency on the badge list). Crowd Control, Traffic Unit, and Quick
	// Response have no demonstrated need for this data and are excluded.
	//
	// VIP members are handled separately below: the final APK 1 access model
	// restricts VipMember visibility to Admin, Access Control, and Gideon
	// only — Surveillance and Monitoring & Evaluation no longer see VIPs.
	overviewRoute := router.PathPrefix("/api/v1/access_control").Subrouter()
	overviewRoute.Use(req.AuthMiddlewareAdminOrGideonOrAccessControlOrMonitoring)
	overviewRoute.HandleFunc("/badges", GetAllEntryBadges).Methods("GET")
	overviewRoute.HandleFunc("/vip-passes", GetAllVIPPasses).Methods("GET")

	// VIP Vehicle reads: same overview/detail split as badges/vip-passes
	// above, plus Traffic Unit — Traffic Unit's own VIPVehiclesScreen calls
	// these endpoints but traffic_unit was never included in any tier of the
	// shared middleware, so every call 403'd; live-tested and confirmed, and
	// fixed by adding a dedicated Traffic-Unit-inclusive middleware here
	// rather than adding traffic_unit to the badges/vip-pass tiers it has no
	// need for.
	vehicleOverviewRoute := router.PathPrefix("/api/v1/access_control").Subrouter()
	vehicleOverviewRoute.Use(req.AuthMiddlewareAdminOrGideonOrAccessControlOrMonitoringOrTrafficUnit)
	vehicleOverviewRoute.HandleFunc("/vip-vehicles", GetAllVIPVehicles).Methods("GET")

	// Sensitive reads: individual lookups, activity/visit history, and
	// anything else that exposes a specific person's detail rather than a
	// summary list. Was reachable by any of the 10 roles — a Crowd Control
	// officer could pull a VIP member's full visit history or org-wide
	// badge scan logs with zero connection to their own role's domain.
	// Access Control's own tier only, plus Admin/Gideon.
	readRoute := router.PathPrefix("/api/v1/access_control").Subrouter()
	readRoute.Use(req.AuthMiddlewareAdminOrGideonOrAccessControl)

	readRoute.HandleFunc("/badges/{id:[0-9]+}", GetEntryBadgeByID).Methods("GET")
	readRoute.HandleFunc("/badges/badge-number/{badge_number}", GetEntryBadgeByBadgeNumber).Methods("GET")
	readRoute.HandleFunc("/badges/expired", GetExpiredBadges).Methods("GET")
	readRoute.HandleFunc("/badges/activities", GetRecentBadgeActivities).Methods("GET")
	readRoute.HandleFunc("/badges/{id:[0-9]+}/activities", GetBadgeActivitiesByBadgeID).Methods("GET")
	readRoute.HandleFunc("/vip-passes/{id:[0-9]+}", GetVIPPassByID).Methods("GET")
	readRoute.HandleFunc("/vip-passes/pass-number/{pass_number}", GetVIPPassByPassNumber).Methods("GET")
	readRoute.HandleFunc("/vip-passes/expired", GetExpiredVIPPasses).Methods("GET")
	readRoute.HandleFunc("/vip-passes/active", GetVIPPassesByAccessLevel).Methods("GET")

	// VIP member reads (list, detail, visit history): Admin, Access Control,
	// and Gideon only — the final APK 1 decision is that no other role has
	// any VIP visibility at all, including the org-wide Surveillance/
	// Monitoring read access the overview tier grants for badges/passes.
	vipReadRoute := router.PathPrefix("/api/v1/access_control").Subrouter()
	vipReadRoute.Use(req.AuthMiddlewareAdminOrGideonOrAccessControl)
	vipReadRoute.HandleFunc("/vip-members", GetAllVipMembers).Methods("GET")
	vipReadRoute.HandleFunc("/vip-members/search", SearchVipMembers).Methods("GET")
	vipReadRoute.HandleFunc("/vip-members/{id:[0-9]+}", GetVipMemberByID).Methods("GET")
	vipReadRoute.HandleFunc("/vip-members/{id:[0-9]+}/visits", GetVipVisitHistory).Methods("GET")

	// The cross-VIP visit report is its own, wider tier: Admin plus
	// Monitoring & Evaluation specifically asked for visibility into how
	// often each VIP visits, without getting the rest of VIP member
	// visibility (name/contact/photo detail, flagging, check-in/out) that
	// vipReadRoute above deliberately keeps to Admin/Access Control/Gideon
	// only.
	vipReportRoute := router.PathPrefix("/api/v1/access_control").Subrouter()
	vipReportRoute.Use(req.AuthMiddlewareAdminOrMonitoring)
	vipReportRoute.HandleFunc("/vip-members/report", GetVipVisitReport).Methods("GET")

	vehicleReadRoute := router.PathPrefix("/api/v1/access_control").Subrouter()
	vehicleReadRoute.Use(req.AuthMiddlewareAdminOrGideonOrAccessControlOrTrafficUnit)
	vehicleReadRoute.HandleFunc("/vip-vehicles/search", SearchVIPVehicles).Methods("GET")
	vehicleReadRoute.HandleFunc("/vip-vehicles/on-premises", GetVehiclesOnPremises).Methods("GET")
	// The merged VIP form's own lookup: does this VIP already have a linked
	// vehicle to load into edit mode? Registered ahead of the bare {id}
	// route below so "member" is never swallowed as a numeric id attempt.
	vehicleReadRoute.HandleFunc("/vip-vehicles/member/{member_id:[0-9]+}", GetVIPVehicleByVipMemberID).Methods("GET")
	vehicleReadRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}", GetVIPVehicleByID).Methods("GET")
	vehicleReadRoute.HandleFunc("/vip-vehicles/plate/{plate_number}", GetVIPVehicleByPlate).Methods("GET")
	vehicleReadRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}/activities", GetVehicleActivities).Methods("GET")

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

	// VIP Vehicle writes: Admin/Access Control, plus Traffic Unit (same
	// reasoning as the read tiers above) — reuses the existing
	// Admin-or-TrafficUnit-or-AccessControl middleware already established
	// for the parking package.
	vehicleWriteRoute := router.PathPrefix("/api/v1/access_control").Subrouter()
	vehicleWriteRoute.Use(req.AuthMiddlewareAdminOrTrafficUnitOrAccessControl)
	vehicleWriteRoute.HandleFunc("/vip-vehicles", CreateVIPVehicle).Methods("POST")
	vehicleWriteRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}", UpdateVIPVehicle).Methods("PUT")
	vehicleWriteRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}", DeleteVIPVehicle).Methods("DELETE")
	vehicleWriteRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}/entry", MarkVehicleEntry).Methods("POST")
	vehicleWriteRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}/exit", MarkVehicleExit).Methods("POST")
	vehicleWriteRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}/block", BlockVIPVehicle).Methods("POST")
	vehicleWriteRoute.HandleFunc("/vip-vehicles/{id:[0-9]+}/unblock", UnblockVIPVehicle).Methods("POST")
}
