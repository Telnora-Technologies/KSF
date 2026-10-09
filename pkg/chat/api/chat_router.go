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
	baseRoute.HandleFunc("/conversations/{conversation_id}", DeleteConversationHandler).Methods("DELETE")

	// /ws is registered on the parent router, outside baseRoute's
	// AuthMiddleware, because it does its own auth
	// (httputil.FetchUserFromTokenOrQuery) that accepts a browser's web
	// dashboard connecting with the token as a query parameter, alongside
	// the phone app's existing Authorization-header path. See that
	// function's comment and HandleChatConnection for why.
	router.HandleFunc("/api/v1/chat/ws", wsHandler.HandleChatConnection).Methods("GET")
}
