package usecase

// "Seen" indicators for chat. A message is SEEN by a member when that member's
// last_read_at is at or after the message's created_at (and the member is not the
// sender). Nothing new is stored: it is all worked out from last_read_at.

import (
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/config/database"
	chatModel "github.com/ksf-service/pkg/chat/model"
	chatRepo "github.com/ksf-service/pkg/chat/repository"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/exception"
)

// seenListCap bounds how many names a single message carries in seen_by and
// not_seen_by, so a very large group cannot make the message list huge. The
// counts (seen_count / seen_total) are always the full numbers.
const seenListCap = 50

// SeenPerson is one member who has seen a message. SeenAt is the time that member
// read the conversation up to (their last_read_at), not necessarily the moment
// they looked at this exact message.
type SeenPerson struct {
	UserID uint      `json:"user_id"`
	Name   string    `json:"name"`
	SeenAt time.Time `json:"seen_at"`
}

// NotSeenPerson is one member who has not seen a message yet.
type NotSeenPerson struct {
	UserID uint   `json:"user_id"`
	Name   string `json:"name"`
}

// MessageView is a chat message as returned to the person asking. The seen fields
// are filled in ONLY for messages the asker sent themselves.
type MessageView struct {
	chatModel.ChatMessage
	SeenCount *int            `json:"seen_count,omitempty"`
	SeenTotal *int            `json:"seen_total,omitempty"`
	SeenBy    []SeenPerson    `json:"seen_by,omitempty"`
	NotSeenBy []NotSeenPerson `json:"not_seen_by,omitempty"`
}

// seenMember is the part of a conversation member the seen calculation needs.
type seenMember struct {
	UserID     uint
	Name       string
	LastReadAt *time.Time
	ClearedAt  *time.Time
}

func memberDisplayName(u *userModel.Users) string {
	return strings.TrimSpace(strings.TrimSpace(u.Firstname) + " " + strings.TrimSpace(u.Lastname))
}

// seenMembersFrom keeps only members who still count: a member whose account is
// deleted (no user row), suspended or inactive is left out of every total.
func seenMembersFrom(members []chatModel.ChatConversationMember) []seenMember {
	out := make([]seenMember, 0, len(members))
	for _, m := range members {
		if m.User == nil || !m.User.IsActive() {
			continue
		}
		out = append(out, seenMember{
			UserID:     m.UserID,
			Name:       memberDisplayName(m.User),
			LastReadAt: m.LastReadAt,
			ClearedAt:  m.ClearedAt,
		})
	}
	return out
}

// hasSeen is the single rule: read up to (or past) the message, and, for someone
// who deleted the chat from their own list, only messages written after they
// deleted it can count (deleting stamps last_read_at, which must not look like
// reading).
func hasSeen(m seenMember, msg chatModel.ChatMessage) bool {
	if m.UserID == msg.SenderID || m.LastReadAt == nil {
		return false
	}
	if m.LastReadAt.Before(msg.CreatedAt) {
		return false
	}
	if m.ClearedAt != nil && !msg.CreatedAt.After(*m.ClearedAt) {
		return false
	}
	return true
}

// computeSeen works out who has seen one message. total is the number of other
// active members; count is how many of them have seen it; the two lists hold at
// most seenListCap people each (seen: most recent first; not seen: by name).
func computeSeen(msg chatModel.ChatMessage, members []seenMember) (count, total int, seen []SeenPerson, notSeen []NotSeenPerson) {
	for _, m := range members {
		if m.UserID == msg.SenderID {
			continue
		}
		total++
		if hasSeen(m, msg) {
			count++
			seen = append(seen, SeenPerson{UserID: m.UserID, Name: m.Name, SeenAt: *m.LastReadAt})
		} else {
			notSeen = append(notSeen, NotSeenPerson{UserID: m.UserID, Name: m.Name})
		}
	}
	sort.SliceStable(seen, func(i, j int) bool { return seen[i].SeenAt.After(seen[j].SeenAt) })
	sort.SliceStable(notSeen, func(i, j int) bool { return notSeen[i].Name < notSeen[j].Name })
	if len(seen) > seenListCap {
		seen = seen[:seenListCap]
	}
	if len(notSeen) > seenListCap {
		notSeen = notSeen[:seenListCap]
	}
	return count, total, seen, notSeen
}

// buildMessageViews attaches the seen information to the asker's OWN messages
// only. Messages from other people carry no seen fields at all.
func buildMessageViews(askerID uint, messages []chatModel.ChatMessage, members []chatModel.ChatConversationMember) []MessageView {
	sm := seenMembersFrom(members)
	views := make([]MessageView, 0, len(messages))
	for _, msg := range messages {
		v := MessageView{ChatMessage: msg}
		if msg.SenderID == askerID {
			count, total, seen, notSeen := computeSeen(msg, sm)
			v.SeenCount, v.SeenTotal = &count, &total
			v.SeenBy, v.NotSeenBy = seen, notSeen
		}
		views = append(views, v)
	}
	return views
}

// ReadEvent says "this person has now read this conversation up to this moment".
// It is only returned when the stored read time really moved forward and there
// was something new for the person to read, i.e. when other people's ticks change.
type ReadEvent struct {
	ConversationID uint
	UserID         uint
	Name           string
	ReadAt         time.Time
}

// advanceRead moves the member's read time forward and returns the event to
// broadcast, or nil when nothing the other members could see has changed.
func advanceRead(repo chatRepo.ChatRepository, currentUser userModel.Users, member *chatModel.ChatConversationMember, at time.Time) (*ReadEvent, error) {
	unreadBefore, err := repo.CountUnreadMessages(member.ConversationID, currentUser.ID, member.LastReadAt)
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	readAt, moved, err := repo.AdvanceMemberLastRead(member.ID, at)
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	if !moved || unreadBefore == 0 {
		return nil, nil
	}
	return &ReadEvent{
		ConversationID: member.ConversationID,
		UserID:         currentUser.ID,
		Name:           memberDisplayName(&currentUser),
		ReadAt:         readAt,
	}, nil
}

// MarkConversationReadWithEvent marks the conversation read for the caller (never
// backward, never in the future). The returned event is nil when the other members
// have nothing new to be told.
func MarkConversationReadWithEvent(currentUser userModel.Users, conversationID uint) (*ReadEvent, error) {
	repo := chatRepo.NewChatRepository(database.GetDB())
	member, err := repo.GetMembershipByConversationAndUserID(conversationID, currentUser.ID)
	if err != nil {
		return nil, exception.HandleDBError(err)
	}
	return advanceRead(repo, currentUser, member, time.Now())
}

// SendMessageWithReadEvent sends a message. Writing in a chat means the writer has
// seen everything before it, so, like WhatsApp, earlier messages from the others
// turn "seen" for them; the event says so (nil when there was nothing unread).
func SendMessageWithReadEvent(currentUser userModel.Users, conversationID uint, request chatModel.SendMessageRequest) (chatModel.ChatMessage, *ReadEvent, error) {
	repo := chatRepo.NewChatRepository(database.GetDB())
	member, err := repo.GetMembershipByConversationAndUserID(conversationID, currentUser.ID)
	if err != nil {
		return chatModel.ChatMessage{}, nil, exception.HandleDBError(err)
	}
	unreadBefore, _ := repo.CountUnreadMessages(conversationID, currentUser.ID, member.LastReadAt)

	message, err := SendMessage(currentUser, conversationID, request)
	if err != nil {
		return message, nil, err
	}
	if unreadBefore == 0 {
		return message, nil, nil
	}
	return message, &ReadEvent{
		ConversationID: conversationID,
		UserID:         currentUser.ID,
		Name:           memberDisplayName(&currentUser),
		ReadAt:         time.Now(),
	}, nil
}
