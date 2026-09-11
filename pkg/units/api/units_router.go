package api

// UnitsHandler handles routing
import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// AdminHandler handles routing
func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/units").Subrouter()
	//add auth middleware
	baseRoute.Use(req.AuthMiddleware)
	baseRoute.HandleFunc("", GetAllUnits).Methods("GET")
	baseRoute.HandleFunc("/types", GetUnitTypes).Methods("GET")
	baseRoute.HandleFunc("/subunits", GetAllSubUnits).Methods("GET")
	baseRoute.HandleFunc("", CreateUnit).Methods("POST")
	baseRoute.HandleFunc("/subunits", CreateSubUnit).Methods("POST")
	baseRoute.HandleFunc("/assign-head", AssignUnitHead).Methods("POST")
	baseRoute.HandleFunc("/remove-head/{unitId:[0-9]+}", RemoveUnitHead).Methods("DELETE")
	baseRoute.HandleFunc("", AttachUnitsToUser).Methods("PATCH")
	baseRoute.HandleFunc("/subunits", AttachSubUnitsToUser).Methods("PATCH")
	baseRoute.HandleFunc("", EditUnit).Methods("PUT")
	baseRoute.HandleFunc("/subunits", EditSubUnit).Methods("PUT")
	baseRoute.HandleFunc("/{id:[0-9]+}", DeleteUniT).Methods("DELETE")
	baseRoute.HandleFunc("/subunits/{id:[0-9]+}", DeleteSubUniT).Methods("DELETE")
	baseRoute.HandleFunc("/user/{userId:[0-9]+}/{unitId:[0-9]+}", RemoveUserFromUnit).Methods("DELETE")
	baseRoute.HandleFunc("/subunit-user/{userId:[0-9]+}/{subUnitId:[0-9]+}", RemoveUserFromSubUnit).Methods("DELETE")
	baseRoute.HandleFunc("/user/{id:[0-9]+}", GetUserByUnit).Methods("GET")
	baseRoute.HandleFunc("/user/sub/{id:[0-9]+}", GetUserBySubUnit).Methods("GET")
}
