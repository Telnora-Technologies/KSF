package api

import (
	"fmt"
	"net/http"
	"strconv"

	"github.com/ksf-service/config/database"
	chatModel "github.com/ksf-service/pkg/chat/model"
	chatRepo "github.com/ksf-service/pkg/chat/repository"
	chatUsecase "github.com/ksf-service/pkg/chat/usecase"
	chatws "github.com/ksf-service/pkg/chat/websocket"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	req "github.com/ksf-service/utils/http"
)

var wsHandler *chatws.Handler

// SetWebSocketHandler sets the global WebSocket handler
func SetWebSocketHandler(handler *chatws.Handler) {
	wsHandler = handler
}

func GetChatUsersHandler(w http.ResponseWriter, r *http.Request) {
	users, err := chatUsecase.GetChatUsers(req.GetLoggedInUser(r))
	if err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, users, "Chat users retrieved successfully", http.StatusOK)
}

func GetConversationsHandler(w http.ResponseWriter, r *http.Request) {
	user := req.GetLoggedInUser(r)
	fmt.Printf("[Chat] GetConversations: Fetching conversations for user %d\n", user.ID)
	
	conversations, err := chatUsecase.GetConversations(user)
	if err != nil {
		fmt.Printf("[Chat] GetConversations: Error - %v\n", err)
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}
	
	fmt.Printf("[Chat] GetConversations: Found %d conversations for user %d\n", len(conversations), user.ID)
	req.SendSuccessResponse(w, true, conversations, "Conversations retrieved successfully", http.StatusOK)
}

func CreateDirectConversationHandler(w http.ResponseWriter, r *http.Request) {
	request := chatModel.CreateDirectChatRequest{}
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}
	if err := request.Validate(); err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}

	conversation, err := chatUsecase.CreateOrGetDirectConversation(req.GetLoggedInUser(r), request.UserID)
	if err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, conversation, "Direct conversation ready", http.StatusCreated)
}

func CreateGroupConversationHandler(w http.ResponseWriter, r *http.Request) {
	request := chatModel.CreateGroupChatRequest{}
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}
	if err := request.Validate(); err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}

	conversation, err := chatUsecase.CreateGroupConversation(req.GetLoggedInUser(r), request)
	if err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, conversation, "Group conversation created", http.StatusCreated)
}

func GetMessagesHandler(w http.ResponseWriter, r *http.Request) {
	id, err := req.GetRequestParams(r, "conversation_id")
	if err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}
	conversationID, err := strconv.Atoi(id)
	if err != nil {
		req.SendErrorResponse(w, "invalid conversation id", http.StatusBadRequest)
		return
	}

	messages, err := chatUsecase.GetMessages(req.GetLoggedInUser(r), uint(conversationID))
	if err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, messages, "Messages retrieved successfully", http.StatusOK)
}

func SendMessageHandler(w http.ResponseWriter, r *http.Request) {
	id, err := req.GetRequestParams(r, "conversation_id")
	if err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}
	conversationID, err := strconv.Atoi(id)
	if err != nil {
		req.SendErrorResponse(w, "invalid conversation id", http.StatusBadRequest)
		return
	}

	request := chatModel.SendMessageRequest{}
	if err := req.GetRequestBody(r, &request); err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}
	if err := request.Validate(); err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}

	message, readEvent, err := chatUsecase.SendMessageWithReadEvent(req.GetLoggedInUser(r), uint(conversationID), request)
	if err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}

	// Broadcast message via WebSocket
	if wsHandler != nil {
		payload := &chatws.ChatMessagePayload{
			ID:             message.ID,
			ConversationID: message.ConversationID,
			SenderID:       message.SenderID,
			Message:        message.Message,
			CreatedAt:      message.CreatedAt,
		}

		if message.Sender != nil {
			payload.Sender = &chatws.ChatUserPayload{
				ID:       message.Sender.ID,
				Name:     message.Sender.Firstname + " " + message.Sender.Lastname,
				UserName: message.Sender.UserName,
				Avatar:   message.Sender.Photo,
			}
		}

		wsHandler.BroadcastNewMessage(uint(conversationID), payload)
	}

	// Writing in a chat also means the writer has seen what came before.
	broadcastReadEvent(readEvent)

	notifyOfflineMembers(uint(conversationID), message)

	req.SendSuccessResponse(w, true, message, "Message sent", http.StatusCreated)
}

// broadcastReadEvent sends the small "conversation_read" notice to the other
// people connected to that conversation. A nil event (nothing moved) sends nothing.
func broadcastReadEvent(ev *chatUsecase.ReadEvent) {
	if ev == nil || wsHandler == nil {
		return
	}
	wsHandler.BroadcastConversationRead(ev.ConversationID, ev.UserID, ev.Name, ev.ReadAt)
}

// notifyOfflineMembers creates a "message" notification for every conversation member
// who isn't currently connected to the chat WebSocket for this conversation.
func notifyOfflineMembers(conversationID uint, message chatModel.ChatMessage) {
	repo := chatRepo.NewChatRepository(database.GetDB())
	members, err := repo.GetConversationMembers(conversationID)
	if err != nil {
		return
	}

	senderName := "Someone"
	if message.Sender != nil {
		senderName = message.Sender.Firstname + " " + message.Sender.Lastname
	}
	messageId := message.ID

	for _, member := range members {
		if member.UserID == message.SenderID {
			continue
		}
		if wsHandler != nil && wsHandler.IsUserConnected(conversationID, member.UserID) {
			continue
		}
		notificationsUsecase.CreateNotification(member.UserID, notificationsModel.NotifMessage,
			"New message from "+senderName, message.Message, "chat_message", &messageId)
	}
}

// DeleteConversationHandler removes a chat from the caller's own list only.
func DeleteConversationHandler(w http.ResponseWriter, r *http.Request) {
	id, err := req.GetRequestParams(r, "conversation_id")
	if err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}
	conversationID, err := strconv.Atoi(id)
	if err != nil {
		req.SendErrorResponse(w, "invalid conversation id", http.StatusBadRequest)
		return
	}

	if err := chatUsecase.DeleteConversation(req.GetLoggedInUser(r), uint(conversationID)); err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}
	req.SendSuccessResponse(w, true, nil, "Chat deleted from your list", http.StatusOK)
}

func MarkConversationReadHandler(w http.ResponseWriter, r *http.Request) {
	id, err := req.GetRequestParams(r, "conversation_id")
	if err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}
	conversationID, err := strconv.Atoi(id)
	if err != nil {
		req.SendErrorResponse(w, "invalid conversation id", http.StatusBadRequest)
		return
	}

	readEvent, err := chatUsecase.MarkConversationReadWithEvent(req.GetLoggedInUser(r), uint(conversationID))
	if err != nil {
		req.SendErrorResponse(w, err.Error(), http.StatusBadRequest)
		return
	}
	// Tell the OTHER people in the chat they were seen (nil = nothing new to tell).
	broadcastReadEvent(readEvent)
	req.SendSuccessResponse(w, true, nil, "Conversation marked as read", http.StatusOK)
}
