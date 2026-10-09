package usecase

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"
)

// TestSendOneExpoPush_RequestShape checks the exact payload sent to Expo's
// push service, against a local fake server — never the real internet.
func TestSendOneExpoPush_RequestShape(t *testing.T) {
	var got expoPushMessage
	var gotAccept, gotContentType string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAccept = r.Header.Get("Accept")
		gotContentType = r.Header.Get("Content-Type")
		if err := json.NewDecoder(r.Body).Decode(&got); err != nil {
			t.Fatalf("decoding request body: %v", err)
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()

	origURL := expoPushURL
	expoPushURL = server.URL
	defer func() { expoPushURL = origURL }()

	err := sendOneExpoPush("ExponentPushToken[zz]", "Emergency", "Fire at gate 2", map[string]string{"type": "broadcast", "broadcast_id": "9"})
	if err != nil {
		t.Fatalf("sendOneExpoPush: %v", err)
	}
	if got.To != "ExponentPushToken[zz]" || got.Title != "Emergency" || got.Body != "Fire at gate 2" {
		t.Errorf("wrong message sent: %+v", got)
	}
	if got.Data["type"] != "broadcast" || got.Data["broadcast_id"] != "9" {
		t.Errorf("wrong data payload: %+v", got.Data)
	}
	if got.Sound != "default" || got.Priority != "high" {
		t.Errorf("wrong sound/priority: %+v", got)
	}
	if gotAccept != "application/json" || gotContentType != "application/json" {
		t.Errorf("wrong headers: accept=%q content-type=%q", gotAccept, gotContentType)
	}
}

// TestSendOneExpoPush_ServerError checks a non-200 from Expo is reported as
// an error, not silently swallowed.
func TestSendOneExpoPush_ServerError(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusBadRequest)
	}))
	defer server.Close()

	origURL := expoPushURL
	expoPushURL = server.URL
	defer func() { expoPushURL = origURL }()

	if err := sendOneExpoPush("ExponentPushToken[zz]", "t", "b", nil); err == nil {
		t.Error("expected an error for a non-200 response, got nil")
	}
}

// Expo answers 200 with an error inside the body when it refuses one message.
func TestSendOneExpoPush_RefusalInsideBody(t *testing.T) {
	answer := ""
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(answer))
	}))
	defer server.Close()
	origURL := expoPushURL
	expoPushURL = server.URL
	defer func() { expoPushURL = origURL }()

	answer = `{"data":{"status":"error","message":"gone","details":{"error":"DeviceNotRegistered"}}}`
	if err := sendOneExpoPush("ExponentPushToken[zz]", "t", "b", nil); !errors.Is(err, errDeviceNotRegistered) {
		t.Errorf("expected errDeviceNotRegistered, got %v", err)
	}
	answer = `{"data":{"status":"error","message":"bad key","details":{"error":"InvalidCredentials"}}}`
	if err := sendOneExpoPush("ExponentPushToken[zz]", "t", "b", nil); err == nil || errors.Is(err, errDeviceNotRegistered) {
		t.Errorf("expected a plain refusal error, got %v", err)
	}
	answer = `{"data":{"status":"ok","id":"abc"}}`
	if err := sendOneExpoPush("ExponentPushToken[zz]", "t", "b", nil); err != nil {
		t.Errorf("an accepted push must not be an error, got %v", err)
	}
}

// TestSendExpoPush_NeverBlocksOrPanics checks the fire-and-forget wrapper:
// a lookup failure (bad DB state) and a slow/unreachable server must never
// hang or crash the caller — SendExpoPush returns immediately regardless.
func TestSendExpoPush_NeverBlocksOrPanics(t *testing.T) {
	origURL := expoPushURL
	expoPushURL = "http://127.0.0.1:1" // nothing listens here — connection refused, fast
	defer func() { expoPushURL = origURL }()

	done := make(chan struct{})
	go func() {
		defer close(done)
		SendExpoPush(nil, "t", "b", nil) // no users -> no tokens -> nothing to send, must not panic
	}()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("SendExpoPush(nil, ...) did not return promptly")
	}
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		defer func() {
			if r := recover(); r != nil {
				t.Errorf("SendExpoPush panicked: %v", r)
			}
		}()
		SendExpoPush([]uint{999999999}, "t", "b", nil) // a user id that (almost certainly) has no token rows
	}()
	wg.Wait()
}
