package repository

import (
	"encoding/json"
	"errors"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/chat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// CreateChatRoom creates a new chat room
func CreateChatRoom(room *model.ChatRoom) error {
	db := database.GetDB()
	return db.Create(room).Error
}

// GetChatRoomByID retrieves a chat room by ID
func GetChatRoomByID(id uint) (*model.ChatRoom, error) {
	db := database.GetDB()
	var room model.ChatRoom
	err := db.Preload("Creator").First(&room, id).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("chat room not found")
		}
		return nil, err
	}
	return &room, nil
}

// GetUserChatRooms retrieves all chat rooms for a user
func GetUserChatRooms(userID uint, limit int, offset int) ([]model.ChatRoom, int64, error) {
	db := database.GetDB()
	var rooms []model.ChatRoom
	var total int64

	query := db.Joins("INNER JOIN chat_room_members ON chat_rooms.id = chat_room_members.room_id").
		Where("chat_room_members.user_id = ?", userID).
		Preload("Creator")

	if err := query.Model(&model.ChatRoom{}).Count(&total).Error; err != nil {
		return nil, 0, err
	}

	if err := query.Limit(limit).Offset(offset).Find(&rooms).Error; err != nil {
		return nil, 0, err
	}

	return rooms, total, nil
}

// UpdateChatRoom updates a chat room
func UpdateChatRoom(room *model.ChatRoom) error {
	db := database.GetDB()
	return db.Model(room).Updates(room).Error
}

// DeleteChatRoom deletes a chat room (soft delete)
func DeleteChatRoom(id uint) error {
	db := database.GetDB()
	return db.Delete(&model.ChatRoom{}, id).Error
}

// CreateChatMessage creates a new message
func CreateChatMessage(message *model.ChatMessage) error {
	db := database.GetDB()
	return db.Create(message).Error
}

// GetChatMessages retrieves messages from a room with pagination
func GetChatMessages(roomID uint, limit int, offset int) ([]model.ChatMessage, int64, error) {
	db := database.GetDB()
	var messages []model.ChatMessage
	var total int64

	query := db.Where("room_id = ?", roomID).
		Preload("Sender").
		Order("created_at DESC")

	if err := query.Model(&model.ChatMessage{}).Count(&total).Error; err != nil {
		return nil, 0, err
	}

	if err := query.Limit(limit).Offset(offset).Find(&messages).Error; err != nil {
		return nil, 0, err
	}

	// Reverse to get chronological order
	for i, j := 0, len(messages)-1; i < j; i, j = i+1, j-1 {
		messages[i], messages[j] = messages[j], messages[i]
	}

	return messages, total, nil
}

// GetMessageByID retrieves a specific message
func GetMessageByID(id uint) (*model.ChatMessage, error) {
	db := database.GetDB()
	var message model.ChatMessage
	err := db.Preload("Sender").First(&message, id).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("message not found")
		}
		return nil, err
	}
	return &message, nil
}

// UpdateChatMessage updates a message
func UpdateChatMessage(message *model.ChatMessage) error {
	db := database.GetDB()
	message.IsEdited = true
	now := time.Now()
	message.EditedAt = &now
	return db.Model(message).Updates(message).Error
}

// DeleteChatMessage deletes a message (soft delete)
func DeleteChatMessage(id uint) error {
	db := database.GetDB()
	return db.Delete(&model.ChatMessage{}, id).Error
}

// AddMemberToChatRoom adds a user to a chat room
func AddMemberToChatRoom(roomID uint, userID uint) error {
	db := database.GetDB()
	member := model.ChatRoomMember{
		RoomID:   roomID,
		UserID:   userID,
		JoinedAt: time.Now(),
	}
	return db.Create(&member).Error
}

// RemoveMemberFromChatRoom removes a user from a chat room
func RemoveMemberFromChatRoom(roomID uint, userID uint) error {
	db := database.GetDB()
	return db.Where("room_id = ? AND user_id = ?", roomID, userID).Delete(&model.ChatRoomMember{}).Error
}

// GetChatRoomMembers retrieves all members of a chat room
func GetChatRoomMembers(roomID uint) ([]userModel.Users, error) {
	db := database.GetDB()
	var users []userModel.Users
	err := db.Joins("INNER JOIN chat_room_members ON users.id = chat_room_members.user_id").
		Where("chat_room_members.room_id = ?", roomID).
		Find(&users).Error
	return users, err
}

// IsMemberOfChatRoom checks if a user is a member of a chat room
func IsMemberOfChatRoom(roomID uint, userID uint) (bool, error) {
	db := database.GetDB()
	var count int64
	err := db.Model(&model.ChatRoomMember{}).
		Where("room_id = ? AND user_id = ?", roomID, userID).
		Count(&count).Error
	return count > 0, err
}

// UpdateLastRead updates the last read timestamp for a user in a room
func UpdateLastRead(roomID uint, userID uint) error {
	db := database.GetDB()
	now := time.Now()
	return db.Model(&model.ChatRoomMember{}).
		Where("room_id = ? AND user_id = ?", roomID, userID).
		Update("last_read", now).Error
}

// GetUnreadMessageCount gets the count of unread messages for a user in a room
func GetUnreadMessageCount(roomID uint, userID uint) (int64, error) {
	db := database.GetDB()
	var count int64
	var lastRead *time.Time

	// Get the last read time
	err := db.Model(&model.ChatRoomMember{}).
		Where("room_id = ? AND user_id = ?", roomID, userID).
		Select("last_read").
		Row().
		Scan(&lastRead)

	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return 0, err
	}

	// Count unread messages
	query := db.Where("room_id = ?", roomID)
	if lastRead != nil {
		query = query.Where("created_at > ?", lastRead)
	}

	err = query.Model(&model.ChatMessage{}).Count(&count).Error
	return count, err
}

// SearchMessages searches for messages in a room
func SearchMessages(roomID uint, searchTerm string, limit int, offset int) ([]model.ChatMessage, int64, error) {
	db := database.GetDB()
	var messages []model.ChatMessage
	var total int64

	query := db.Where("room_id = ? AND content LIKE ?", roomID, "%"+searchTerm+"%").
		Preload("Sender").
		Order("created_at DESC")

	if err := query.Model(&model.ChatMessage{}).Count(&total).Error; err != nil {
		return nil, 0, err
	}

	if err := query.Limit(limit).Offset(offset).Find(&messages).Error; err != nil {
		return nil, 0, err
	}

	// Reverse to get chronological order
	for i, j := 0, len(messages)-1; i < j; i, j = i+1, j-1 {
		messages[i], messages[j] = messages[j], messages[i]
	}

	return messages, total, nil
}

// -------- Enhanced Repository Functions --------

// GetMemberRole returns the role of a user in a chat room
func GetMemberRole(roomID uint, userID uint) (model.MemberRole, error) {
	db := database.GetDB()
	var member model.ChatRoomMember
	err := db.Where("room_id = ? AND user_id = ?", roomID, userID).First(&member).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return "", errors.New("not a member of this room")
		}
		return "", err
	}
	return member.Role, nil
}

// UpdateMemberRole updates a member's role in a chat room
func UpdateMemberRole(roomID uint, userID uint, role model.MemberRole) error {
	db := database.GetDB()
	return db.Model(&model.ChatRoomMember{}).
		Where("room_id = ? AND user_id = ?", roomID, userID).
		Update("role", role).Error
}

// AddMemberWithRole adds a user to a chat room with a specific role
func AddMemberWithRole(roomID uint, userID uint, role model.MemberRole) error {
	db := database.GetDB()
	member := model.ChatRoomMember{
		RoomID:   roomID,
		UserID:   userID,
		Role:     role,
		JoinedAt: time.Now(),
	}
	return db.Create(&member).Error
}

// GetChatRoomMembersWithDetails retrieves all members with their roles and info
func GetChatRoomMembersWithDetails(roomID uint) ([]model.RoomMemberWithUser, error) {
	db := database.GetDB()
	var members []model.ChatRoomMember
	err := db.Where("room_id = ?", roomID).Preload("User").Find(&members).Error
	if err != nil {
		return nil, err
	}

	result := make([]model.RoomMemberWithUser, len(members))
	for i, m := range members {
		result[i] = model.RoomMemberWithUser{
			ID:         m.ID,
			UserID:     m.UserID,
			User:       m.User,
			Role:       m.Role,
			Nickname:   m.Nickname,
			IsMuted:    m.IsMuted,
			JoinedAt:   m.JoinedAt,
			LastSeenAt: m.LastSeenAt,
		}
	}
	return result, nil
}

// GetChatRoomsByUnit retrieves all chat rooms for a specific unit
func GetChatRoomsByUnit(unitID uint) ([]model.ChatRoom, error) {
	db := database.GetDB()
	var rooms []model.ChatRoom
	err := db.Where("unit_id = ?", unitID).
		Preload("Creator").
		Find(&rooms).Error
	return rooms, err
}

// GetChatRoomsBySubUnit retrieves all chat rooms for a specific sub-unit
func GetChatRoomsBySubUnit(subUnitID uint) ([]model.ChatRoom, error) {
	db := database.GetDB()
	var rooms []model.ChatRoom
	err := db.Where("sub_unit_id = ?", subUnitID).
		Preload("Creator").
		Find(&rooms).Error
	return rooms, err
}

// GetChatRoomByUnitID finds a unit chat room by unit ID
func GetChatRoomByUnitID(unitID uint) (*model.ChatRoom, error) {
	db := database.GetDB()
	var room model.ChatRoom
	err := db.Where("unit_id = ? AND room_type = ?", unitID, model.RoomTypeUnit).
		Preload("Creator").
		First(&room).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, err
	}
	return &room, nil
}

// GetChatRoomBySubUnitID finds a sub-unit chat room by sub-unit ID
func GetChatRoomBySubUnitID(subUnitID uint) (*model.ChatRoom, error) {
	db := database.GetDB()
	var room model.ChatRoom
	err := db.Where("sub_unit_id = ? AND room_type = ?", subUnitID, model.RoomTypeSubUnit).
		Preload("Creator").
		First(&room).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, err
	}
	return &room, nil
}

// GetUserChatRoomsWithDetails retrieves rooms with additional details
func GetUserChatRoomsWithDetails(userID uint, limit int, offset int) ([]model.ChatRoomWithDetails, int64, error) {
	db := database.GetDB()
	var total int64

	// Get member records
	var members []model.ChatRoomMember
	subQuery := db.Model(&model.ChatRoomMember{}).Where("user_id = ?", userID)
	if err := subQuery.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	err := db.Where("user_id = ?", userID).
		Limit(limit).Offset(offset).
		Find(&members).Error
	if err != nil {
		return nil, 0, err
	}

	if len(members) == 0 {
		return []model.ChatRoomWithDetails{}, 0, nil
	}

	// Get room IDs
	roomIDs := make([]uint, len(members))
	memberMap := make(map[uint]model.ChatRoomMember)
	for i, m := range members {
		roomIDs[i] = m.RoomID
		memberMap[m.RoomID] = m
	}

	// Get rooms
	var rooms []model.ChatRoom
	err = db.Where("id IN ?", roomIDs).
		Preload("Creator").
		Order("last_message_at DESC NULLS LAST").
		Find(&rooms).Error
	if err != nil {
		return nil, 0, err
	}

	// Build result with details
	result := make([]model.ChatRoomWithDetails, len(rooms))
	for i, room := range rooms {
		// Get member count
		var memberCount int64
		db.Model(&model.ChatRoomMember{}).Where("room_id = ?", room.ID).Count(&memberCount)

		// Get unread count
		unreadCount, _ := GetUnreadMessageCount(room.ID, userID)

		// Get last message
		var lastMessage model.ChatMessage
		db.Where("room_id = ?", room.ID).
			Preload("Sender").
			Order("created_at DESC").
			First(&lastMessage)

		member := memberMap[room.ID]
		result[i] = model.ChatRoomWithDetails{
			ChatRoom:    room,
			MemberCount: int(memberCount),
			UnreadCount: unreadCount,
			IsMuted:     member.IsMuted,
			MyRole:      member.Role,
		}
		if lastMessage.ID != 0 {
			result[i].LastMessage = &lastMessage
		}
	}

	return result, total, nil
}

// -------- Message Reactions --------

// AddReaction adds a reaction to a message
func AddReaction(messageID uint, userID uint, emoji string) error {
	db := database.GetDB()
	reaction := model.MessageReaction{
		MessageID: messageID,
		UserID:    userID,
		Emoji:     emoji,
		CreatedAt: time.Now(),
	}
	return db.Create(&reaction).Error
}

// RemoveReaction removes a user's reaction from a message
func RemoveReaction(messageID uint, userID uint, emoji string) error {
	db := database.GetDB()
	return db.Where("message_id = ? AND user_id = ? AND emoji = ?", messageID, userID, emoji).
		Delete(&model.MessageReaction{}).Error
}

// GetMessageReactions retrieves all reactions for a message
func GetMessageReactions(messageID uint) ([]model.MessageReaction, error) {
	db := database.GetDB()
	var reactions []model.MessageReaction
	err := db.Where("message_id = ?", messageID).
		Preload("User").
		Find(&reactions).Error
	return reactions, err
}

// GetReactionCounts returns aggregated reaction counts for a message
func GetReactionCounts(messageID uint) (map[string]int, error) {
	db := database.GetDB()
	type ReactionCount struct {
		Emoji string
		Count int
	}
	var counts []ReactionCount
	err := db.Model(&model.MessageReaction{}).
		Select("emoji, count(*) as count").
		Where("message_id = ?", messageID).
		Group("emoji").
		Scan(&counts).Error
	if err != nil {
		return nil, err
	}

	result := make(map[string]int)
	for _, c := range counts {
		result[c.Emoji] = c.Count
	}
	return result, nil
}

// -------- Message Pinning --------

// PinMessage pins a message in a room
func PinMessage(messageID uint) error {
	db := database.GetDB()
	return db.Model(&model.ChatMessage{}).Where("id = ?", messageID).
		Update("is_pinned", true).Error
}

// UnpinMessage unpins a message
func UnpinMessage(messageID uint) error {
	db := database.GetDB()
	return db.Model(&model.ChatMessage{}).Where("id = ?", messageID).
		Update("is_pinned", false).Error
}

// GetPinnedMessages retrieves all pinned messages in a room
func GetPinnedMessages(roomID uint) ([]model.ChatMessage, error) {
	db := database.GetDB()
	var messages []model.ChatMessage
	err := db.Where("room_id = ? AND is_pinned = ?", roomID, true).
		Preload("Sender").
		Order("created_at DESC").
		Find(&messages).Error
	return messages, err
}

// -------- Member Settings --------

// UpdateMemberMuteStatus updates a member's mute status
func UpdateMemberMuteStatus(roomID uint, userID uint, isMuted bool) error {
	db := database.GetDB()
	return db.Model(&model.ChatRoomMember{}).
		Where("room_id = ? AND user_id = ?", roomID, userID).
		Update("is_muted", isMuted).Error
}

// UpdateMemberNickname updates a member's nickname in a room
func UpdateMemberNickname(roomID uint, userID uint, nickname string) error {
	db := database.GetDB()
	return db.Model(&model.ChatRoomMember{}).
		Where("room_id = ? AND user_id = ?", roomID, userID).
		Update("nickname", nickname).Error
}

// UpdateLastSeen updates when a member was last seen in the room
func UpdateLastSeen(roomID uint, userID uint) error {
	db := database.GetDB()
	now := time.Now()
	return db.Model(&model.ChatRoomMember{}).
		Where("room_id = ? AND user_id = ?", roomID, userID).
		Update("last_seen_at", now).Error
}

// -------- Room Settings --------

// GetRoomSettings retrieves settings for a room
func GetRoomSettings(roomID uint) (*model.ChatRoomSettings, error) {
	db := database.GetDB()
	var settings model.ChatRoomSettings
	err := db.Where("room_id = ?", roomID).First(&settings).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			// Return default settings
			return &model.ChatRoomSettings{
				RoomID:           roomID,
				AllowReactions:   true,
				AllowReplies:     true,
				AllowFileSharing: true,
				MaxFileSize:      10485760, // 10MB
				SlowModeSeconds:  0,
			}, nil
		}
		return nil, err
	}
	return &settings, nil
}

// UpdateRoomSettings updates room settings
func UpdateRoomSettings(settings *model.ChatRoomSettings) error {
	db := database.GetDB()
	return db.Save(settings).Error
}

// -------- Bulk Operations --------

// AddMembersToChatRoom adds multiple users to a chat room
func AddMembersToChatRoom(roomID uint, userIDs []uint, role model.MemberRole) error {
	db := database.GetDB()
	now := time.Now()
	members := make([]model.ChatRoomMember, len(userIDs))
	for i, userID := range userIDs {
		members[i] = model.ChatRoomMember{
			RoomID:   roomID,
			UserID:   userID,
			Role:     role,
			JoinedAt: now,
		}
	}
	return db.CreateInBatches(members, 100).Error
}

// GetRoomsByType retrieves rooms by type
func GetRoomsByType(roomType model.ChatRoomType, limit int, offset int) ([]model.ChatRoom, int64, error) {
	db := database.GetDB()
	var rooms []model.ChatRoom
	var total int64

	query := db.Where("room_type = ?", roomType).Preload("Creator")

	if err := query.Model(&model.ChatRoom{}).Count(&total).Error; err != nil {
		return nil, 0, err
	}

	err := query.Limit(limit).Offset(offset).Find(&rooms).Error
	return rooms, total, err
}

// GetUserRoomsOfType retrieves a user's rooms of a specific type
func GetUserRoomsOfType(userID uint, roomType model.ChatRoomType) ([]model.ChatRoom, error) {
	db := database.GetDB()
	var rooms []model.ChatRoom
	err := db.Joins("INNER JOIN chat_room_members ON chat_rooms.id = chat_room_members.room_id").
		Where("chat_room_members.user_id = ? AND chat_rooms.room_type = ?", userID, roomType).
		Preload("Creator").
		Find(&rooms).Error
	return rooms, err
}

// UpdateRoomLastMessageTime updates the last message timestamp for a room
func UpdateRoomLastMessageTime(roomID uint) error {
	db := database.GetDB()
	now := time.Now()
	return db.Model(&model.ChatRoom{}).Where("id = ?", roomID).
		Update("last_message_at", now).Error
}

// GetMessageByIDWithReactions retrieves a message with its reactions
func GetMessageByIDWithReactions(messageID uint) (*model.ChatMessage, error) {
	db := database.GetDB()
	var message model.ChatMessage
	err := db.Preload("Sender").
		Preload("Reactions").
		Preload("Reactions.User").
		Preload("ReplyTo").
		Preload("ReplyTo.Sender").
		First(&message, messageID).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, errors.New("message not found")
		}
		return nil, err
	}

	// Compute reaction counts
	counts, _ := GetReactionCounts(messageID)
	if len(counts) > 0 {
		countsJSON, _ := json.Marshal(counts)
		message.ReactionCounts = string(countsJSON)
	}

	return &message, nil
}

// GetChatMessagesWithReactions retrieves messages with reactions
func GetChatMessagesWithReactions(roomID uint, limit int, offset int) ([]model.ChatMessage, int64, error) {
	db := database.GetDB()
	var messages []model.ChatMessage
	var total int64

	query := db.Where("room_id = ?", roomID).
		Preload("Sender").
		Preload("Reactions").
		Preload("Reactions.User").
		Preload("ReplyTo").
		Preload("ReplyTo.Sender").
		Order("created_at DESC")

	if err := query.Model(&model.ChatMessage{}).Count(&total).Error; err != nil {
		return nil, 0, err
	}

	if err := query.Limit(limit).Offset(offset).Find(&messages).Error; err != nil {
		return nil, 0, err
	}

	// Reverse to get chronological order and add reaction counts
	for i, j := 0, len(messages)-1; i < j; i, j = i+1, j-1 {
		messages[i], messages[j] = messages[j], messages[i]
	}

	// Add reaction counts
	for i := range messages {
		counts, _ := GetReactionCounts(messages[i].ID)
		if len(counts) > 0 {
			countsJSON, _ := json.Marshal(counts)
			messages[i].ReactionCounts = string(countsJSON)
		}
	}

	return messages, total, nil
}
