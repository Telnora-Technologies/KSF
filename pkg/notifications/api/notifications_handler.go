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

	cleared := r.URL.Query().Get("cleared") == "true"

	notifications, err := usecase.GetNotificationsForUserView(user.ID, unreadOnly, cleared)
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

// notificationIdFromRequest reads the {id} of a notification route.
func notificationIdFromRequest(w http.ResponseWriter, r *http.Request) (uint, bool) {
	item, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return 0, false
	}
	intID, err := strconv.Atoi(item)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "Invalid notification ID", http.StatusBadRequest)
		return 0, false
	}
	return uint(intID), true
}

// DismissNotification clears one READ notification from the caller's own list.
func DismissNotification(w http.ResponseWriter, r *http.Request) {
	id, ok := notificationIdFromRequest(w, r)
	if !ok {
		return
	}
	if err := usecase.DismissNotification(id, req.GetLoggedInUser(r).ID); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Notification cleared", http.StatusOK)
}

// RestoreNotification puts a cleared notification back on the caller's list.
func RestoreNotification(w http.ResponseWriter, r *http.Request) {
	id, ok := notificationIdFromRequest(w, r)
	if !ok {
		return
	}
	if err := usecase.RestoreNotification(id, req.GetLoggedInUser(r).ID); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Notification restored", http.StatusOK)
}

// ClearReadNotifications clears every read notification on the caller's own list.
func ClearReadNotifications(w http.ResponseWriter, r *http.Request) {
	n, err := usecase.ClearReadNotifications(req.GetLoggedInUser(r).ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, map[string]int64{"cleared": n}, "Read notifications cleared", http.StatusOK)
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
// UnregisterPushToken removes the caller's own push token for one phone (sign-out).
func UnregisterPushToken(w http.ResponseWriter, r *http.Request) {
	type body struct {
		Token string `json:"token"`
	}
	b := body{}
	req.GetRequestBody(r, &b)
	if b.Token == "" {
		req.SendSuccessResponse(w, false, nil, "token is required", http.StatusBadRequest)
		return
	}
	if err := usecase.UnregisterPushToken(req.GetLoggedInUser(r).ID, b.Token); err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Push token removed", http.StatusOK)
}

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
