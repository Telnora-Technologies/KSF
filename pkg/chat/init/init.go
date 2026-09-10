package init

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/chat/api"
	"github.com/ksf-service/pkg/chat/model"
	"github.com/ksf-service/pkg/chat/websocket"
)

var wsHub *websocket.Hub
var wsHandler *websocket.Handler

// GetWebSocketHub returns the global WebSocket hub
func GetWebSocketHub() *websocket.Hub {
	return wsHub
}

// GetWebSocketHandler returns the global WebSocket handler
func GetWebSocketHandler() *websocket.Handler {
	return wsHandler
}

func InitChat(router *mux.Router) {
	model.Init()

	// Initialize WebSocket
	wsHub = websocket.NewHub()
	wsHandler = websocket.NewWebSocketHandler(wsHub)

	// Start hub event loop
	go wsHub.Run()

	// Set WebSocket handler in API package
	api.SetWebSocketHandler(wsHandler)

	api.Router(router, wsHandler)
}
