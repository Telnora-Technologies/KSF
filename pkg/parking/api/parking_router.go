package api

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/parking/repository"
	"github.com/ksf-service/pkg/parking/usecase"
	req "github.com/ksf-service/utils/http"
)

// Router registers all parking routes
func Router(router *mux.Router) {
	// Initialize dependencies
	db := database.GetDB()
	repo := repository.NewParkingRepository(db)
	uc := usecase.NewParkingUseCase(repo)
	handler := NewParkingHandler(uc)

	// Create sub-router for parking endpoints with API prefix
	parkingRouter := router.PathPrefix("/api/v1/parking").Subrouter()

	// Add authentication middleware
	parkingRouter.Use(req.AuthMiddleware)

	// Traffic parking endpoints
	parkingRouter.HandleFunc("/traffic", handler.RecordTrafficParking).Methods("POST")
	parkingRouter.HandleFunc("/zone/traffic", handler.GetTrafficParking).Methods("GET")

	// Access parking endpoints
	parkingRouter.HandleFunc("/access", handler.RecordAccessParking).Methods("POST")
	parkingRouter.HandleFunc("/zone/access", handler.GetAccessParking).Methods("GET")

	// General parking endpoints - specific routes BEFORE generic {id} route
	parkingRouter.HandleFunc("/current", handler.GetCurrentlyParked).Methods("GET")
	parkingRouter.HandleFunc("/range", handler.GetParkingByDateRange).Methods("GET")
	parkingRouter.HandleFunc("/summary", handler.GetParkingSummary).Methods("GET")
	parkingRouter.HandleFunc("/{id}", handler.GetParkingById).Methods("GET")
	parkingRouter.HandleFunc("/{id}/status", handler.UpdateParkingStatus).Methods("PATCH")
}
