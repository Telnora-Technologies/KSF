package usecase

import (
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	chatModel "github.com/ksf-service/pkg/chat/model"
	chatRepo "github.com/ksf-service/pkg/chat/repository"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	specialRolesUsecase "github.com/ksf-service/pkg/special_roles/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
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
	db := database.GetDB().Scopes(userModel.ActiveAccounts).Order("firstname ASC, lastname ASC")

	ids, scoped, err := chatDirectoryUserIds(currentUser)
	if err != nil {
		return nil, err
	}
	if scoped {
		if len(ids) == 0 {
			return []ChatUser{}, nil
		}
		db = db.Where("id IN ?", ids)
	}

	var users []userModel.Users
	// Only accounts that can use the app: a suspended person is not offered for chat.
	if err := db.Find(&users).Error; err != nil {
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

// chatDirectoryUserIds decides who currentUser may see in the chat directory.
// scoped=false means no restriction applies (Admin: command needs to reach
// anyone). Everyone else may only message the people they actually work
// with, matching the roster's own "same role, same active operation" teams:
//   - Gideon (not Admin): everyone rostered on the operation(s) they command —
//     Gideon is operation-only, the same scope BroadCastMessage gives them.
//   - Everyone else: their own team(s) (same role, same active operation,
//     team lead included — special_roles.GetTeammateUserIds), plus, if they
//     lead a team, everyone in every team they lead (GetUserIdsLedBy).
//
// On no active operation and no team, the result is empty, not everyone —
// matching "no operation, no report": chat needs an operation link too.
func chatDirectoryUserIds(currentUser userModel.Users) (ids []uint, scoped bool, err error) {
	if userUsecase.CallerHasRole(currentUser, userModel.ROLE_ADMIN) {
		return nil, false, nil
	}
	if userUsecase.CallerHasRole(currentUser, userModel.ROLE_GIDEON) {
		var opIds []uint
		if err := database.GetDB().Model(&operationsModel.Operations{}).
			Where("gideon_id = ? AND status = ?", currentUser.ID, operationsModel.OperationStatusActive).
			Pluck("id", &opIds).Error; err != nil {
			return nil, true, exception.HandleDBError(err)
		}
		ids, err = specialRolesUsecase.GetUserIdsOnOperations(opIds)
		return ids, true, err
	}

	teammates, err := specialRolesUsecase.GetTeammateUserIds(currentUser.ID)
	if err != nil {
		return nil, true, err
	}
	led, err := specialRolesUsecase.GetUserIdsLedBy(currentUser.ID)
	if err != nil {
		return nil, true, err
	}
	seen := map[uint]bool{currentUser.ID: true}
	out := make([]uint, 0, len(teammates)+len(led))
	for _, id := range append(teammates, led...) {
		if !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	return out, true, nil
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

	target, err := userrepo.GetUserById(targetUserID)
	if err != nil {
		return ConversationSummary{}, err
	}
	if err := userrepo.EnsureAccountActive(target); err != nil {
		return ConversationSummary{}, err
	}
	if err := authorizeDirectChatTarget(currentUser, targetUserID); err != nil {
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

// authorizeDirectChatTarget refuses a direct chat with someone outside the
// same scope the chat directory itself offers (chatDirectoryUserIds) — the
// directory hiding a person is meaningless if the create-conversation route
// would start a chat with them anyway from a remembered or guessed id.
func authorizeDirectChatTarget(currentUser userModel.Users, targetUserID uint) error {
	ids, scoped, err := chatDirectoryUserIds(currentUser)
	if err != nil {
		return err
	}
	if !scoped {
		return nil
	}
	for _, id := range ids {
		if id == targetUserID {
			return nil
		}
	}
	return fmt.Errorf("you can only message people on your own team or operation")
}

func CreateGroupConversation(currentUser userModel.Users, request chatModel.CreateGroupChatRequest) (ConversationSummary, error) {
	if !canCreateGroup(currentUser) {
		return ConversationSummary{}, fmt.Errorf("only admin, gideon, and unit head can create group chats")
	}
	// A Gideon's group is scoped the same as their direct chats and
	// broadcasts — Admin and (legacy) Unit Head are unrestricted here, same
	// as canCreateGroup already treats them.
	if userUsecase.CallerHasRole(currentUser, userModel.ROLE_GIDEON) && !userUsecase.CallerHasRole(currentUser, userModel.ROLE_ADMIN) {
		for _, userID := range request.UserIDs {
			if userID != 0 && userID != currentUser.ID {
				if err := authorizeDirectChatTarget(currentUser, userID); err != nil {
					return ConversationSummary{}, err
				}
			}
		}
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
		member, err := userrepo.GetUserById(userID)
		if err != nil {
			return ConversationSummary{}, err
		}
		if err := userrepo.EnsureAccountActive(member); err != nil {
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
