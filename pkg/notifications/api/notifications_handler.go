package api

import (
	"net/http"
	"strconv"

	"github.com/ksf-service/pkg/notifications/usecase"
	req "github.com/ksf-service/utils/http"
)

// GetNotifications returns the logged-in user's notifications, optionally unread-only (?unread=true)
func GetNotifications(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	unreadOnly := r.URL.Query().Get("unread") == "true"

	notifications, err := usecase.GetNotificationsForUser(user.ID, unreadOnly)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, notifications, "Notifications retrieved successfully", http.StatusOK)
}

// MarkNotificationRead marks a single notification as read
func MarkNotificationRead(w http.ResponseWriter, r *http.Request) {
	item, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid notification ID", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.MarkNotificationRead(uint(intID), user.ID); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Notification marked as read", http.StatusOK)
}

// MarkAllRead marks every unread notification for the logged-in user as read
func MarkAllRead(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	if err := usecase.MarkAllRead(user.ID); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "All notifications marked as read", http.StatusOK)
}

// RegisterPushToken registers/updates the logged-in user's device push token
func RegisterPushToken(w http.ResponseWriter, r *http.Request) {
	type body struct {
		Token    string `json:"token"`
		Platform string `json:"platform"`
	}
	b := body{}
	req.GetRequestBody(r, &b)
	if b.Token == "" || (b.Platform != "ios" && b.Platform != "android" && b.Platform != "web") {
		req.SendSuccessResponse(w, false, nil, "token and a valid platform ('ios', 'android' or 'web') are required", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser(r)
	if err := usecase.RegisterPushToken(user.ID, b.Token, b.Platform); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Push token registered successfully", http.StatusOK)
}
