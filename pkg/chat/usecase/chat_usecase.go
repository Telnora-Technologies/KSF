package usecase

import (
	"fmt"
	"log"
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
//   - Team leads additionally reach up: every Admin, plus the Gideon(s) of
//     the active operation(s) they're rostered on - owner decision, chain of
//     command should go both ways for a lead, not just down to their team -
//     plus the other team leads of those same active operation(s).
//
// On no active operation and no team, the result is empty, not everyone —
// matching "no operation, no report": chat needs an operation link too.
// VisibleUserIds is who currentUser may see presence (online dots) for: the same
// people the chat directory offers. scoped=false means everybody (Admin, M&E).
func VisibleUserIds(currentUser userModel.Users) (ids []uint, scoped bool, err error) {
	return chatDirectoryUserIds(currentUser)
}

func chatDirectoryUserIds(currentUser userModel.Users) (ids []uint, scoped bool, err error) {
	if userUsecase.CallerHasRole(currentUser, userModel.ROLE_ADMIN) {
		return nil, false, nil
	}
	// Owner decision 2026-10-05: M&E may chat with everybody, as Admin can.
	if userUsecase.CallerHasRole(currentUser, userModel.ROLE_MONITORING) {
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
		if err != nil {
			return nil, true, err
		}
		// ...and Admin and M&E, who they report to (owner decision 2026-10-05).
		above, err := chatUserIdsWithRoles(userModel.ROLE_ADMIN, userModel.ROLE_MONITORING)
		if err != nil {
			return nil, true, err
		}
		return append(ids, above...), true, nil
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

	// Owner decision 2026-10-05: everybody in Access Control, Quick Response,
	// Surveillance, Traffic Unit and Crowd Control can chat with one another across
	// teams, on the same running operation - and, for them, the operation's Gideon,
	// every Admin and every M&E.
	if fieldOps, err := specialRolesUsecase.GetActiveFieldRosterOperationIds(currentUser.ID); err != nil {
		return nil, true, err
	} else if len(fieldOps) > 0 {
		fieldIds, err := specialRolesUsecase.GetFieldUserIdsOnOperations(fieldOps)
		if err != nil {
			return nil, true, err
		}
		var opGideons []uint
		if err := database.GetDB().Model(&operationsModel.Operations{}).
			Where("id IN ? AND status = ? AND gideon_id <> 0", fieldOps, operationsModel.OperationStatusActive).
			Distinct().Pluck("gideon_id", &opGideons).Error; err != nil {
			return nil, true, exception.HandleDBError(err)
		}
		above, err := chatUserIdsWithRoles(userModel.ROLE_ADMIN, userModel.ROLE_MONITORING)
		if err != nil {
			return nil, true, err
		}
		for _, id := range append(append(fieldIds, opGideons...), above...) {
			if !seen[id] {
				seen[id] = true
				out = append(out, id)
			}
		}
	}

	if len(led) > 0 {
		var adminIds []uint
		if err := database.GetDB().Table("user_roles").
			Joins("JOIN roles ON roles.id = user_roles.role_id").
			Where("roles.name = ?", userModel.ROLE_ADMIN).
			Distinct().
			Pluck("user_roles.user_id", &adminIds).Error; err != nil {
			return nil, true, exception.HandleDBError(err)
		}

		opIds, err := specialRolesUsecase.GetActiveRosterOperationIds(currentUser.ID)
		if err != nil {
			return nil, true, err
		}
		var gideonIds []uint
		if len(opIds) > 0 {
			if err := database.GetDB().Model(&operationsModel.Operations{}).
				Where("id IN ? AND status = ? AND gideon_id <> 0", opIds, operationsModel.OperationStatusActive).
				Distinct().
				Pluck("gideon_id", &gideonIds).Error; err != nil {
				return nil, true, exception.HandleDBError(err)
			}
		}

		// Owner decision 2026-10-03: a team lead can also reach the OTHER team
		// leads working the same active operation(s), not only their own team -
		// previously another team's lead simply did not appear in the list.
		peerLeadIds, err := specialRolesUsecase.GetLeadUserIdsOnOperations(opIds)
		if err != nil {
			return nil, true, err
		}

		for _, id := range append(append(adminIds, gideonIds...), peerLeadIds...) {
			if !seen[id] {
				seen[id] = true
				out = append(out, id)
			}
		}
	}

	return out, true, nil
}

// GetConversations answers "what are my chats" - polled by every signed-in
// phone every 15 seconds, so this is one of the busiest calls in the app.
// It used to build each conversation's summary one at a time (a loop over
// every conversation, each doing 5+ of its own queries, one of them itself
// looping over every member to fetch their roles) - for a handful of
// conversations with real membership sizes that was hundreds of separate
// SQL statements for a single poll. This batches every one of those steps
// into a small, fixed number of queries regardless of how many conversations
// or members there are.
func GetConversations(currentUser userModel.Users) ([]ConversationSummary, error) {
	db := database.GetDB()

	var memberships []chatModel.ChatConversationMember
	if err := db.
		Preload("Conversation").
		Preload("Conversation.Members.User").
		Where("user_id = ?", currentUser.ID).
		Find(&memberships).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	if len(memberships) == 0 {
		return []ConversationSummary{}, nil
	}

	convIDs := make([]uint, 0, len(memberships))
	membershipByConv := make(map[uint]chatModel.ChatConversationMember, len(memberships))
	for _, m := range memberships {
		if m.Conversation == nil {
			continue
		}
		// E5b: an archived conversation (its linked operation has ended)
		// drops out of the normal chat list - its messages are never
		// deleted, just no longer surfaced as an active conversation to chat in.
		if m.Conversation.IsArchived {
			continue
		}
		convIDs = append(convIDs, m.ConversationID)
		membershipByConv[m.ConversationID] = m
	}

	unreadByConv := attachUnreadCounts(db, convIDs, currentUser.ID, membershipByConv)
	lastMessageByConv := attachLastMessages(db, convIDs)

	// A chat this person deleted stays out of their list until a newer message arrives.
	visibleIDs := make([]uint, 0, len(convIDs))
	for _, id := range convIDs {
		if cleared := membershipByConv[id].ClearedAt; cleared != nil && !hasMessageAfter(db, id, *cleared) {
			continue
		}
		visibleIDs = append(visibleIDs, id)
	}
	convIDs = visibleIDs

	// Every member's roles, across every conversation, in one batch - the
	// original per-member-per-conversation GetRoles() calls were the largest
	// single share of the query count this fix closes.
	memberUserByID := make(map[uint]*userModel.Users)
	for _, convID := range convIDs {
		conversation := membershipByConv[convID].Conversation
		if conversation == nil {
			continue
		}
		for i := range conversation.Members {
			if u := conversation.Members[i].User; u != nil {
				memberUserByID[u.ID] = u
			}
		}
	}
	memberUsers := make([]userModel.Users, 0, len(memberUserByID))
	for _, u := range memberUserByID {
		memberUsers = append(memberUsers, *u)
	}
	memberUsers = userUsecase.AttachUserRoles(memberUsers)
	rolesByUserID := make(map[uint][]userModel.UserRoles, len(memberUsers))
	for _, u := range memberUsers {
		rolesByUserID[u.ID] = u.Roles
	}

	summaries := make([]ConversationSummary, 0, len(convIDs))
	for _, convID := range convIDs {
		membership := membershipByConv[convID]
		conversation := membership.Conversation
		if conversation == nil {
			continue
		}

		chatUsers := make([]ChatUser, 0, len(conversation.Members))
		for _, member := range conversation.Members {
			if member.User == nil {
				continue
			}
			u := *member.User
			u.Roles = rolesByUserID[u.ID]
			chatUsers = append(chatUsers, formatChatUser(u))
		}

		summaries = append(summaries, ConversationSummary{
			ID:            conversation.ID,
			Type:          conversation.Type,
			Name:          conversation.Name,
			CreatedAt:     conversation.CreatedAt,
			UpdatedAt:     conversation.UpdatedAt,
			LastMessageAt: conversation.LastMessageAt,
			UnreadCount:   unreadByConv[convID],
			LastReadAt:    membership.LastReadAt,
			Members:       chatUsers,
			LastMessage:   lastMessageByConv[convID],
		})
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

// attachUnreadCounts counts, in one query instead of one per conversation,
// how many messages in each conversation the current user hasn't read yet
// (sent by someone else, after their own last-read time for THAT specific
// conversation - each conversation has its own cutoff). Pulls every
// candidate row from the earliest cutoff across all of them, then applies
// each conversation's own exact cutoff in memory.
func attachUnreadCounts(db *gorm.DB, convIDs []uint, currentUserID uint, membershipByConv map[uint]chatModel.ChatConversationMember) map[uint]int64 {
	result := make(map[uint]int64, len(convIDs))
	if len(convIDs) == 0 {
		return result
	}

	query := db.Model(&chatModel.ChatMessage{}).
		Where("conversation_id IN ? AND sender_id <> ?", convIDs, currentUserID)

	var noFloor bool
	var earliest *time.Time
	for _, id := range convIDs {
		lastReadAt := membershipByConv[id].LastReadAt
		if lastReadAt == nil {
			noFloor = true
			break
		}
		if earliest == nil || lastReadAt.Before(*earliest) {
			earliest = lastReadAt
		}
	}
	if !noFloor && earliest != nil {
		query = query.Where("created_at > ?", *earliest)
	}

	var rows []struct {
		ConversationID uint
		CreatedAt      time.Time
	}
	if err := query.Select("conversation_id, created_at").Scan(&rows).Error; err != nil {
		log.Println("attachUnreadCounts: failed to batch-load unread messages:", err)
		return result
	}

	for _, row := range rows {
		lastReadAt := membershipByConv[row.ConversationID].LastReadAt
		if lastReadAt != nil && !row.CreatedAt.After(*lastReadAt) {
			continue
		}
		result[row.ConversationID]++
	}
	return result
}

// attachLastMessages fetches the single most recent message for every
// conversation in two queries total (one to find each conversation's latest
// timestamp, one to fetch exactly those rows) instead of one query per
// conversation, then batch-attaches each message's sender the same way (one
// query for every sender needed, not one per message).
func attachLastMessages(db *gorm.DB, convIDs []uint) map[uint]*chatModel.ChatMessage {
	result := make(map[uint]*chatModel.ChatMessage, len(convIDs))
	if len(convIDs) == 0 {
		return result
	}

	var maxRows []struct {
		ConversationID uint
		MaxCreatedAt   time.Time
	}
	if err := db.Model(&chatModel.ChatMessage{}).
		Select("conversation_id, MAX(created_at) AS max_created_at").
		Where("conversation_id IN ?", convIDs).
		Group("conversation_id").
		Scan(&maxRows).Error; err != nil {
		log.Println("attachLastMessages: failed to find latest message times:", err)
		return result
	}
	if len(maxRows) == 0 {
		return result
	}

	// Exact (conversation_id, created_at) pairs, OR'd together, so a shared
	// timestamp between two different conversations can never cross-match -
	// each condition only matches its own conversation's own latest row.
	query := db.Model(&chatModel.ChatMessage{})
	for i, row := range maxRows {
		cond := db.Where("conversation_id = ? AND created_at = ?", row.ConversationID, row.MaxCreatedAt)
		if i == 0 {
			query = query.Where(cond)
		} else {
			query = query.Or(cond)
		}
	}
	var messages []chatModel.ChatMessage
	if err := query.Find(&messages).Error; err != nil {
		log.Println("attachLastMessages: failed to load latest messages:", err)
		return result
	}

	senderIDs := make([]uint, 0, len(messages))
	seenSender := make(map[uint]bool, len(messages))
	for _, msg := range messages {
		if !seenSender[msg.SenderID] {
			seenSender[msg.SenderID] = true
			senderIDs = append(senderIDs, msg.SenderID)
		}
	}
	sendersByID := make(map[uint]userModel.Users, len(senderIDs))
	if len(senderIDs) > 0 {
		var senders []userModel.Users
		if err := db.Where("id IN ?", senderIDs).Find(&senders).Error; err != nil {
			log.Println("attachLastMessages: failed to batch-load senders:", err)
		}
		for _, s := range senders {
			sendersByID[s.ID] = s
		}
	}

	for i := range messages {
		msg := messages[i]
		if sender, ok := sendersByID[msg.SenderID]; ok {
			senderCopy := sender
			msg.Sender = &senderCopy
		}
		msgCopy := msg
		result[msg.ConversationID] = &msgCopy
	}
	return result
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
		return ConversationSummary{}, fmt.Errorf("only admin, gideon, unit head, and a currently active team lead can create group chats")
	}
	// Everyone except Admin can only put into a group the people they could chat
	// with directly - a Gideon and (since the 2026-10-06 audit) a team lead alike;
	// before, a team lead's group had no check at all and could add anybody.
	if !userUsecase.CallerHasRole(currentUser, userModel.ROLE_ADMIN) {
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

	// E5b: an operation link is optional, and only ever set deliberately by
	// the creator — a real, currently-active operation must exist, so this
	// group can't be silently tied to a made-up or already-ended one.
	if request.OperationID != nil && *request.OperationID != 0 {
		var op operationsModel.Operations
		if err := database.GetDB().Select("id", "status").First(&op, *request.OperationID).Error; err != nil {
			return ConversationSummary{}, fmt.Errorf("invalid operation id")
		}
		if op.Status != operationsModel.OperationStatusActive {
			return ConversationSummary{}, fmt.Errorf("this operation is not active, so a new chat can't be linked to it")
		}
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
		OperationId:   request.OperationID,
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

// hasMessageAfter says whether anyone has written in the chat since the given moment.
// Used for chats a person deleted: they stay out of that person's list until it is true.
func hasMessageAfter(db *gorm.DB, conversationID uint, since time.Time) bool {
	var count int64
	if err := db.Model(&chatModel.ChatMessage{}).
		Where("conversation_id = ? AND created_at > ?", conversationID, since).
		Count(&count).Error; err != nil {
		return false
	}
	return count > 0
}

func GetMessages(currentUser userModel.Users, conversationID uint) ([]MessageView, error) {
	repo := chatRepo.NewChatRepository(database.GetDB())

	// Verify user is member of conversation
	member, err := repo.GetMembershipByConversationAndUserID(conversationID, currentUser.ID)
	if err != nil {
		return nil, exception.HandleDBError(err)
	}

	messages, err := repo.GetMessagesByConversationID(conversationID)
	if err != nil {
		return nil, exception.HandleDBError(err)
	}

	// Someone who deleted this chat only sees what was said after they deleted it.
	if member.ClearedAt != nil {
		kept := messages[:0]
		for _, m := range messages {
			if m.CreatedAt.After(*member.ClearedAt) {
				kept = append(kept, m)
			}
		}
		messages = kept
	}

	// The "seen" information is worked out from the members' last-read times and
	// attached to the asker's own messages only (see chat_seen.go).
	members, err := repo.GetConversationMembers(conversationID)
	if err != nil {
		return nil, exception.HandleDBError(err)
	}

	return buildMessageViews(currentUser.ID, messages, members), nil
}

// DeleteConversation removes a chat from THIS person's own list only - nobody else's
// copy changes and no message is erased. The chat comes back for them only when someone
// sends a newer message, and then shows just the newer messages.
func DeleteConversation(currentUser userModel.Users, conversationID uint) error {
	repo := chatRepo.NewChatRepository(database.GetDB())

	member, err := repo.GetMembershipByConversationAndUserID(conversationID, currentUser.ID)
	if err != nil {
		return exception.HandleDBError(err)
	}

	now := time.Now()
	if err := database.GetDB().Model(&chatModel.ChatConversationMember{}).
		Where("id = ?", member.ID).
		Updates(map[string]interface{}{"cleared_at": now, "last_read_at": now}).Error; err != nil {
		return exception.HandleDBError(err)
	}
	return nil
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

	// Forward only, never into the future. MarkConversationReadWithEvent is the
	// variant that also says whether the other members should be told.
	_, err = advanceRead(repo, currentUser, member, time.Now())
	return err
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
	// A chat this person deleted shows no older message as its latest one.
	if membership.ClearedAt != nil && lastMessage != nil && !lastMessage.CreatedAt.After(*membership.ClearedAt) {
		lastMessage = nil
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
		if role.Role.Name == userModel.ROLE_ADMIN || role.Role.Name == userModel.ROLE_GIDEON {
			return true
		}
	}
	// A currently-active Team Lead gets the same group-chat privilege a
	// permanent Unit Head used to have, same pairing already used for
	// broadcasts (Broadcast_usecase.go's CanCreateBroadcast).
	isLead, err := specialRolesUsecase.IsCurrentlyATeamLead(user.ID)
	if err != nil {
		return false
	}
	return isLead
}

func canonicalPair(a, b uint) (uint, uint) {
	if a < b {
		return a, b
	}
	return b, a
}

// chatUserIdsWithRoles: every account holding any of the named roles.
func chatUserIdsWithRoles(roles ...userModel.Role) ([]uint, error) {
	var ids []uint
	if err := database.GetDB().Table("user_roles").
		Joins("JOIN roles ON roles.id = user_roles.role_id").
		Where("roles.name IN ?", roles).
		Distinct().
		Pluck("user_roles.user_id", &ids).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	return ids, nil
}