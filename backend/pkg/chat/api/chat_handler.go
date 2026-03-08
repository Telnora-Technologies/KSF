package api

import (
	"encoding/json"
	"net/http"
	"strconv"

	"github.com/ksf-service/pkg/chat/model"
	"github.com/ksf-service/pkg/chat/usecase"
	req "github.com/ksf-service/utils/http"
)

// CreateChatRoom creates a new chat room
func CreateChatRoom(w http.ResponseWriter, r *http.Request) {
	createReq := model.CreateRoomRequest{}
	req.GetRequestBody(r, &createReq)
	user := req.GetLoggedInUser()

	// If member IDs provided, use the bulk create
	if len(createReq.MemberIDs) > 0 || len(createReq.AllowedRoles) > 0 {
		createdRoom, err := usecase.CreateChatRoomWithMembers(&createReq, &user)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
			return
		}
		req.SendSuccessResponse(w, true, createdRoom, "Chat room created successfully", http.StatusCreated)
		return
	}

	// Simple room creation
	room := model.ChatRoom{
		Name:           createReq.Name,
		Description:    createReq.Description,
		RoomType:       createReq.RoomType,
		IsPrivate:      createReq.IsPrivate,
		IsAnnounceOnly: createReq.IsAnnounceOnly,
		IconURL:        createReq.IconURL,
	}

	createdRoom, err := usecase.CreateChatRoom(&room, &user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, createdRoom, "Chat room created successfully", http.StatusCreated)
}

// GetChatRoom retrieves a chat room by ID
func GetChatRoom(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()

	// Check if detailed info is requested
	detailed := req.GetRequestQueryItem(r, "detailed") == "true"
	if detailed {
		room, err := usecase.GetChatRoomWithDetails(uint(roomID), user.ID)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
			return
		}
		req.SendSuccessResponse(w, true, room, "Chat room retrieved", http.StatusOK)
		return
	}

	room, err := usecase.GetChatRoom(uint(roomID), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
		return
	}

	req.SendSuccessResponse(w, true, room, "Chat room retrieved", http.StatusOK)
}

// GetUserChatRooms retrieves all chat rooms for the logged-in user
func GetUserChatRooms(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser()

	limit := 20
	offset := 0

	if limitStr := req.GetRequestQueryItem(r, "limit"); limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
			limit = l
		}
	}

	if offsetStr := req.GetRequestQueryItem(r, "offset"); offsetStr != "" {
		if o, err := strconv.Atoi(offsetStr); err == nil && o >= 0 {
			offset = o
		}
	}

	// Check if detailed info is requested
	detailed := req.GetRequestQueryItem(r, "detailed") == "true"
	if detailed {
		rooms, total, err := usecase.GetUserChatRoomsWithDetails(user.ID, limit, offset)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
			return
		}
		response := map[string]interface{}{
			"rooms":  rooms,
			"total":  total,
			"limit":  limit,
			"offset": offset,
		}
		req.SendSuccessResponse(w, true, response, "Chat rooms retrieved", http.StatusOK)
		return
	}

	rooms, total, err := usecase.GetUserChatRooms(user.ID, limit, offset)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
		return
	}

	response := map[string]interface{}{
		"rooms":  rooms,
		"total":  total,
		"limit":  limit,
		"offset": offset,
	}

	req.SendSuccessResponse(w, true, response, "Chat rooms retrieved", http.StatusOK)
}

// UpdateChatRoom updates a chat room
func UpdateChatRoom(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	room := model.ChatRoom{}
	req.GetRequestBody(r, &room)
	room.ID = uint(roomID)

	user := req.GetLoggedInUser()
	updatedRoom, err := usecase.UpdateChatRoom(&room, user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, updatedRoom, "Chat room updated successfully", http.StatusOK)
}

// DeleteChatRoom deletes a chat room
func DeleteChatRoom(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	err = usecase.DeleteChatRoom(uint(roomID), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Chat room deleted successfully", http.StatusOK)
}

// SendMessage sends a message to a chat room
func SendMessage(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	// Try to parse as SendMessageRequest first
	msgReq := model.SendMessageRequest{}
	req.GetRequestBody(r, &msgReq)
	user := req.GetLoggedInUser()

	// If using advanced options
	if msgReq.MessageType != "" || msgReq.ReplyToID != nil || len(msgReq.MediaURLs) > 0 {
		sentMessage, err := usecase.SendMessageWithOptions(&msgReq, uint(roomID), &user)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
			return
		}
		req.SendSuccessResponse(w, true, sentMessage, "Message sent successfully", http.StatusCreated)
		return
	}

	// Simple message
	message := model.ChatMessage{
		RoomID:  uint(roomID),
		Content: msgReq.Content,
	}

	sentMessage, err := usecase.SendMessage(&message, &user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, sentMessage, "Message sent successfully", http.StatusCreated)
}

// GetChatMessages retrieves messages from a chat room
func GetChatMessages(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()

	limit := 50
	offset := 0

	if limitStr := req.GetRequestQueryItem(r, "limit"); limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
			limit = l
		}
	}

	if offsetStr := req.GetRequestQueryItem(r, "offset"); offsetStr != "" {
		if o, err := strconv.Atoi(offsetStr); err == nil && o >= 0 {
			offset = o
		}
	}

	messages, total, err := usecase.GetChatMessages(uint(roomID), user.ID, limit, offset)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	response := map[string]interface{}{
		"messages": messages,
		"total":    total,
		"limit":    limit,
		"offset":   offset,
	}

	req.SendSuccessResponse(w, true, response, "Messages retrieved", http.StatusOK)
}

// EditMessage edits a message
func EditMessage(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	_, err = strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	messageIDStr, err := req.GetRequestParams(r, "message_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message id", http.StatusBadRequest)
		return
	}
	messageID, err := strconv.ParseUint(messageIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message id", http.StatusBadRequest)
		return
	}

	payload := map[string]string{}
	req.GetRequestBody(r, &payload)
	content, ok := payload["content"]
	if !ok || content == "" {
		req.SendSuccessResponse(w, false, nil, "content is required", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	message, err := usecase.EditMessage(uint(messageID), content, user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, message, "Message updated successfully", http.StatusOK)
}

// DeleteMessage deletes a message
func DeleteMessage(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	_, err = strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	messageIDStr, err := req.GetRequestParams(r, "message_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message id", http.StatusBadRequest)
		return
	}
	messageID, err := strconv.ParseUint(messageIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	err = usecase.DeleteMessage(uint(messageID), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Message deleted successfully", http.StatusOK)
}

// AddMemberToRoom adds a user to a chat room
func AddMemberToRoom(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	// Try to parse as AddMembersRequest for bulk add
	addReq := model.AddMembersRequest{}
	rawPayload := map[string]interface{}{}
	req.GetRequestBody(r, &rawPayload)

	user := req.GetLoggedInUser()

	// Check if it's a bulk request
	if userIDs, ok := rawPayload["user_ids"]; ok {
		// Convert to AddMembersRequest
		userIDsJSON, _ := json.Marshal(userIDs)
		json.Unmarshal(userIDsJSON, &addReq.UserIDs)

		if roleStr, ok := rawPayload["role"].(string); ok {
			addReq.Role = model.MemberRole(roleStr)
		}

		err = usecase.AddMembersToRoom(uint(roomID), &addReq, user.ID)
		if err != nil {
			req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
			return
		}
		req.SendSuccessResponse(w, true, nil, "Members added successfully", http.StatusOK)
		return
	}

	// Single user add
	userIDFloat, ok := rawPayload["user_id"].(float64)
	if !ok {
		req.SendSuccessResponse(w, false, nil, "user_id or user_ids is required", http.StatusBadRequest)
		return
	}

	err = usecase.AddMemberToRoom(uint(roomID), uint(userIDFloat), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Member added successfully", http.StatusOK)
}

// RemoveMemberFromRoom removes a user from a chat room
func RemoveMemberFromRoom(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	userIDStr, err := req.GetRequestParams(r, "user_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid user id", http.StatusBadRequest)
		return
	}
	userID, err := strconv.ParseUint(userIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid user id", http.StatusBadRequest)
		return
	}

	requester := req.GetLoggedInUser()
	err = usecase.RemoveMemberFromRoom(uint(roomID), uint(userID), requester.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Member removed successfully", http.StatusOK)
}

// GetRoomMembers retrieves all members of a chat room
func GetRoomMembers(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	members, err := usecase.GetRoomMembers(uint(roomID), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, members, "Members retrieved", http.StatusOK)
}

// MarkAsRead marks messages as read
func MarkAsRead(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	err = usecase.MarkAsRead(uint(roomID), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Marked as read", http.StatusOK)
}

// GetUnreadCount retrieves unread message count
func GetUnreadCount(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	count, err := usecase.GetUnreadCount(uint(roomID), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	response := map[string]interface{}{
		"unread_count": count,
	}

	req.SendSuccessResponse(w, true, response, "Unread count retrieved", http.StatusOK)
}

// SearchMessages searches for messages in a room
func SearchMessages(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	searchTerm := req.GetRequestQueryItem(r, "q")
	if searchTerm == "" {
		req.SendSuccessResponse(w, false, nil, "search term is required", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()

	limit := 50
	offset := 0

	if limitStr := req.GetRequestQueryItem(r, "limit"); limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
			limit = l
		}
	}

	if offsetStr := req.GetRequestQueryItem(r, "offset"); offsetStr != "" {
		if o, err := strconv.Atoi(offsetStr); err == nil && o >= 0 {
			offset = o
		}
	}

	messages, total, err := usecase.SearchMessages(uint(roomID), user.ID, searchTerm, limit, offset)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	response := map[string]interface{}{
		"messages": messages,
		"total":    total,
		"limit":    limit,
		"offset":   offset,
	}

	req.SendSuccessResponse(w, true, response, "Search results retrieved", http.StatusOK)
}

// -------- Message Reactions --------

// AddReaction adds a reaction to a message
func AddReaction(w http.ResponseWriter, r *http.Request) {
	messageIDStr, err := req.GetRequestParams(r, "message_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message id", http.StatusBadRequest)
		return
	}
	messageID, err := strconv.ParseUint(messageIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message id", http.StatusBadRequest)
		return
	}

	reactReq := model.ReactToMessageRequest{}
	req.GetRequestBody(r, &reactReq)
	if reactReq.Emoji == "" {
		req.SendSuccessResponse(w, false, nil, "emoji is required", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	err = usecase.AddReactionToMessage(uint(messageID), reactReq.Emoji, user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Reaction added", http.StatusOK)
}

// RemoveReaction removes a reaction from a message
func RemoveReaction(w http.ResponseWriter, r *http.Request) {
	messageIDStr, err := req.GetRequestParams(r, "message_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message id", http.StatusBadRequest)
		return
	}
	messageID, err := strconv.ParseUint(messageIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message id", http.StatusBadRequest)
		return
	}

	emoji := req.GetRequestQueryItem(r, "emoji")
	if emoji == "" {
		req.SendSuccessResponse(w, false, nil, "emoji is required", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	err = usecase.RemoveReactionFromMessage(uint(messageID), emoji, user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Reaction removed", http.StatusOK)
}

// GetReactions retrieves reactions for a message
func GetReactions(w http.ResponseWriter, r *http.Request) {
	messageIDStr, err := req.GetRequestParams(r, "message_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message id", http.StatusBadRequest)
		return
	}
	messageID, err := strconv.ParseUint(messageIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	reactions, err := usecase.GetMessageReactions(uint(messageID), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, reactions, "Reactions retrieved", http.StatusOK)
}

// -------- Message Pinning --------

// PinMessage pins a message
func PinMessage(w http.ResponseWriter, r *http.Request) {
	messageIDStr, err := req.GetRequestParams(r, "message_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message id", http.StatusBadRequest)
		return
	}
	messageID, err := strconv.ParseUint(messageIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	err = usecase.PinMessage(uint(messageID), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Message pinned", http.StatusOK)
}

// UnpinMessage unpins a message
func UnpinMessage(w http.ResponseWriter, r *http.Request) {
	messageIDStr, err := req.GetRequestParams(r, "message_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message id", http.StatusBadRequest)
		return
	}
	messageID, err := strconv.ParseUint(messageIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	err = usecase.UnpinMessage(uint(messageID), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Message unpinned", http.StatusOK)
}

// GetPinnedMessages retrieves all pinned messages in a room
func GetPinnedMessages(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	messages, err := usecase.GetPinnedMessages(uint(roomID), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, messages, "Pinned messages retrieved", http.StatusOK)
}

// -------- Member Management --------

// UpdateMemberRole updates a member's role in the room
func UpdateMemberRole(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	updateReq := model.UpdateMemberRoleRequest{}
	req.GetRequestBody(r, &updateReq)

	if updateReq.UserID == 0 {
		req.SendSuccessResponse(w, false, nil, "user_id is required", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	err = usecase.UpdateMemberRole(uint(roomID), &updateReq, user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Member role updated", http.StatusOK)
}

// TransferOwnership transfers room ownership
func TransferOwnership(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	payload := map[string]interface{}{}
	req.GetRequestBody(r, &payload)
	newOwnerIDFloat, ok := payload["new_owner_id"].(float64)
	if !ok {
		req.SendSuccessResponse(w, false, nil, "new_owner_id is required", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	err = usecase.TransferOwnership(uint(roomID), uint(newOwnerIDFloat), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Ownership transferred", http.StatusOK)
}

// GetMembersWithDetails retrieves members with their roles
func GetMembersWithDetails(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	members, err := usecase.GetRoomMembersWithDetails(uint(roomID), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, members, "Members retrieved", http.StatusOK)
}

// -------- Member Settings --------

// ToggleMute toggles mute status for the current user
func ToggleMute(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	isMuted, err := usecase.ToggleMuteNotifications(uint(roomID), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	response := map[string]interface{}{
		"is_muted": isMuted,
	}
	req.SendSuccessResponse(w, true, response, "Mute status updated", http.StatusOK)
}

// SetNickname sets a nickname in a room
func SetNickname(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	payload := map[string]string{}
	req.GetRequestBody(r, &payload)
	nickname := payload["nickname"]

	user := req.GetLoggedInUser()
	err = usecase.SetMemberNickname(uint(roomID), user.ID, nickname)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Nickname updated", http.StatusOK)
}

// -------- Room Settings --------

// GetRoomSettings retrieves room settings
func GetRoomSettings(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	settings, err := usecase.GetRoomSettings(uint(roomID), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, settings, "Settings retrieved", http.StatusOK)
}

// UpdateRoomSettings updates room settings
func UpdateRoomSettings(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	settings := model.ChatRoomSettings{}
	req.GetRequestBody(r, &settings)
	settings.RoomID = uint(roomID)

	user := req.GetLoggedInUser()
	err = usecase.UpdateRoomSettings(&settings, user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Settings updated", http.StatusOK)
}

// -------- Unit/Team Chat Rooms --------

// GetOrCreateUnitChat gets or creates a chat room for a unit
func GetOrCreateUnitChat(w http.ResponseWriter, r *http.Request) {
	payload := map[string]interface{}{}
	req.GetRequestBody(r, &payload)

	unitIDFloat, ok := payload["unit_id"].(float64)
	if !ok {
		req.SendSuccessResponse(w, false, nil, "unit_id is required", http.StatusBadRequest)
		return
	}

	unitName, _ := payload["unit_name"].(string)
	if unitName == "" {
		unitName = "Unit"
	}

	user := req.GetLoggedInUser()
	room, err := usecase.GetOrCreateUnitChatRoom(uint(unitIDFloat), unitName, user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, room, "Unit chat room retrieved/created", http.StatusOK)
}

// GetUserUnitRooms retrieves all unit/sub-unit rooms for the user
func GetUserUnitRooms(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser()
	rooms, err := usecase.GetUserUnitRooms(user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, rooms, "Unit rooms retrieved", http.StatusOK)
}

// -------- Role-based Rooms --------

// CreateRoleBasedRoom creates a room for specific roles
func CreateRoleBasedRoom(w http.ResponseWriter, r *http.Request) {
	payload := map[string]interface{}{}
	req.GetRequestBody(r, &payload)

	name, _ := payload["name"].(string)
	description, _ := payload["description"].(string)

	allowedRolesRaw, _ := payload["allowed_roles"].([]interface{})
	allowedRoles := make([]string, len(allowedRolesRaw))
	for i, r := range allowedRolesRaw {
		allowedRoles[i], _ = r.(string)
	}

	if name == "" || len(allowedRoles) == 0 {
		req.SendSuccessResponse(w, false, nil, "name and allowed_roles are required", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	room, err := usecase.CreateRoleBasedRoom(name, description, allowedRoles, user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, room, "Role-based room created", http.StatusCreated)
}

// JoinRoleBasedRoom allows a user to join based on their role
func JoinRoleBasedRoom(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	err = usecase.JoinRoleBasedRoom(uint(roomID), &user)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Joined room successfully", http.StatusOK)
}

// GetAvailableRooms retrieves rooms the user can join
func GetAvailableRooms(w http.ResponseWriter, r *http.Request) {
	limit := 20
	offset := 0

	if limitStr := req.GetRequestQueryItem(r, "limit"); limitStr != "" {
		if l, err := strconv.Atoi(limitStr); err == nil && l > 0 {
			limit = l
		}
	}

	if offsetStr := req.GetRequestQueryItem(r, "offset"); offsetStr != "" {
		if o, err := strconv.Atoi(offsetStr); err == nil && o >= 0 {
			offset = o
		}
	}

	user := req.GetLoggedInUser()
	rooms, total, err := usecase.GetAvailableRoleBasedRooms(&user, limit, offset)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	response := map[string]interface{}{
		"rooms":  rooms,
		"total":  total,
		"limit":  limit,
		"offset": offset,
	}

	req.SendSuccessResponse(w, true, response, "Available rooms retrieved", http.StatusOK)
}

// LeaveRoom allows the user to leave a room
func LeaveRoom(w http.ResponseWriter, r *http.Request) {
	roomIDStr, err := req.GetRequestParams(r, "id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}
	roomID, err := strconv.ParseUint(roomIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid room id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	err = usecase.RemoveMemberFromRoom(uint(roomID), user.ID, user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Left room successfully", http.StatusOK)
}
