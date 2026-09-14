package api

// UnitsHandler handles routing
import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// AdminHandler handles routing
func Router(router *mux.Router) {
	// Reads: any authenticated user. GetAllUnits/GetUnitTypes/GetAllSubUnits
	// are just unit names/metadata — genuinely fine for any role to read,
	// many screens across roles need it. GetUserByUnit/GetUserBySubUnit are
	// different: they return a full member roster (names, photos, contact),
	// and every real frontend caller only ever requests their own unit's
	// roster — that gap (any role, any unit ID) is now closed inside the
	// usecase layer (GetusersByUnit/GetusersBySubUnit), not at this
	// route-level gate, since the other three endpoints on this route need
	// to stay unscoped.
	readRoute := router.PathPrefix("/api/v1/units").Subrouter()
	readRoute.Use(req.AuthMiddleware)
	readRoute.HandleFunc("", GetAllUnits).Methods("GET")
	readRoute.HandleFunc("/types", GetUnitTypes).Methods("GET")
	readRoute.HandleFunc("/subunits", GetAllSubUnits).Methods("GET")
	readRoute.HandleFunc("/user/{id:[0-9]+}", GetUserByUnit).Methods("GET")
	readRoute.HandleFunc("/user/sub/{id:[0-9]+}", GetUserBySubUnit).Methods("GET")

	// Writes: Admin only. Previously gated by generic AuthMiddleware, meaning
	// any authenticated user of any (or no) role could create/delete units,
	// assign/remove a unit head, or attach/detach users from units.
	writeRoute := router.PathPrefix("/api/v1/units").Subrouter()
	writeRoute.Use(req.AuthMiddlewareAdmin)
	writeRoute.HandleFunc("", CreateUnit).Methods("POST")
	writeRoute.HandleFunc("/subunits", CreateSubUnit).Methods("POST")
	writeRoute.HandleFunc("/assign-head", AssignUnitHead).Methods("POST")
	writeRoute.HandleFunc("/remove-head/{unitId:[0-9]+}", RemoveUnitHead).Methods("DELETE")
	writeRoute.HandleFunc("", AttachUnitsToUser).Methods("PATCH")
	writeRoute.HandleFunc("/subunits", AttachSubUnitsToUser).Methods("PATCH")
	writeRoute.HandleFunc("", EditUnit).Methods("PUT")
	writeRoute.HandleFunc("/subunits", EditSubUnit).Methods("PUT")
	writeRoute.HandleFunc("/{id:[0-9]+}", DeleteUniT).Methods("DELETE")
	writeRoute.HandleFunc("/subunits/{id:[0-9]+}", DeleteSubUniT).Methods("DELETE")
	writeRoute.HandleFunc("/user/{userId:[0-9]+}/{unitId:[0-9]+}", RemoveUserFromUnit).Methods("DELETE")
	writeRoute.HandleFunc("/subunit-user/{userId:[0-9]+}/{subUnitId:[0-9]+}", RemoveUserFromSubUnit).Methods("DELETE")
}
