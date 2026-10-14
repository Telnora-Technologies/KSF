package websocket

import (
	"testing"
	"time"

	userModel "github.com/ksf-service/pkg/users/model"
)

func newTestClient(hub *Hub, userID, conversationID uint) *Client {
	return &Client{
		hub:            hub,
		send:           make(chan interface{}, 8),
		user:           &userModel.Users{ID: userID},
		conversationID: conversationID,
		done:           make(chan struct{}),
	}
}

func drain(c *Client, wait time.Duration) []interface{} {
	var got []interface{}
	timer := time.After(wait)
	for {
		select {
		case m := <-c.send:
			got = append(got, m)
		case <-timer:
			return got
		}
	}
}

// The "seen" event reaches the OTHER people connected to that conversation, never
// the reader, and never anyone connected to a different conversation.
func TestBroadcastConversationRead_OnlyToOthersInThatConversation(t *testing.T) {
	hub := NewHub()
	go hub.Run()

	reader := newTestClient(hub, 1, 10)
	otherMember := newTestClient(hub, 2, 10)
	otherMember2 := newTestClient(hub, 3, 10)
	elsewhere := newTestClient(hub, 4, 99)
	// The reader may have the same chat open on a second device: also excluded.
	readerSecondDevice := newTestClient(hub, 1, 10)
	for _, c := range []*Client{reader, otherMember, otherMember2, elsewhere, readerSecondDevice} {
		hub.register <- c
	}
	time.Sleep(50 * time.Millisecond)

	readAt := time.Now()
	hub.BroadcastConversationRead(10, 1, "Mia Okoro", readAt)

	for _, c := range []*Client{otherMember, otherMember2} {
		got := drain(c, 100*time.Millisecond)
		if len(got) != 1 {
			t.Fatalf("user %d should get exactly one event, got %d", c.user.ID, len(got))
		}
		ev := got[0].(map[string]interface{})
		if ev["type"] != "conversation_read" || ev["conversation_id"] != uint(10) ||
			ev["user_id"] != uint(1) || ev["name"] != "Mia Okoro" || !ev["read_at"].(time.Time).Equal(readAt) {
			t.Fatalf("unexpected event: %#v", ev)
		}
	}
	for _, c := range []*Client{reader, readerSecondDevice, elsewhere} {
		if got := drain(c, 100*time.Millisecond); len(got) != 0 {
			t.Fatalf("user %d (conv %d) must not get the event, got %d", c.user.ID, c.conversationID, len(got))
		}
	}
}
