package usecase

// Deleting a chat removes it from ONE person's list only: the other person keeps it,
// nothing is erased, and it only comes back for the first person when a newer message
// arrives, showing just the newer messages.

import (
	"testing"
	"time"

	chatModel "github.com/ksf-service/pkg/chat/model"
	"github.com/stretchr/testify/require"
)

func TestDeleteConversation_RemovesItOnlyFromTheDeletersList(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "del_alice")
	bob := seedChatUser(t, db, "del_bob")
	conv := seedConversation(t, db, "direct", alice.ID, false, alice.ID, bob.ID)
	old := time.Now().Add(-time.Hour)
	require.NoError(t, db.Create(&chatModel.ChatMessage{ConversationID: conv.ID, SenderID: bob.ID, Message: "old", CreatedAt: old}).Error)

	require.NoError(t, DeleteConversation(alice, conv.ID))

	aliceList, err := GetConversations(alice)
	require.NoError(t, err)
	require.NotContains(t, summaryIDs(aliceList), conv.ID, "the deleter no longer sees the chat")
	bobList, err := GetConversations(bob)
	require.NoError(t, err)
	require.Contains(t, summaryIDs(bobList), conv.ID, "the other person keeps their copy")

	var count int64
	db.Model(&chatModel.ChatMessage{}).Where("conversation_id = ?", conv.ID).Count(&count)
	require.EqualValues(t, 1, count, "no message is erased")
}

func TestDeleteConversation_ComesBackOnNewMessageAndHidesOldOnes(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "back_alice")
	bob := seedChatUser(t, db, "back_bob")
	conv := seedConversation(t, db, "direct", alice.ID, false, alice.ID, bob.ID)
	require.NoError(t, db.Create(&chatModel.ChatMessage{ConversationID: conv.ID, SenderID: bob.ID, Message: "before delete", CreatedAt: time.Now().Add(-time.Hour)}).Error)
	require.NoError(t, DeleteConversation(alice, conv.ID))

	time.Sleep(10 * time.Millisecond)
	require.NoError(t, db.Create(&chatModel.ChatMessage{ConversationID: conv.ID, SenderID: bob.ID, Message: "after delete", CreatedAt: time.Now()}).Error)

	list, err := GetConversations(alice)
	require.NoError(t, err)
	require.Contains(t, summaryIDs(list), conv.ID, "a newer message brings the chat back")

	msgs, err := GetMessages(alice, conv.ID)
	require.NoError(t, err)
	require.Len(t, msgs, 1)
	require.Equal(t, "after delete", msgs[0].Message, "only messages from after the deletion are shown")
}

func TestDeleteConversation_NonMemberCannotDelete(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "nm_alice")
	bob := seedChatUser(t, db, "nm_bob")
	carol := seedChatUser(t, db, "nm_carol")
	conv := seedConversation(t, db, "direct", alice.ID, false, alice.ID, bob.ID)

	require.Error(t, DeleteConversation(carol, conv.ID))
}
