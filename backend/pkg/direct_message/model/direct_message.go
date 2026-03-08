package model

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"io"
	"time"

	"github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// DeliveryStatus represents the delivery status of a message
type DeliveryStatus string

const (
	DeliveryStatusSent      DeliveryStatus = "sent"
	DeliveryStatusDelivered DeliveryStatus = "delivered"
	DeliveryStatusRead      DeliveryStatus = "read"
	DeliveryStatusFailed    DeliveryStatus = "failed"
)

// Conversation represents a direct message conversation between two users
type Conversation struct {
	ID              uint           `gorm:"primaryKey" json:"id"`
	UserID1         uint           `gorm:"index:idx_users;not null" json:"user_id_1"`
	UserID2         uint           `gorm:"index:idx_users;not null" json:"user_id_2"`
	User1           *model.Users   `gorm:"foreignKey:UserID1;references:ID" json:"user_1,omitempty"`
	User2           *model.Users   `gorm:"foreignKey:UserID2;references:ID" json:"user_2,omitempty"`
	LastMessageID   *uint          `json:"last_message_id,omitempty"`
	LastMessage     *DirectMessage `gorm:"foreignKey:LastMessageID;references:ID" json:"last_message,omitempty"`
	LastMessageTime *time.Time     `json:"last_message_time,omitempty"`
	EncryptionKey   string         `json:"encryption_key"` // Base64 encoded shared key for E2E
	IsBlocked       bool           `gorm:"default:false" json:"is_blocked"`
	BlockedBy       *uint          `json:"blocked_by,omitempty"`
	CreatedAt       time.Time      `json:"created_at"`
	UpdatedAt       time.Time      `json:"updated_at"`
	DeletedAt       gorm.DeletedAt `gorm:"index" json:"deleted_at,omitempty"`
}

// DirectMessage represents a direct message between two users
type DirectMessage struct {
	ID             uint           `gorm:"primaryKey" json:"id"`
	ConversationID uint           `gorm:"index;not null" json:"conversation_id"`
	Conversation   *Conversation  `gorm:"foreignKey:ConversationID;references:ID" json:"conversation,omitempty"`
	SenderID       uint           `gorm:"index;not null" json:"sender_id"`
	Sender         *model.Users   `gorm:"foreignKey:SenderID;references:ID" json:"sender,omitempty"`
	RecipientID    uint           `gorm:"index;not null" json:"recipient_id"`
	Recipient      *model.Users   `gorm:"foreignKey:RecipientID;references:ID" json:"recipient,omitempty"`
	Content        string         `gorm:"type:text;not null" json:"content"` // Encrypted content
	IsEncrypted    bool           `gorm:"default:true" json:"is_encrypted"`
	MediaURLs      string         `json:"media_urls,omitempty"` // JSON array
	DeliveryStatus DeliveryStatus `gorm:"default:'sent'" json:"delivery_status"`
	DeliveredAt    *time.Time     `json:"delivered_at,omitempty"`
	ReadAt         *time.Time     `json:"read_at,omitempty"`
	IsEdited       bool           `gorm:"default:false" json:"is_edited"`
	EditedAt       *time.Time     `json:"edited_at,omitempty"`
	CreatedAt      time.Time      `json:"created_at"`
	UpdatedAt      time.Time      `json:"updated_at"`
	DeletedAt      gorm.DeletedAt `gorm:"index" json:"deleted_at,omitempty"`
}

// TypingIndicator represents typing status
type TypingIndicator struct {
	ID             uint         `gorm:"primaryKey" json:"id"`
	ConversationID uint         `gorm:"index;not null" json:"conversation_id"`
	UserID         uint         `gorm:"index;not null" json:"user_id"`
	User           *model.Users `gorm:"foreignKey:UserID;references:ID" json:"user,omitempty"`
	IsTyping       bool         `json:"is_typing"`
	UpdatedAt      time.Time    `json:"updated_at"`
}

// OnlineStatus represents user online/offline status
type OnlineStatus struct {
	ID        uint         `gorm:"primaryKey" json:"id"`
	UserID    uint         `gorm:"uniqueIndex;not null" json:"user_id"`
	User      *model.Users `gorm:"foreignKey:UserID;references:ID" json:"user,omitempty"`
	IsOnline  bool         `gorm:"default:false" json:"is_online"`
	LastSeen  time.Time    `json:"last_seen"`
	UpdatedAt time.Time    `json:"updated_at"`
}

// MessageDeliveryLog tracks delivery status changes
type MessageDeliveryLog struct {
	ID        uint           `gorm:"primaryKey" json:"id"`
	MessageID uint           `gorm:"index;not null" json:"message_id"`
	Message   *DirectMessage `gorm:"foreignKey:MessageID;references:ID" json:"message,omitempty"`
	Status    DeliveryStatus `json:"status"`
	Timestamp time.Time      `json:"timestamp"`
}

// Validate validates the Conversation
func (c *Conversation) Validate() error {
	if c.UserID1 == 0 || c.UserID2 == 0 {
		return errors.New("both user IDs are required")
	}
	if c.UserID1 == c.UserID2 {
		return errors.New("cannot create conversation with yourself")
	}
	return nil
}

// Validate validates the DirectMessage
func (dm *DirectMessage) Validate() error {
	if dm.ConversationID == 0 {
		return errors.New("conversation ID is required")
	}
	if dm.SenderID == 0 || dm.RecipientID == 0 {
		return errors.New("sender and recipient IDs are required")
	}
	if dm.Content == "" {
		return errors.New("message content is required")
	}
	return nil
}

// EncryptContent encrypts message content using AES-256-GCM
func (dm *DirectMessage) EncryptContent(encryptionKey string) error {
	if !dm.IsEncrypted {
		return nil
	}

	// Decode the base64 key
	keyBytes, err := base64.StdEncoding.DecodeString(encryptionKey)
	if err != nil {
		return errors.New("invalid encryption key format")
	}

	// Create cipher block
	block, err := aes.NewCipher(keyBytes)
	if err != nil {
		return err
	}

	// Create GCM mode
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return err
	}

	// Generate nonce
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return err
	}

	// Encrypt
	ciphertext := gcm.Seal(nonce, nonce, []byte(dm.Content), nil)
	dm.Content = base64.StdEncoding.EncodeToString(ciphertext)

	return nil
}

// DecryptContent decrypts message content using AES-256-GCM
func (dm *DirectMessage) DecryptContent(encryptionKey string) (string, error) {
	if !dm.IsEncrypted {
		return dm.Content, nil
	}

	// Decode the base64 key
	keyBytes, err := base64.StdEncoding.DecodeString(encryptionKey)
	if err != nil {
		return "", errors.New("invalid encryption key format")
	}

	// Decode the ciphertext
	ciphertext, err := base64.StdEncoding.DecodeString(dm.Content)
	if err != nil {
		return "", errors.New("invalid ciphertext format")
	}

	// Create cipher block
	block, err := aes.NewCipher(keyBytes)
	if err != nil {
		return "", err
	}

	// Create GCM mode
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}

	// Extract nonce
	nonceSize := gcm.NonceSize()
	if len(ciphertext) < nonceSize {
		return "", errors.New("ciphertext too short")
	}

	nonce, ciphertext := ciphertext[:nonceSize], ciphertext[nonceSize:]

	// Decrypt
	plaintext, err := gcm.Open(nil, nonce, ciphertext, nil)
	if err != nil {
		return "", errors.New("decryption failed")
	}

	return string(plaintext), nil
}

// GenerateEncryptionKey generates a random 256-bit encryption key
func GenerateEncryptionKey() (string, error) {
	key := make([]byte, 32) // 256 bits
	if _, err := rand.Read(key); err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(key), nil
}

// Init initializes the database tables
func Init(db *gorm.DB) {
	// Disable foreign key checks during migration to handle circular dependencies
	db.Exec("SET FOREIGN_KEY_CHECKS=0")

	// Create tables in dependency order
	db.AutoMigrate(&Conversation{})
	db.AutoMigrate(&DirectMessage{})
	db.AutoMigrate(&TypingIndicator{})
	db.AutoMigrate(&OnlineStatus{})
	db.AutoMigrate(&MessageDeliveryLog{})

	// Re-enable foreign key checks
	db.Exec("SET FOREIGN_KEY_CHECKS=1")
}
