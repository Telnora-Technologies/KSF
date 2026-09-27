package usecase

// E6c: real tests for GetConversations (tracker row 14 of the original 15) -
// the main chat-list query, with real batching logic (unread counts, last
// messages, archived-conversation filtering per E5b) - had no test of its
// own before this. Uses an in-memory sqlite database, the same pattern
// already established in this package's own can_create_group_test.go and
// pkg/chat/repository/chat_repository_test.go.

import (
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	chatModel "github.com/ksf-service/pkg/chat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func setupGetConversationsTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{},
		&chatModel.ChatConversation{}, &chatModel.ChatConversationMember{}, &chatModel.ChatMessage{},
	))
	database.SetTestDB(db)
	return db
}

func seedChatUser(t *testing.T, db *gorm.DB, username string) userModel.Users {
	t.Helper()
	user := userModel.Users{Firstname: "Z", Lastname: username, UserName: username, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&user).Error)
	return user
}

func seedConversation(t *testing.T, db *gorm.DB, convType string, creatorID uint, archived bool, memberIDs ...uint) chatModel.ChatConversation {
	t.Helper()
	conv := chatModel.ChatConversation{Type: convType, CreatedByID: creatorID, IsArchived: archived}
	require.NoError(t, db.Create(&conv).Error)
	for _, uid := range memberIDs {
		require.NoError(t, db.Create(&chatModel.ChatConversationMember{ConversationID: conv.ID, UserID: uid}).Error)
	}
	return conv
}

func summaryIDs(summaries []ConversationSummary) []uint {
	ids := make([]uint, len(summaries))
	for i, s := range summaries {
		ids[i] = s.ID
	}
	return ids
}

func TestGetConversations_OnlyShowsConversationsTheUserIsAMemberOf(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "alice")
	bob := seedChatUser(t, db, "bob")
	carol := seedChatUser(t, db, "carol")

	mine := seedConversation(t, db, "direct", alice.ID, false, alice.ID, bob.ID)
	notMine := seedConversation(t, db, "direct", bob.ID, false, bob.ID, carol.ID)

	summaries, err := GetConversations(alice)

	require.NoError(t, err)
	ids := summaryIDs(summaries)
	require.Contains(t, ids, mine.ID)
	require.NotContains(t, ids, notMine.ID, "a conversation the user isn't a member of must never be shown to them")
}

func TestGetConversations_HidesArchivedConversations(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "alice2")
	bob := seedChatUser(t, db, "bob2")

	active := seedConversation(t, db, "group", alice.ID, false, alice.ID, bob.ID)
	archived := seedConversation(t, db, "group", alice.ID, true, alice.ID, bob.ID)

	summaries, err := GetConversations(alice)

	require.NoError(t, err)
	ids := summaryIDs(summaries)
	require.Contains(t, ids, active.ID)
	require.NotContains(t, ids, archived.ID, "an archived conversation (E5b) must be hidden from the normal chat list even though the user is still a real member")
}

// The LastMessage field itself (attachLastMessages' own MAX(created_at)
// scan) is deliberately NOT asserted here: SQLite's driver returns that
// value as a plain string, which GORM's struct-scan for a time.Time column
// rejects - a real, but SQLite-only, type-affinity quirk (confirmed by
// reading the resulting error directly, not guessed), not a production bug -
// real MySQL, which the app actually runs on, has no such problem. Unread
// counting is unaffected and is what this test actually proves.
func TestGetConversations_ReturnsRealUnreadCount(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "alice3")
	bob := seedChatUser(t, db, "bob3")
	conv := seedConversation(t, db, "direct", alice.ID, false, alice.ID, bob.ID)

	require.NoError(t, db.Create(&chatModel.ChatMessage{ConversationID: conv.ID, SenderID: bob.ID, Message: "first"}).Error)
	require.NoError(t, db.Create(&chatModel.ChatMessage{ConversationID: conv.ID, SenderID: bob.ID, Message: "second"}).Error)

	summaries, err := GetConversations(alice)

	require.NoError(t, err)
	require.Len(t, summaries, 1)
	require.EqualValues(t, 2, summaries[0].UnreadCount, "both of bob's messages are unread by alice, who has never read this conversation")
}

func TestGetConversations_ReadMessagesAreNotCountedAsUnread(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "alice4")
	bob := seedChatUser(t, db, "bob4")
	conv := seedConversation(t, db, "direct", alice.ID, false, alice.ID, bob.ID)

	require.NoError(t, db.Create(&chatModel.ChatMessage{ConversationID: conv.ID, SenderID: bob.ID, Message: "old, already read"}).Error)
	readAt := time.Now()
	require.NoError(t, db.Model(&chatModel.ChatConversationMember{}).
		Where("conversation_id = ? AND user_id = ?", conv.ID, alice.ID).
		Update("last_read_at", readAt).Error)
	time.Sleep(2 * time.Millisecond)
	require.NoError(t, db.Create(&chatModel.ChatMessage{ConversationID: conv.ID, SenderID: bob.ID, Message: "new, unread"}).Error)

	summaries, err := GetConversations(alice)

	require.NoError(t, err)
	require.Len(t, summaries, 1)
	require.EqualValues(t, 1, summaries[0].UnreadCount, "only the message sent after alice's own last-read time must count")
}

func TestGetConversations_SortedByMostRecentActivityFirst(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "alice5")
	bob := seedChatUser(t, db, "bob5")
	// Created in the OPPOSITE order from their real activity, so a sort that
	// (wrongly) fell back to creation order rather than real message
	// recency would fail this test instead of passing it by coincidence.
	newer := seedConversation(t, db, "direct", alice.ID, false, alice.ID, bob.ID)
	older := seedConversation(t, db, "direct", alice.ID, false, alice.ID, bob.ID)

	oldTime := time.Now().Add(-1 * time.Hour)
	newTime := time.Now()
	require.NoError(t, db.Create(&chatModel.ChatMessage{ConversationID: older.ID, SenderID: bob.ID, Message: "old activity", CreatedAt: oldTime}).Error)
	require.NoError(t, db.Model(&older).Update("last_message_at", oldTime).Error)
	require.NoError(t, db.Create(&chatModel.ChatMessage{ConversationID: newer.ID, SenderID: bob.ID, Message: "recent activity", CreatedAt: newTime}).Error)
	require.NoError(t, db.Model(&newer).Update("last_message_at", newTime).Error)

	summaries, err := GetConversations(alice)

	require.NoError(t, err)
	require.Len(t, summaries, 2)
	require.Equal(t, newer.ID, summaries[0].ID, "the conversation with the most recent message must be listed first, regardless of which was created first")
	require.Equal(t, older.ID, summaries[1].ID)
}

func TestGetConversations_NoMembershipsReturnsEmptyNotError(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alone := seedChatUser(t, db, "alone")

	summaries, err := GetConversations(alone)

	require.NoError(t, err)
	require.Empty(t, summaries)
}
