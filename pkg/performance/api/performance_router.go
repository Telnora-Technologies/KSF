package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// Router registers performance routes
func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/performance").Subrouter()
	baseRoute.Use(req.AuthMiddleware)

	// Member performance routes
	baseRoute.HandleFunc("/members/{id:[0-9]+}", GetMemberPerformance).Methods("GET")
	// C2b: org-wide compliance snapshot for M&E's Compliance screen -
	// authorization (Admin/M&E only) is checked inside the usecase itself.
	baseRoute.HandleFunc("/compliance-summary", GetOrgComplianceSummary).Methods("GET")
}
