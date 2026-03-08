package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/shifts").Subrouter()
	// admin-only for managing shifts
	baseRoute.Use(req.AuthMiddlewareAdminOrGideonOrUnitHead)
	baseRoute.HandleFunc("", CreateShift).Methods("POST")
	baseRoute.HandleFunc("/{shift_id:[0-9]+}", ModifyShiftTime).Methods("PUT")
	baseRoute.HandleFunc("/{shift_id:[0-9]+}/assign", AssignShiftToPersonnel).Methods("PATCH")
	baseRoute.HandleFunc("/{shift_id:[0-9]+}/tag", AddSpecialDutyTag).Methods("PATCH")
	baseRoute.HandleFunc("/user/{user_id:[0-9]+}", GetShiftsByUser).Methods("GET")
	baseRoute.HandleFunc("", GetAllShifts).Methods("GET")
}
