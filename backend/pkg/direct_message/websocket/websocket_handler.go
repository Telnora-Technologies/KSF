package websocket

import (
	"log"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	"github.com/ksf-service/pkg/direct_message/model"
	"github.com/ksf-service/pkg/direct_message/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	req "github.com/ksf-service/utils/http"
)

// WebSocketMessage represents a message sent over WebSocket
type WebSocketMessage struct {
	Type           string    `json:"type"` // "message", "typing", "online", "delivery_status", "read"
	ConversationID uint      `json:"conversation_id"`
	MessageID      uint      `json:"message_id,omitempty"`
	Content        string    `json:"content,omitempty"`
	IsTyping       bool      `json:"is_typing,omitempty"`
	IsOnline       bool      `json:"is_online,omitempty"`
	DeliveryStatus string    `json:"delivery_status,omitempty"`
	Timestamp      time.Time `json:"timestamp"`
	SenderID       uint      `json:"sender_id"`
	RecipientID    uint      `json:"recipient_id,omitempty"`
}

// Client represents a WebSocket client connection
type Client struct {
	UserID         uint
	ConversationID uint
	Conn           *websocket.Conn
	Send           chan *WebSocketMessage
	Hub            *Hub
}

// Hub manages all WebSocket connections
type Hub struct {
	Clients    map[*Client]bool
	Broadcast  chan *WebSocketMessage
	Register   chan *Client
	Unregister chan *Client
	mu         sync.RWMutex
}

var (
	upgrader = websocket.Upgrader{
		ReadBufferSize:  1024,
		WriteBufferSize: 1024,
		CheckOrigin: func(r *http.Request) bool {
			return true // Allow all origins for now
		},
	}
	hub = &Hub{
		Clients:    make(map[*Client]bool),
		Broadcast:  make(chan *WebSocketMessage, 256),
		Register:   make(chan *Client),
		Unregister: make(chan *Client),
	}
)

// Init starts the hub
func Init() {
	go hub.run()
}

// HandleWebSocket handles WebSocket connections
func HandleWebSocket(w http.ResponseWriter, r *http.Request) {
	// Get user from context/token
	user := req.GetLoggedInUser()
	if user.ID == 0 {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	// Get conversation ID from query parameter
	conversationIDStr := r.URL.Query().Get("conversation_id")
	if conversationIDStr == "" {
		http.Error(w, "conversation_id is required", http.StatusBadRequest)
		return
	}

	conversationID64, err := strconv.ParseUint(conversationIDStr, 10, 32)
	if err != nil {
		http.Error(w, "invalid conversation_id", http.StatusBadRequest)
		return
	}
	conversationID := uint(conversationID64)

	// Upgrade connection
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Println("WebSocket upgrade error:", err)
		return
	}

	// Create client
	client := &Client{
		UserID:         user.ID,
		ConversationID: conversationID,
		Conn:           conn,
		Send:           make(chan *WebSocketMessage, 256),
		Hub:            hub,
	}

	// Register client
	hub.Register <- client

	// Set online status
	usecase.SetOnlineStatus(user.ID, true)

	// Start reading and writing
	go client.readPump()
	go client.writePump()
}

// readPump reads messages from the WebSocket connection
func (c *Client) readPump() {
	defer func() {
		c.Hub.Unregister <- c
		c.Conn.Close()
		usecase.SetOnlineStatus(c.UserID, false)
	}()

	c.Conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	c.Conn.SetPongHandler(func(string) error {
		c.Conn.SetReadDeadline(time.Now().Add(60 * time.Second))
		return nil
	})

	for {
		var msg WebSocketMessage
		err := c.Conn.ReadJSON(&msg)
		if err != nil {
			if websocket.IsUnexpectedCloseError(err, websocket.CloseGoingAway, websocket.CloseAbnormalClosure) {
				log.Printf("WebSocket error: %v", err)
			}
			return
		}

		msg.SenderID = c.UserID
		msg.ConversationID = c.ConversationID
		msg.Timestamp = time.Now()

		// Handle different message types
		switch msg.Type {
		case "message":
			c.handleMessageSend(&msg)
		case "typing":
			c.handleTypingIndicator(&msg)
		case "delivery_status":
			c.handleDeliveryStatus(&msg)
		case "read":
			c.handleReadReceipt(&msg)
		}
	}
}

// writePump writes messages to the WebSocket connection
func (c *Client) writePump() {
	ticker := time.NewTicker(54 * time.Second)
	defer func() {
		ticker.Stop()
		c.Conn.Close()
	}()

	for {
		select {
		case msg, ok := <-c.Send:
			c.Conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if !ok {
				c.Conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}

			if err := c.Conn.WriteJSON(msg); err != nil {
				return
			}

		case <-ticker.C:
			c.Conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := c.Conn.WriteMessage(websocket.PingMessage, []byte{}); err != nil {
				return
			}
		}
	}
}

// handleMessageSend handles incoming messages
func (c *Client) handleMessageSend(msg *WebSocketMessage) {
	directMsg := &model.DirectMessage{
		ConversationID: msg.ConversationID,
		SenderID:       c.UserID,
		Content:        msg.Content,
		IsEncrypted:    true,
	}

	user := &userModel.Users{ID: c.UserID}
	sentMsg, err := usecase.SendMessage(directMsg, user)
	if err != nil {
		log.Println("Error sending message:", err)
		return
	}

	// Broadcast to all clients in this conversation
	broadcastMsg := &WebSocketMessage{
		Type:           "message",
		ConversationID: msg.ConversationID,
		MessageID:      sentMsg.ID,
		Content:        msg.Content,
		SenderID:       c.UserID,
		Timestamp:      time.Now(),
	}

	c.Hub.Broadcast <- broadcastMsg
}

// handleTypingIndicator handles typing indicators
func (c *Client) handleTypingIndicator(msg *WebSocketMessage) {
	usecase.SetTypingIndicator(msg.ConversationID, c.UserID, msg.IsTyping)

	// Broadcast typing indicator
	c.Hub.Broadcast <- msg
}

// handleDeliveryStatus handles delivery status updates
func (c *Client) handleDeliveryStatus(msg *WebSocketMessage) {
	usecase.UpdateDeliveryStatus(msg.MessageID, model.DeliveryStatus(msg.DeliveryStatus))

	// Broadcast delivery status
	c.Hub.Broadcast <- msg
}

// handleReadReceipt handles read receipts
func (c *Client) handleReadReceipt(msg *WebSocketMessage) {
	usecase.MarkAsRead(msg.ConversationID, c.UserID)

	// Broadcast read receipt
	msg.Type = "read"
	c.Hub.Broadcast <- msg
}

// run manages the hub
func (h *Hub) run() {
	for {
		select {
		case client := <-h.Register:
			h.mu.Lock()
			h.Clients[client] = true
			h.mu.Unlock()
			log.Printf("Client registered: %d in conversation %d", client.UserID, client.ConversationID)

		case client := <-h.Unregister:
			h.mu.Lock()
			if _, ok := h.Clients[client]; ok {
				delete(h.Clients, client)
				close(client.Send)
			}
			h.mu.Unlock()
			log.Printf("Client unregistered: %d", client.UserID)

		case msg := <-h.Broadcast:
			h.mu.RLock()
			for client := range h.Clients {
				// Send to clients in the same conversation
				if client.ConversationID == msg.ConversationID {
					select {
					case client.Send <- msg:
					default:
						// Client's send channel is full, close it
						go func(c *Client) {
							h.Unregister <- c
						}(client)
					}
				}
			}
			h.mu.RUnlock()
		}
	}
}

// BroadcastMessage broadcasts a message to all clients in a conversation
func BroadcastMessage(conversationID uint, msg *WebSocketMessage) {
	hub.Broadcast <- msg
}
