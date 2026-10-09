package usecase

// Groundwork for real phone push notifications (tracker B8). This sends
// through Expo's push service, which is reachable and testable right now —
// it needs no Firebase project of our own to accept the request (Expo holds
// the FCM credentials, uploaded once via `eas credentials` at build time).
// What is still needed before a push actually reaches a phone: the Firebase
// project itself (Android's delivery step, provided by the owner), and a new
// app build that includes the native module — see pushNotifications.ts on
// the phone side for the matching half of this.

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/notifications/model"
	"github.com/ksf-service/utils/safego"
)

// expoPushURL is a var, not a const, so a test can point it at a local fake
// server instead of the real internet.
var expoPushURL = "https://exp.host/--/api/v2/push/send"

var errDeviceNotRegistered = errors.New("expo: device not registered")

var pushHTTPClient = &http.Client{Timeout: 10 * time.Second}

type expoPushMessage struct {
	To       string            `json:"to"`
	Title    string            `json:"title"`
	Body     string            `json:"body"`
	Sound    string            `json:"sound,omitempty"`
	Priority string            `json:"priority,omitempty"`
	Data     map[string]string `json:"data,omitempty"`
}

// pushTokensForUsers returns every registered device token for the given
// users — a person can have more than one phone.
func pushTokensForUsers(userIds []uint) ([]model.PushToken, error) {
	if len(userIds) == 0 {
		return nil, nil
	}
	var tokens []model.PushToken
	// Web-browser addresses live in the same table but are not Expo addresses.
	if err := database.GetDB().Where("user_id IN ? AND platform <> ?", userIds, "web").Find(&tokens).Error; err != nil {
		return nil, err
	}
	return tokens, nil
}

// SendExpoPush pushes title/body to every device registered to userIds. It
// never blocks or fails the caller: this rides alongside an in-app
// notification that is already saved, not instead of it, so a push
// delivery problem must never lose the underlying record. Call it only for
// what actually deserves to wake someone's phone (emergencies, critical
// reports, something assigned directly to them) — not every notification,
// or the phone would buzz constantly.
func SendExpoPush(userIds []uint, title, body string, data map[string]string) {
	go func() {
		defer safego.Recover("usecase.SendExpoPush")

		tokens, err := pushTokensForUsers(userIds)
		if err != nil {
			log.Printf("SendExpoPush: could not look up push tokens: %v", err)
			return
		}
		for _, t := range tokens {
			err := sendOneExpoPush(t.Token, title, body, data)
			if errors.Is(err, errDeviceNotRegistered) {
				// That phone no longer exists for Expo; keeping it would only repeat the failure.
				log.Printf("SendExpoPush: user %d: phone no longer registered, removing its address", t.UserId)
				database.GetDB().Where("id = ?", t.ID).Delete(&model.PushToken{})
				continue
			}
			if err != nil {
				log.Printf("SendExpoPush: user %d: %v", t.UserId, err)
			}
		}
	}()
}

func sendOneExpoPush(token, title, body string, data map[string]string) error {
	msg := expoPushMessage{To: token, Title: title, Body: body, Sound: "default", Priority: "high", Data: data}
	payload, err := json.Marshal(msg)
	if err != nil {
		return fmt.Errorf("encoding push message: %w", err)
	}
	req, err := http.NewRequest(http.MethodPost, expoPushURL, bytes.NewReader(payload))
	if err != nil {
		return fmt.Errorf("building push request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	resp, err := pushHTTPClient.Do(req)
	if err != nil {
		return fmt.Errorf("calling Expo's push service: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("Expo's push service answered with status %d", resp.StatusCode)
	}
	// Expo answers 200 even when it refused this one message; the refusal is in the body.
	var answer struct {
		Data struct {
			Status  string `json:"status"`
			Message string `json:"message"`
			Details struct {
				Error string `json:"error"`
			} `json:"details"`
		} `json:"data"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&answer); err != nil || answer.Data.Status != "error" {
		return nil
	}
	if answer.Data.Details.Error == "DeviceNotRegistered" {
		return errDeviceNotRegistered
	}
	return fmt.Errorf("Expo refused the push (%s): %s", answer.Data.Details.Error, answer.Data.Message)
}
