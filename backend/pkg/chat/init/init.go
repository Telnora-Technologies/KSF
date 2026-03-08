package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/chat/api"
	"github.com/ksf-service/pkg/chat/model"
)

// InitChat initializes the chat module
func InitChat(router *mux.Router) {
	// Initialize database models
	model.Init()

	// Register routes
	api.RegisterChatRoutes(router)
}
