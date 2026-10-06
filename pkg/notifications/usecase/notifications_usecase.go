package usecase

import (
	"fmt"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/notifications/model"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
)

// pushDataFor builds the data payload SendExpoPush carries alongside a push -
// one consistent shape (type + reference_id) for every notification, rather
// than each call site inventing its own key names.
func pushDataFor(refType string, refId *uint) map[string]string {
	data := map[string]string{"type": refType}
	if refId != nil {
		data["reference_id"] = fmt.Sprint(*refId)
	}
	return data
}

// CreateNotification creates a single notification for one user, and - since
// every notification in the app is meant to actually reach the person, not
// just wait in the bell for them to notice - also pushes it to their phone if
// they have one registered. Owner decision: every notification type should
// buzz the phone, not only emergencies/critical reports/roster changes (the
// original 3 call sites that used to call SendExpoPush by hand); this is now
// the one place that decision is made, so nothing added here in the future
// can forget it.
func CreateNotification(userId uint, nType model.NotificationType, title, body, refType string, refId *uint) (model.Notification, error) {
	notification := model.Notification{
		UserId:        userId,
		Type:          nType,
		Title:         title,
		Body:          body,
		ReferenceType: refType,
		ReferenceId:   refId,
	}
	if err := database.GetDB().Create(&notification).Error; err != nil {
		return model.Notification{}, exception.HandleDBError(err)
	}
	SendExpoPush([]uint{userId}, title, body, pushDataFor(refType, refId))
	SendWebPush([]uint{userId}, title, body, pushDataFor(refType, refId))
	return notification, nil
}

// CreateNotificationsBulk creates the same notification for many users at once
// (e.g. every recipient of a broadcast), and pushes it to each of them - see
// CreateNotification's comment on why every notification pushes now.
func CreateNotificationsBulk(userIds []uint, nType model.NotificationType, title, body, refType string, refId *uint) error {
	if err := CreateNotificationsBulkTx(database.GetDB(), userIds, nType, title, body, refType, refId); err != nil {
		return err
	}
	SendExpoPush(userIds, title, body, pushDataFor(refType, refId))
	SendWebPush(userIds, title, body, pushDataFor(refType, refId))
	return nil
}

// CreateNotificationsBulkTx is CreateNotificationsBulk against a caller-supplied
// *gorm.DB instead of a fresh database.GetDB() handle — pass a transaction
// here (as BroadCastMessage does) so a failure to create the notification
// rows rolls back everything else written in the same transaction, instead
// of leaving a Broadcast row committed with no notifications behind it.
func CreateNotificationsBulkTx(tx *gorm.DB, userIds []uint, nType model.NotificationType, title, body, refType string, refId *uint) error {
	if len(userIds) == 0 {
		return nil
	}
	notifications := make([]model.Notification, 0, len(userIds))
	for _, uid := range userIds {
		notifications = append(notifications, model.Notification{
			UserId:        uid,
			Type:          nType,
			Title:         title,
			Body:          body,
			ReferenceType: refType,
			ReferenceId:   refId,
		})
	}
	if err := tx.Create(&notifications).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// GetNotificationsForUser returns a user's notifications, newest first, optionally unread-only.
// notificationListCap bounds how many rows a single fetch ever returns (E5):
// this endpoint used to load every notification a person has ever received,
// with no limit at all. Newest-first with a generous cap covers everything
// any real screen needs (an inbox view, an unread badge) without the query
// growing without bound as someone's history grows over months.
const notificationListCap = 200

func GetNotificationsForUser(userId uint, unreadOnly bool) ([]model.Notification, error) {
	return GetNotificationsForUserView(userId, unreadOnly, false)
}

// GetNotificationsForUserView is GetNotificationsForUser with the choice of
// list: the normal one (cleared == false: everything the person has NOT cleared)
// or their Cleared view (cleared == true: only what they cleared, restorable).
func GetNotificationsForUserView(userId uint, unreadOnly, cleared bool) ([]model.Notification, error) {
	db := database.GetDB().Where("user_id = ?", userId)
	if cleared {
		db = db.Where("dismissed_at IS NOT NULL")
	} else {
		db = db.Where("dismissed_at IS NULL")
	}
	if unreadOnly {
		db = db.Where("is_read = ?", false)
	}
	var notifications []model.Notification
	if err := db.Order("created_at DESC").Limit(notificationListCap).Find(&notifications).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return notifications, nil
}

// PruneOldNotifications deletes READ notifications older than retentionDays
// (E5): a notification is genuinely disposable once someone has actually
// seen it, unlike an audit log entry or an incident report, which stay. An
// UNREAD notification, however old, is never touched here - it's never
// safe to silently remove something nobody has actually seen yet. Returns
// how many rows were removed.
func PruneOldNotifications(retentionDays int) (int64, error) {
	if retentionDays <= 0 {
		return 0, fmt.Errorf("retentionDays must be positive")
	}
	cutoff := time.Now().AddDate(0, 0, -retentionDays)
	result := database.GetDB().
		Where("is_read = ? AND created_at < ?", true, cutoff).
		Delete(&model.Notification{})
	if result.Error != nil {
		return 0, exception.HandleDBError(result.Error)
	}
	return result.RowsAffected, nil
}

// MarkNotificationRead marks a single notification as read — only if it belongs to the caller.
func MarkNotificationRead(notificationId, userId uint) error {
	result := database.GetDB().Model(&model.Notification{}).
		Where("id = ? AND user_id = ?", notificationId, userId).
		Update("is_read", true)
	if result.Error != nil {
		return exception.HandleDBError(result.Error)
	}
	if result.RowsAffected == 0 {
		return fmt.Errorf("notification not found")
	}
	return nil
}

// MarkAllRead marks every unread notification for a user as read.
func MarkAllRead(userId uint) error {
	if err := database.GetDB().Model(&model.Notification{}).
		Where("user_id = ? AND is_read = ?", userId, false).
		Update("is_read", true).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// DismissNotification clears one notification from the caller's own list (it
// is hidden, not deleted, and can be restored). Only a notification the person
// has already read can be cleared, so an unread alert - above all an emergency -
// is never swept away unseen.
func DismissNotification(notificationId, userId uint) error {
	var n model.Notification
	if err := database.GetDB().Where("id = ? AND user_id = ?", notificationId, userId).First(&n).Error; err != nil {
		return fmt.Errorf("notification not found")
	}
	if !n.IsRead {
		return fmt.Errorf("read this notification before clearing it")
	}
	now := time.Now()
	if err := database.GetDB().Model(&model.Notification{}).
		Where("id = ? AND user_id = ?", notificationId, userId).
		Update("dismissed_at", &now).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}

// RestoreNotification puts a cleared notification back on the caller's list.
func RestoreNotification(notificationId, userId uint) error {
	result := database.GetDB().Model(&model.Notification{}).
		Where("id = ? AND user_id = ?", notificationId, userId).
		Update("dismissed_at", nil)
	if result.Error != nil {
		return exception.HandleDBError(result.Error)
	}
	if result.RowsAffected == 0 {
		return fmt.Errorf("notification not found")
	}
	return nil
}

// ClearReadNotifications clears every READ notification on the caller's own
// list in one go. Unread ones are left alone. Returns how many were cleared.
func ClearReadNotifications(userId uint) (int64, error) {
	now := time.Now()
	result := database.GetDB().Model(&model.Notification{}).
		Where("user_id = ? AND is_read = ? AND dismissed_at IS NULL", userId, true).
		Update("dismissed_at", &now)
	if result.Error != nil {
		return 0, exception.HandleDBError(result.Error)
	}
	return result.RowsAffected, nil
}

// HasNotification checks whether a notification already exists for a user/type/reference
// combination — used to avoid sending duplicate reminders.
func HasNotification(userId uint, nType model.NotificationType, refType string, refId uint) (bool, error) {
	var count int64
	err := database.GetDB().Model(&model.Notification{}).
		Where("user_id = ? AND type = ? AND reference_type = ? AND reference_id = ?", userId, nType, refType, refId).
		Count(&count).Error
	if err != nil {
		return false, exception.HandleDBError(err)
	}
	return count > 0, nil
}

// RegisterPushToken upserts a device push token for a user.
// UnregisterPushToken forgets one phone's push token for this person - called when
// they sign out, so alerts addressed to them stop arriving on a phone that someone
// else may now be holding. Only their own row can be removed.
func UnregisterPushToken(userId uint, tokenStr string) error {
	if tokenStr == "" {
		return nil
	}
	return exception.HandleDBError(database.GetDB().Where("user_id = ? AND token = ?", userId, tokenStr).Delete(&model.PushToken{}).Error)
}

func RegisterPushToken(userId uint, tokenStr, platform string) error {
	db := database.GetDB()
	var existing model.PushToken
	err := db.Where("token = ?", tokenStr).First(&existing).Error
	if err == nil {
		existing.UserId = userId
		existing.Platform = platform
		return exception.HandleDBError(db.Save(&existing).Error)
	}
	pushToken := model.PushToken{UserId: userId, Token: tokenStr, Platform: platform}
	if err := db.Create(&pushToken).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
}
