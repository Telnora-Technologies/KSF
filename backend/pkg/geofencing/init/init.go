package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/geofencing/api"
	"github.com/ksf-service/pkg/geofencing/model"
	"github.com/ksf-service/pkg/geofencing/repository"
	"github.com/ksf-service/pkg/geofencing/usecase"
)

// InitGeofencing initializes the geofencing module
func InitGeofencing(router *mux.Router) {
	// Initialize database models
	model.Init()

	// Initialize repository
	repo := repository.NewGeofencingRepository()

	// Initialize usecase
	uc := usecase.NewGeofencingUsecase(repo)

	// Initialize API
	geofencingAPI := api.NewGeofencingAPI(uc)

	// Register routes
	geofencingAPI.InitRoutes(router)
}
