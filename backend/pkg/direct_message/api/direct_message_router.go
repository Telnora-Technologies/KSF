package api

import (
	"github.com/gorilla/mux"
	"github.com/ksf-service/pkg/direct_message/websocket"
	req "github.com/ksf-service/utils/http"
)

// RegisterDirectMessageRoutes registers all direct message routes
// Simplified API: fewer endpoints that combine related operations
func RegisterDirectMessageRoutes(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/messages").Subrouter()
	baseRoute.Use(req.AuthMiddleware)

	// Main message routes (simplified)
	baseRoute.HandleFunc("", SendMessage).Methods("POST")                                           // Send message (creates conversation if needed)
	baseRoute.HandleFunc("", GetMessages).Methods("GET")                                            // Get all conversations with messages
	baseRoute.HandleFunc("/conversation/{conversation_id}", GetConversationMessages).Methods("GET") // Get specific conversation with messages

	// Message operations
	baseRoute.HandleFunc("/message/{message_id}", EditMessage).Methods("PUT")      // Edit message
	baseRoute.HandleFunc("/message/{message_id}", DeleteMessage).Methods("DELETE") // Delete message

	// Search and actions
	baseRoute.HandleFunc("/conversation/{conversation_id}/search", SearchMessages).Methods("GET")          // Search messages
	baseRoute.HandleFunc("/conversation/{conversation_id}/read", MarkAsRead).Methods("POST")               // Mark as read
	baseRoute.HandleFunc("/conversation/{conversation_id}/block", ToggleBlockConversation).Methods("POST") // Toggle block

	// -------- Enhanced Routes --------
	// User discovery
	baseRoute.HandleFunc("/users", GetChattableUsers).Methods("GET")         // Get users available to chat with
	baseRoute.HandleFunc("/users/team", GetTeamMembers).Methods("GET")       // Get team members
	baseRoute.HandleFunc("/users/unit-head", GetUnitHead).Methods("GET")     // Get unit head
	baseRoute.HandleFunc("/users/online", GetOnlineStatuses).Methods("POST") // Get online statuses for multiple users

	// Conversation management
	baseRoute.HandleFunc("/conversation/user/{user_id}", GetConversationByUser).Methods("GET") // Get conversation by user
	baseRoute.HandleFunc("/conversation/start", StartOrGetConversation).Methods("POST")        // Start or get existing conversation

	// WebSocket endpoint (no auth middleware for WebSocket)
	router.HandleFunc("/ws/direct-message", websocket.HandleWebSocket)
}
