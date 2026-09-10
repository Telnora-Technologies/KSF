package api

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/chat/websocket"
	req "github.com/ksf-service/utils/http"
)

func Router(router *mux.Router, wsHandler *websocket.Handler) {
	baseRoute := router.PathPrefix("/api/v1/chat").Subrouter()
	baseRoute.Use(req.AuthMiddleware)

	baseRoute.HandleFunc("/users", GetChatUsersHandler).Methods("GET")
	baseRoute.HandleFunc("/conversations", GetConversationsHandler).Methods("GET")
	baseRoute.HandleFunc("/direct", CreateDirectConversationHandler).Methods("POST")
	baseRoute.HandleFunc("/groups", CreateGroupConversationHandler).Methods("POST")
	baseRoute.HandleFunc("/conversations/{conversation_id}/messages", GetMessagesHandler).Methods("GET")
	baseRoute.HandleFunc("/conversations/{conversation_id}/messages", SendMessageHandler).Methods("POST")
	baseRoute.HandleFunc("/conversations/{conversation_id}/read", MarkConversationReadHandler).Methods("POST")
	baseRoute.HandleFunc("/ws", wsHandler.HandleChatConnection).Methods("GET")
}
