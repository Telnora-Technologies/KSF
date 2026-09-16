package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/shifts").Subrouter()

	// self-service endpoints — fixed: previously unguarded, GetLoggedInUser() would read
	// a stale global Currentuser if no AuthMiddleware ran on this route first.
	selfRoute := baseRoute.PathPrefix("").Subrouter()
	selfRoute.Use(req.AuthMiddleware)
	selfRoute.HandleFunc("/user/{user_id:[0-9]+}", GetShiftsByUser).Methods("GET")
	selfRoute.HandleFunc("/{shift_id:[0-9]+}/start", StartShift).Methods("PATCH")
	selfRoute.HandleFunc("/{shift_id:[0-9]+}/end", EndShift).Methods("PATCH")

	// Shift management: any authenticated user may reach these, but every
	// handler is scoped inside the usecase (validateAssigneeInScope /
	// onDutyScopeIds) to Admin/Gideon (unrestricted), a Unit Head's own
	// unit, or a Team Lead's own currently-led team.
	adminRoute := baseRoute.PathPrefix("").Subrouter()
	adminRoute.Use(req.AuthMiddleware)
	adminRoute.HandleFunc("", CreateShift).Methods("POST")
	adminRoute.HandleFunc("/{shift_id:[0-9]+}", ModifyShiftTime).Methods("PUT")
	adminRoute.HandleFunc("/{shift_id:[0-9]+}/assign", AssignShiftToPersonnel).Methods("PATCH")
	adminRoute.HandleFunc("/{shift_id:[0-9]+}/tag", AddSpecialDutyTag).Methods("PATCH")
	adminRoute.HandleFunc("/batch", BatchCreateShifts).Methods("POST")
	adminRoute.HandleFunc("/batch", BatchDeleteShifts).Methods("DELETE")
	adminRoute.HandleFunc("/batch/complete", BatchCompleteShifts).Methods("PATCH")
	adminRoute.HandleFunc("/{shift_id:[0-9]+}/complete", CompleteShift).Methods("PATCH")
	adminRoute.HandleFunc("/{shift_id:[0-9]+}", DeleteShift).Methods("DELETE")
	adminRoute.HandleFunc("/on-duty", GetOnDutyPersonnel).Methods("GET")
	adminRoute.HandleFunc("", GetAllShifts).Methods("GET")
}
