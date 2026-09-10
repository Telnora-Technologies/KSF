package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/transport/api"
	"github.com/ksf-service/pkg/transport/model"
)

// InitTransport initializes the transport module
func InitTransport(router *mux.Router) {
	// Initialize database models
	model.Init()

	// Setup routes
	api.Router(router)
}
