package usecase

import (
	"fmt"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/notifications/model"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
)

// CreateNotification creates a single notification for one user.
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
	return notification, nil
}

// CreateNotificationsBulk creates the same notification for many users at once
// (e.g. every recipient of a broadcast).
func CreateNotificationsBulk(userIds []uint, nType model.NotificationType, title, body, refType string, refId *uint) error {
	return CreateNotificationsBulkTx(database.GetDB(), userIds, nType, title, body, refType, refId)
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
func GetNotificationsForUser(userId uint, unreadOnly bool) ([]model.Notification, error) {
	db := database.GetDB().Where("user_id = ?", userId)
	if unreadOnly {
		db = db.Where("is_read = ?", false)
	}
	var notifications []model.Notification
	if err := db.Order("created_at DESC").Find(&notifications).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return notifications, nil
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
