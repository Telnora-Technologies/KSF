package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/direct_message/api"
	"github.com/ksf-service/pkg/direct_message/model"
	"github.com/ksf-service/pkg/direct_message/websocket"
)

// InitDirectMessage initializes the direct message module
func InitDirectMessage(router *mux.Router) {
	// Initialize database models
	model.Init(database.GetDB())

	// Initialize WebSocket hub
	websocket.Init()

	// Register routes
	api.RegisterDirectMessageRoutes(router)
}
