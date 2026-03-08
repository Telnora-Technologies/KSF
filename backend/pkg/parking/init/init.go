package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/parking/api"
	"github.com/ksf-service/pkg/parking/model"
)

// InitParking initializes the parking module
func InitParking(router *mux.Router) {
	// Initialize models and database tables
	model.Init()

	// Register API routes
	api.Router(router)
}
