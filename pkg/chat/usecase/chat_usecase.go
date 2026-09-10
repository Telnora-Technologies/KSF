package usecase

import (
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	chatModel "github.com/ksf-service/pkg/chat/model"
	chatRepo "github.com/ksf-service/pkg/chat/repository"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
)

type ChatUser struct {
	ID       uint             `json:"id"`
	Name     string           `json:"name"`
	UserName string           `json:"user_name"`
	Avatar   string           `json:"avatar"`
	Roles    []userModel.Role `json:"roles"`
}

type ConversationSummary struct {
	ID            uint                   `json:"id"`
	Type          string                 `json:"type"`
	Name          string                 `json:"name,omitempty"`
	CreatedAt     time.Time              `json:"created_at"`
	UpdatedAt     time.Time              `json:"updated_at"`
	LastMessageAt *time.Time             `json:"last_message_at,omitempty"`
	UnreadCount   int64                  `json:"unread_count"`
	LastReadAt    *time.Time             `json:"last_read_at,omitempty"`
	Members       []ChatUser             `json:"members"`
	LastMessage   *chatModel.ChatMessage `json:"last_message,omitempty"`
}

func GetChatUsers(currentUser userModel.Users) ([]ChatUser, error) {
	var users []userModel.Users
	if err := database.GetDB().Order("firstname ASC, lastname ASC").Find(&users).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}

	result := make([]ChatUser, 0, len(users))
	for _, user := range users {
		if user.ID == currentUser.ID {
			continue
		}
		_ = user.GetRoles()
		result = append(result, formatChatUser(user))
	}

	return result, nil
}

func GetConversations(currentUser userModel.Users) ([]ConversationSummary, error) {
	repo := chatRepo.NewChatRepository(database.GetDB())
	db := database.GetDB()

	conversations, err := repo.GetConversationsByUserID(currentUser.ID)
	if err != nil {
		return nil, exception.HandleDBError(err)
	}

	summaries := make([]ConversationSummary, 0, len(conversations))
	for _, conversation := range conversations {
		membership, err := repo.GetMembershipByConversationAndUserID(conversation.ID, currentUser.ID)
		if err != nil {
			continue
		}

		summary, err := buildConversationSummary(db, conversation, *membership, repo)
		if err != nil {
			return nil, err
		}
		summaries = append(summaries, summary)
	}

	sort.Slice(summaries, func(i, j int) bool {
		left := summaries[i].UpdatedAt
		right := summaries[j].UpdatedAt
		if summaries[i].LastMessageAt != nil {
			left = *summaries[i].LastMessageAt
		}
		if summaries[j].LastMessageAt != nil {
			right = *summaries[j].LastMessageAt
		}
		return left.After(right)
	})

	return summaries, nil
}

func CreateOrGetDirectConversation(currentUser userModel.Users, targetUserID uint) (ConversationSummary, error) {
	fmt.Printf("[Usecase] CreateOrGetDirectConversation: currentUser=%d, targetUser=%d\n", currentUser.ID, targetUserID)
	
	if targetUserID == 0 || targetUserID == currentUser.ID {
		return ConversationSummary{}, fmt.Errorf("invalid direct chat target")
	}

	if _, err := userrepo.GetUserById(targetUserID); err != nil {
		return ConversationSummary{}, err
	}

	repo := chatRepo.NewChatRepository(database.GetDB())
	db := database.GetDB()
	aID, bID := canonicalPair(currentUser.ID, targetUserID)
	fmt.Printf("[Usecase] CreateOrGetDirectConversation: Looking for conversation between %d and %d\n", aID, bID)

	conversation, err := repo.GetDirectConversation(aID, bID)
	if err == nil && conversation != nil {
		fmt.Printf("[Usecase] CreateOrGetDirectConversation: Found existing conversation ID=%d\n", conversation.ID)
		membership, err := repo.GetMembershipByConversationAndUserID(conversation.ID, currentUser.ID)
		if err != nil {
			return ConversationSummary{}, exception.HandleDBError(err)
		}
		return buildConversationSummary(db, *conversation, *membership, repo)
	}

	if err != nil && err != gorm.ErrRecordNotFound {
		fmt.Printf("[Usecase] CreateOrGetDirectConversation: Query error - %v\n", err)
		return ConversationSummary{}, exception.HandleDBError(err)
	}

	// Create new direct conversation
	fmt.Printf("[Usecase] CreateOrGetDirectConversation: Creating new conversation\n")
	now := time.Now()
	conversation = &chatModel.ChatConversation{
		Type:          chatModel.ConversationTypeDirect,
		CreatedByID:   currentUser.ID,
		LastMessageAt: nil, // No message yet, will be set when first message is sent
		DirectUserAID: &aID,
		DirectUserBID: &bID,
	}

	members := []chatModel.ChatConversationMember{
		{ConversationID: conversation.ID, UserID: currentUser.ID, LastReadAt: &now},
		{ConversationID: conversation.ID, UserID: targetUserID},
	}
	fmt.Printf("[Usecase] CreateOrGetDirectConversation: Creating conversation with %d members\n", len(members))
	for i, m := range members {
		fmt.Printf("[Usecase]   Member %d: UserID=%d, ConversationID=%d\n", i, m.UserID, m.ConversationID)
	}

	if err := repo.CreateConversationWithMembers(conversation, members); err != nil {
		fmt.Printf("[Usecase] CreateOrGetDirectConversation: Error creating conversation - %v\n", err)
		return ConversationSummary{}, exception.HandleDBError(err)
	}
	fmt.Printf("[Usecase] CreateOrGetDirectConversation: Conversation created successfully with ID=%d\n", conversation.ID)

	// Reload conversation with members
	fmt.Printf("[Usecase] CreateOrGetDirectConversation: Reloading conversation\n")
	updatedConversation, err := repo.GetConversationByID(conversation.ID)
	if err != nil {
		fmt.Printf("[Usecase] CreateOrGetDirectConversation: Error reloading conversation - %v\n", err)
		return ConversationSummary{}, exception.HandleDBError(err)
	}
	fmt.Printf("[Usecase] CreateOrGetDirectConversation: Successfully reloaded conversation ID=%d\n", updatedConversation.ID)

	userrepo.UpdateAuditLog(currentUser, "chat_direct_created", fmt.Sprintf("Started direct chat with user ID %d", targetUserID))

	return buildConversationSummary(db, *updatedConversation, members[0], repo)
}

func CreateGroupConversation(currentUser userModel.Users, request chatModel.CreateGroupChatRequest) (ConversationSummary, error) {
	if !canCreateGroup(currentUser) {
		return ConversationSummary{}, fmt.Errorf("only admin, gideon, and unit head can create group chats")
	}

	memberSet := map[uint]struct{}{currentUser.ID: {}}
	for _, userID := range request.UserIDs {
		if userID == 0 {
			continue
		}
		memberSet[userID] = struct{}{}
	}

	memberIDs := make([]uint, 0, len(memberSet))
	for userID := range memberSet {
		memberIDs = append(memberIDs, userID)
	}
	if len(memberIDs) < 2 {
		return ConversationSummary{}, fmt.Errorf("group chat must contain at least two members")
	}

	for _, userID := range memberIDs {
		if _, err := userrepo.GetUserById(userID); err != nil {
			return ConversationSummary{}, err
		}
	}

	repo := chatRepo.NewChatRepository(database.GetDB())
	db := database.GetDB()
	now := time.Now()

	conversation := &chatModel.ChatConversation{
		Type:          chatModel.ConversationTypeGroup,
		Name:          strings.TrimSpace(request.Name),
		CreatedByID:   currentUser.ID,
		LastMessageAt: nil, // No message yet, will be set when first message is sent
	}

	members := make([]chatModel.ChatConversationMember, 0, len(memberIDs))
	for _, userID := range memberIDs {
		member := chatModel.ChatConversationMember{
			ConversationID: conversation.ID,
			UserID:         userID,
		}
		if userID == currentUser.ID {
			member.LastReadAt = &now
		}
		members = append(members, member)
	}

	if err := repo.CreateConversationWithMembers(conversation, members); err != nil {
		return ConversationSummary{}, exception.HandleDBError(err)
	}

	// Reload conversation with members
	updatedConversation, err := repo.GetConversationByID(conversation.ID)
	if err != nil {
		return ConversationSummary{}, exception.HandleDBError(err)
	}

	userrepo.UpdateAuditLog(currentUser, "chat_group_created", fmt.Sprintf("Created group chat '%s'", conversation.Name))

	return buildConversationSummary(db, *updatedConversation, members[0], repo)
}

func GetMessages(currentUser userModel.Users, conversationID uint) ([]chatModel.ChatMessage, error) {
	repo := chatRepo.NewChatRepository(database.GetDB())

	// Verify user is member of conversation
	_, err := repo.GetMembershipByConversationAndUserID(conversationID, currentUser.ID)
	if err != nil {
		return nil, exception.HandleDBError(err)
	}

	messages, err := repo.GetMessagesByConversationID(conversationID)
	if err != nil {
		return nil, exception.HandleDBError(err)
	}

	if messages == nil {
		messages = make([]chatModel.ChatMessage, 0)
	}

	return messages, nil
}

func SendMessage(currentUser userModel.Users, conversationID uint, request chatModel.SendMessageRequest) (chatModel.ChatMessage, error) {
	repo := chatRepo.NewChatRepository(database.GetDB())

	member, err := repo.GetMembershipByConversationAndUserID(conversationID, currentUser.ID)
	if err != nil {
		return chatModel.ChatMessage{}, exception.HandleDBError(err)
	}

	message := &chatModel.ChatMessage{
		ConversationID: conversationID,
		SenderID:       currentUser.ID,
		Message:        strings.TrimSpace(request.Message),
	}

	if err := repo.SendMessageWithUpdate(message, conversationID, member.ID); err != nil {
		return chatModel.ChatMessage{}, exception.HandleDBError(err)
	}

	// Reload message with sender info
	db := database.GetDB()
	if err := db.Preload("Sender").First(message, message.ID).Error; err != nil {
		return chatModel.ChatMessage{}, exception.HandleDBError(err)
	}

	return *message, nil
}

func MarkConversationRead(currentUser userModel.Users, conversationID uint) error {
	repo := chatRepo.NewChatRepository(database.GetDB())

	member, err := repo.GetMembershipByConversationAndUserID(conversationID, currentUser.ID)
	if err != nil {
		return exception.HandleDBError(err)
	}

	now := time.Now()
	if err := repo.UpdateMemberLastRead(member.ID, now); err != nil {
		return exception.HandleDBError(err)
	}

	return nil
}

func buildConversationSummary(db *gorm.DB, conversation chatModel.ChatConversation, membership chatModel.ChatConversationMember, repo chatRepo.ChatRepository) (ConversationSummary, error) {
	unreadCount, err := repo.CountUnreadMessages(conversation.ID, membership.UserID, membership.LastReadAt)
	if err != nil {
		return ConversationSummary{}, exception.HandleDBError(err)
	}

	lastMessage, err := repo.GetLastMessage(conversation.ID)
	if err != nil && err != gorm.ErrRecordNotFound {
		return ConversationSummary{}, exception.HandleDBError(err)
	}

	members, err := repo.GetConversationMembers(conversation.ID)
	if err != nil {
		return ConversationSummary{}, exception.HandleDBError(err)
	}

	chatUsers := make([]ChatUser, 0, len(members))
	for _, member := range members {
		if member.User == nil {
			continue
		}
		_ = member.User.GetRoles()
		chatUsers = append(chatUsers, formatChatUser(*member.User))
	}

	return ConversationSummary{
		ID:            conversation.ID,
		Type:          conversation.Type,
		Name:          conversation.Name,
		CreatedAt:     conversation.CreatedAt,
		UpdatedAt:     conversation.UpdatedAt,
		LastMessageAt: conversation.LastMessageAt,
		UnreadCount:   unreadCount,
		LastReadAt:    membership.LastReadAt,
		Members:       chatUsers,
		LastMessage:   lastMessage,
	}, nil
}

func formatChatUser(user userModel.Users) ChatUser {
	roles := make([]userModel.Role, 0, len(user.Roles))
	for _, role := range user.Roles {
		if role.Role != nil {
			roles = append(roles, role.Role.Name)
		}
	}

	return ChatUser{
		ID:       user.ID,
		Name:     strings.TrimSpace(user.Firstname + " " + user.Lastname),
		UserName: user.UserName,
		Avatar:   user.Photo,
		Roles:    roles,
	}
}

func canCreateGroup(user userModel.Users) bool {
	_ = user.GetRoles()
	for _, role := range user.Roles {
		if role.Role == nil {
			continue
		}
		if role.Role.Name == userModel.ROLE_ADMIN || role.Role.Name == userModel.ROLE_GIDEON || role.Role.Name == userModel.ROLE_UNIT_HEAD {
			return true
		}
	}
	return false
}

func canonicalPair(a, b uint) (uint, uint) {
	if a < b {
		return a, b
	}
	return b, a
}
