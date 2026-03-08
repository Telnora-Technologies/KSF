package api

import (
	"github.com/gorilla/mux"
	req "github.com/ksf-service/utils/http"
)

// RegisterChatRoutes registers all chat routes
func RegisterChatRoutes(router *mux.Router) {
	baseRoute := router.PathPrefix("/api/v1/chat").Subrouter()
	baseRoute.Use(req.AuthMiddleware)

	// Chat room routes
	baseRoute.HandleFunc("/rooms", CreateChatRoom).Methods("POST")
	baseRoute.HandleFunc("/rooms", GetUserChatRooms).Methods("GET")
	baseRoute.HandleFunc("/rooms/available", GetAvailableRooms).Methods("GET")     // Rooms user can join
	baseRoute.HandleFunc("/rooms/unit", GetUserUnitRooms).Methods("GET")           // User's unit rooms
	baseRoute.HandleFunc("/rooms/unit", GetOrCreateUnitChat).Methods("POST")       // Create/get unit room
	baseRoute.HandleFunc("/rooms/role-based", CreateRoleBasedRoom).Methods("POST") // Create role-based room
	baseRoute.HandleFunc("/rooms/{id}", GetChatRoom).Methods("GET")
	baseRoute.HandleFunc("/rooms/{id}", UpdateChatRoom).Methods("PUT")
	baseRoute.HandleFunc("/rooms/{id}", DeleteChatRoom).Methods("DELETE")
	baseRoute.HandleFunc("/rooms/{id}/join", JoinRoleBasedRoom).Methods("POST") // Join room (for role-based)
	baseRoute.HandleFunc("/rooms/{id}/leave", LeaveRoom).Methods("POST")        // Leave room

	// Message routes
	baseRoute.HandleFunc("/rooms/{id}/messages", SendMessage).Methods("POST")
	baseRoute.HandleFunc("/rooms/{id}/messages", GetChatMessages).Methods("GET")
	baseRoute.HandleFunc("/rooms/{id}/messages/search", SearchMessages).Methods("GET")
	baseRoute.HandleFunc("/rooms/{id}/messages/pinned", GetPinnedMessages).Methods("GET")
	baseRoute.HandleFunc("/rooms/{id}/messages/{message_id}", EditMessage).Methods("PUT")
	baseRoute.HandleFunc("/rooms/{id}/messages/{message_id}", DeleteMessage).Methods("DELETE")

	// Message reactions
	baseRoute.HandleFunc("/rooms/{id}/messages/{message_id}/reactions", AddReaction).Methods("POST")
	baseRoute.HandleFunc("/rooms/{id}/messages/{message_id}/reactions", GetReactions).Methods("GET")
	baseRoute.HandleFunc("/rooms/{id}/messages/{message_id}/reactions", RemoveReaction).Methods("DELETE")

	// Message pinning
	baseRoute.HandleFunc("/rooms/{id}/messages/{message_id}/pin", PinMessage).Methods("POST")
	baseRoute.HandleFunc("/rooms/{id}/messages/{message_id}/unpin", UnpinMessage).Methods("POST")

	// Room member routes
	baseRoute.HandleFunc("/rooms/{id}/members", GetRoomMembers).Methods("GET")
	baseRoute.HandleFunc("/rooms/{id}/members/details", GetMembersWithDetails).Methods("GET")
	baseRoute.HandleFunc("/rooms/{id}/members", AddMemberToRoom).Methods("POST")
	baseRoute.HandleFunc("/rooms/{id}/members/role", UpdateMemberRole).Methods("PUT")
	baseRoute.HandleFunc("/rooms/{id}/members/{user_id}", RemoveMemberFromRoom).Methods("DELETE")
	baseRoute.HandleFunc("/rooms/{id}/transfer-ownership", TransferOwnership).Methods("POST")

	// Member settings
	baseRoute.HandleFunc("/rooms/{id}/mute", ToggleMute).Methods("POST")
	baseRoute.HandleFunc("/rooms/{id}/nickname", SetNickname).Methods("PUT")

	// Room settings
	baseRoute.HandleFunc("/rooms/{id}/settings", GetRoomSettings).Methods("GET")
	baseRoute.HandleFunc("/rooms/{id}/settings", UpdateRoomSettings).Methods("PUT")

	// Read status routes
	baseRoute.HandleFunc("/rooms/{id}/mark-read", MarkAsRead).Methods("POST")
	baseRoute.HandleFunc("/rooms/{id}/unread-count", GetUnreadCount).Methods("GET")
}
