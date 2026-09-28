package websocket

// Proves the fix for the chat connection dying on a timer: the phone's own
// session renewal (utils/session, middleware/session_renewal.go) quietly
// rotates the sign-in token roughly every 15 minutes, retiring the old one a
// couple of minutes later - a chat connection authenticated only once, at
// handshake, would otherwise get force-disconnected by tokenStillActive's
// periodic check as if the person had signed out, even though they never did.
// Uses the same real-Redis harness as force_disconnect_realdb_test.go.

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/ksf-service/utils/token"
)

// clientFor waits briefly for hub to register userID's connection, then
// returns the server-side *Client so the test can inspect its token directly
// (tokenStillActive, like force_disconnect_realdb_test.go's own test, is
// unexported - fine to call from a test file in the same package).
func clientFor(t *testing.T, hub *Hub, userID uint) *Client {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if clients := hub.clientsForUser(userID); len(clients) == 1 {
			return clients[0]
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("server-side client was never registered")
	return nil
}

func TestReauth_SwapsInARotatedTokenBeforeTheOldOneExpires(t *testing.T) {
	setupRedis(t)

	const userID uint = 555005
	oldPass := "zz-reauth-old"
	newPass := "zz-reauth-new"
	if err := token.StoreTokenFor(oldPass, userID, time.Minute); err != nil {
		t.Fatalf("could not seed the old token: %v", err)
	}
	t.Cleanup(func() { _ = token.InvalidateToken(oldPass) })
	t.Cleanup(func() { _ = token.InvalidateToken(newPass) })

	hub := NewHub()
	go hub.Run()

	clientConn := dialAsUser(t, hub, userID, oldPass)
	serverClient := clientFor(t, hub, userID)

	if !serverClient.tokenStillActive() {
		t.Fatal("the seeded old token should read as active before rotation")
	}

	// Simulate the session-renewal cycle: a fresh token is issued and the
	// old one is retired (same end state ShortenTokenLife+expiry leaves it
	// in, just immediate instead of waiting out the real grace window).
	if err := token.StoreTokenFor(newPass, userID, time.Minute); err != nil {
		t.Fatalf("could not seed the new token: %v", err)
	}
	if err := token.InvalidateToken(oldPass); err != nil {
		t.Fatalf("could not retire the old token: %v", err)
	}
	if serverClient.tokenStillActive() {
		t.Fatal("sanity check failed: the old token should now read as inactive")
	}

	reauth, _ := json.Marshal(map[string]interface{}{
		"type": "reauth",
		"data": map[string]string{"token": newPass},
	})
	if err := clientConn.WriteMessage(1, reauth); err != nil {
		t.Fatalf("could not send the reauth frame: %v", err)
	}

	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) && !serverClient.tokenStillActive() {
		time.Sleep(10 * time.Millisecond)
	}
	if !serverClient.tokenStillActive() {
		t.Fatal("connection should be checking the freshly rotated token after reauth, and it's active - so this should now read active")
	}
}

func TestReauth_RefusesATokenBelongingToSomeoneElse(t *testing.T) {
	setupRedis(t)

	const ownerID uint = 555006
	const otherID uint = 555007
	ownPass := "zz-reauth-owner"
	othersPass := "zz-reauth-other"
	if err := token.StoreTokenFor(ownPass, ownerID, time.Minute); err != nil {
		t.Fatalf("could not seed the owner's token: %v", err)
	}
	if err := token.StoreTokenFor(othersPass, otherID, time.Minute); err != nil {
		t.Fatalf("could not seed the other user's token: %v", err)
	}
	t.Cleanup(func() { _ = token.InvalidateToken(ownPass) })
	t.Cleanup(func() { _ = token.InvalidateToken(othersPass) })

	hub := NewHub()
	go hub.Run()

	clientConn := dialAsUser(t, hub, ownerID, ownPass)
	serverClient := clientFor(t, hub, ownerID)

	reauth, _ := json.Marshal(map[string]interface{}{
		"type": "reauth",
		"data": map[string]string{"token": othersPass},
	})
	if err := clientConn.WriteMessage(1, reauth); err != nil {
		t.Fatalf("could not send the reauth frame: %v", err)
	}
	time.Sleep(200 * time.Millisecond)

	if serverClient.getToken() != ownPass {
		t.Error("a reauth carrying someone else's active token must be refused, not adopted")
	}
}
