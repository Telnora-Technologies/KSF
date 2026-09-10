package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/special-roles").Subrouter()
	baseRoute.Use(req.AuthMiddlewareAdminOrGideon)

	baseRoute.HandleFunc("/assignments", CreateSpecialRoleAssignment).Methods("POST")
	baseRoute.HandleFunc("/assignments", ListSpecialRoleAssignments).Methods("GET")
	baseRoute.HandleFunc("/assignments/{id:[0-9]+}", DeleteSpecialRoleAssignment).Methods("DELETE")
}
