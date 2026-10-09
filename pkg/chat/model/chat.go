package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/dbmigrate"
)

const (
	ConversationTypeDirect = "direct"
	ConversationTypeGroup  = "group"
)

type ChatConversation struct {
	ID            uint                     `json:"id,omitempty"`
	CreatedAt     time.Time                `json:"created_at"`
	UpdatedAt     time.Time                `json:"updated_at"`
	Type          string                   `gorm:"type:varchar(20);not null;index" json:"type"`
	Name          string                   `gorm:"type:varchar(120)" json:"name,omitempty"`
	CreatedByID   uint                     `gorm:"not null;index" json:"created_by_id"`
	CreatedBy     *userModel.Users         `gorm:"foreignKey:CreatedByID" json:"created_by,omitempty"`
	LastMessageAt *time.Time               `gorm:"index" json:"last_message_at,omitempty"`
	DirectUserAID *uint                    `gorm:"index:idx_chat_direct_pair,unique" json:"-"`
	DirectUserA   *userModel.Users         `gorm:"foreignKey:DirectUserAID" json:"-"`
	DirectUserBID *uint                    `gorm:"index:idx_chat_direct_pair,unique" json:"-"`
	DirectUserB   *userModel.Users         `gorm:"foreignKey:DirectUserBID" json:"-"`
	Members       []ChatConversationMember `gorm:"foreignKey:ConversationID;references:ID" json:"members,omitempty"`
	// OperationId (E5b) - nullable, only ever set for a GROUP chat explicitly
	// linked to an operation at creation time; a direct message between two
	// people is never linked (it isn't inherently about any one operation) and
	// never auto-archives. When the linked operation ends, IsArchived is set
	// (see usecase.archiveChatConversationsForOperation in pkg/operations) -
	// an archived conversation is hidden from the normal chat list but its
	// messages are never deleted.
	OperationId *uint `gorm:"index" json:"operation_id,omitempty"`
	IsArchived  bool  `gorm:"default:false;index" json:"is_archived"`
}

type ChatConversationMember struct {
	ID             uint              `json:"id,omitempty"`
	CreatedAt      time.Time         `json:"created_at"`
	UpdatedAt      time.Time         `json:"updated_at"`
	ConversationID uint              `gorm:"not null;index:idx_chat_member_conversation_user,unique" json:"conversation_id"`
	Conversation   *ChatConversation `gorm:"foreignKey:ConversationID" json:"-"`
	UserID         uint              `gorm:"not null;index:idx_chat_member_conversation_user,unique;index" json:"user_id"`
	User           *userModel.Users  `gorm:"foreignKey:UserID" json:"user,omitempty"`
	LastReadAt     *time.Time        `json:"last_read_at,omitempty"`
	// ClearedAt is when THIS person deleted the chat from their own list. Nothing is
	// removed for anyone else. The chat stays hidden for them until someone sends a
	// newer message, and they only ever see messages from after this moment.
	ClearedAt *time.Time `json:"cleared_at,omitempty"`
}

type ChatMessage struct {
	ID             uint              `json:"id,omitempty"`
	CreatedAt      time.Time         `json:"created_at"`
	UpdatedAt      time.Time         `json:"updated_at"`
	ConversationID uint              `gorm:"not null;index" json:"conversation_id"`
	Conversation   *ChatConversation `gorm:"foreignKey:ConversationID" json:"-"`
	SenderID       uint              `gorm:"not null;index" json:"sender_id"`
	Sender         *userModel.Users  `gorm:"foreignKey:SenderID" json:"sender,omitempty"`
	Message        string            `gorm:"type:text;not null" json:"message"`
}

type CreateDirectChatRequest struct {
	UserID uint `json:"user_id"`
}

type CreateGroupChatRequest struct {
	Name    string `json:"name"`
	UserIDs []uint `json:"user_ids"`
	// OperationID (E5b) is optional - only set when the creator deliberately
	// links this group chat to one of their own operations, so it archives
	// automatically once that operation ends.
	OperationID *uint `json:"operation_id,omitempty"`
}

type SendMessageRequest struct {
	Message string `json:"message"`
}

func (r CreateDirectChatRequest) Validate() error {
	return validation.ValidateStruct(&r,
		validation.Field(&r.UserID, validation.Required),
	)
}

func (r CreateGroupChatRequest) Validate() error {
	return validation.ValidateStruct(&r,
		validation.Field(&r.Name, validation.Required, validation.Length(2, 120)),
		validation.Field(&r.UserIDs, validation.Required),
	)
}

func (r SendMessageRequest) Validate() error {
	return validation.ValidateStruct(&r,
		validation.Field(&r.Message, validation.Required, validation.Length(1, 5000)),
	)
}

func Init() {
	db := database.GetDB()
	dbmigrate.Check(db.AutoMigrate(&ChatConversation{}))
	dbmigrate.Check(db.AutoMigrate(&ChatConversationMember{}))
	dbmigrate.Check(db.AutoMigrate(&ChatMessage{}))
}
