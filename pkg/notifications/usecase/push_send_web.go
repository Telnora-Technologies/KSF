package usecase

// Real browser push for the web dashboard, backed by Firebase Cloud
// Messaging (the same Firebase project the phone app already uses). This
// sits alongside SendExpoPush, not instead of it — a user can have both a
// phone token and a web token registered, and both should fire.
//
// Unlike the phone side, this needs real Google credentials (a Firebase
// service account) before it can send anything, and those don't exist in
// every environment (local dev, a fresh deploy before the owner has
// generated one). So every call here is a safe no-op when
// FIREBASE_SERVICE_ACCOUNT_PATH isn't set or the file it points to can't be
// read/parsed — logged once, never a panic, never an error returned to the
// caller. Matches SendExpoPush's fire-and-forget, panic-recovered goroutine
// philosophy exactly: a push delivery problem must never block or fail the
// in-app notification that already got saved.

import (
	"context"
	"log"
	"os"
	"sync"

	firebase "firebase.google.com/go/v4"
	"firebase.google.com/go/v4/messaging"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/notifications/model"
	"github.com/ksf-service/utils/safego"
	"google.golang.org/api/option"
)

var (
	firebaseInitOnce   sync.Once
	firebaseMessaging  *messaging.Client
	firebaseUnavailMsg string
)

// firebaseClient lazily initializes the Firebase app/messaging client from
// FIREBASE_SERVICE_ACCOUNT_PATH, exactly once. Returns nil when no
// credential is configured or it failed to load — callers must treat a nil
// client as "push is unavailable right now", not an error.
func firebaseClient() *messaging.Client {
	firebaseInitOnce.Do(func() {
		path := os.Getenv("FIREBASE_SERVICE_ACCOUNT_PATH")
		if path == "" {
			firebaseUnavailMsg = "FIREBASE_SERVICE_ACCOUNT_PATH is not set — web push notifications are disabled"
			log.Println("SendWebPush:", firebaseUnavailMsg)
			return
		}
		if _, err := os.Stat(path); err != nil {
			firebaseUnavailMsg = "FIREBASE_SERVICE_ACCOUNT_PATH is set but the file could not be read: " + err.Error()
			log.Println("SendWebPush:", firebaseUnavailMsg)
			return
		}
		app, err := firebase.NewApp(context.Background(), nil, option.WithCredentialsFile(path))
		if err != nil {
			firebaseUnavailMsg = "could not initialize the Firebase app: " + err.Error()
			log.Println("SendWebPush:", firebaseUnavailMsg)
			return
		}
		client, err := app.Messaging(context.Background())
		if err != nil {
			firebaseUnavailMsg = "could not create the Firebase messaging client: " + err.Error()
			log.Println("SendWebPush:", firebaseUnavailMsg)
			return
		}
		firebaseMessaging = client
		log.Println("SendWebPush: Firebase messaging client ready — web push notifications are live")
	})
	return firebaseMessaging
}

// webPushTokensForUsers returns every registered web (browser) push token
// for the given users.
func webPushTokensForUsers(userIds []uint) ([]model.PushToken, error) {
	if len(userIds) == 0 {
		return nil, nil
	}
	var tokens []model.PushToken
	if err := database.GetDB().Where("user_id IN ? AND platform = ?", userIds, "web").Find(&tokens).Error; err != nil {
		return nil, err
	}
	return tokens, nil
}

// SendWebPush pushes title/body to every browser registered to userIds via
// FCM. Never blocks or fails the caller — same contract as SendExpoPush: a
// missing credential, a dead token, or an FCM error is logged and otherwise
// swallowed, because the in-app notification this rides alongside is
// already saved regardless of whether the push itself gets through.
func SendWebPush(userIds []uint, title, body string, data map[string]string) {
	go func() {
		defer safego.Recover("usecase.SendWebPush")

		client := firebaseClient()
		if client == nil {
			// Already logged once in firebaseClient(); nothing more to do.
			return
		}

		tokens, err := webPushTokensForUsers(userIds)
		if err != nil {
			log.Printf("SendWebPush: could not look up push tokens: %v", err)
			return
		}
		if len(tokens) == 0 {
			return
		}

		messages := make([]*messaging.Message, 0, len(tokens))
		tokenByIndex := make([]string, 0, len(tokens))
		for _, t := range tokens {
			messages = append(messages, &messaging.Message{
				Token: t.Token,
				Notification: &messaging.Notification{
					Title: title,
					Body:  body,
				},
				Data: data,
				Webpush: &messaging.WebpushConfig{
					Notification: &messaging.WebpushNotification{
						Title: title,
						Body:  body,
					},
				},
			})
			tokenByIndex = append(tokenByIndex, t.Token)
		}

		resp, err := client.SendEach(context.Background(), messages)
		if err != nil {
			log.Printf("SendWebPush: calling Firebase Cloud Messaging: %v", err)
			return
		}
		for i, r := range resp.Responses {
			if !r.Success {
				log.Printf("SendWebPush: token %s: %v", tokenByIndex[i], r.Error)
			}
		}
	}()
}
