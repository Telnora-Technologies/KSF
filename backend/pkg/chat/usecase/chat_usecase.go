package usecase

import (
	"encoding/json"
	"errors"
	"log"

	"github.com/ksf-service/pkg/chat/model"
	"github.com/ksf-service/pkg/chat/repository"
	userModel "github.com/ksf-service/pkg/users/model"
)

// -------- Role Checking Helpers --------

// hasRolePermission checks if a user's role has permission for an action
func hasRolePermission(role model.MemberRole, action string) bool {
	permissions := map[string][]model.MemberRole{
		"manage_members":   {model.MemberRoleOwner, model.MemberRoleAdmin},
		"update_room":      {model.MemberRoleOwner, model.MemberRoleAdmin},
		"delete_room":      {model.MemberRoleOwner},
		"pin_messages":     {model.MemberRoleOwner, model.MemberRoleAdmin, model.MemberRoleModerator},
		"delete_any_msg":   {model.MemberRoleOwner, model.MemberRoleAdmin, model.MemberRoleModerator},
		"update_settings":  {model.MemberRoleOwner, model.MemberRoleAdmin},
		"post_in_announce": {model.MemberRoleOwner, model.MemberRoleAdmin, model.MemberRoleModerator},
		"manage_roles":     {model.MemberRoleOwner, model.MemberRoleAdmin},
	}

	allowedRoles, exists := permissions[action]
	if !exists {
		return false
	}

	for _, r := range allowedRoles {
		if r == role {
			return true
		}
	}
	return false
}

// canUserAccessRoom checks if a user can access a room based on their roles
func canUserAccessRoom(room *model.ChatRoom, user *userModel.Users) bool {
	// Public rooms are accessible to all
	if !room.IsPrivate {
		return true
	}

	// Check if user is already a member
	isMember, _ := repository.IsMemberOfChatRoom(room.ID, user.ID)
	if isMember {
		return true
	}

	// Check if room has allowed roles restriction
	if room.AllowedRoles != "" {
		var allowedRoles []string
		if err := json.Unmarshal([]byte(room.AllowedRoles), &allowedRoles); err == nil {
			// Get user's roles
			user.GetRoles()
			for _, userRole := range user.Roles {
				for _, allowed := range allowedRoles {
					if userRole.Role != nil && string(userRole.Role.Name) == allowed {
						return true
					}
				}
			}
		}
	}

	return false
}

// isUserUnitHead checks if user is a unit head
func isUserUnitHead(user *userModel.Users) bool {
	user.GetRoles()
	for _, r := range user.Roles {
		if r.Role != nil && r.Role.Name == userModel.ROLE_UNIT_HEAD {
			return true
		}
	}
	return false
}

// isUserAdmin checks if user is an admin
func isUserAdmin(user *userModel.Users) bool {
	user.GetRoles()
	for _, r := range user.Roles {
		if r.Role != nil && (r.Role.Name == userModel.ROLE_ADMIN || r.Role.Name == userModel.ROLE_GIDEON) {
			return true
		}
	}
	return false
}

// CreateChatRoom creates a new chat room and adds the creator as a member
func CreateChatRoom(room *model.ChatRoom, user *userModel.Users) (*model.ChatRoom, error) {
	// Set default room type if not specified
	if room.RoomType == "" {
		room.RoomType = model.RoomTypeCustom
	}

	room.CreatedBy = user.ID

	if err := room.Validate(); err != nil {
		return nil, err
	}

	if err := repository.CreateChatRoom(room); err != nil {
		log.Println("Error creating chat room:", err)
		return nil, errors.New("failed to create chat room")
	}

	// Add creator as owner
	if err := repository.AddMemberWithRole(room.ID, user.ID, model.MemberRoleOwner); err != nil {
		log.Println("Error adding creator to room:", err)
		return nil, errors.New("failed to add creator to room")
	}

	// Create default room settings
	settings := &model.ChatRoomSettings{
		RoomID:           room.ID,
		AllowReactions:   true,
		AllowReplies:     true,
		AllowFileSharing: true,
		MaxFileSize:      10485760, // 10MB
	}
	repository.UpdateRoomSettings(settings)

	return room, nil
}

// CreateChatRoomWithMembers creates a chat room with initial members
func CreateChatRoomWithMembers(req *model.CreateRoomRequest, user *userModel.Users) (*model.ChatRoom, error) {
	// Convert allowed roles to JSON
	var allowedRolesJSON string
	if len(req.AllowedRoles) > 0 {
		data, _ := json.Marshal(req.AllowedRoles)
		allowedRolesJSON = string(data)
	}

	room := &model.ChatRoom{
		Name:           req.Name,
		Description:    req.Description,
		RoomType:       req.RoomType,
		IsPrivate:      req.IsPrivate,
		IsAnnounceOnly: req.IsAnnounceOnly,
		UnitID:         req.UnitID,
		SubUnitID:      req.SubUnitID,
		IconURL:        req.IconURL,
		AllowedRoles:   allowedRolesJSON,
		CreatedBy:      user.ID,
	}

	if room.RoomType == "" {
		room.RoomType = model.RoomTypeCustom
	}

	if err := room.Validate(); err != nil {
		return nil, err
	}

	if err := repository.CreateChatRoom(room); err != nil {
		log.Println("Error creating chat room:", err)
		return nil, errors.New("failed to create chat room")
	}

	// Add creator as owner
	if err := repository.AddMemberWithRole(room.ID, user.ID, model.MemberRoleOwner); err != nil {
		log.Println("Error adding creator to room:", err)
		return nil, errors.New("failed to add creator to room")
	}

	// Add initial members
	if len(req.MemberIDs) > 0 {
		// Filter out creator
		memberIDs := []uint{}
		for _, id := range req.MemberIDs {
			if id != user.ID {
				memberIDs = append(memberIDs, id)
			}
		}
		if len(memberIDs) > 0 {
			repository.AddMembersToChatRoom(room.ID, memberIDs, model.MemberRoleMember)
		}
	}

	return room, nil
}

// GetChatRoom retrieves a chat room by ID
func GetChatRoom(id uint, userID uint) (*model.ChatRoom, error) {
	room, err := repository.GetChatRoomByID(id)
	if err != nil {
		return nil, err
	}

	// Check if user is a member of the room (unless it's a public room)
	if room.IsPrivate {
		isMember, err := repository.IsMemberOfChatRoom(id, userID)
		if err != nil || !isMember {
			return nil, errors.New("you are not a member of this chat room")
		}
	}

	// Get member count
	members, _ := repository.GetChatRoomMembersWithDetails(id)
	room.MemberCount = len(members)

	return room, nil
}

// GetChatRoomWithDetails retrieves a chat room with additional details
func GetChatRoomWithDetails(id uint, userID uint) (*model.ChatRoomWithDetails, error) {
	room, err := repository.GetChatRoomByID(id)
	if err != nil {
		return nil, err
	}

	// Check membership
	if room.IsPrivate {
		isMember, err := repository.IsMemberOfChatRoom(id, userID)
		if err != nil || !isMember {
			return nil, errors.New("you are not a member of this chat room")
		}
	}

	// Get member count
	members, _ := repository.GetChatRoomMembersWithDetails(id)

	// Get user's role
	myRole, _ := repository.GetMemberRole(id, userID)

	// Get unread count
	unreadCount, _ := repository.GetUnreadMessageCount(id, userID)

	result := &model.ChatRoomWithDetails{
		ChatRoom:    *room,
		MemberCount: len(members),
		UnreadCount: unreadCount,
		MyRole:      myRole,
	}

	return result, nil
}

// GetUserChatRooms retrieves all chat rooms for a user
func GetUserChatRooms(userID uint, limit int, offset int) ([]model.ChatRoom, int64, error) {
	if limit <= 0 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}
	return repository.GetUserChatRooms(userID, limit, offset)
}

// GetUserChatRoomsWithDetails retrieves all chat rooms for a user with details
func GetUserChatRoomsWithDetails(userID uint, limit int, offset int) ([]model.ChatRoomWithDetails, int64, error) {
	if limit <= 0 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}
	return repository.GetUserChatRoomsWithDetails(userID, limit, offset)
}

// UpdateChatRoom updates a chat room (only by owner/admin)
func UpdateChatRoom(room *model.ChatRoom, userID uint) (*model.ChatRoom, error) {
	existing, err := repository.GetChatRoomByID(room.ID)
	if err != nil {
		return nil, err
	}

	// Check if user has permission
	role, err := repository.GetMemberRole(room.ID, userID)
	if err != nil {
		return nil, errors.New("you are not a member of this chat room")
	}

	if !hasRolePermission(role, "update_room") {
		return nil, errors.New("you don't have permission to update this room")
	}

	// Preserve fields that shouldn't change
	room.CreatedBy = existing.CreatedBy
	room.RoomType = existing.RoomType
	room.UnitID = existing.UnitID
	room.SubUnitID = existing.SubUnitID

	if err := repository.UpdateChatRoom(room); err != nil {
		return nil, errors.New("failed to update chat room")
	}

	return room, nil
}

// DeleteChatRoom deletes a chat room (only by owner)
func DeleteChatRoom(id uint, userID uint) error {
	room, err := repository.GetChatRoomByID(id)
	if err != nil {
		return err
	}

	// Check if user has permission
	role, err := repository.GetMemberRole(id, userID)
	if err != nil {
		return errors.New("you are not a member of this chat room")
	}

	if !hasRolePermission(role, "delete_room") {
		return errors.New("only the room owner can delete the room")
	}

	// Don't allow deleting unit/sub-unit rooms
	if room.RoomType == model.RoomTypeUnit || room.RoomType == model.RoomTypeSubUnit {
		return errors.New("cannot delete unit or sub-unit chat rooms")
	}

	return repository.DeleteChatRoom(id)
}

// SendMessage sends a message to a chat room
func SendMessage(message *model.ChatMessage, user *userModel.Users) (*model.ChatMessage, error) {
	// Check if user is a member of the room
	isMember, err := repository.IsMemberOfChatRoom(message.RoomID, user.ID)
	if err != nil || !isMember {
		return nil, errors.New("you are not a member of this chat room")
	}

	// Check if room is announce-only
	room, err := repository.GetChatRoomByID(message.RoomID)
	if err != nil {
		return nil, err
	}

	if room.IsAnnounceOnly {
		role, _ := repository.GetMemberRole(message.RoomID, user.ID)
		if !hasRolePermission(role, "post_in_announce") {
			return nil, errors.New("only admins can post in announcement channels")
		}
	}

	message.SenderID = user.ID
	if message.MessageType == "" {
		message.MessageType = model.MessageTypeText
	}

	if err := message.Validate(); err != nil {
		return nil, err
	}

	if err := repository.CreateChatMessage(message); err != nil {
		log.Println("Error creating message:", err)
		return nil, errors.New("failed to send message")
	}

	// Update room's last message time
	repository.UpdateRoomLastMessageTime(message.RoomID)

	// Reload message with sender info
	return repository.GetMessageByIDWithReactions(message.ID)
}

// SendMessageWithOptions sends a message with advanced options
func SendMessageWithOptions(req *model.SendMessageRequest, roomID uint, user *userModel.Users) (*model.ChatMessage, error) {
	// Check if user is a member of the room
	isMember, err := repository.IsMemberOfChatRoom(roomID, user.ID)
	if err != nil || !isMember {
		return nil, errors.New("you are not a member of this chat room")
	}

	// Check if room is announce-only
	room, err := repository.GetChatRoomByID(roomID)
	if err != nil {
		return nil, err
	}

	if room.IsAnnounceOnly {
		role, _ := repository.GetMemberRole(roomID, user.ID)
		if !hasRolePermission(role, "post_in_announce") {
			return nil, errors.New("only admins can post in announcement channels")
		}
	}

	mediaURLsJSON := ""
	if len(req.MediaURLs) > 0 {
		data, _ := json.Marshal(req.MediaURLs)
		mediaURLsJSON = string(data)
	}

	message := &model.ChatMessage{
		RoomID:      roomID,
		SenderID:    user.ID,
		Content:     req.Content,
		MessageType: req.MessageType,
		MediaURLs:   mediaURLsJSON,
		FileName:    req.FileName,
		FileSize:    req.FileSize,
		ReplyToID:   req.ReplyToID,
	}

	if message.MessageType == "" {
		message.MessageType = model.MessageTypeText
	}

	if err := message.Validate(); err != nil {
		return nil, err
	}

	if err := repository.CreateChatMessage(message); err != nil {
		log.Println("Error creating message:", err)
		return nil, errors.New("failed to send message")
	}

	// Update room's last message time
	repository.UpdateRoomLastMessageTime(roomID)

	return repository.GetMessageByIDWithReactions(message.ID)
}

// GetChatMessages retrieves messages from a room
func GetChatMessages(roomID uint, userID uint, limit int, offset int) ([]model.ChatMessage, int64, error) {
	// Check if user is a member of the room
	isMember, err := repository.IsMemberOfChatRoom(roomID, userID)
	if err != nil || !isMember {
		return nil, 0, errors.New("you are not a member of this chat room")
	}

	if limit <= 0 {
		limit = 50
	}
	if offset < 0 {
		offset = 0
	}

	// Update last seen
	repository.UpdateLastSeen(roomID, userID)

	return repository.GetChatMessagesWithReactions(roomID, limit, offset)
}

// EditMessage edits a message (only by sender)
func EditMessage(messageID uint, content string, userID uint) (*model.ChatMessage, error) {
	message, err := repository.GetMessageByID(messageID)
	if err != nil {
		return nil, err
	}

	if message.SenderID != userID {
		return nil, errors.New("you can only edit your own messages")
	}

	message.Content = content
	if err := repository.UpdateChatMessage(message); err != nil {
		return nil, errors.New("failed to update message")
	}

	return repository.GetMessageByIDWithReactions(messageID)
}

// DeleteMessage deletes a message (by sender or moderators)
func DeleteMessage(messageID uint, userID uint) error {
	message, err := repository.GetMessageByID(messageID)
	if err != nil {
		return err
	}

	// Check if user is the sender
	if message.SenderID == userID {
		return repository.DeleteChatMessage(messageID)
	}

	// Check if user has permission to delete any message
	role, err := repository.GetMemberRole(message.RoomID, userID)
	if err != nil {
		return errors.New("you are not a member of this chat room")
	}

	if !hasRolePermission(role, "delete_any_msg") {
		return errors.New("you can only delete your own messages")
	}

	return repository.DeleteChatMessage(messageID)
}

// AddMemberToRoom adds a user to a chat room
func AddMemberToRoom(roomID uint, userID uint, requesterID uint) error {
	// Check if requester has permission
	role, err := repository.GetMemberRole(roomID, requesterID)
	if err != nil {
		return errors.New("you are not a member of this chat room")
	}

	if !hasRolePermission(role, "manage_members") {
		return errors.New("you don't have permission to add members")
	}

	// Check if user is already a member
	isMember, err := repository.IsMemberOfChatRoom(roomID, userID)
	if err != nil {
		return err
	}
	if isMember {
		return errors.New("user is already a member of this room")
	}

	return repository.AddMemberWithRole(roomID, userID, model.MemberRoleMember)
}

// AddMembersToRoom adds multiple users to a chat room
func AddMembersToRoom(roomID uint, req *model.AddMembersRequest, requesterID uint) error {
	// Check if requester has permission
	role, err := repository.GetMemberRole(roomID, requesterID)
	if err != nil {
		return errors.New("you are not a member of this chat room")
	}

	if !hasRolePermission(role, "manage_members") {
		return errors.New("you don't have permission to add members")
	}

	memberRole := req.Role
	if memberRole == "" {
		memberRole = model.MemberRoleMember
	}

	// Filter out existing members
	newUserIDs := []uint{}
	for _, uid := range req.UserIDs {
		isMember, _ := repository.IsMemberOfChatRoom(roomID, uid)
		if !isMember {
			newUserIDs = append(newUserIDs, uid)
		}
	}

	if len(newUserIDs) == 0 {
		return errors.New("all users are already members")
	}

	return repository.AddMembersToChatRoom(roomID, newUserIDs, memberRole)
}

// RemoveMemberFromRoom removes a user from a chat room
func RemoveMemberFromRoom(roomID uint, userID uint, requesterID uint) error {
	// Allow users to remove themselves
	if userID == requesterID {
		// Check they're not the owner
		role, _ := repository.GetMemberRole(roomID, userID)
		if role == model.MemberRoleOwner {
			return errors.New("owner cannot leave the room, transfer ownership first")
		}
		return repository.RemoveMemberFromChatRoom(roomID, userID)
	}

	// Check if requester has permission
	role, err := repository.GetMemberRole(roomID, requesterID)
	if err != nil {
		return errors.New("you are not a member of this chat room")
	}

	if !hasRolePermission(role, "manage_members") {
		return errors.New("you don't have permission to remove members")
	}

	// Check target's role - can't remove owners
	targetRole, _ := repository.GetMemberRole(roomID, userID)
	if targetRole == model.MemberRoleOwner {
		return errors.New("cannot remove the room owner")
	}

	// Admins can only remove members/moderators, not other admins
	if role == model.MemberRoleAdmin && targetRole == model.MemberRoleAdmin {
		return errors.New("admins cannot remove other admins")
	}

	return repository.RemoveMemberFromChatRoom(roomID, userID)
}

// UpdateMemberRole updates a member's role in a chat room
func UpdateMemberRole(roomID uint, req *model.UpdateMemberRoleRequest, requesterID uint) error {
	// Check if requester has permission
	role, err := repository.GetMemberRole(roomID, requesterID)
	if err != nil {
		return errors.New("you are not a member of this chat room")
	}

	if !hasRolePermission(role, "manage_roles") {
		return errors.New("you don't have permission to manage roles")
	}

	// Owner can set any role
	// Admin can only set moderator/member roles
	if role == model.MemberRoleAdmin {
		if req.Role == model.MemberRoleOwner || req.Role == model.MemberRoleAdmin {
			return errors.New("only owners can assign owner or admin roles")
		}
	}

	// Can't change owner's role
	targetRole, _ := repository.GetMemberRole(roomID, req.UserID)
	if targetRole == model.MemberRoleOwner {
		return errors.New("cannot change owner's role directly, use transfer ownership")
	}

	return repository.UpdateMemberRole(roomID, req.UserID, req.Role)
}

// TransferOwnership transfers room ownership to another member
func TransferOwnership(roomID uint, newOwnerID uint, currentOwnerID uint) error {
	// Check if requester is the owner
	role, err := repository.GetMemberRole(roomID, currentOwnerID)
	if err != nil {
		return errors.New("you are not a member of this chat room")
	}

	if role != model.MemberRoleOwner {
		return errors.New("only the owner can transfer ownership")
	}

	// Check if target is a member
	isMember, _ := repository.IsMemberOfChatRoom(roomID, newOwnerID)
	if !isMember {
		return errors.New("new owner must be a member of the room")
	}

	// Update roles
	if err := repository.UpdateMemberRole(roomID, newOwnerID, model.MemberRoleOwner); err != nil {
		return err
	}
	return repository.UpdateMemberRole(roomID, currentOwnerID, model.MemberRoleAdmin)
}

// GetRoomMembers retrieves all members of a chat room
func GetRoomMembers(roomID uint, userID uint) ([]userModel.Users, error) {
	// Check if user is a member of the room
	isMember, err := repository.IsMemberOfChatRoom(roomID, userID)
	if err != nil || !isMember {
		return nil, errors.New("you are not a member of this chat room")
	}

	return repository.GetChatRoomMembers(roomID)
}

// GetRoomMembersWithDetails retrieves all members with their roles and details
func GetRoomMembersWithDetails(roomID uint, userID uint) ([]model.RoomMemberWithUser, error) {
	// Check if user is a member of the room
	isMember, err := repository.IsMemberOfChatRoom(roomID, userID)
	if err != nil || !isMember {
		return nil, errors.New("you are not a member of this chat room")
	}

	return repository.GetChatRoomMembersWithDetails(roomID)
}

// MarkAsRead marks messages as read for a user in a room
func MarkAsRead(roomID uint, userID uint) error {
	// Check if user is a member of the room
	isMember, err := repository.IsMemberOfChatRoom(roomID, userID)
	if err != nil || !isMember {
		return errors.New("you are not a member of this chat room")
	}

	return repository.UpdateLastRead(roomID, userID)
}

// GetUnreadCount gets unread message count for a user in a room
func GetUnreadCount(roomID uint, userID uint) (int64, error) {
	// Check if user is a member of the room
	isMember, err := repository.IsMemberOfChatRoom(roomID, userID)
	if err != nil || !isMember {
		return 0, errors.New("you are not a member of this chat room")
	}

	return repository.GetUnreadMessageCount(roomID, userID)
}

// SearchMessages searches for messages in a room
func SearchMessages(roomID uint, userID uint, searchTerm string, limit int, offset int) ([]model.ChatMessage, int64, error) {
	// Check if user is a member of the room
	isMember, err := repository.IsMemberOfChatRoom(roomID, userID)
	if err != nil || !isMember {
		return nil, 0, errors.New("you are not a member of this chat room")
	}

	if limit <= 0 {
		limit = 50
	}
	if offset < 0 {
		offset = 0
	}

	return repository.SearchMessages(roomID, searchTerm, limit, offset)
}

// -------- Message Reactions --------

// AddReactionToMessage adds a reaction to a message
func AddReactionToMessage(messageID uint, emoji string, userID uint) error {
	message, err := repository.GetMessageByID(messageID)
	if err != nil {
		return err
	}

	// Check if user is a member
	isMember, err := repository.IsMemberOfChatRoom(message.RoomID, userID)
	if err != nil || !isMember {
		return errors.New("you are not a member of this chat room")
	}

	// Check room settings for reactions
	settings, _ := repository.GetRoomSettings(message.RoomID)
	if settings != nil && !settings.AllowReactions {
		return errors.New("reactions are disabled in this room")
	}

	return repository.AddReaction(messageID, userID, emoji)
}

// RemoveReactionFromMessage removes a reaction from a message
func RemoveReactionFromMessage(messageID uint, emoji string, userID uint) error {
	return repository.RemoveReaction(messageID, userID, emoji)
}

// GetMessageReactions retrieves all reactions for a message
func GetMessageReactions(messageID uint, userID uint) ([]model.MessageReaction, error) {
	message, err := repository.GetMessageByID(messageID)
	if err != nil {
		return nil, err
	}

	// Check if user is a member
	isMember, err := repository.IsMemberOfChatRoom(message.RoomID, userID)
	if err != nil || !isMember {
		return nil, errors.New("you are not a member of this chat room")
	}

	return repository.GetMessageReactions(messageID)
}

// -------- Message Pinning --------

// PinMessage pins a message in a room
func PinMessage(messageID uint, userID uint) error {
	message, err := repository.GetMessageByID(messageID)
	if err != nil {
		return err
	}

	// Check permission
	role, err := repository.GetMemberRole(message.RoomID, userID)
	if err != nil {
		return errors.New("you are not a member of this chat room")
	}

	if !hasRolePermission(role, "pin_messages") {
		return errors.New("you don't have permission to pin messages")
	}

	return repository.PinMessage(messageID)
}

// UnpinMessage unpins a message
func UnpinMessage(messageID uint, userID uint) error {
	message, err := repository.GetMessageByID(messageID)
	if err != nil {
		return err
	}

	// Check permission
	role, err := repository.GetMemberRole(message.RoomID, userID)
	if err != nil {
		return errors.New("you are not a member of this chat room")
	}

	if !hasRolePermission(role, "pin_messages") {
		return errors.New("you don't have permission to unpin messages")
	}

	return repository.UnpinMessage(messageID)
}

// GetPinnedMessages retrieves all pinned messages in a room
func GetPinnedMessages(roomID uint, userID uint) ([]model.ChatMessage, error) {
	// Check if user is a member
	isMember, err := repository.IsMemberOfChatRoom(roomID, userID)
	if err != nil || !isMember {
		return nil, errors.New("you are not a member of this chat room")
	}

	return repository.GetPinnedMessages(roomID)
}

// -------- Member Settings --------

// ToggleMuteNotifications toggles mute status for a member
func ToggleMuteNotifications(roomID uint, userID uint) (bool, error) {
	// Get current status
	members, err := repository.GetChatRoomMembersWithDetails(roomID)
	if err != nil {
		return false, err
	}

	var currentMuted bool
	var found bool
	for _, m := range members {
		if m.UserID == userID {
			currentMuted = m.IsMuted
			found = true
			break
		}
	}

	if !found {
		return false, errors.New("you are not a member of this chat room")
	}

	newStatus := !currentMuted
	err = repository.UpdateMemberMuteStatus(roomID, userID, newStatus)
	return newStatus, err
}

// SetMemberNickname sets a nickname for a member in a room
func SetMemberNickname(roomID uint, userID uint, nickname string) error {
	isMember, err := repository.IsMemberOfChatRoom(roomID, userID)
	if err != nil || !isMember {
		return errors.New("you are not a member of this chat room")
	}

	return repository.UpdateMemberNickname(roomID, userID, nickname)
}

// -------- Room Settings --------

// GetRoomSettings retrieves settings for a room
func GetRoomSettings(roomID uint, userID uint) (*model.ChatRoomSettings, error) {
	// Check if user is a member
	isMember, err := repository.IsMemberOfChatRoom(roomID, userID)
	if err != nil || !isMember {
		return nil, errors.New("you are not a member of this chat room")
	}

	return repository.GetRoomSettings(roomID)
}

// UpdateRoomSettings updates room settings
func UpdateRoomSettings(settings *model.ChatRoomSettings, userID uint) error {
	// Check permission
	role, err := repository.GetMemberRole(settings.RoomID, userID)
	if err != nil {
		return errors.New("you are not a member of this chat room")
	}

	if !hasRolePermission(role, "update_settings") {
		return errors.New("you don't have permission to update settings")
	}

	return repository.UpdateRoomSettings(settings)
}

// -------- Unit-based Chat Rooms --------

// GetOrCreateUnitChatRoom gets or creates a chat room for a unit
func GetOrCreateUnitChatRoom(unitID uint, unitName string, unitHeadID uint) (*model.ChatRoom, error) {
	// Check if room already exists
	existingRoom, err := repository.GetChatRoomByUnitID(unitID)
	if err != nil {
		return nil, err
	}
	if existingRoom != nil {
		return existingRoom, nil
	}

	// Create new room
	room := &model.ChatRoom{
		Name:        unitName + " Chat",
		Description: "Official chat room for " + unitName,
		RoomType:    model.RoomTypeUnit,
		IsPrivate:   true,
		UnitID:      &unitID,
		CreatedBy:   unitHeadID,
	}

	if err := repository.CreateChatRoom(room); err != nil {
		return nil, err
	}

	// Add unit head as owner
	repository.AddMemberWithRole(room.ID, unitHeadID, model.MemberRoleOwner)

	return room, nil
}

// GetOrCreateSubUnitChatRoom gets or creates a chat room for a sub-unit
func GetOrCreateSubUnitChatRoom(subUnitID uint, subUnitName string, creatorID uint) (*model.ChatRoom, error) {
	// Check if room already exists
	existingRoom, err := repository.GetChatRoomBySubUnitID(subUnitID)
	if err != nil {
		return nil, err
	}
	if existingRoom != nil {
		return existingRoom, nil
	}

	// Create new room
	room := &model.ChatRoom{
		Name:        subUnitName + " Chat",
		Description: "Official chat room for " + subUnitName,
		RoomType:    model.RoomTypeSubUnit,
		IsPrivate:   true,
		SubUnitID:   &subUnitID,
		CreatedBy:   creatorID,
	}

	if err := repository.CreateChatRoom(room); err != nil {
		return nil, err
	}

	// Add creator as owner
	repository.AddMemberWithRole(room.ID, creatorID, model.MemberRoleOwner)

	return room, nil
}

// AddUnitMemberToChat adds a unit member to their unit's chat room
func AddUnitMemberToChat(unitID uint, userID uint) error {
	room, err := repository.GetChatRoomByUnitID(unitID)
	if err != nil {
		return err
	}
	if room == nil {
		return errors.New("unit chat room does not exist")
	}

	// Check if already a member
	isMember, _ := repository.IsMemberOfChatRoom(room.ID, userID)
	if isMember {
		return nil // Already a member
	}

	return repository.AddMemberWithRole(room.ID, userID, model.MemberRoleMember)
}

// GetUserUnitRooms retrieves all unit/sub-unit rooms for a user
func GetUserUnitRooms(userID uint) ([]model.ChatRoom, error) {
	unitRooms, err := repository.GetUserRoomsOfType(userID, model.RoomTypeUnit)
	if err != nil {
		return nil, err
	}

	subUnitRooms, err := repository.GetUserRoomsOfType(userID, model.RoomTypeSubUnit)
	if err != nil {
		return nil, err
	}

	return append(unitRooms, subUnitRooms...), nil
}

// -------- Role-based Access --------

// CreateRoleBasedRoom creates a room accessible only to specific roles
func CreateRoleBasedRoom(name string, description string, allowedRoles []string, creatorID uint) (*model.ChatRoom, error) {
	rolesJSON, _ := json.Marshal(allowedRoles)

	room := &model.ChatRoom{
		Name:         name,
		Description:  description,
		RoomType:     model.RoomTypeCustom,
		IsPrivate:    true,
		AllowedRoles: string(rolesJSON),
		CreatedBy:    creatorID,
	}

	if err := repository.CreateChatRoom(room); err != nil {
		return nil, err
	}

	repository.AddMemberWithRole(room.ID, creatorID, model.MemberRoleOwner)

	return room, nil
}

// JoinRoleBasedRoom allows a user to join a room if they have the required role
func JoinRoleBasedRoom(roomID uint, user *userModel.Users) error {
	room, err := repository.GetChatRoomByID(roomID)
	if err != nil {
		return err
	}

	// Check if already a member
	isMember, _ := repository.IsMemberOfChatRoom(roomID, user.ID)
	if isMember {
		return errors.New("already a member of this room")
	}

	// Check if user can access
	if !canUserAccessRoom(room, user) {
		return errors.New("you don't have the required role to join this room")
	}

	return repository.AddMemberWithRole(roomID, user.ID, model.MemberRoleMember)
}

// GetAvailableRoleBasedRooms retrieves rooms the user can join based on their roles
func GetAvailableRoleBasedRooms(user *userModel.Users, limit int, offset int) ([]model.ChatRoom, int64, error) {
	// Get all private rooms with role restrictions
	allRooms, total, err := repository.GetRoomsByType(model.RoomTypeCustom, limit, offset)
	if err != nil {
		return nil, 0, err
	}

	// Filter rooms user can access
	accessibleRooms := []model.ChatRoom{}
	for _, room := range allRooms {
		if room.AllowedRoles != "" && canUserAccessRoom(&room, user) {
			// Check if not already a member
			isMember, _ := repository.IsMemberOfChatRoom(room.ID, user.ID)
			if !isMember {
				accessibleRooms = append(accessibleRooms, room)
			}
		}
	}

	return accessibleRooms, total, nil
}
