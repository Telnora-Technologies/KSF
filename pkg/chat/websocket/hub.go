package websocket

import (
	"encoding/json"
	"log"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/safego"
	"github.com/ksf-service/utils/token"
)

// WebSocketMessage represents a message sent over WebSocket
type WebSocketMessage struct {
	Type      string          `json:"type"` // "message", "typing", "online_status"
	Data      json.RawMessage `json:"data"`
	ConvID    uint            `json:"conversation_id"`
	SenderID  uint            `json:"sender_id"`
	Timestamp time.Time       `json:"timestamp"`
}

// ChatMessagePayload represents a chat message in WebSocket
type ChatMessagePayload struct {
	ID             uint             `json:"id"`
	ConversationID uint             `json:"conversation_id"`
	SenderID       uint             `json:"sender_id"`
	Sender         *ChatUserPayload `json:"sender"`
	Message        string           `json:"message"`
	CreatedAt      time.Time        `json:"created_at"`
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
	token          string
	tokenMu        sync.Mutex
	done           chan struct{}
	sendMu         sync.Mutex
	sendClosed     bool
}

// setToken and getToken guard c.token: ReadMessage's "reauth" case (see
// below) writes it from the read goroutine while WriteMessage's keep-alive
// ticker reads it from the write goroutine, on the same schedule the
// send-channel race that sendMu already guards used to hit.
func (c *Client) setToken(t string) {
	c.tokenMu.Lock()
	c.token = t
	c.tokenMu.Unlock()
}

func (c *Client) getToken() string {
	c.tokenMu.Lock()
	defer c.tokenMu.Unlock()
	return c.token
}

// trySend attempts a non-blocking send on c.send. sent is true only if the
// message was actually queued; closed is true if the channel had already
// been closed. Guards every send/close of c.send with the same mutex — this
// channel used to be written directly from two independent goroutines
// (Hub.Run's broadcast loop and Client.ReadMessage's ping handler) while
// Hub.Run's unregister case closed it with no synchronization at all, so a
// send racing a close could panic with "send on closed channel".
func (c *Client) trySend(msg interface{}) (sent bool, closed bool) {
	c.sendMu.Lock()
	defer c.sendMu.Unlock()
	if c.sendClosed {
		return false, true
	}
	select {
	case c.send <- msg:
		return true, false
	default:
		return false, false
	}
}

// closeSend closes c.send exactly once, synchronized with trySend so it
// can never race a concurrent send.
func (c *Client) closeSend() {
	c.sendMu.Lock()
	defer c.sendMu.Unlock()
	if !c.sendClosed {
		close(c.send)
		c.sendClosed = true
	}
}

// broadcastEnvelope carries a payload destined either for every connected
// client (toAll — used only for global presence updates) or, for anything
// conversation-scoped like a chat message or typing indicator, only the
// clients whose Client.conversationID matches conversationID. Without this,
// Hub.Run's broadcast loop had no way to avoid pushing every message to
// every connected client regardless of which conversation it belonged to.
type broadcastEnvelope struct {
	toAll          bool
	conversationID uint
	payload        interface{}
	// excludeUserID, when not zero, is a person who must NOT get this payload
	// even though they are connected to the conversation (used by the "seen"
	// event, which is never sent back to the person who just read).
	excludeUserID uint
}

// Hub manages WebSocket connections and broadcasts messages
type Hub struct {
	clients    map[*Client]bool
	broadcast  chan broadcastEnvelope
	register   chan *Client
	unregister chan *Client
	mu         sync.RWMutex
}

// NewHub creates a new WebSocket hub
func NewHub() *Hub {
	return &Hub{
		clients:    make(map[*Client]bool),
		broadcast:  make(chan broadcastEnvelope, 256),
		register:   make(chan *Client),
		unregister: make(chan *Client),
	}
}

// Run starts the hub's event loop
func (h *Hub) Run() {
	defer safego.Recover("chat.Hub.Run")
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
				client.closeSend()
				h.mu.Unlock()
				log.Printf("WebSocket client disconnected: user_id=%d\n", client.user.ID)
			} else {
				h.mu.Unlock()
			}

		case envelope := <-h.broadcast:
			h.mu.RLock()
			for client := range h.clients {
				if !envelope.toAll && client.conversationID != envelope.conversationID {
					continue
				}
				if envelope.excludeUserID != 0 && client.user != nil && client.user.ID == envelope.excludeUserID {
					continue
				}
				sent, closed := client.trySend(envelope.payload)
				if !sent && !closed {
					// Client's send channel is full, skip this message
					go func(c *Client) {
						defer safego.Recover("websocket.Run")

						h.unregister <- c
					}(client)
				}
			}
			h.mu.RUnlock()
		}
	}
}

// BroadcastMessage sends a message only to clients connected to this
// specific conversation — never to clients connected to a different one.
//
// The caller (BroadcastNewMessage) already builds a fully-shaped envelope
// with its own top-level "type" (e.g. "new_message") — this used to wrap
// that again in a second envelope with "type": "chat_message", so the
// frontend's switch on the top-level message type never matched
// "new_message" and live message delivery over the socket was dead;
// clients only ever saw new messages after a manual refetch. Passed
// through flat instead, with a timestamp filled in only if the caller
// didn't already set one.
func (h *Hub) BroadcastMessage(conversationID uint, msg map[string]interface{}) {
	if _, ok := msg["timestamp"]; !ok {
		msg["timestamp"] = time.Now()
	}
	h.broadcast <- broadcastEnvelope{conversationID: conversationID, payload: msg}
}

// BroadcastTypingIndicator sends a typing indicator only to clients
// connected to this specific conversation.
func (h *Hub) BroadcastTypingIndicator(conversationID, userID uint, isTyping bool) {
	payload := map[string]interface{}{
		"type":            "typing_indicator",
		"conversation_id": conversationID,
		"user_id":         userID,
		"is_typing":       isTyping,
		"timestamp":       time.Now(),
	}
	h.broadcast <- broadcastEnvelope{conversationID: conversationID, payload: payload}
}

// ConversationReadEvent is the small "seen" notice sent to the OTHER people in a
// conversation when someone reads it. Older app versions have no case for the
// type "conversation_read" and ignore it.
func ConversationReadEvent(conversationID, readerID uint, readerName string, readAt time.Time) map[string]interface{} {
	return map[string]interface{}{
		"type":            "conversation_read",
		"conversation_id": conversationID,
		"user_id":         readerID,
		"name":            readerName,
		"read_at":         readAt,
		"timestamp":       time.Now(),
	}
}

// BroadcastConversationRead tells everyone connected to this conversation, except
// the reader, that the reader has now seen it up to readAt.
func (h *Hub) BroadcastConversationRead(conversationID, readerID uint, readerName string, readAt time.Time) {
	h.broadcast <- broadcastEnvelope{
		conversationID: conversationID,
		payload:        ConversationReadEvent(conversationID, readerID, readerName, readAt),
		excludeUserID:  readerID,
	}
}

// BroadcastUserOnline broadcasts user online/offline presence to every
// connected client — unlike chat messages and typing indicators, presence
// is intentionally global rather than scoped to one conversation.
func (h *Hub) BroadcastUserOnline(userID uint, isOnline bool) {
	payload := map[string]interface{}{
		"type":      "user_online_status",
		"user_id":   userID,
		"is_online": isOnline,
		"timestamp": time.Now(),
	}
	h.broadcast <- broadcastEnvelope{toAll: true, payload: payload}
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

// NewClientWithToken is NewClient plus the sign-in token this connection was
// opened with, so WriteMessage's keep-alive ticker can periodically re-check
// it (see the ticker case below) - a plain WebSocket connection is otherwise
// only ever authenticated once, at handshake time.
func NewClientWithToken(hub *Hub, conn *websocket.Conn, user *userModel.Users, conversationID uint, authToken string) *Client {
	c := NewClient(hub, conn, user, conversationID)
	c.setToken(authToken)
	return c
}

// tokenStillActive reports whether c.token is still valid in Redis. Split out
// from WriteMessage's ticker case so it can be proven directly against a real
// Redis instance without waiting on the 54-second ticker.
func (c *Client) tokenStillActive() bool {
	active, err := token.VerifyToken(c.getToken())
	return err == nil && active
}

// clientsForUser returns every live connection belonging to userID, mirroring
// the scan IsUserOnline already does.
func (h *Hub) clientsForUser(userID uint) []*Client {
	h.mu.RLock()
	defer h.mu.RUnlock()

	var clients []*Client
	for client := range h.clients {
		if client.user != nil && client.user.ID == userID {
			clients = append(clients, client)
		}
	}
	return clients
}

// disconnectClient ends one connection from outside the client's own
// goroutines: queue a best-effort notice, then unregister, which closes
// c.send (see Run's unregister case). WriteMessage drains whatever was
// already queued - so the notice actually reaches the client - then sees the
// channel closed, writes a proper close frame, and only THEN closes the
// underlying connection itself as it returns. Closing c.conn directly here
// instead, before WriteMessage has had a chance to flush, was tried and
// dropped: it raced the notice off the wire before the client ever saw it.
// h.unregister is sent to outside of any lock, same as everywhere else in
// this file, since Run's own loop locks h.mu before reading from it.
func (h *Hub) disconnectClient(c *Client, reason string) {
	c.trySend(map[string]interface{}{
		"type":   "session_ended",
		"reason": reason,
	})
	h.unregister <- c
}

// DisconnectUser forcibly closes every live chat connection belonging to
// userID. Used when a person's session should end for a reason the REST API
// already knows about but a live WebSocket connection - checked only once,
// at handshake time - never finds out about on its own: logging out, or an
// Admin suspending/deactivating the account.
func (h *Hub) DisconnectUser(userID uint, reason string) {
	for _, c := range h.clientsForUser(userID) {
		h.disconnectClient(c, reason)
	}
}

// DisconnectUserFromConversation forcibly closes userID's connection(s) to
// one specific conversation, leaving any other conversation they have open
// untouched. Nothing calls this yet - there is no "remove a member from a
// conversation" feature in the app today - but the app-level function this
// would sit behind should have something ready to call once that feature
// exists, rather than that feature needing this plumbing built from scratch.
func (h *Hub) DisconnectUserFromConversation(userID, conversationID uint, reason string) {
	h.mu.RLock()
	var clients []*Client
	for client := range h.clients {
		if client.user != nil && client.user.ID == userID && client.conversationID == conversationID {
			clients = append(clients, client)
		}
	}
	h.mu.RUnlock()

	for _, c := range clients {
		h.disconnectClient(c, reason)
	}
}

// ReadMessage reads messages from the client WebSocket connection
func (c *Client) ReadMessage() {
	defer safego.Recover("chat.Client.ReadMessage")
	defer func() {
		c.hub.unregister <- c
		c.conn.Close()
	}()

	// G7d: this socket only ever carries small control messages (ping,
	// typing) - real chat messages are created through the regular HTTP
	// endpoint, which already caps message length. Nothing bounded how
	// large a single frame on this connection could be, unlike every
	// regular HTTP request (LimitRequestBody, which explicitly skips
	// websocket upgrades). 8KB is generous headroom over the largest real
	// payload (ChatMessagePayload) this connection ever sends out.
	c.conn.SetReadLimit(8192)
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

		// ping and reauth are connection-level, not conversation-level - they
		// carry no real conv_id (the phone never had a reason to send one for
		// either), so they're handled before the conversation-scope check
		// below rather than being rejected by it.
		switch msg.Type {
		case "ping":
			response := map[string]interface{}{
				"type":      "pong",
				"timestamp": time.Now(),
			}
			if _, closed := c.trySend(response); closed {
				return
			}
			continue

		case "reauth":
			// The phone's own session-renewal cycle quietly rotates its
			// sign-in token roughly every 15 minutes so a person is never
			// logged out mid-session (utils/session, middleware/session_
			// renewal.go) - but this connection was only ever authenticated
			// once, at handshake, so without this it would still be holding
			// the token that's about to be retired and get force-disconnected
			// by the ticker's own liveness check below, even though the
			// person never actually signed out. The phone sends its freshly
			// rotated token here the moment it gets one; only accepted when
			// it's a genuinely active token belonging to this same user, so
			// a client can never swap in someone else's session.
			var payload struct {
				Token string `json:"token"`
			}
			if err := json.Unmarshal(msg.Data, &payload); err == nil && payload.Token != "" {
				if token.VerifyTokenForUser(payload.Token, c.user.ID) {
					c.setToken(payload.Token)
				}
			}
			continue
		}

		switch msg.Type {
		case "typing":
			// The client sends conversation_id nested inside "data", not at
			// this envelope's top level (msg.ConvID, unlike here, is never
			// set by either the phone or web client for this message type
			// and so was always 0) - scope against the id actually carried
			// by the payload instead.
			var typing TypingIndicator
			if err := json.Unmarshal(msg.Data, &typing); err == nil {
				if typing.ConversationID != c.conversationID {
					log.Printf("Unauthorized conversation access: user_id=%d, conv_id=%d\n", c.user.ID, typing.ConversationID)
					continue
				}
				c.hub.BroadcastTypingIndicator(typing.ConversationID, c.user.ID, typing.IsTyping)
			}

		default:
			log.Printf("Unknown message type: %s\n", msg.Type)
		}
	}
}

// WriteMessage writes messages to the client WebSocket connection
func (c *Client) WriteMessage() {
	defer safego.Recover("chat.Client.WriteMessage")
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
			// G7d: catches a sign-in pass that simply expires on its own -
			// logout and suspension already disconnect this connection
			// directly (Hub.DisconnectUser), but nothing tells a live socket
			// its token just timed out. Piggybacks on the existing keep-alive
			// tick instead of running its own goroutine/timer, so the worst
			// case lag is one tick (54s).
			if c.getToken() != "" && !c.tokenStillActive() {
				// Don't return here: disconnectClient only queued the notice
				// and unregistered (which closes c.send) - looping back to
				// select is what actually drains that queued message and
				// then the send-channel-closed case below, which is what
				// sends the close frame and returns.
				c.hub.disconnectClient(c, "token_expired")
				continue
			}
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
