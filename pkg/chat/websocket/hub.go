package websocket

import (
	"encoding/json"
	"log"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	userModel "github.com/ksf-service/pkg/users/model"
)

// WebSocketMessage represents a message sent over WebSocket
type WebSocketMessage struct {
	Type    string          `json:"type"` // "message", "typing", "online_status"
	Data    json.RawMessage `json:"data"`
	ConvID  uint            `json:"conversation_id"`
	SenderID uint            `json:"sender_id"`
	Timestamp time.Time       `json:"timestamp"`
}

// ChatMessagePayload represents a chat message in WebSocket
type ChatMessagePayload struct {
	ID             uint                 `json:"id"`
	ConversationID uint                 `json:"conversation_id"`
	SenderID       uint                 `json:"sender_id"`
	Sender         *ChatUserPayload     `json:"sender"`
	Message        string               `json:"message"`
	CreatedAt      time.Time            `json:"created_at"`
}

// ChatUserPayload represents user info in WebSocket
type ChatUserPayload struct {
	ID       uint   `json:"id"`
	Name     string `json:"name"`
	UserName string `json:"user_name"`
	Avatar   string `json:"avatar"`
}

// TypingIndicator represents typing activity
type TypingIndicator struct {
	ConversationID uint `json:"conversation_id"`
	UserID         uint `json:"user_id"`
	IsTyping       bool `json:"is_typing"`
}

// Client represents a WebSocket connection
type Client struct {
	hub            *Hub
	conn           *websocket.Conn
	send           chan interface{}
	user           *userModel.Users
	conversationID uint
	done           chan struct{}
}

// Hub manages WebSocket connections and broadcasts messages
type Hub struct {
	clients    map[*Client]bool
	broadcast  chan interface{}
	register   chan *Client
	unregister chan *Client
	mu         sync.RWMutex
}

// NewHub creates a new WebSocket hub
func NewHub() *Hub {
	return &Hub{
		clients:    make(map[*Client]bool),
		broadcast:  make(chan interface{}, 256),
		register:   make(chan *Client),
		unregister: make(chan *Client),
	}
}

// Run starts the hub's event loop
func (h *Hub) Run() {
	for {
		select {
		case client := <-h.register:
			h.mu.Lock()
			h.clients[client] = true
			h.mu.Unlock()
			log.Printf("WebSocket client connected: user_id=%d\n", client.user.ID)

		case client := <-h.unregister:
			h.mu.Lock()
			if _, ok := h.clients[client]; ok {
				delete(h.clients, client)
				close(client.send)
				h.mu.Unlock()
				log.Printf("WebSocket client disconnected: user_id=%d\n", client.user.ID)
			} else {
				h.mu.Unlock()
			}

		case message := <-h.broadcast:
			h.mu.RLock()
			for client := range h.clients {
				select {
				case client.send <- message:
				default:
					// Client's send channel is full, skip this message
					go func(c *Client) {
						h.unregister <- c
					}(client)
				}
			}
			h.mu.RUnlock()
		}
	}
}

// BroadcastMessage sends a message to all connected clients for a conversation
func (h *Hub) BroadcastMessage(conversationID uint, msg interface{}) {
	payload := map[string]interface{}{
		"type":              "chat_message",
		"conversation_id":   conversationID,
		"data":              msg,
		"timestamp":         time.Now(),
	}
	h.broadcast <- payload
}

// BroadcastTypingIndicator sends typing indicator
func (h *Hub) BroadcastTypingIndicator(conversationID, userID uint, isTyping bool) {
	payload := map[string]interface{}{
		"type":              "typing_indicator",
		"conversation_id":   conversationID,
		"user_id":           userID,
		"is_typing":         isTyping,
		"timestamp":         time.Now(),
	}
	h.broadcast <- payload
}

// BroadcastUserOnline broadcasts user online status
func (h *Hub) BroadcastUserOnline(userID uint, isOnline bool) {
	payload := map[string]interface{}{
		"type":       "user_online_status",
		"user_id":    userID,
		"is_online":  isOnline,
		"timestamp":  time.Now(),
	}
	h.broadcast <- payload
}

// GetClientCount returns current connected clients count
func (h *Hub) GetClientCount() int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.clients)
}

// GetClientsByConversation returns clients connected to a specific conversation
func (h *Hub) GetClientsByConversation(conversationID uint) []*Client {
	h.mu.RLock()
	defer h.mu.RUnlock()

	var clients []*Client
	for client := range h.clients {
		if client.conversationID == conversationID {
			clients = append(clients, client)
		}
	}
	return clients
}

// IsUserOnline checks if user has any active connections
func (h *Hub) IsUserOnline(userID uint) bool {
	h.mu.RLock()
	defer h.mu.RUnlock()

	for client := range h.clients {
		if client.user != nil && client.user.ID == userID {
			return true
		}
	}
	return false
}

// NewClient creates a new WebSocket client
func NewClient(hub *Hub, conn *websocket.Conn, user *userModel.Users, conversationID uint) *Client {
	return &Client{
		hub:            hub,
		conn:           conn,
		send:           make(chan interface{}, 64),
		user:           user,
		conversationID: conversationID,
		done:           make(chan struct{}),
	}
}

// ReadMessage reads messages from the client WebSocket connection
func (c *Client) ReadMessage() {
	defer func() {
		c.hub.unregister <- c
		c.conn.Close()
	}()

	c.conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	c.conn.SetPongHandler(func(string) error {
		c.conn.SetReadDeadline(time.Now().Add(60 * time.Second))
		return nil
	})

	for {
		var msg WebSocketMessage
		err := c.conn.ReadJSON(&msg)
		if err != nil {
			if websocket.IsUnexpectedCloseError(err, websocket.CloseGoingAway, websocket.CloseAbnormalClosure) {
				log.Printf("WebSocket error: %v\n", err)
			}
			return
		}

		// Update read deadline on each message
		c.conn.SetReadDeadline(time.Now().Add(60 * time.Second))

		// Verify user is authorized for this conversation
		if msg.ConvID != c.conversationID {
			log.Printf("Unauthorized conversation access: user_id=%d, conv_id=%d\n", c.user.ID, msg.ConvID)
			continue
		}

		// Handle different message types
		switch msg.Type {
		case "ping":
			response := map[string]interface{}{
				"type":      "pong",
				"timestamp": time.Now(),
			}
			select {
			case c.send <- response:
			case <-c.done:
				return
			}

		case "typing":
			var typing TypingIndicator
			if err := json.Unmarshal(msg.Data, &typing); err == nil {
				c.hub.BroadcastTypingIndicator(typing.ConversationID, c.user.ID, typing.IsTyping)
			}

		default:
			log.Printf("Unknown message type: %s\n", msg.Type)
		}
	}
}

// WriteMessage writes messages to the client WebSocket connection
func (c *Client) WriteMessage() {
	ticker := time.NewTicker(54 * time.Second)
	defer func() {
		ticker.Stop()
		c.conn.Close()
	}()

	for {
		select {
		case message, ok := <-c.send:
			c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))

			if !ok {
				c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}

			w, err := c.conn.NextWriter(websocket.TextMessage)
			if err != nil {
				return
			}

			if err := json.NewEncoder(w).Encode(message); err != nil {
				return
			}

			if err := w.Close(); err != nil {
				return
			}

		case <-ticker.C:
			c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}

		case <-c.done:
			return
		}
	}
}

// Close closes the client connection
func (c *Client) Close() {
	close(c.done)
	c.hub.unregister <- c
}
