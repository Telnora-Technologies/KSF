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

	// Read routes: any authenticated user may look up parking records.
	readRouter := router.PathPrefix("/api/v1/parking").Subrouter()
	readRouter.Use(req.AuthMiddleware)
	readRouter.HandleFunc("/zone/traffic", handler.GetTrafficParking).Methods("GET")
	readRouter.HandleFunc("/zone/access", handler.GetAccessParking).Methods("GET")
	readRouter.HandleFunc("/current", handler.GetCurrentlyParked).Methods("GET")
	readRouter.HandleFunc("/range", handler.GetParkingByDateRange).Methods("GET")
	readRouter.HandleFunc("/summary", handler.GetParkingSummary).Methods("GET")
	readRouter.HandleFunc("/{id}", handler.GetParkingById).Methods("GET")

	// Write routes: recording a parking entry or changing its status is
	// restricted to Admin, Traffic Unit, Access Control, or Quick Response —
	// this router previously used plain AuthMiddleware for everything,
	// letting any authenticated user of any role create/mutate parking
	// records. QRF is included because its own LiveVehicleEntryScreen
	// records/updates parking entries too.
	writeRouter := router.PathPrefix("/api/v1/parking").Subrouter()
	writeRouter.Use(req.AuthMiddlewareAdminOrTrafficUnitOrAccessControlOrQRF)
	writeRouter.HandleFunc("/traffic", handler.RecordTrafficParking).Methods("POST")
	writeRouter.HandleFunc("/access", handler.RecordAccessParking).Methods("POST")
	writeRouter.HandleFunc("/{id}/status", handler.UpdateParkingStatus).Methods("PATCH")
}
