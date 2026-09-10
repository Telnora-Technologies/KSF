package api

// WorkforceHandler handles routing

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// AdminHandler handles routing
func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/workforce").Subrouter()
	//add auth middleware
	baseRoute.Use(req.AuthMiddlewareAdmin)
	baseRoute.HandleFunc("", GetAllWorkForce).Methods("GET")
	baseRoute.HandleFunc("", CreateWorkForce).Methods("POST")
	baseRoute.HandleFunc("/{id}", UpdateWorkforce).Methods("PUT")
	baseRoute.HandleFunc("/{id}", DeleteWorkforce).Methods("DELETE")
	baseRoute.HandleFunc("/upload", UploadWorkforceCSV).Methods("POST")

	baseRoute.HandleFunc("/department", GetAllDept).Methods("GET")
	baseRoute.HandleFunc("/department", CreateDept).Methods("POST")
	baseRoute.HandleFunc("/department/{id}", UpdateDepartment).Methods("PUT")

	baseRoute.HandleFunc("/region", CreateRegion).Methods("POST")
	baseRoute.HandleFunc("/region", GetAAllWorkforceRegion).Methods("GET")
	baseRoute.HandleFunc("/region/{id}", UpdateRegion).Methods("PUT")

	baseRoute.HandleFunc("/region/{regionId}/departments", GetDepartmentsByRegion).Methods("GET")
}
