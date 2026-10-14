package repository

import (
	"fmt"
	"time"

	chatModel "github.com/ksf-service/pkg/chat/model"
	"gorm.io/gorm"
)

// ChatRepository defines database operations for chat entities
type ChatRepository interface {
	// Conversation operations
	GetConversationByID(id uint) (*chatModel.ChatConversation, error)
	GetConversationsByUserID(userID uint) ([]chatModel.ChatConversation, error)
	GetDirectConversation(userAID, userBID uint) (*chatModel.ChatConversation, error)
	CreateConversation(conversation *chatModel.ChatConversation) error
	UpdateConversation(conversation *chatModel.ChatConversation) error

	// Member operations
	GetMembershipByConversationAndUserID(conversationID, userID uint) (*chatModel.ChatConversationMember, error)
	GetConversationMembers(conversationID uint) ([]chatModel.ChatConversationMember, error)
	AddConversationMembers(members []chatModel.ChatConversationMember) error
	UpdateMemberLastRead(memberID uint, lastReadAt time.Time) error
	// AdvanceMemberLastRead moves last_read_at forward only, never backward and never
	// into the future. moved is true only when the stored value really changed.
	AdvanceMemberLastRead(memberID uint, readAt time.Time) (newReadAt time.Time, moved bool, err error)

	// Message operations
	GetMessagesByConversationID(conversationID uint) ([]chatModel.ChatMessage, error)
	GetLastMessage(conversationID uint) (*chatModel.ChatMessage, error)
	CreateMessage(message *chatModel.ChatMessage) error
	CountUnreadMessages(conversationID, userID uint, lastReadAt *time.Time) (int64, error)

	// Batch operations with transactions
	CreateConversationWithMembers(conversation *chatModel.ChatConversation, members []chatModel.ChatConversationMember) error
	SendMessageWithUpdate(message *chatModel.ChatMessage, conversationID uint, memberID uint) error
}

type chatRepository struct {
	db *gorm.DB
}

// NewChatRepository creates a new chat repository
func NewChatRepository(db *gorm.DB) ChatRepository {
	return &chatRepository{db: db}
}

// ============== Conversation Operations ==============

func (r *chatRepository) GetConversationByID(id uint) (*chatModel.ChatConversation, error) {
	var conversation chatModel.ChatConversation
	if err := r.db.Preload("Members.User").Preload("CreatedBy").First(&conversation, id).Error; err != nil {
		return nil, err
	}
	return &conversation, nil
}

func (r *chatRepository) GetConversationsByUserID(userID uint) ([]chatModel.ChatConversation, error) {
	var memberships []chatModel.ChatConversationMember
	fmt.Printf("[ChatRepo] GetConversationsByUserID: Looking for memberships for user %d\n", userID)
	
	if err := r.db.
		Preload("Conversation").
		Preload("Conversation.Members.User").
		Preload("Conversation.CreatedBy").
		Where("user_id = ?", userID).
		Find(&memberships).Error; err != nil {
		fmt.Printf("[ChatRepo] GetConversationsByUserID: Query error - %v\n", err)
		return nil, err
	}

	fmt.Printf("[ChatRepo] GetConversationsByUserID: Found %d memberships\n", len(memberships))
	for i, m := range memberships {
		fmt.Printf("[ChatRepo]   Membership %d: ConversationID=%d, UserID=%d\n", i, m.ConversationID, m.UserID)
	}

	conversations := make([]chatModel.ChatConversation, 0, len(memberships))
	for _, membership := range memberships {
		if membership.Conversation != nil {
			fmt.Printf("[ChatRepo]   Adding conversation %d (type=%s)\n", membership.Conversation.ID, membership.Conversation.Type)
			conversations = append(conversations, *membership.Conversation)
		}
	}
	fmt.Printf("[ChatRepo] GetConversationsByUserID: Returning %d conversations\n", len(conversations))
	return conversations, nil
}

func (r *chatRepository) GetDirectConversation(userAID, userBID uint) (*chatModel.ChatConversation, error) {
	var conversation chatModel.ChatConversation
	if err := r.db.
		Preload("Members.User").
		Where("type = ? AND direct_user_a_id = ? AND direct_user_b_id = ?",
			chatModel.ConversationTypeDirect, userAID, userBID).
		First(&conversation).Error; err != nil {
		return nil, err
	}
	return &conversation, nil
}

func (r *chatRepository) CreateConversation(conversation *chatModel.ChatConversation) error {
	return r.db.Create(conversation).Error
}

func (r *chatRepository) UpdateConversation(conversation *chatModel.ChatConversation) error {
	return r.db.Save(conversation).Error
}

// ============== Member Operations ==============

func (r *chatRepository) GetMembershipByConversationAndUserID(conversationID, userID uint) (*chatModel.ChatConversationMember, error) {
	var member chatModel.ChatConversationMember
	if err := r.db.Where("conversation_id = ? AND user_id = ?", conversationID, userID).First(&member).Error; err != nil {
		return nil, err
	}
	return &member, nil
}

func (r *chatRepository) GetConversationMembers(conversationID uint) ([]chatModel.ChatConversationMember, error) {
	var members []chatModel.ChatConversationMember
	if err := r.db.Preload("User").Where("conversation_id = ?", conversationID).Find(&members).Error; err != nil {
		return nil, err
	}
	return members, nil
}

func (r *chatRepository) AddConversationMembers(members []chatModel.ChatConversationMember) error {
	return r.db.Create(&members).Error
}

// UpdateMemberLastRead only ever moves last_read_at forward: a stale or repeated
// call can never make people look like they had read less than they already had.
func (r *chatRepository) UpdateMemberLastRead(memberID uint, lastReadAt time.Time) error {
	return r.db.Model(&chatModel.ChatConversationMember{}).
		Where("id = ? AND (last_read_at IS NULL OR last_read_at < ?)", memberID, lastReadAt).
		Update("last_read_at", lastReadAt).Error
}

// AdvanceMemberLastRead is the "seen" version of UpdateMemberLastRead: it also
// refuses a moment in the future (readAt is capped at the server's clock now) and
// tells the caller whether anything actually moved, so a repeat call that changes
// nothing does not tell the other members anything new.
func (r *chatRepository) AdvanceMemberLastRead(memberID uint, readAt time.Time) (time.Time, bool, error) {
	if now := time.Now(); readAt.After(now) {
		readAt = now
	}
	res := r.db.Model(&chatModel.ChatConversationMember{}).
		Where("id = ? AND (last_read_at IS NULL OR last_read_at < ?)", memberID, readAt).
		Update("last_read_at", readAt)
	if res.Error != nil {
		return readAt, false, res.Error
	}
	return readAt, res.RowsAffected > 0, nil
}

// ============== Message Operations ==============

// messageHistoryCap bounds how many messages a single conversation open ever
// loads (E5): this used to load a conversation's ENTIRE history, oldest
// first, every single time it was opened - for a long-lived, busy
// conversation that only gets slower to open over time. Capped to the most
// recent messages, which covers what any real "open a chat" screen needs;
// a real "load older messages" scroll-back feature is a separate, bigger
// frontend change, not attempted here.
const messageHistoryCap = 200

func (r *chatRepository) GetMessagesByConversationID(conversationID uint) ([]chatModel.ChatMessage, error) {
	// Fetch the most recent messageHistoryCap messages (newest first), then
	// reverse to oldest-first before returning - the caller and every
	// existing consumer expect chronological order, unchanged.
	var messages []chatModel.ChatMessage
	// id DESC as a tie-breaker: two messages can share the same created_at
	// at this timestamp column's precision, and id order is real send order.
	if err := r.db.Preload("Sender").
		Where("conversation_id = ?", conversationID).
		Order("created_at DESC, id DESC").
		Limit(messageHistoryCap).
		Find(&messages).Error; err != nil {
		return nil, err
	}
	for i, j := 0, len(messages)-1; i < j; i, j = i+1, j-1 {
		messages[i], messages[j] = messages[j], messages[i]
	}
	return messages, nil
}

func (r *chatRepository) GetLastMessage(conversationID uint) (*chatModel.ChatMessage, error) {
	var message chatModel.ChatMessage
	if err := r.db.Preload("Sender").
		Where("conversation_id = ?", conversationID).
		Order("created_at DESC").
		First(&message).Error; err != nil {
		return nil, err
	}
	return &message, nil
}

func (r *chatRepository) CreateMessage(message *chatModel.ChatMessage) error {
	return r.db.Create(message).Error
}

func (r *chatRepository) CountUnreadMessages(conversationID, userID uint, lastReadAt *time.Time) (int64, error) {
	var count int64
	query := r.db.Model(&chatModel.ChatMessage{}).
		Where("conversation_id = ?", conversationID).
		Where("sender_id <> ?", userID)

	if lastReadAt != nil {
		query = query.Where("created_at > ?", *lastReadAt)
	}

	if err := query.Count(&count).Error; err != nil {
		return 0, err
	}
	return count, nil
}

// ============== Batch Operations with Transactions ==============

func (r *chatRepository) CreateConversationWithMembers(conversation *chatModel.ChatConversation, members []chatModel.ChatConversationMember) error {
	tx := r.db.Begin()

	fmt.Printf("[ChatRepo] CreateConversationWithMembers: Creating conversation (type=%s)\n", conversation.Type)
	if err := tx.Create(conversation).Error; err != nil {
		fmt.Printf("[ChatRepo] CreateConversationWithMembers: Failed to create conversation - %v\n", err)
		tx.Rollback()
		return err
	}
	fmt.Printf("[ChatRepo] CreateConversationWithMembers: Conversation created with ID=%d\n", conversation.ID)

	// Update members with the conversation ID that was just generated
	fmt.Printf("[ChatRepo] CreateConversationWithMembers: Adding %d members\n", len(members))
	for i := range members {
		members[i].ConversationID = conversation.ID
		fmt.Printf("[ChatRepo]   Member %d: UserID=%d, ConversationID=%d\n", i, members[i].UserID, members[i].ConversationID)
	}

	if err := tx.Create(&members).Error; err != nil {
		fmt.Printf("[ChatRepo] CreateConversationWithMembers: Failed to create members - %v\n", err)
		tx.Rollback()
		return err
	}
	fmt.Printf("[ChatRepo] CreateConversationWithMembers: Members created successfully\n")

	if err := tx.Commit().Error; err != nil {
		fmt.Printf("[ChatRepo] CreateConversationWithMembers: Failed to commit transaction - %v\n", err)
		return err
	}

	fmt.Printf("[ChatRepo] CreateConversationWithMembers: Transaction committed successfully\n")
	return nil
}

func (r *chatRepository) SendMessageWithUpdate(message *chatModel.ChatMessage, conversationID uint, memberID uint) error {
	tx := r.db.Begin()
	now := time.Now()

	// Create message
	if err := tx.Create(message).Error; err != nil {
		tx.Rollback()
		return err
	}

	// Update conversation last_message_at and updated_at
	if err := tx.Model(&chatModel.ChatConversation{}).
		Where("id = ?", conversationID).
		Updates(map[string]interface{}{
			"last_message_at": now,
			"updated_at":      now,
		}).Error; err != nil {
		tx.Rollback()
		return err
	}

	// Update member last_read_at (forward only)
	if err := tx.Model(&chatModel.ChatConversationMember{}).
		Where("id = ? AND (last_read_at IS NULL OR last_read_at < ?)", memberID, now).
		Update("last_read_at", now).Error; err != nil {
		tx.Rollback()
		return err
	}

	if err := tx.Commit().Error; err != nil {
		return err
	}

	return nil
}
