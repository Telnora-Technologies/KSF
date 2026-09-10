package repository

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	chatModel "github.com/ksf-service/pkg/chat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
	"gorm.io/driver/sqlite"
)

func setupTestDB(t *testing.T) *gorm.DB {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)

	// Auto migrate models
	err = db.AutoMigrate(
		&userModel.Users{},
		&chatModel.ChatConversation{},
		&chatModel.ChatConversationMember{},
		&chatModel.ChatMessage{},
	)
	require.NoError(t, err)

	return db
}

func createTestUser(t *testing.T, db *gorm.DB, id uint, name string) *userModel.Users {
	email := name + "@test.com"
	user := &userModel.Users{
		ID:        id,
		Firstname: name,
		Lastname:  "User",
		UserName:  name + "_user",
		Email:     &email,
	}
	err := db.Create(user).Error
	require.NoError(t, err)
	return user
}

// ============== Conversation Tests ==============

func TestGetConversationByID(t *testing.T) {
	db := setupTestDB(t)
	repo := NewChatRepository(db)

	user := createTestUser(t, db, 1, "John")
	now := time.Now()

	// Create conversation
	conv := &chatModel.ChatConversation{
		Type:          chatModel.ConversationTypeDirect,
		CreatedByID:   user.ID,
		LastMessageAt: &now,
		DirectUserAID: &user.ID,
		DirectUserBID: &user.ID,
	}
	err := db.Create(conv).Error
	require.NoError(t, err)

	// Test
	retrieved, err := repo.GetConversationByID(conv.ID)
	assert.NoError(t, err)
	assert.NotNil(t, retrieved)
	assert.Equal(t, conv.ID, retrieved.ID)
	assert.Equal(t, chatModel.ConversationTypeDirect, retrieved.Type)
}

func TestGetDirectConversation(t *testing.T) {
	db := setupTestDB(t)
	repo := NewChatRepository(db)

	user1 := createTestUser(t, db, 1, "John")
	user2 := createTestUser(t, db, 2, "Jane")
	now := time.Now()

	// Create direct conversation
	conv := &chatModel.ChatConversation{
		Type:          chatModel.ConversationTypeDirect,
		CreatedByID:   user1.ID,
		LastMessageAt: &now,
		DirectUserAID: &user1.ID,
		DirectUserBID: &user2.ID,
	}
	err := db.Create(conv).Error
	require.NoError(t, err)

	// Test
	retrieved, err := repo.GetDirectConversation(user1.ID, user2.ID)
	assert.NoError(t, err)
	assert.NotNil(t, retrieved)
	assert.Equal(t, conv.ID, retrieved.ID)
}

func TestCreateConversation(t *testing.T) {
	db := setupTestDB(t)
	repo := NewChatRepository(db)

	user := createTestUser(t, db, 1, "John")
	now := time.Now()

	conv := &chatModel.ChatConversation{
		Type:          chatModel.ConversationTypeGroup,
		Name:          "Test Group",
		CreatedByID:   user.ID,
		LastMessageAt: &now,
	}

	err := repo.CreateConversation(conv)
	assert.NoError(t, err)
	assert.NotZero(t, conv.ID)

	// Verify
	retrieved, err := repo.GetConversationByID(conv.ID)
	assert.NoError(t, err)
	assert.Equal(t, "Test Group", retrieved.Name)
}

// ============== Member Tests ==============

func TestGetMembershipByConversationAndUserID(t *testing.T) {
	db := setupTestDB(t)
	repo := NewChatRepository(db)

	user := createTestUser(t, db, 1, "John")
	now := time.Now()

	// Create conversation and member
	conv := &chatModel.ChatConversation{
		Type:          chatModel.ConversationTypeDirect,
		CreatedByID:   user.ID,
		LastMessageAt: &now,
	}
	err := db.Create(conv).Error
	require.NoError(t, err)

	member := &chatModel.ChatConversationMember{
		ConversationID: conv.ID,
		UserID:         user.ID,
		LastReadAt:     &now,
	}
	err = db.Create(member).Error
	require.NoError(t, err)

	// Test
	retrieved, err := repo.GetMembershipByConversationAndUserID(conv.ID, user.ID)
	assert.NoError(t, err)
	assert.NotNil(t, retrieved)
	assert.Equal(t, member.ID, retrieved.ID)
}

func TestAddConversationMembers(t *testing.T) {
	db := setupTestDB(t)
	repo := NewChatRepository(db)

	user1 := createTestUser(t, db, 1, "John")
	user2 := createTestUser(t, db, 2, "Jane")
	now := time.Now()

	// Create conversation
	conv := &chatModel.ChatConversation{
		Type:          chatModel.ConversationTypeGroup,
		Name:          "Test Group",
		CreatedByID:   user1.ID,
		LastMessageAt: &now,
	}
	err := db.Create(conv).Error
	require.NoError(t, err)

	// Add members
	members := []chatModel.ChatConversationMember{
		{ConversationID: conv.ID, UserID: user1.ID, LastReadAt: &now},
		{ConversationID: conv.ID, UserID: user2.ID},
	}
	err = repo.AddConversationMembers(members)
	assert.NoError(t, err)

	// Verify
	retrieved, err := repo.GetConversationMembers(conv.ID)
	assert.NoError(t, err)
	assert.Len(t, retrieved, 2)
}

func TestUpdateMemberLastRead(t *testing.T) {
	db := setupTestDB(t)
	repo := NewChatRepository(db)

	user := createTestUser(t, db, 1, "John")
	now := time.Now()

	// Create conversation and member
	conv := &chatModel.ChatConversation{
		Type:          chatModel.ConversationTypeDirect,
		CreatedByID:   user.ID,
		LastMessageAt: &now,
	}
	err := db.Create(conv).Error
	require.NoError(t, err)

	member := &chatModel.ChatConversationMember{
		ConversationID: conv.ID,
		UserID:         user.ID,
	}
	err = db.Create(member).Error
	require.NoError(t, err)

	// Update last read
	newTime := now.Add(1 * time.Hour)
	err = repo.UpdateMemberLastRead(member.ID, newTime)
	assert.NoError(t, err)

	// Verify
	retrieved, err := repo.GetMembershipByConversationAndUserID(conv.ID, user.ID)
	assert.NoError(t, err)
	assert.NotNil(t, retrieved.LastReadAt)
	assert.True(t, newTime.Equal(*retrieved.LastReadAt))
}

// ============== Message Tests ==============

func TestCreateMessage(t *testing.T) {
	db := setupTestDB(t)
	repo := NewChatRepository(db)

	user := createTestUser(t, db, 1, "John")
	now := time.Now()

	// Create conversation
	conv := &chatModel.ChatConversation{
		Type:          chatModel.ConversationTypeDirect,
		CreatedByID:   user.ID,
		LastMessageAt: &now,
	}
	err := db.Create(conv).Error
	require.NoError(t, err)

	// Create message
	msg := &chatModel.ChatMessage{
		ConversationID: conv.ID,
		SenderID:       user.ID,
		Message:        "Hello World",
	}
	err = repo.CreateMessage(msg)
	assert.NoError(t, err)
	assert.NotZero(t, msg.ID)
}

func TestGetMessagesByConversationID(t *testing.T) {
	db := setupTestDB(t)
	repo := NewChatRepository(db)

	user := createTestUser(t, db, 1, "John")
	now := time.Now()

	// Create conversation
	conv := &chatModel.ChatConversation{
		Type:          chatModel.ConversationTypeDirect,
		CreatedByID:   user.ID,
		LastMessageAt: &now,
	}
	err := db.Create(conv).Error
	require.NoError(t, err)

	// Create multiple messages
	for i := 1; i <= 3; i++ {
		msg := &chatModel.ChatMessage{
			ConversationID: conv.ID,
			SenderID:       user.ID,
			Message:        "Message " + string(rune('0'+i)),
		}
		err := db.Create(msg).Error
		require.NoError(t, err)
	}

	// Test
	messages, err := repo.GetMessagesByConversationID(conv.ID)
	assert.NoError(t, err)
	assert.Len(t, messages, 3)
}

func TestCountUnreadMessages(t *testing.T) {
	db := setupTestDB(t)
	repo := NewChatRepository(db)

	user1 := createTestUser(t, db, 1, "John")
	user2 := createTestUser(t, db, 2, "Jane")
	now := time.Now()

	// Create conversation
	conv := &chatModel.ChatConversation{
		Type:          chatModel.ConversationTypeDirect,
		CreatedByID:   user1.ID,
		LastMessageAt: &now,
	}
	err := db.Create(conv).Error
	require.NoError(t, err)

	// Create messages from user1
	for i := 0; i < 2; i++ {
		msg := &chatModel.ChatMessage{
			ConversationID: conv.ID,
			SenderID:       user1.ID,
			Message:        "Test message",
		}
		err := db.Create(msg).Error
		require.NoError(t, err)
	}

	// Count unread (no last read time)
	count, err := repo.CountUnreadMessages(conv.ID, user2.ID, nil)
	assert.NoError(t, err)
	assert.Equal(t, int64(2), count)

	// Count unread with last read time before messages
	pastTime := now.Add(-2 * time.Hour)
	count, err = repo.CountUnreadMessages(conv.ID, user2.ID, &pastTime)
	assert.NoError(t, err)
	assert.Equal(t, int64(2), count)
}

// ============== Batch Operations Tests ==============

func TestCreateConversationWithMembers(t *testing.T) {
	db := setupTestDB(t)
	repo := NewChatRepository(db)

	user1 := createTestUser(t, db, 1, "John")
	user2 := createTestUser(t, db, 2, "Jane")
	now := time.Now()

	conv := &chatModel.ChatConversation{
		Type:          chatModel.ConversationTypeGroup,
		Name:          "Test Group",
		CreatedByID:   user1.ID,
		LastMessageAt: &now,
	}

	members := []chatModel.ChatConversationMember{
		{ConversationID: conv.ID, UserID: user1.ID, LastReadAt: &now},
		{ConversationID: conv.ID, UserID: user2.ID},
	}

	err := repo.CreateConversationWithMembers(conv, members)
	assert.NoError(t, err)
	assert.NotZero(t, conv.ID)

	// Verify
	retrieved, err := repo.GetConversationByID(conv.ID)
	assert.NoError(t, err)
	assert.Equal(t, "Test Group", retrieved.Name)

	retrievedMembers, err := repo.GetConversationMembers(conv.ID)
	assert.NoError(t, err)
	assert.Len(t, retrievedMembers, 2)
}

func TestSendMessageWithUpdate(t *testing.T) {
	db := setupTestDB(t)
	repo := NewChatRepository(db)

	user := createTestUser(t, db, 1, "John")
	now := time.Now()

	// Create conversation and member
	conv := &chatModel.ChatConversation{
		Type:          chatModel.ConversationTypeDirect,
		CreatedByID:   user.ID,
		LastMessageAt: &now,
	}
	err := db.Create(conv).Error
	require.NoError(t, err)

	member := &chatModel.ChatConversationMember{
		ConversationID: conv.ID,
		UserID:         user.ID,
	}
	err = db.Create(member).Error
	require.NoError(t, err)

	// Send message
	msg := &chatModel.ChatMessage{
		ConversationID: conv.ID,
		SenderID:       user.ID,
		Message:        "Test message",
	}

	err = repo.SendMessageWithUpdate(msg, conv.ID, member.ID)
	assert.NoError(t, err)
	assert.NotZero(t, msg.ID)

	// Verify message created
	retrieved, err := repo.GetLastMessage(conv.ID)
	assert.NoError(t, err)
	assert.Equal(t, msg.Message, retrieved.Message)

	// Verify member last_read_at updated
	updatedMember, err := repo.GetMembershipByConversationAndUserID(conv.ID, user.ID)
	assert.NoError(t, err)
	assert.NotNil(t, updatedMember.LastReadAt)
}
