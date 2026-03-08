package api

// 4rainingHandler handles routing
import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

func Router(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/training").Subrouter()
	baseRouteAdmin := router.PathPrefix("/api/v1/admin/training").Subrouter()
	//add auth middleware
	baseRoute.Use(req.AuthMiddleware)
	baseRouteAdmin.Use(req.AuthMiddlewareAdmin)

	//admin
	baseRouteAdmin.HandleFunc("", CreateTraining).Methods("POST")
	baseRouteAdmin.HandleFunc("", AdminGetAllTrainings).Methods("GET")

	//user routes
	baseRoute.HandleFunc("", GetUserTraining).Methods("GET")

}
