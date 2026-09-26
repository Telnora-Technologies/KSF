package websocket

import (
	"log"
	"net/http"
	"strconv"
	"strings"

	"github.com/gorilla/websocket"
	chatRepo "github.com/ksf-service/pkg/chat/repository"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/utils/exception"
	httputil "github.com/ksf-service/utils/http"
	"gorm.io/gorm"
)

// extractBearerToken pulls the raw token string out of the Authorization
// header the same way the REST AuthMiddleware does. By the time this is
// called, GetLoggedInUser has already succeeded, so the header is known to
// be well-formed; this just needs the underlying string to hand to
// token.VerifyToken later for the periodic re-check.
func extractBearerToken(r *http.Request) string {
	header := httputil.GetRequestHeaderItem(r, "Authorization")
	const bearerPrefix = "Bearer "
	if len(header) < len(bearerPrefix) || header[:len(bearerPrefix)] != bearerPrefix {
		return ""
	}
	return strings.TrimSpace(header[len(bearerPrefix):])
}

var upgrader = websocket.Upgrader{
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
	CheckOrigin: func(r *http.Request) bool {
		// In production, implement proper origin verification
		return true
	},
}

// Handler handles WebSocket connections for chat
type Handler struct {
	hub *Hub
}

// NewWebSocketHandler creates a new WebSocket handler
func NewWebSocketHandler(hub *Hub) *Handler {
	return &Handler{hub: hub}
}

// HandleChatConnection handles new WebSocket connections
func (h *Handler) HandleChatConnection(w http.ResponseWriter, r *http.Request) {
	// Get conversation ID from URL parameters
	conversationIDStr := r.URL.Query().Get("conversation_id")
	if conversationIDStr == "" {
		httputil.SendErrorResponse(w, "conversation_id is required", http.StatusBadRequest)
		return
	}

	conversationID, err := strconv.ParseUint(conversationIDStr, 10, 32)
	if err != nil {
		httputil.SendErrorResponse(w, "invalid conversation_id", http.StatusBadRequest)
		return
	}

	// Get current user
	currentUser := httputil.GetLoggedInUser(r)
	if currentUser.ID == 0 {
		httputil.SendErrorResponse(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	// Verify user is member of conversation
	repo := chatRepo.NewChatRepository(database.GetDB())
	membership, err := repo.GetMembershipByConversationAndUserID(uint(conversationID), currentUser.ID)
	if err != nil {
		if err == gorm.ErrRecordNotFound {
			httputil.SendErrorResponse(w, "access denied", http.StatusForbidden)
		} else {
			httputil.SendErrorResponse(w, exception.HandleDBError(err).Error(), http.StatusInternalServerError)
		}
		return
	}

	if membership == nil {
		httputil.SendErrorResponse(w, "access denied", http.StatusForbidden)
		return
	}

	// Upgrade connection
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("WebSocket upgrade error: %v\n", err)
		return
	}

	// G7d: captured so WriteMessage's keep-alive ticker can periodically
	// re-verify this connection's token is still active (see hub.go) - the
	// handshake above only ever checks it once.
	authToken := extractBearerToken(r)

	// Create and register client
	client := NewClientWithToken(h.hub, conn, &currentUser, uint(conversationID), authToken)
	h.hub.register <- client

	// Start reading and writing goroutines
	go client.WriteMessage()
	go client.ReadMessage()
}

// BroadcastNewMessage broadcasts a new chat message to all connected clients
func (h *Handler) BroadcastNewMessage(conversationID uint, message *ChatMessagePayload) {
	h.hub.BroadcastMessage(conversationID, map[string]interface{}{
		"type":              "new_message",
		"conversation_id":   conversationID,
		"data":              message,
	})
}

// BroadcastTypingStatus broadcasts typing indicator
func (h *Handler) BroadcastTypingStatus(conversationID, userID uint, isTyping bool) {
	h.hub.BroadcastTypingIndicator(conversationID, userID, isTyping)
}

// BroadcastUserStatus broadcasts user online status
func (h *Handler) BroadcastUserStatus(userID uint, isOnline bool) {
	h.hub.BroadcastUserOnline(userID, isOnline)
}

// GetConnectedUsers returns users connected to a specific conversation
func (h *Handler) GetConnectedUsers(conversationID uint) []uint {
	clients := h.hub.GetClientsByConversation(conversationID)
	userIDs := make([]uint, 0, len(clients))
	for _, client := range clients {
		if client.user != nil {
			userIDs = append(userIDs, client.user.ID)
		}
	}
	return userIDs
}

// IsUserConnected checks if user is connected to a specific conversation
func (h *Handler) IsUserConnected(conversationID, userID uint) bool {
	clients := h.hub.GetClientsByConversation(conversationID)
	for _, client := range clients {
		if client.user != nil && client.user.ID == userID {
			return true
		}
	}
	return false
}
