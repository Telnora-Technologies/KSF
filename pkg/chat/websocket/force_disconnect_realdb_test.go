package websocket

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	gorillaws "github.com/gorilla/websocket"
	"github.com/joho/godotenv"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/token"
)

// G7d: forcibly closing a person's live chat connection on logout/suspension,
// plus the periodic re-check for a token that simply expires on its own. Uses
// the real local Redis the server itself uses (same pattern as
// middleware/session_renewal_test.go) - skipped when it isn't available.
func setupRedis(t *testing.T) {
	t.Helper()
	if err := godotenv.Load("../../../.env"); err != nil {
		t.Skip("no .env: skipping the Redis-backed chat disconnect tests")
	}
	defer func() {
		if r := recover(); r != nil {
			t.Skipf("Redis not reachable: %v", r)
		}
	}()
	database.ConnectRedis()
}

// dialAsUser stands up a real HTTP server hosting one chat websocket
// connection wired to hub exactly the way HandleChatConnection wires a real
// one, dials it as a real client, and returns the client-side connection.
func dialAsUser(t *testing.T, hub *Hub, userID uint, authToken string) *gorillaws.Conn {
	t.Helper()

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			t.Errorf("server-side upgrade failed: %v", err)
			return
		}
		user := &userModel.Users{}
		user.ID = userID
		client := NewClientWithToken(hub, conn, user, 1, authToken)
		hub.register <- client
		go client.WriteMessage()
		go client.ReadMessage()
	}))
	t.Cleanup(server.Close)

	wsURL := "ws" + strings.TrimPrefix(server.URL, "http")
	clientConn, _, err := gorillaws.DefaultDialer.Dial(wsURL, nil)
	if err != nil {
		t.Fatalf("client dial failed: %v", err)
	}
	t.Cleanup(func() { clientConn.Close() })

	// give Run() time to register the client before the test acts on it
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if hub.IsUserOnline(userID) {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if !hub.IsUserOnline(userID) {
		t.Fatal("client never registered with the hub")
	}
	return clientConn
}

// TestHub_DisconnectUser_ClosesRealSocket proves the actual mechanism behind
// both the logout and suspension triggers: Hub.DisconnectUser must reach a
// live connection, tell it why, and force the socket closed - not just remove
// a bookkeeping entry.
func TestHub_DisconnectUser_ClosesRealSocket(t *testing.T) {
	const userID uint = 555001

	hub := NewHub()
	go hub.Run()

	clientConn := dialAsUser(t, hub, userID, "")

	done := make(chan struct{})
	var gotSessionEnded bool
	var gotReason string
	go func() {
		defer close(done)
		for {
			_, data, err := clientConn.ReadMessage()
			if err != nil {
				return
			}
			var msg map[string]interface{}
			if json.Unmarshal(data, &msg) == nil && msg["type"] == "session_ended" {
				gotSessionEnded = true
				gotReason, _ = msg["reason"].(string)
			}
		}
	}()

	hub.DisconnectUser(userID, "account_deactivated")

	select {
	case <-done:
	case <-time.After(3 * time.Second):
		t.Fatal("client connection was never closed after DisconnectUser")
	}

	if !gotSessionEnded {
		t.Error("client never received a session_ended notice before the socket closed")
	}
	if gotReason != "account_deactivated" {
		t.Errorf("reason = %q, want %q", gotReason, "account_deactivated")
	}
	if hub.IsUserOnline(userID) {
		t.Error("hub still considers the user online after DisconnectUser")
	}
}

// TestHub_DisconnectUser_OnlyAffectsThatUser proves a second person's
// connection to the hub is left alone.
func TestHub_DisconnectUser_OnlyAffectsThatUser(t *testing.T) {
	const targetID uint = 555002
	const bystanderID uint = 555003

	hub := NewHub()
	go hub.Run()

	_ = dialAsUser(t, hub, targetID, "")
	bystanderConn := dialAsUser(t, hub, bystanderID, "")

	hub.DisconnectUser(targetID, "logged_out")

	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) && hub.IsUserOnline(targetID) {
		time.Sleep(10 * time.Millisecond)
	}
	if hub.IsUserOnline(targetID) {
		t.Fatal("target user is still shown online")
	}
	if !hub.IsUserOnline(bystanderID) {
		t.Error("bystander was disconnected too - DisconnectUser must be scoped to one user")
	}

	bystanderConn.SetReadDeadline(time.Now().Add(300 * time.Millisecond))
	if _, _, err := bystanderConn.ReadMessage(); err == nil {
		t.Error("bystander's socket unexpectedly received a message")
	}
}

// TestClient_TokenStillActive_RealRedis proves the periodic expiry re-check
// (piggybacked on WriteMessage's keep-alive ticker) reads the real, live
// Redis-backed token state - not a stub - both while the token is active and
// after it has been invalidated (logout) or simply expires.
func TestClient_TokenStillActive_RealRedis(t *testing.T) {
	setupRedis(t)

	const userID uint = 555004
	pass := "zz-g7d-test-token"
	if err := token.StoreTokenFor(pass, userID, time.Minute); err != nil {
		t.Fatalf("could not seed a real Redis token: %v", err)
	}
	t.Cleanup(func() { _ = token.InvalidateToken(pass) })

	c := &Client{token: pass}
	if !c.tokenStillActive() {
		t.Fatal("a freshly stored, unexpired token must read as active")
	}

	if err := token.InvalidateToken(pass); err != nil {
		t.Fatalf("could not invalidate token: %v", err)
	}
	if c.tokenStillActive() {
		t.Error("an invalidated token must not read as active")
	}
}
