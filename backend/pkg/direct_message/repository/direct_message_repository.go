package repository

import (
	"errors"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/direct_message/model"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// CreateConversation creates a new conversation
func CreateConversation(conversation *model.Conversation) (*model.Conversation, error) {
	db := database.GetDB()
	if err := db.Create(conversation).Error; err != nil {
		return nil, err
	}
	return conversation, nil
}

// GetConversationByID retrieves a conversation by ID with relationships
func GetConversationByID(conversationID uint) (*model.Conversation, error) {
	db := database.GetDB()
	var conversation model.Conversation
	if err := db.Preload("User1").Preload("User2").Preload("LastMessage").
		First(&conversation, conversationID).Error; err != nil {
		return nil, err
	}
	return &conversation, nil
}

// GetConversationBetweenUsers retrieves or creates a conversation between two users
func GetConversationBetweenUsers(userID1, userID2 uint) (*model.Conversation, error) {
	db := database.GetDB()
	var conversation model.Conversation

	// Ensure consistent ordering
	if userID1 > userID2 {
		userID1, userID2 = userID2, userID1
	}

	if err := db.Where("(user_id1 = ? AND user_id2 = ?) OR (user_id1 = ? AND user_id2 = ?)",
		userID1, userID2, userID2, userID1).
		Preload("User1").Preload("User2").
		First(&conversation).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, err
	}
	return &conversation, nil
}

// GetUserConversations retrieves all conversations for a user
func GetUserConversations(userID uint, limit, offset int) ([]model.Conversation, int64, error) {
	db := database.GetDB()
	var conversations []model.Conversation
	var total int64

	query := db.Where("user_id1 = ? OR user_id2 = ?", userID, userID).
		Preload("User1").Preload("User2").Preload("LastMessage").
		Order("last_message_time DESC")

	if err := query.Model(&model.Conversation{}).Count(&total).Error; err != nil {
		return nil, 0, err
	}

	if err := query.Limit(limit).Offset(offset).Find(&conversations).Error; err != nil {
		return nil, 0, err
	}

	return conversations, total, nil
}

// SendMessage creates a new direct message
func SendMessage(message *model.DirectMessage) (*model.DirectMessage, error) {
	db := database.GetDB()
	if err := db.Create(message).Error; err != nil {
		return nil, err
	}

	// Log delivery status
	log := &model.MessageDeliveryLog{
		MessageID: message.ID,
		Status:    model.DeliveryStatusSent,
		Timestamp: time.Now(),
	}
	db.Create(log)

	return message, nil
}

// GetMessageByID retrieves a message by ID
func GetMessageByID(messageID uint) (*model.DirectMessage, error) {
	db := database.GetDB()
	var message model.DirectMessage
	if err := db.Preload("Sender").Preload("Recipient").
		First(&message, messageID).Error; err != nil {
		return nil, err
	}
	return &message, nil
}

// GetConversationMessages retrieves messages from a conversation
func GetConversationMessages(conversationID uint, limit, offset int) ([]model.DirectMessage, int64, error) {
	db := database.GetDB()
	var messages []model.DirectMessage
	var total int64

	query := db.Where("conversation_id = ?", conversationID).
		Preload("Sender").Preload("Recipient").
		Order("created_at DESC")

	if err := query.Model(&model.DirectMessage{}).Count(&total).Error; err != nil {
		return nil, 0, err
	}

	if err := query.Limit(limit).Offset(offset).Find(&messages).Error; err != nil {
		return nil, 0, err
	}

	return messages, total, nil
}

// UpdateMessageDeliveryStatus updates the delivery status of a message
func UpdateMessageDeliveryStatus(messageID uint, status model.DeliveryStatus) error {
	db := database.GetDB()
	now := time.Now()

	updateData := map[string]interface{}{
		"delivery_status": status,
	}

	if status == model.DeliveryStatusDelivered {
		updateData["delivered_at"] = now
	} else if status == model.DeliveryStatusRead {
		updateData["read_at"] = now
	}

	if err := db.Model(&model.DirectMessage{}).Where("id = ?", messageID).
		Updates(updateData).Error; err != nil {
		return err
	}

	// Log delivery status change
	log := &model.MessageDeliveryLog{
		MessageID: messageID,
		Status:    status,
		Timestamp: now,
	}
	return db.Create(log).Error
}

// EditMessage updates message content
func EditMessage(messageID uint, newContent string) (*model.DirectMessage, error) {
	db := database.GetDB()
	now := time.Now()

	if err := db.Model(&model.DirectMessage{}).Where("id = ?", messageID).
		Updates(map[string]interface{}{
			"content":   newContent,
			"is_edited": true,
			"edited_at": now,
		}).Error; err != nil {
		return nil, err
	}

	return GetMessageByID(messageID)
}

// DeleteMessage soft deletes a message
func DeleteMessage(messageID uint) error {
	db := database.GetDB()
	return db.Delete(&model.DirectMessage{}, messageID).Error
}

// SearchMessages searches for messages in a conversation
func SearchMessages(conversationID uint, searchTerm string, limit, offset int) ([]model.DirectMessage, int64, error) {
	db := database.GetDB()
	var messages []model.DirectMessage
	var total int64

	query := db.Where("conversation_id = ? AND content LIKE ?", conversationID, "%"+searchTerm+"%").
		Preload("Sender").Preload("Recipient").
		Order("created_at DESC")

	if err := query.Model(&model.DirectMessage{}).Count(&total).Error; err != nil {
		return nil, 0, err
	}

	if err := query.Limit(limit).Offset(offset).Find(&messages).Error; err != nil {
		return nil, 0, err
	}

	return messages, total, nil
}

// SetTypingIndicator sets or updates typing indicator
func SetTypingIndicator(conversationID, userID uint, isTyping bool) error {
	db := database.GetDB()
	indicator := &model.TypingIndicator{
		ConversationID: conversationID,
		UserID:         userID,
		IsTyping:       isTyping,
		UpdatedAt:      time.Now(),
	}

	return db.Clauses(clause.OnConflict{
		UpdateAll: true,
	}).Create(indicator).Error
}

// GetTypingIndicators retrieves typing indicators for a conversation
func GetTypingIndicators(conversationID uint) ([]model.TypingIndicator, error) {
	db := database.GetDB()
	var indicators []model.TypingIndicator
	if err := db.Where("conversation_id = ? AND is_typing = ?", conversationID, true).
		Preload("User").Find(&indicators).Error; err != nil {
		return nil, err
	}
	return indicators, nil
}

// SetOnlineStatus sets user online status
func SetOnlineStatus(userID uint, isOnline bool) error {
	db := database.GetDB()
	status := &model.OnlineStatus{
		UserID:    userID,
		IsOnline:  isOnline,
		LastSeen:  time.Now(),
		UpdatedAt: time.Now(),
	}

	return db.Clauses(clause.OnConflict{
		UpdateAll: true,
	}).Create(status).Error
}

// GetOnlineStatus retrieves online status for a user
func GetOnlineStatus(userID uint) (*model.OnlineStatus, error) {
	db := database.GetDB()
	var status model.OnlineStatus
	if err := db.Where("user_id = ?", userID).Preload("User").
		First(&status, userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, err
	}
	return &status, nil
}

// BlockConversation blocks a conversation
func BlockConversation(conversationID, blockedByUserID uint) error {
	db := database.GetDB()
	return db.Model(&model.Conversation{}).Where("id = ?", conversationID).
		Updates(map[string]interface{}{
			"is_blocked": true,
			"blocked_by": blockedByUserID,
		}).Error
}

// UnblockConversation unblocks a conversation
func UnblockConversation(conversationID uint) error {
	db := database.GetDB()
	return db.Model(&model.Conversation{}).Where("id = ?", conversationID).
		Updates(map[string]interface{}{
			"is_blocked": false,
			"blocked_by": nil,
		}).Error
}

// GetUnreadMessageCount retrieves unread message count for a user in a conversation
func GetUnreadMessageCount(conversationID, userID uint) (int64, error) {
	db := database.GetDB()
	var count int64
	err := db.Model(&model.DirectMessage{}).
		Where("conversation_id = ? AND recipient_id = ? AND delivery_status != ?",
			conversationID, userID, model.DeliveryStatusRead).
		Count(&count).Error
	return count, err
}

// MarkConversationAsRead marks all messages in a conversation as read
func MarkConversationAsRead(conversationID, userID uint) error {
	db := database.GetDB()
	now := time.Now()
	return db.Model(&model.DirectMessage{}).
		Where("conversation_id = ? AND recipient_id = ?", conversationID, userID).
		Updates(map[string]interface{}{
			"delivery_status": model.DeliveryStatusRead,
			"read_at":         now,
		}).Error
}

// UpdateConversationLastMessage updates the last message of a conversation
func UpdateConversationLastMessage(conversationID, messageID uint, messageTime *time.Time) error {
	db := database.GetDB()
	return db.Model(&model.Conversation{}).Where("id = ?", conversationID).
		Updates(map[string]interface{}{
			"last_message_id":   messageID,
			"last_message_time": messageTime,
		}).Error
}
