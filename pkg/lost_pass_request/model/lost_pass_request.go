package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation/v4"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/dbmigrate"
)

// LostPassRequest represents a request for a lost VIP pass
type LostPassRequest struct {
	ID                uint             `json:"id" gorm:"primaryKey;autoIncrement"`
	PassNumber        string           `json:"pass_number" gorm:"size:191;index"`
	PassType          string           `json:"pass_type"` // e.g., VIP, Standard, Premium
	Description       string           `json:"description"`
	ReportedAt        time.Time        `json:"reported_at"`
	// C6b: was a MySQL-only enum(...) column - switched to a plain varchar
	// so SQLite-backed tests can build this table too.
	Status            string           `json:"status" gorm:"type:varchar(20);default:'Pending'"` // Pending, Approved, Rejected, Resolved
	ReplacementIssued bool             `json:"replacement_issued" gorm:"default:false"`
	ReplacementDate   *time.Time       `json:"replacement_date,omitempty"`
	ApprovedBy        *userModel.Users `gorm:"foreignKey:ApprovedByID" json:"approved_by,omitempty"`
	ApprovedByID      *uint            `json:"-"`
	ApprovalNotes     string           `json:"approval_notes"`
	CreatedAt         time.Time        `json:"created_at"`
	UpdatedAt         time.Time        `json:"updated_at"`
	Creator           *userModel.Users `gorm:"foreignKey:CreatorID" json:"creator,omitempty"`
	CreatorID         uint             `gorm:"not null" json:"creator_id"`
	RejectionReason   string           `json:"rejection_reason,omitempty"`
}

// CreateLostPassRequestPayload is the request body for creating a lost pass request
type CreateLostPassRequestPayload struct {
	PassNumber  string `json:"pass_number"`
	PassType    string `json:"pass_type"`
	Description string `json:"description"`
}

// Validate validates the CreateLostPassRequestPayload
func (p CreateLostPassRequestPayload) Validate() error {
	return validation.ValidateStruct(&p,
		validation.Field(&p.PassNumber, validation.Required.Error("pass_number is required")),
		validation.Field(&p.PassType, validation.Required.Error("pass_type is required")),
		validation.Field(&p.Description, validation.Required.Error("description is required")),
	)
}

// ApproveLostPassRequestPayload is the request body for approving a lost pass request
type ApproveLostPassRequestPayload struct {
	ApprovalNotes string `json:"approval_notes"`
}

// Validate validates the ApproveLostPassRequestPayload
func (p ApproveLostPassRequestPayload) Validate() error {
	// Approval notes are optional
	return nil
}

// RejectLostPassRequestPayload is the request body for rejecting a lost pass request
type RejectLostPassRequestPayload struct {
	RejectionReason string `json:"rejection_reason"`
}

// Validate validates the RejectLostPassRequestPayload
func (p RejectLostPassRequestPayload) Validate() error {
	// Rejection reason is optional
	return nil
}

// ResolveLostPassRequestPayload is the request body for resolving a lost pass request
type ResolveLostPassRequestPayload struct {
	ReplacementIssued bool `json:"replacement_issued"`
}

// Validate validates the ResolveLostPassRequestPayload
func (p ResolveLostPassRequestPayload) Validate() error {
	// Replacement issued defaults to false if not provided
	return nil
}

// Init initializes the model and runs migrations
func Init() {
	db := database.GetDB()
	dbmigrate.Check(db.AutoMigrate(&LostPassRequest{}))
}
