package api

import (
	"net/http"
	"strconv"

	"github.com/ksf-service/pkg/direct_message/usecase"
	req "github.com/ksf-service/utils/http"
)

// SendMessage sends a message to a user (creates conversation if needed)
// Simplified: combines StartConversation + SendMessage
func SendMessage(w http.ResponseWriter, r *http.Request) {
	payload := map[string]interface{}{}
	req.GetRequestBody(r, &payload)

	// Get recipient user_id
	userIDFloat, ok := payload["user_id"].(float64)
	if !ok {
		req.SendSuccessResponse(w, false, nil, "user_id is required", http.StatusBadRequest)
		return
	}

	// Get message content
	content, ok := payload["content"].(string)
	if !ok || content == "" {
		req.SendSuccessResponse(w, false, nil, "content is required", http.StatusBadRequest)
		return
	}

	// Optional fields
	mediaURLs := ""
	if m, ok := payload["media_urls"].(string); ok {
		mediaURLs = m
	}

	isEncrypted := true
	if e, ok := payload["is_encrypted"].(bool); ok {
		isEncrypted = e
	}

	user := req.GetLoggedInUser()
	sentMessage, conversation, err := usecase.SendMessageToUser(uint(userIDFloat), content, &user, mediaURLs, isEncrypted)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	response := map[string]interface{}{
		"message":      sentMessage,
		"conversation": conversation,
	}

	req.SendSuccessResponse(w, true, response, "Message sent successfully", http.StatusCreated)
}

// GetMessages retrieves all conversations with messages for the user
// Simplified: combines GetConversations + GetMessages + GetUnreadCount
func GetMessages(w http.ResponseWriter, r *http.Request) {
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

	conversations, total, err := usecase.GetAllConversationsWithDetails(user.ID, limit, offset)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
		return
	}

	// Add unread count to each conversation
	conversationsWithDetails := make([]map[string]interface{}, len(conversations))
	for i, conv := range conversations {
		unreadCount, _ := usecase.GetUnreadCount(conv.ID, user.ID)
		conversationsWithDetails[i] = map[string]interface{}{
			"conversation": conv,
			"unread_count": unreadCount,
		}
	}

	response := map[string]interface{}{
		"conversations": conversationsWithDetails,
		"total":         total,
		"limit":         limit,
		"offset":        offset,
	}

	req.SendSuccessResponse(w, true, response, "Messages retrieved", http.StatusOK)
}

// GetConversationMessages retrieves a specific conversation with its messages
// Simplified: combines GetConversation + GetMessages + GetUnreadCount
func GetConversationMessages(w http.ResponseWriter, r *http.Request) {
	conversationIDStr, err := req.GetRequestParams(r, "conversation_id")
	if err != nil {
		// Try alternative param name
		conversationIDStr, err = req.GetRequestParams(r, "id")
	}
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid conversation_id", http.StatusBadRequest)
		return
	}

	conversationID, err := strconv.ParseUint(conversationIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid conversation_id", http.StatusBadRequest)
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

	conversation, messages, total, unreadCount, err := usecase.GetConversationWithMessages(uint(conversationID), user.ID, limit, offset)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
		return
	}

	response := map[string]interface{}{
		"conversation": conversation,
		"messages":     messages,
		"unread_count": unreadCount,
		"total":        total,
		"limit":        limit,
		"offset":       offset,
	}

	req.SendSuccessResponse(w, true, response, "Conversation retrieved", http.StatusOK)
}

// EditMessage edits a message
func EditMessage(w http.ResponseWriter, r *http.Request) {
	messageIDStr, err := req.GetRequestParams(r, "message_id")
	if err != nil {
		// Try alternative param name
		messageIDStr, err = req.GetRequestParams(r, "id")
	}
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message_id", http.StatusBadRequest)
		return
	}

	messageID, err := strconv.ParseUint(messageIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message_id", http.StatusBadRequest)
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
	messageIDStr, err := req.GetRequestParams(r, "message_id")
	if err != nil {
		// Try alternative param name
		messageIDStr, err = req.GetRequestParams(r, "id")
	}
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message_id", http.StatusBadRequest)
		return
	}

	messageID, err := strconv.ParseUint(messageIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid message_id", http.StatusBadRequest)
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

// SearchMessages searches for messages in a conversation
func SearchMessages(w http.ResponseWriter, r *http.Request) {
	conversationIDStr, err := req.GetRequestParams(r, "conversation_id")
	if err != nil {
		// Try alternative param name
		conversationIDStr, err = req.GetRequestParams(r, "id")
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "invalid conversation_id", http.StatusBadRequest)
			return
		}
	}

	conversationID, err := strconv.ParseUint(conversationIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid conversation_id", http.StatusBadRequest)
		return
	}

	searchTerm := req.GetRequestQueryItem(r, "q")
	if searchTerm == "" {
		req.SendSuccessResponse(w, false, nil, "search term (q) is required", http.StatusBadRequest)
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

	messages, total, err := usecase.SearchMessages(uint(conversationID), user.ID, searchTerm, limit, offset)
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

// MarkAsRead marks messages as read (auto-called when getting conversation messages)
func MarkAsRead(w http.ResponseWriter, r *http.Request) {
	conversationIDStr, err := req.GetRequestParams(r, "conversation_id")
	if err != nil {
		// Try alternative param name
		conversationIDStr, err = req.GetRequestParams(r, "id")
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "invalid conversation_id", http.StatusBadRequest)
			return
		}
	}

	conversationID, err := strconv.ParseUint(conversationIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid conversation_id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	err = usecase.MarkAsRead(uint(conversationID), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, nil, "Marked as read", http.StatusOK)
}

// ToggleBlockConversation toggles block status of a conversation
// Simplified: combines BlockConversation + UnblockConversation
func ToggleBlockConversation(w http.ResponseWriter, r *http.Request) {
	conversationIDStr, err := req.GetRequestParams(r, "conversation_id")
	if err != nil {
		// Try alternative param name
		conversationIDStr, err = req.GetRequestParams(r, "id")
		if err != nil {
			req.SendSuccessResponse(w, false, nil, "invalid conversation_id", http.StatusBadRequest)
			return
		}
	}

	conversationID, err := strconv.ParseUint(conversationIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid conversation_id", http.StatusBadRequest)
		return
	}

	user := req.GetLoggedInUser()
	isBlocked, err := usecase.ToggleBlockConversation(uint(conversationID), user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	action := "unblocked"
	if isBlocked {
		action = "blocked"
	}

	response := map[string]interface{}{
		"is_blocked": isBlocked,
	}

	req.SendSuccessResponse(w, true, response, "Conversation "+action, http.StatusOK)
}

// -------- Enhanced Handlers --------

// GetChattableUsers retrieves users that the current user can message
func GetChattableUsers(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser()

	searchQuery := req.GetRequestQueryItem(r, "search")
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

	users, total, err := usecase.GetChattableUsers(user.ID, searchQuery, limit, offset)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
		return
	}

	response := map[string]interface{}{
		"users":  users,
		"total":  total,
		"limit":  limit,
		"offset": offset,
	}

	req.SendSuccessResponse(w, true, response, "Users retrieved", http.StatusOK)
}

// GetTeamMembers retrieves team members that can be messaged
func GetTeamMembers(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser()

	members, err := usecase.GetTeamMembers(user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
		return
	}

	req.SendSuccessResponse(w, true, members, "Team members retrieved", http.StatusOK)
}

// GetUnitHead retrieves the unit head for a user's unit
func GetUnitHead(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser()

	head, err := usecase.GetUnitHead(user.ID)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
		return
	}

	req.SendSuccessResponse(w, true, head, "Unit head retrieved", http.StatusOK)
}

// GetConversationByUser retrieves a conversation by the other user's ID
func GetConversationByUser(w http.ResponseWriter, r *http.Request) {
	userIDStr, err := req.GetRequestParams(r, "user_id")
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid user_id", http.StatusBadRequest)
		return
	}

	userID, err := strconv.ParseUint(userIDStr, 10, 32)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, "invalid user_id", http.StatusBadRequest)
		return
	}

	currentUser := req.GetLoggedInUser()

	conversation, err := usecase.GetConversationByUserID(currentUser.ID, uint(userID))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusNotFound)
		return
	}

	req.SendSuccessResponse(w, true, conversation, "Conversation retrieved", http.StatusOK)
}

// StartOrGetConversation starts a new conversation or gets an existing one
func StartOrGetConversation(w http.ResponseWriter, r *http.Request) {
	payload := map[string]interface{}{}
	req.GetRequestBody(r, &payload)

	userIDFloat, ok := payload["user_id"].(float64)
	if !ok {
		req.SendSuccessResponse(w, false, nil, "user_id is required", http.StatusBadRequest)
		return
	}

	currentUser := req.GetLoggedInUser()

	conversation, err := usecase.GetOrStartConversation(currentUser.ID, uint(userIDFloat))
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusBadRequest)
		return
	}

	req.SendSuccessResponse(w, true, conversation, "Conversation ready", http.StatusOK)
}

// GetOnlineStatuses retrieves online statuses for multiple users
func GetOnlineStatuses(w http.ResponseWriter, r *http.Request) {
	payload := map[string]interface{}{}
	req.GetRequestBody(r, &payload)

	userIDsInterface, ok := payload["user_ids"].([]interface{})
	if !ok || len(userIDsInterface) == 0 {
		req.SendSuccessResponse(w, false, nil, "user_ids array is required", http.StatusBadRequest)
		return
	}

	userIDs := make([]uint, len(userIDsInterface))
	for i, id := range userIDsInterface {
		idFloat, ok := id.(float64)
		if !ok {
			req.SendSuccessResponse(w, false, nil, "invalid user_id in array", http.StatusBadRequest)
			return
		}
		userIDs[i] = uint(idFloat)
	}

	statuses, err := usecase.GetMultipleOnlineStatuses(userIDs)
	if err != nil {
		req.SendSuccessResponse(w, false, nil, err.Error(), http.StatusInternalServerError)
		return
	}

	req.SendSuccessResponse(w, true, statuses, "Online statuses retrieved", http.StatusOK)
}
