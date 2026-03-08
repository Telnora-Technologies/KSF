package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation/v4"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// ChatRoomType represents the type of chat room
type ChatRoomType string

const (
	RoomTypeCustom   ChatRoomType = "custom"   // Custom room created by users
	RoomTypeUnit     ChatRoomType = "unit"     // Automatic room for a unit
	RoomTypeSubUnit  ChatRoomType = "sub_unit" // Automatic room for a sub-unit
	RoomTypeAnnounce ChatRoomType = "announce" // Announcement channel (only admins/heads can post)
	RoomTypeDirect   ChatRoomType = "direct"   // Direct team communication
)

// MemberRole represents a member's role in the chat room
type MemberRole string

const (
	MemberRoleOwner     MemberRole = "owner"     // Room creator/owner
	MemberRoleAdmin     MemberRole = "admin"     // Can manage members and settings
	MemberRoleModerator MemberRole = "moderator" // Can delete messages, pin, etc.
	MemberRoleMember    MemberRole = "member"    // Regular member
)

// ChatRoom represents a conversation room between users
type ChatRoom struct {
	ID               uint             `json:"id" gorm:"primaryKey;autoIncrement"`
	Name             string           `json:"name" gorm:"size:255"`
	Description      string           `json:"description" gorm:"type:text"`
	RoomType         ChatRoomType     `json:"room_type" gorm:"size:50;default:'custom'"`
	IsPrivate        bool             `json:"is_private" gorm:"default:false"`
	IsAnnounceOnly   bool             `json:"is_announce_only" gorm:"default:false"` // Only admins/owners can post
	UnitID           *uint            `json:"unit_id,omitempty"`                     // Reference to unit if unit-based
	SubUnitID        *uint            `json:"sub_unit_id,omitempty"`                 // Reference to sub-unit if sub-unit-based
	IconURL          string           `json:"icon_url" gorm:"size:500"`
	CreatedBy        uint             `json:"created_by"`
	Creator          *userModel.Users `gorm:"foreignKey:CreatedBy" json:"creator,omitempty"`
	MemberCount      int              `json:"member_count" gorm:"-"` // Computed field
	LastMessageAt    *time.Time       `json:"last_message_at,omitempty"`
	PinnedMessageIDs string           `json:"pinned_message_ids" gorm:"type:text"` // JSON array of pinned message IDs
	AllowedRoles     string           `json:"allowed_roles" gorm:"type:text"`      // JSON array of allowed roles
	CreatedAt        time.Time        `json:"created_at"`
	UpdatedAt        time.Time        `json:"updated_at"`
	DeletedAt        gorm.DeletedAt   `gorm:"index" json:"-"`
}

// Validate ensures required fields
func (c ChatRoom) Validate() error {
	return validation.ValidateStruct(&c,
		validation.Field(&c.Name, validation.Required.Error("room name is required")),
		validation.Field(&c.CreatedBy, validation.Required.Error("creator id is required")),
		validation.Field(&c.RoomType, validation.In(RoomTypeCustom, RoomTypeUnit, RoomTypeSubUnit, RoomTypeAnnounce, RoomTypeDirect).Error("invalid room type")),
	)
}

// MessageType represents the type of message
type MessageType string

const (
	MessageTypeText   MessageType = "text"
	MessageTypeImage  MessageType = "image"
	MessageTypeFile   MessageType = "file"
	MessageTypeSystem MessageType = "system" // System messages (user joined, left, etc.)
)

// ChatMessage represents a message in a chat room
type ChatMessage struct {
	ID             uint              `json:"id" gorm:"primaryKey;autoIncrement"`
	RoomID         uint              `json:"room_id" gorm:"index"`
	Room           *ChatRoom         `gorm:"foreignKey:RoomID" json:"room,omitempty"`
	SenderID       uint              `json:"sender_id" gorm:"index"`
	Sender         *userModel.Users  `gorm:"foreignKey:SenderID" json:"sender,omitempty"`
	Content        string            `json:"content" gorm:"type:text"`
	MessageType    MessageType       `json:"message_type" gorm:"size:20;default:'text'"`
	MediaURLs      string            `json:"media_urls"`            // JSON array of media URLs
	FileName       string            `json:"file_name,omitempty"`   // Original filename for file messages
	FileSize       int64             `json:"file_size,omitempty"`   // File size in bytes
	ReplyToID      *uint             `json:"reply_to_id,omitempty"` // ID of message being replied to
	ReplyTo        *ChatMessage      `gorm:"foreignKey:ReplyToID" json:"reply_to,omitempty"`
	IsPinned       bool              `json:"is_pinned" gorm:"default:false"`
	IsEdited       bool              `json:"is_edited" gorm:"default:false"`
	EditedAt       *time.Time        `json:"edited_at,omitempty"`
	Reactions      []MessageReaction `gorm:"foreignKey:MessageID" json:"reactions,omitempty"`
	ReactionCounts string            `json:"reaction_counts,omitempty" gorm:"-"` // Computed: {"👍": 5, "❤️": 3}
	CreatedAt      time.Time         `json:"created_at"`
	UpdatedAt      time.Time         `json:"updated_at"`
	DeletedAt      gorm.DeletedAt    `gorm:"index" json:"-"`
}

// Validate ensures required fields
func (m ChatMessage) Validate() error {
	return validation.ValidateStruct(&m,
		validation.Field(&m.RoomID, validation.Required.Error("room id is required")),
		validation.Field(&m.SenderID, validation.Required.Error("sender id is required")),
		validation.Field(&m.Content, validation.When(m.MessageType == MessageTypeText || m.MessageType == "",
			validation.Required.Error("message content is required for text messages"))),
	)
}

// MessageReaction represents a reaction to a message
type MessageReaction struct {
	ID        uint             `json:"id" gorm:"primaryKey;autoIncrement"`
	MessageID uint             `json:"message_id" gorm:"index;uniqueIndex:idx_message_user_emoji"`
	UserID    uint             `json:"user_id" gorm:"index;uniqueIndex:idx_message_user_emoji"`
	User      *userModel.Users `gorm:"foreignKey:UserID" json:"user,omitempty"`
	Emoji     string           `json:"emoji" gorm:"size:20;uniqueIndex:idx_message_user_emoji"`
	CreatedAt time.Time        `json:"created_at"`
}

// ChatRoomMember represents a user's membership in a chat room
type ChatRoomMember struct {
	ID         uint             `json:"id" gorm:"primaryKey;autoIncrement"`
	RoomID     uint             `json:"room_id" gorm:"index;uniqueIndex:idx_room_user"`
	Room       *ChatRoom        `gorm:"foreignKey:RoomID" json:"room,omitempty"`
	UserID     uint             `json:"user_id" gorm:"index;uniqueIndex:idx_room_user"`
	User       *userModel.Users `gorm:"foreignKey:UserID" json:"user,omitempty"`
	Role       MemberRole       `json:"role" gorm:"size:20;default:'member'"`
	Nickname   string           `json:"nickname,omitempty" gorm:"size:100"` // Custom nickname in this room
	IsMuted    bool             `json:"is_muted" gorm:"default:false"`      // Muted notifications
	JoinedAt   time.Time        `json:"joined_at"`
	LastRead   *time.Time       `json:"last_read,omitempty"` // For tracking unread messages
	LastSeenAt *time.Time       `json:"last_seen_at,omitempty"`
	CreatedAt  time.Time        `json:"created_at"`
	UpdatedAt  time.Time        `json:"updated_at"`
	DeletedAt  gorm.DeletedAt   `gorm:"index" json:"-"`
}

// ChatTypingIndicator tracks who is typing in a room (in-memory only)
type ChatTypingIndicator struct {
	RoomID    uint      `json:"room_id"`
	UserID    uint      `json:"user_id"`
	Username  string    `json:"username"`
	Timestamp time.Time `json:"timestamp"`
}

// ChatOnlineUser tracks online users (in-memory only)
type ChatOnlineUser struct {
	UserID    uint      `json:"user_id"`
	Username  string    `json:"username"`
	Timestamp time.Time `json:"timestamp"`
}

// ChatRoomSettings stores room-specific settings
type ChatRoomSettings struct {
	ID               uint           `json:"id" gorm:"primaryKey;autoIncrement"`
	RoomID           uint           `json:"room_id" gorm:"uniqueIndex"`
	AllowReactions   bool           `json:"allow_reactions" gorm:"default:true"`
	AllowReplies     bool           `json:"allow_replies" gorm:"default:true"`
	AllowFileSharing bool           `json:"allow_file_sharing" gorm:"default:true"`
	MaxFileSize      int64          `json:"max_file_size" gorm:"default:10485760"` // 10MB default
	SlowModeSeconds  int            `json:"slow_mode_seconds" gorm:"default:0"`    // 0 = disabled
	AllowedFileTypes string         `json:"allowed_file_types" gorm:"type:text"`   // JSON array
	CreatedAt        time.Time      `json:"created_at"`
	UpdatedAt        time.Time      `json:"updated_at"`
	DeletedAt        gorm.DeletedAt `gorm:"index" json:"-"`
}

// -------- Request/Response Types --------

// CreateRoomRequest is the request body for creating a chat room
type CreateRoomRequest struct {
	Name           string       `json:"name"`
	Description    string       `json:"description"`
	RoomType       ChatRoomType `json:"room_type"`
	IsPrivate      bool         `json:"is_private"`
	IsAnnounceOnly bool         `json:"is_announce_only"`
	UnitID         *uint        `json:"unit_id,omitempty"`
	SubUnitID      *uint        `json:"sub_unit_id,omitempty"`
	IconURL        string       `json:"icon_url,omitempty"`
	AllowedRoles   []string     `json:"allowed_roles,omitempty"` // Roles that can access this room
	MemberIDs      []uint       `json:"member_ids,omitempty"`    // Initial members to add
}

// AddMembersRequest is the request body for adding multiple members
type AddMembersRequest struct {
	UserIDs []uint     `json:"user_ids"`
	Role    MemberRole `json:"role"`
}

// UpdateMemberRoleRequest is the request body for updating a member's role
type UpdateMemberRoleRequest struct {
	UserID uint       `json:"user_id"`
	Role   MemberRole `json:"role"`
}

// SendMessageRequest is the request body for sending a message
type SendMessageRequest struct {
	Content     string      `json:"content"`
	MessageType MessageType `json:"message_type"`
	MediaURLs   []string    `json:"media_urls,omitempty"`
	FileName    string      `json:"file_name,omitempty"`
	FileSize    int64       `json:"file_size,omitempty"`
	ReplyToID   *uint       `json:"reply_to_id,omitempty"`
}

// ReactToMessageRequest is the request body for reacting to a message
type ReactToMessageRequest struct {
	Emoji string `json:"emoji"`
}

// RoomMemberWithUser contains member info with user details
type RoomMemberWithUser struct {
	ID         uint             `json:"id"`
	UserID     uint             `json:"user_id"`
	User       *userModel.Users `json:"user,omitempty"`
	Role       MemberRole       `json:"role"`
	Nickname   string           `json:"nickname,omitempty"`
	IsMuted    bool             `json:"is_muted"`
	JoinedAt   time.Time        `json:"joined_at"`
	IsOnline   bool             `json:"is_online"`
	LastSeenAt *time.Time       `json:"last_seen_at,omitempty"`
}

// ChatRoomWithDetails contains room info with additional computed details
type ChatRoomWithDetails struct {
	ChatRoom
	MemberCount int          `json:"member_count"`
	UnreadCount int64        `json:"unread_count"`
	LastMessage *ChatMessage `json:"last_message,omitempty"`
	IsMuted     bool         `json:"is_muted"`
	MyRole      MemberRole   `json:"my_role,omitempty"`
}

// Init initializes the chat models in the database
func Init() {
	var db = database.GetDB()
	db.AutoMigrate(
		&ChatRoom{},
		&ChatMessage{},
		&ChatRoomMember{},
		&MessageReaction{},
		&ChatRoomSettings{},
	)
}
