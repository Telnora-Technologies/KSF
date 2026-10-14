package usecase

import (
	"fmt"
	"testing"
	"time"

	chatModel "github.com/ksf-service/pkg/chat/model"
	chatRepo "github.com/ksf-service/pkg/chat/repository"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

var seenBase = time.Now().Add(-2 * time.Hour).Truncate(time.Second)

func seedMsg(t *testing.T, db *gorm.DB, convID, senderID uint, text string, at time.Time) chatModel.ChatMessage {
	t.Helper()
	m := chatModel.ChatMessage{ConversationID: convID, SenderID: senderID, Message: text, CreatedAt: at}
	require.NoError(t, db.Create(&m).Error)
	return m
}

func setRead(t *testing.T, db *gorm.DB, convID, userID uint, at *time.Time) {
	t.Helper()
	require.NoError(t, db.Model(&chatModel.ChatConversationMember{}).
		Where("conversation_id = ? AND user_id = ?", convID, userID).
		Update("last_read_at", at).Error)
}

func viewByText(views []MessageView, text string) MessageView {
	for _, v := range views {
		if v.Message == text {
			return v
		}
	}
	return MessageView{}
}

func TestSeen_DirectChat_SeenOnlyOnceTheOtherPersonReadUpToIt(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "seen_a1")
	bob := seedChatUser(t, db, "seen_b1")
	conv := seedConversation(t, db, "direct", alice.ID, false, alice.ID, bob.ID)

	seedMsg(t, db, conv.ID, alice.ID, "m1", seenBase)
	seedMsg(t, db, conv.ID, alice.ID, "m2", seenBase.Add(10*time.Minute))
	seedMsg(t, db, conv.ID, bob.ID, "from bob", seenBase.Add(11*time.Minute))
	readAt := seenBase.Add(5 * time.Minute)
	setRead(t, db, conv.ID, bob.ID, &readAt)

	views, err := GetMessages(alice, conv.ID)
	require.NoError(t, err)

	m1 := viewByText(views, "m1")
	require.NotNil(t, m1.SeenTotal)
	require.Equal(t, 1, *m1.SeenTotal, "a 1-to-1 chat has a total of 1")
	require.Equal(t, 1, *m1.SeenCount)
	require.Len(t, m1.SeenBy, 1)
	require.Equal(t, bob.ID, m1.SeenBy[0].UserID)
	require.True(t, readAt.Equal(m1.SeenBy[0].SeenAt), "seen_at is the time bob read up to")
	require.Empty(t, m1.NotSeenBy)

	m2 := viewByText(views, "m2")
	require.Equal(t, 0, *m2.SeenCount, "bob only read up to minute 5, m2 is later")
	require.Len(t, m2.NotSeenBy, 1)
	require.Empty(t, m2.SeenBy)
}

func TestSeen_OnlyOnOwnMessages_NeverOnOthers(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "seen_a2")
	bob := seedChatUser(t, db, "seen_b2")
	conv := seedConversation(t, db, "direct", alice.ID, false, alice.ID, bob.ID)
	seedMsg(t, db, conv.ID, bob.ID, "from bob", seenBase)
	readAt := seenBase.Add(time.Minute)
	setRead(t, db, conv.ID, alice.ID, &readAt)

	views, err := GetMessages(alice, conv.ID)
	require.NoError(t, err)
	v := viewByText(views, "from bob")
	require.Nil(t, v.SeenCount)
	require.Nil(t, v.SeenTotal)
	require.Empty(t, v.SeenBy)
	require.Empty(t, v.NotSeenBy)
}

func TestSeen_SenderIsNeverCountedAsHavingSeenOrNotSeen(t *testing.T) {
	msg := chatModel.ChatMessage{SenderID: 1, CreatedAt: seenBase}
	read := seenBase.Add(time.Hour)
	count, total, seen, notSeen := computeSeen(msg, []seenMember{
		{UserID: 1, Name: "Sender", LastReadAt: &read},
		{UserID: 2, Name: "Mia", LastReadAt: &read},
	})
	require.Equal(t, 1, total)
	require.Equal(t, 1, count)
	require.Len(t, seen, 1)
	require.Empty(t, notSeen)
}

func TestSeen_Group_SomeThenAll(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "seen_a3")
	bob := seedChatUser(t, db, "seen_b3")
	cara := seedChatUser(t, db, "seen_c3")
	dan := seedChatUser(t, db, "seen_d3")
	conv := seedConversation(t, db, "group", alice.ID, false, alice.ID, bob.ID, cara.ID, dan.ID)
	seedMsg(t, db, conv.ID, alice.ID, "hello all", seenBase)

	r1 := seenBase.Add(time.Minute)
	r2 := seenBase.Add(3 * time.Minute)
	setRead(t, db, conv.ID, bob.ID, &r1)
	setRead(t, db, conv.ID, cara.ID, &r2)

	views, err := GetMessages(alice, conv.ID)
	require.NoError(t, err)
	v := viewByText(views, "hello all")
	require.Equal(t, 3, *v.SeenTotal)
	require.Equal(t, 2, *v.SeenCount)
	require.Len(t, v.SeenBy, 2)
	require.Equal(t, cara.ID, v.SeenBy[0].UserID, "most recent reader first")
	require.Len(t, v.NotSeenBy, 1)
	require.Equal(t, dan.ID, v.NotSeenBy[0].UserID)

	setRead(t, db, conv.ID, dan.ID, &r2)
	views, err = GetMessages(alice, conv.ID)
	require.NoError(t, err)
	v = viewByText(views, "hello all")
	require.Equal(t, 3, *v.SeenCount)
	require.Equal(t, 3, *v.SeenTotal)
	require.Empty(t, v.NotSeenBy)
}

func TestSeen_SuspendedAndDeletedMembersAreLeftOutOfTheTotals(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "seen_a4")
	bob := seedChatUser(t, db, "seen_b4")
	cara := seedChatUser(t, db, "seen_c4")
	dan := seedChatUser(t, db, "seen_d4")
	conv := seedConversation(t, db, "group", alice.ID, false, alice.ID, bob.ID, cara.ID, dan.ID)
	seedMsg(t, db, conv.ID, alice.ID, "x", seenBase)
	r := seenBase.Add(time.Minute)
	setRead(t, db, conv.ID, bob.ID, &r)

	require.NoError(t, db.Model(&userModel.Users{}).Where("id = ?", cara.ID).Update("status", userModel.USER_STATUS_SUSPENDED).Error)
	require.NoError(t, db.Delete(&userModel.Users{}, dan.ID).Error)

	views, err := GetMessages(alice, conv.ID)
	require.NoError(t, err)
	v := viewByText(views, "x")
	require.Equal(t, 1, *v.SeenTotal, "only bob is still an active other member")
	require.Equal(t, 1, *v.SeenCount)
	require.Empty(t, v.NotSeenBy)
}

func TestSeen_HugeGroupListsAreCappedButCountsAreFull(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "seen_a5")
	ids := []uint{alice.ID}
	for i := 0; i < 70; i++ {
		u := seedChatUser(t, db, fmt.Sprintf("seen_big_%d", i))
		ids = append(ids, u.ID)
	}
	conv := seedConversation(t, db, "group", alice.ID, false, ids...)
	seedMsg(t, db, conv.ID, alice.ID, "big", seenBase)
	r := seenBase.Add(time.Minute)
	for _, id := range ids[1:61] { // 60 have seen it, 10 have not
		setRead(t, db, conv.ID, id, &r)
	}

	views, err := GetMessages(alice, conv.ID)
	require.NoError(t, err)
	v := viewByText(views, "big")
	require.Equal(t, 70, *v.SeenTotal)
	require.Equal(t, 60, *v.SeenCount)
	require.Len(t, v.SeenBy, seenListCap)
	require.Len(t, v.NotSeenBy, 10)
}

func TestSeen_NonMemberCannotReadMessages(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "seen_a6")
	bob := seedChatUser(t, db, "seen_b6")
	eve := seedChatUser(t, db, "seen_e6")
	conv := seedConversation(t, db, "direct", alice.ID, false, alice.ID, bob.ID)
	seedMsg(t, db, conv.ID, alice.ID, "private", seenBase)

	_, err := GetMessages(eve, conv.ID)
	require.Error(t, err)
	_, err = MarkConversationReadWithEvent(eve, conv.ID)
	require.Error(t, err)
}

func TestSeen_DeleteForMe_DoesNotCountAsReadingAndStillHidesOldMessages(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "seen_a7")
	bob := seedChatUser(t, db, "seen_b7")
	conv := seedConversation(t, db, "direct", alice.ID, false, alice.ID, bob.ID)
	old := time.Now().Add(-time.Hour)
	seedMsg(t, db, conv.ID, alice.ID, "before delete", old)

	// Bob deletes the chat from his own list without ever reading it.
	require.NoError(t, DeleteConversation(bob, conv.ID))

	views, err := GetMessages(alice, conv.ID)
	require.NoError(t, err)
	v := viewByText(views, "before delete")
	require.Equal(t, 0, *v.SeenCount, "deleting stamps last_read_at but that is not reading")

	// Bob sees nothing from before his delete (delete-for-me unchanged).
	bobViews, err := GetMessages(bob, conv.ID)
	require.NoError(t, err)
	require.Empty(t, bobViews)

	// A newer message he then reads does count.
	time.Sleep(3 * time.Millisecond)
	seedMsg(t, db, conv.ID, alice.ID, "after delete", time.Now())
	time.Sleep(3 * time.Millisecond)
	_, err = MarkConversationReadWithEvent(bob, conv.ID)
	require.NoError(t, err)
	views, err = GetMessages(alice, conv.ID)
	require.NoError(t, err)
	require.Equal(t, 1, *viewByText(views, "after delete").SeenCount)
	require.Equal(t, 0, *viewByText(views, "before delete").SeenCount)
}

func TestSeen_LastReadNeverMovesBackwardOrIntoTheFuture(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "seen_a8")
	bob := seedChatUser(t, db, "seen_b8")
	conv := seedConversation(t, db, "direct", alice.ID, false, alice.ID, bob.ID)
	repo := chatRepo.NewChatRepository(db)
	member, err := repo.GetMembershipByConversationAndUserID(conv.ID, bob.ID)
	require.NoError(t, err)

	t1 := time.Now().Add(-time.Hour)
	at, moved, err := repo.AdvanceMemberLastRead(member.ID, t1)
	require.NoError(t, err)
	require.True(t, moved)
	require.True(t, t1.Equal(at))

	// Backward: ignored.
	_, moved, err = repo.AdvanceMemberLastRead(member.ID, t1.Add(-time.Hour))
	require.NoError(t, err)
	require.False(t, moved)
	// Same moment again: nothing moved.
	_, moved, err = repo.AdvanceMemberLastRead(member.ID, t1)
	require.NoError(t, err)
	require.False(t, moved)
	got, _ := repo.GetMembershipByConversationAndUserID(conv.ID, bob.ID)
	require.True(t, t1.Equal(*got.LastReadAt))

	// Future: capped at the server clock.
	at, moved, err = repo.AdvanceMemberLastRead(member.ID, time.Now().Add(24*time.Hour))
	require.NoError(t, err)
	require.True(t, moved)
	require.False(t, at.After(time.Now()))
	got, _ = repo.GetMembershipByConversationAndUserID(conv.ID, bob.ID)
	require.False(t, got.LastReadAt.After(time.Now()))

	// The older UpdateMemberLastRead is forward-only too.
	before := *got.LastReadAt
	require.NoError(t, repo.UpdateMemberLastRead(member.ID, before.Add(-time.Hour)))
	got, _ = repo.GetMembershipByConversationAndUserID(conv.ID, bob.ID)
	require.True(t, before.Equal(*got.LastReadAt))
}

func TestSeen_ReadEvent_OnlyWhenSomethingNewWasRead(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "seen_a9")
	bob := seedChatUser(t, db, "seen_b9")
	conv := seedConversation(t, db, "direct", alice.ID, false, alice.ID, bob.ID)

	// Nothing to read yet: no event.
	ev, err := MarkConversationReadWithEvent(bob, conv.ID)
	require.NoError(t, err)
	require.Nil(t, ev)

	time.Sleep(3 * time.Millisecond)
	seedMsg(t, db, conv.ID, alice.ID, "hi", time.Now())
	time.Sleep(3 * time.Millisecond)

	ev, err = MarkConversationReadWithEvent(bob, conv.ID)
	require.NoError(t, err)
	require.NotNil(t, ev)
	require.Equal(t, conv.ID, ev.ConversationID)
	require.Equal(t, bob.ID, ev.UserID)
	require.Equal(t, "Z seen_b9", ev.Name)
	require.False(t, ev.ReadAt.After(time.Now()))

	// Opening it again with nothing new: no event.
	time.Sleep(3 * time.Millisecond)
	ev, err = MarkConversationReadWithEvent(bob, conv.ID)
	require.NoError(t, err)
	require.Nil(t, ev)
}

func TestSeen_SendingTellsOthersTheWriterSawTheEarlierMessages(t *testing.T) {
	db := setupGetConversationsTestDB(t)
	alice := seedChatUser(t, db, "seen_a10")
	bob := seedChatUser(t, db, "seen_b10")
	conv := seedConversation(t, db, "direct", alice.ID, false, alice.ID, bob.ID)
	seedMsg(t, db, conv.ID, alice.ID, "question", time.Now().Add(-time.Minute))

	_, ev, err := SendMessageWithReadEvent(bob, conv.ID, chatModel.SendMessageRequest{Message: "answer"})
	require.NoError(t, err)
	require.NotNil(t, ev)
	require.Equal(t, bob.ID, ev.UserID)

	views, err := GetMessages(alice, conv.ID)
	require.NoError(t, err)
	require.Equal(t, 1, *viewByText(views, "question").SeenCount)

	// Bob has nothing unread any more, so his next message tells nobody anything new.
	_, ev, err = SendMessageWithReadEvent(bob, conv.ID, chatModel.SendMessageRequest{Message: "again"})
	require.NoError(t, err)
	require.Nil(t, ev)
}
