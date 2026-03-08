package usecase

import (
	"errors"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/direct_message/model"
	"github.com/ksf-service/pkg/direct_message/repository"
	userModel "github.com/ksf-service/pkg/users/model"
)

// ChattableUser represents a user that can be messaged
type ChattableUser struct {
	ID        uint   `json:"id"`
	Firstname string `json:"firstname"`
	Lastname  string `json:"lastname"`
	Photo     string `json:"photo"`
	Role      string `json:"role,omitempty"`
	UnitName  string `json:"unit_name,omitempty"`
	IsOnline  bool   `json:"is_online"`
}

// StartConversation starts a new conversation between two users
func StartConversation(userID1, userID2 uint) (*model.Conversation, error) {
	// Check if conversation already exists
	existing, err := repository.GetConversationBetweenUsers(userID1, userID2)
	if err != nil {
		return nil, err
	}
	if existing != nil {
		return existing, nil
	}

	// Generate encryption key
	encryptionKey, err := model.GenerateEncryptionKey()
	if err != nil {
		return nil, errors.New("failed to generate encryption key")
	}

	// Ensure consistent ordering
	if userID1 > userID2 {
		userID1, userID2 = userID2, userID1
	}

	conversation := &model.Conversation{
		UserID1:       userID1,
		UserID2:       userID2,
		EncryptionKey: encryptionKey,
	}

	if err := conversation.Validate(); err != nil {
		return nil, err
	}

	return repository.CreateConversation(conversation)
}

// GetConversation retrieves a conversation with authorization check
func GetConversation(conversationID, userID uint) (*model.Conversation, error) {
	conversation, err := repository.GetConversationByID(conversationID)
	if err != nil {
		return nil, err
	}

	// Check authorization
	if conversation.UserID1 != userID && conversation.UserID2 != userID {
		return nil, errors.New("unauthorized access to conversation")
	}

	// Check if blocked
	if conversation.IsBlocked {
		return nil, errors.New("conversation is blocked")
	}

	return conversation, nil
}

// GetUserConversations retrieves all conversations for a user
func GetUserConversations(userID uint, limit, offset int) ([]model.Conversation, int64, error) {
	return repository.GetUserConversations(userID, limit, offset)
}

// SendMessage sends a direct message
func SendMessage(message *model.DirectMessage, sender *userModel.Users) (*model.DirectMessage, error) {
	// Validate message
	if err := message.Validate(); err != nil {
		return nil, err
	}

	// Get conversation for encryption key
	conversation, err := repository.GetConversationByID(message.ConversationID)
	if err != nil {
		return nil, err
	}

	// Check authorization
	if conversation.UserID1 != sender.ID && conversation.UserID2 != sender.ID {
		return nil, errors.New("unauthorized to send message in this conversation")
	}

	// Check if blocked
	if conversation.IsBlocked {
		return nil, errors.New("conversation is blocked")
	}

	// Encrypt message content
	if message.IsEncrypted {
		if err := message.EncryptContent(conversation.EncryptionKey); err != nil {
			return nil, errors.New("failed to encrypt message")
		}
	}

	// Set sender info
	message.SenderID = sender.ID

	// Send message
	sentMessage, err := repository.SendMessage(message)
	if err != nil {
		return nil, err
	}

	// Update conversation last message
	now := time.Now()
	repository.UpdateConversationLastMessage(message.ConversationID, sentMessage.ID, &now)

	return sentMessage, nil
}

// GetMessages retrieves messages from a conversation
func GetMessages(conversationID, userID uint, limit, offset int) ([]model.DirectMessage, int64, error) {
	// Check authorization
	conversation, err := repository.GetConversationByID(conversationID)
	if err != nil {
		return nil, 0, err
	}

	if conversation.UserID1 != userID && conversation.UserID2 != userID {
		return nil, 0, errors.New("unauthorized access to conversation")
	}

	messages, total, err := repository.GetConversationMessages(conversationID, limit, offset)
	if err != nil {
		return nil, 0, err
	}

	// Decrypt messages
	for i := range messages {
		if messages[i].IsEncrypted {
			decrypted, err := messages[i].DecryptContent(conversation.EncryptionKey)
			if err == nil {
				messages[i].Content = decrypted
			}
		}
	}

	return messages, total, nil
}

// EditMessage edits a message
func EditMessage(messageID uint, newContent string, userID uint) (*model.DirectMessage, error) {
	message, err := repository.GetMessageByID(messageID)
	if err != nil {
		return nil, err
	}

	// Check authorization
	if message.SenderID != userID {
		return nil, errors.New("only message sender can edit")
	}

	// Get conversation for encryption
	conversation, err := repository.GetConversationByID(message.ConversationID)
	if err != nil {
		return nil, err
	}

	// Encrypt new content
	message.Content = newContent
	if message.IsEncrypted {
		if err := message.EncryptContent(conversation.EncryptionKey); err != nil {
			return nil, errors.New("failed to encrypt message")
		}
	}

	return repository.EditMessage(messageID, message.Content)
}

// DeleteMessage deletes a message
func DeleteMessage(messageID uint, userID uint) error {
	message, err := repository.GetMessageByID(messageID)
	if err != nil {
		return err
	}

	// Check authorization
	if message.SenderID != userID {
		return errors.New("only message sender can delete")
	}

	return repository.DeleteMessage(messageID)
}

// SearchMessages searches for messages in a conversation
func SearchMessages(conversationID, userID uint, searchTerm string, limit, offset int) ([]model.DirectMessage, int64, error) {
	// Check authorization
	conversation, err := repository.GetConversationByID(conversationID)
	if err != nil {
		return nil, 0, err
	}

	if conversation.UserID1 != userID && conversation.UserID2 != userID {
		return nil, 0, errors.New("unauthorized access to conversation")
	}

	return repository.SearchMessages(conversationID, searchTerm, limit, offset)
}

// UpdateDeliveryStatus updates message delivery status
func UpdateDeliveryStatus(messageID uint, status model.DeliveryStatus) error {
	return repository.UpdateMessageDeliveryStatus(messageID, status)
}

// SetTypingIndicator sets typing indicator
func SetTypingIndicator(conversationID, userID uint, isTyping bool) error {
	// Check authorization
	conversation, err := repository.GetConversationByID(conversationID)
	if err != nil {
		return err
	}

	if conversation.UserID1 != userID && conversation.UserID2 != userID {
		return errors.New("unauthorized access to conversation")
	}

	return repository.SetTypingIndicator(conversationID, userID, isTyping)
}

// GetTypingIndicators retrieves typing indicators
func GetTypingIndicators(conversationID, userID uint) ([]model.TypingIndicator, error) {
	// Check authorization
	conversation, err := repository.GetConversationByID(conversationID)
	if err != nil {
		return nil, err
	}

	if conversation.UserID1 != userID && conversation.UserID2 != userID {
		return nil, errors.New("unauthorized access to conversation")
	}

	return repository.GetTypingIndicators(conversationID)
}

// SetOnlineStatus sets user online status
func SetOnlineStatus(userID uint, isOnline bool) error {
	return repository.SetOnlineStatus(userID, isOnline)
}

// GetOnlineStatus retrieves user online status
func GetOnlineStatus(userID uint) (*model.OnlineStatus, error) {
	return repository.GetOnlineStatus(userID)
}

// BlockConversation blocks a conversation
func BlockConversation(conversationID, userID uint) error {
	conversation, err := repository.GetConversationByID(conversationID)
	if err != nil {
		return err
	}

	// Only participants can block
	if conversation.UserID1 != userID && conversation.UserID2 != userID {
		return errors.New("unauthorized to block conversation")
	}

	return repository.BlockConversation(conversationID, userID)
}

// UnblockConversation unblocks a conversation
func UnblockConversation(conversationID, userID uint) error {
	conversation, err := repository.GetConversationByID(conversationID)
	if err != nil {
		return err
	}

	// Only the one who blocked can unblock
	if conversation.BlockedBy == nil || *conversation.BlockedBy != userID {
		return errors.New("only the one who blocked can unblock")
	}

	return repository.UnblockConversation(conversationID)
}

// GetUnreadCount retrieves unread message count
func GetUnreadCount(conversationID, userID uint) (int64, error) {
	// Check authorization
	conversation, err := repository.GetConversationByID(conversationID)
	if err != nil {
		return 0, err
	}

	if conversation.UserID1 != userID && conversation.UserID2 != userID {
		return 0, errors.New("unauthorized access to conversation")
	}

	return repository.GetUnreadMessageCount(conversationID, userID)
}

// MarkAsRead marks all messages in a conversation as read
func MarkAsRead(conversationID, userID uint) error {
	// Check authorization
	conversation, err := repository.GetConversationByID(conversationID)
	if err != nil {
		return err
	}

	if conversation.UserID1 != userID && conversation.UserID2 != userID {
		return errors.New("unauthorized access to conversation")
	}

	return repository.MarkConversationAsRead(conversationID, userID)
}

// SendMessageToUser sends a message to a user (creates conversation if needed)
// This combines StartConversation + SendMessage into one operation
func SendMessageToUser(recipientID uint, content string, sender *userModel.Users, mediaURLs string, isEncrypted bool) (*model.DirectMessage, *model.Conversation, error) {
	// Get or create conversation
	conversation, err := StartConversation(sender.ID, recipientID)
	if err != nil {
		return nil, nil, err
	}

	// Determine recipient ID (the other user in the conversation)
	var actualRecipientID uint
	if conversation.UserID1 == sender.ID {
		actualRecipientID = conversation.UserID2
	} else {
		actualRecipientID = conversation.UserID1
	}

	// Create message
	message := &model.DirectMessage{
		ConversationID: conversation.ID,
		SenderID:       sender.ID,
		RecipientID:    actualRecipientID,
		Content:        content,
		MediaURLs:      mediaURLs,
		IsEncrypted:    isEncrypted,
	}

	// Send message
	sentMessage, err := SendMessage(message, sender)
	if err != nil {
		return nil, nil, err
	}

	return sentMessage, conversation, nil
}

// GetConversationWithMessages gets a conversation with its messages and unread count
// This combines GetConversation + GetMessages + GetUnreadCount
func GetConversationWithMessages(conversationID, userID uint, limit, offset int) (*model.Conversation, []model.DirectMessage, int64, int64, error) {
	// Get conversation
	conversation, err := GetConversation(conversationID, userID)
	if err != nil {
		return nil, nil, 0, 0, err
	}

	// Get messages
	messages, total, err := GetMessages(conversationID, userID, limit, offset)
	if err != nil {
		return nil, nil, 0, 0, err
	}

	// Get unread count
	unreadCount, err := GetUnreadCount(conversationID, userID)
	if err != nil {
		unreadCount = 0 // Don't fail if unread count fails
	}

	return conversation, messages, total, unreadCount, nil
}

// GetAllConversationsWithDetails gets all conversations with messages and unread counts
func GetAllConversationsWithDetails(userID uint, limit, offset int) ([]model.Conversation, int64, error) {
	return GetUserConversations(userID, limit, offset)
}

// ToggleBlockConversation toggles block status of a conversation
func ToggleBlockConversation(conversationID, userID uint) (bool, error) {
	conversation, err := repository.GetConversationByID(conversationID)
	if err != nil {
		return false, err
	}

	// Only participants can block
	if conversation.UserID1 != userID && conversation.UserID2 != userID {
		return false, errors.New("unauthorized to block conversation")
	}

	if conversation.IsBlocked {
		// Unblock
		if conversation.BlockedBy == nil || *conversation.BlockedBy != userID {
			return false, errors.New("only the one who blocked can unblock")
		}
		err = repository.UnblockConversation(conversationID)
		return false, err
	} else {
		// Block
		err = repository.BlockConversation(conversationID, userID)
		return true, err
	}
}

// -------- Enhanced Features --------

// GetChattableUsers retrieves users that the current user can message
// This includes team members from the same unit, admins, and other authorized roles
func GetChattableUsers(userID uint, searchQuery string, limit, offset int) ([]ChattableUser, int64, error) {
	db := database.GetDB()

	var users []userModel.Users
	var total int64

	query := db.Model(&userModel.Users{}).Where("id != ?", userID)

	// Add search filter if provided
	if searchQuery != "" {
		query = query.Where("firstname LIKE ? OR lastname LIKE ? OR user_name LIKE ?",
			"%"+searchQuery+"%", "%"+searchQuery+"%", "%"+searchQuery+"%")
	}

	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	if err := query.Limit(limit).Offset(offset).Find(&users).Error; err != nil {
		return nil, 0, err
	}

	// Convert to ChattableUser with online status
	result := make([]ChattableUser, len(users))
	for i, u := range users {
		isOnline := false
		onlineStatus, _ := repository.GetOnlineStatus(u.ID)
		if onlineStatus != nil {
			isOnline = onlineStatus.IsOnline
		}

		result[i] = ChattableUser{
			ID:        u.ID,
			Firstname: u.Firstname,
			Lastname:  u.Lastname,
			Photo:     u.Photo,
			IsOnline:  isOnline,
		}
	}

	return result, total, nil
}

// GetTeamMembers retrieves team members that can be messaged
// For unit heads, this returns all members in their unit
// For team members, this returns other members in their unit plus their unit head
func GetTeamMembers(userID uint) ([]ChattableUser, error) {
	db := database.GetDB()

	// Get user's units
	var userUnits []struct {
		UnitID uint
	}
	if err := db.Table("user_units").
		Where("user_id = ?", userID).
		Select("unit_id").
		Find(&userUnits).Error; err != nil {
		return nil, err
	}

	if len(userUnits) == 0 {
		return []ChattableUser{}, nil
	}

	// Get unit IDs
	unitIDs := make([]uint, len(userUnits))
	for i, u := range userUnits {
		unitIDs[i] = u.UnitID
	}

	// Get all users in those units
	var teamUsers []userModel.Users
	if err := db.Joins("JOIN user_units ON users.id = user_units.user_id").
		Where("user_units.unit_id IN ? AND users.id != ?", unitIDs, userID).
		Distinct().
		Find(&teamUsers).Error; err != nil {
		return nil, err
	}

	// Convert to ChattableUser
	result := make([]ChattableUser, len(teamUsers))
	for i, u := range teamUsers {
		isOnline := false
		onlineStatus, _ := repository.GetOnlineStatus(u.ID)
		if onlineStatus != nil {
			isOnline = onlineStatus.IsOnline
		}

		result[i] = ChattableUser{
			ID:        u.ID,
			Firstname: u.Firstname,
			Lastname:  u.Lastname,
			Photo:     u.Photo,
			IsOnline:  isOnline,
		}
	}

	return result, nil
}

// GetUnitHead retrieves the unit head for a user's unit
func GetUnitHead(userID uint) (*ChattableUser, error) {
	db := database.GetDB()

	// Get user's unit
	var userUnit struct {
		UnitID uint
	}
	if err := db.Table("user_units").
		Where("user_id = ?", userID).
		Select("unit_id").
		First(&userUnit).Error; err != nil {
		return nil, errors.New("user not assigned to any unit")
	}

	// Get unit head
	var unit struct {
		UnitHeadID *uint
	}
	if err := db.Table("units").
		Where("id = ?", userUnit.UnitID).
		Select("unit_head_id").
		First(&unit).Error; err != nil {
		return nil, err
	}

	if unit.UnitHeadID == nil {
		return nil, errors.New("unit has no head assigned")
	}

	// Get unit head user details
	var headUser userModel.Users
	if err := db.First(&headUser, *unit.UnitHeadID).Error; err != nil {
		return nil, err
	}

	isOnline := false
	onlineStatus, _ := repository.GetOnlineStatus(headUser.ID)
	if onlineStatus != nil {
		isOnline = onlineStatus.IsOnline
	}

	return &ChattableUser{
		ID:        headUser.ID,
		Firstname: headUser.Firstname,
		Lastname:  headUser.Lastname,
		Photo:     headUser.Photo,
		Role:      "unit_head",
		IsOnline:  isOnline,
	}, nil
}

// GetConversationByUserID retrieves a conversation by the other user's ID
func GetConversationByUserID(currentUserID, otherUserID uint) (*model.Conversation, error) {
	// Check if conversation exists
	conversation, err := repository.GetConversationBetweenUsers(currentUserID, otherUserID)
	if err != nil {
		return nil, err
	}
	if conversation == nil {
		return nil, errors.New("no conversation exists with this user")
	}
	return conversation, nil
}

// GetOrStartConversation gets an existing conversation or starts a new one
func GetOrStartConversation(userID1, userID2 uint) (*model.Conversation, error) {
	return StartConversation(userID1, userID2)
}

// GetMultipleOnlineStatuses retrieves online statuses for multiple users
func GetMultipleOnlineStatuses(userIDs []uint) (map[uint]bool, error) {
	result := make(map[uint]bool)
	for _, id := range userIDs {
		status, _ := repository.GetOnlineStatus(id)
		if status != nil {
			result[id] = status.IsOnline
		} else {
			result[id] = false
		}
	}
	return result, nil
}
