package api

// WorkforceHandler handles routing

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// AdminHandler handles routing
func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/workforce").Subrouter()
	//add auth middleware — admin-only for this entire subrouter, including
	//ID Management: gideon and every other role are intentionally excluded.
	baseRoute.Use(req.AuthMiddlewareAdmin)
	baseRoute.HandleFunc("", GetAllWorkForce).Methods("GET")
	baseRoute.HandleFunc("", CreateWorkForce).Methods("POST")
	baseRoute.HandleFunc("/search", SearchWorkforce).Methods("GET")
	baseRoute.HandleFunc("/{id}", UpdateWorkforce).Methods("PUT")
	baseRoute.HandleFunc("/{id}", DeleteWorkforce).Methods("DELETE")
	baseRoute.HandleFunc("/{id}/revoke", RevokeWorkforceId).Methods("POST")
	baseRoute.HandleFunc("/upload", UploadWorkforceCSV).Methods("POST")
	baseRoute.HandleFunc("/upload/{job_id:[0-9]+}", GetWorkforceUploadJobStatus).Methods("GET")

	baseRoute.HandleFunc("/department", GetAllDept).Methods("GET")
	baseRoute.HandleFunc("/department", CreateDept).Methods("POST")
	baseRoute.HandleFunc("/department/search", SearchDepartments).Methods("GET")
	baseRoute.HandleFunc("/department/{id}", UpdateDepartment).Methods("PUT")
	baseRoute.HandleFunc("/department/{id}", DeleteDepartment).Methods("DELETE")

	baseRoute.HandleFunc("/location", CreateLocation).Methods("POST")
	baseRoute.HandleFunc("/location", GetAllLocations).Methods("GET")
	baseRoute.HandleFunc("/location/{id}", UpdateLocation).Methods("PUT")
	baseRoute.HandleFunc("/location/{id}", DeleteLocation).Methods("DELETE")

	baseRoute.HandleFunc("/organization", CreateOrganization).Methods("POST")
	baseRoute.HandleFunc("/organization", GetAllOrganizations).Methods("GET")
	baseRoute.HandleFunc("/organization/search", SearchOrganizations).Methods("GET")
	baseRoute.HandleFunc("/organization/{id}", UpdateOrganization).Methods("PUT")
	baseRoute.HandleFunc("/organization/{id}", DeleteOrganization).Methods("DELETE")

	baseRoute.HandleFunc("/id-slot", ListIdSlots).Methods("GET")
	baseRoute.HandleFunc("/id-slot/{id}/history", GetIdSlotHistory).Methods("GET")
}
