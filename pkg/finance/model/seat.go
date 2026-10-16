package model

// The protected Finance seat (owner decision 2026-10-16): each holder's seat code, each holder's registered
// Finance device, and the proposals to add or remove a holder. All of it is private to Finance.

import "time"

const (
	// Proposal kinds.
	SeatAdd    = "add"
	SeatRemove = "remove"

	// Proposal states.
	ProposalPending   = "pending"
	ProposalApproved  = "approved"
	ProposalRefused   = "refused"
	ProposalExpired   = "expired"
	ProposalWithdrawn = "withdrawn"
	ProposalVoid      = "void" // the situation changed so it can no longer be carried out

	// Decisions a holder gives.
	DecisionApprove = "approve"
	DecisionRefuse  = "refuse"
)

// SeatCode is one holder's seat code (a bcrypt hash; the code itself is never stored, logged or returned).
type SeatCode struct {
	ID           uint       `json:"id"`
	UserID       uint       `gorm:"uniqueIndex;not null" json:"user_id"`
	Hash         string     `gorm:"type:varchar(100);not null" json:"-"`
	FailedCount  int        `gorm:"not null;default:0" json:"-"`
	LockedUntil  *time.Time `json:"-"`
	SetAt        time.Time  `json:"set_at"`
	UpdatedAt    time.Time  `json:"updated_at"`
	LastFailedAt *time.Time `json:"-"`
}

func (SeatCode) TableName() string { return "fin_seat_codes" }

// Device is the one phone or browser a holder uses for Finance. Only a fingerprint (SHA-256) of the id is kept.
// Finance has its own slot: resetting a check-in phone never touches it.
type Device struct {
	ID           uint      `json:"id"`
	UserID       uint      `gorm:"uniqueIndex;not null" json:"user_id"`
	DeviceHash   string    `gorm:"type:varchar(64);not null" json:"-"`
	RegisteredAt time.Time `json:"registered_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

func (Device) TableName() string { return "fin_devices" }

// SeatProposal asks to add or remove a holder. The Admin makes it; the holders decide.
type SeatProposal struct {
	ID           uint       `json:"id"`
	CreatedAt    time.Time  `gorm:"index" json:"created_at"`
	ExpiresAt    time.Time  `json:"expires_at"`
	Action       string     `gorm:"type:varchar(10);not null" json:"action"`
	TargetID     uint       `gorm:"index;not null" json:"target_id"`
	TargetName   string     `gorm:"type:varchar(120)" json:"target_name"`
	ProposerID   uint       `json:"proposer_id"`
	ProposerName string     `gorm:"type:varchar(120)" json:"proposer_name"`
	Reason       string     `gorm:"type:varchar(255)" json:"reason"`
	Status       string     `gorm:"type:varchar(12);index;not null" json:"status"`
	DecidedAt    *time.Time `json:"decided_at,omitempty"`
	Note         string     `gorm:"type:varchar(255)" json:"note,omitempty"`
}

func (SeatProposal) TableName() string { return "fin_seat_proposals" }

// SeatDecision is one holder's answer on one proposal.
type SeatDecision struct {
	ID         uint      `json:"id"`
	ProposalID uint      `gorm:"uniqueIndex:fin_seat_decision;not null" json:"proposal_id"`
	HolderID   uint      `gorm:"uniqueIndex:fin_seat_decision;not null" json:"holder_id"`
	HolderName string    `gorm:"type:varchar(120)" json:"holder_name"`
	Decision   string    `gorm:"type:varchar(10);not null" json:"decision"`
	At         time.Time `json:"at"`
}

func (SeatDecision) TableName() string { return "fin_seat_decisions" }
