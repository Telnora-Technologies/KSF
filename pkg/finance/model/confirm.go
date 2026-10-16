package model

// Payee confirmation links. The Steward makes a private link for an issued payment voucher or advance slip and
// sends it himself (the app never sends it). The person who was paid opens it on their own phone, with no account,
// reads what was paid and taps "Yes, I received it" or "This is not right". The answer is kept against the document.
//
// Only a one-way SHA-256 scramble of the link's secret is stored; the secret itself is shown once, to the Steward,
// when the link is made. Rows are never deleted: a link that is replaced or taken back is only marked.

import "time"

const (
	// Link statuses.
	ConfirmOpen      = "open"
	ConfirmConfirmed = "confirmed"
	ConfirmDisputed  = "disputed"
	ConfirmWithdrawn = "withdrawn"
	ConfirmExpired   = "expired"
	// ConfirmNone is only ever shown by the screens: the document has no link yet.
	ConfirmNone = "none"

	// ConfirmDays is how long a link works.
	ConfirmDays = 14
)

// ConfirmLink is one link for one issued document. At most one is open per document at a time.
type ConfirmLink struct {
	ID            uint       `json:"id"`
	DocKind       string     `gorm:"type:varchar(10);index:fin_cl_subject;not null" json:"doc_kind"` // voucher | advance
	SubjectID     uint       `gorm:"index:fin_cl_subject;not null" json:"subject_id"`
	IssueID       uint       `gorm:"index;not null" json:"issue_id"` // the issued copy the link was made for
	TokenHash     string     `gorm:"type:varchar(64);uniqueIndex;not null" json:"-"`
	CreatedByID   uint       `json:"created_by_id"`
	CreatedByName string     `gorm:"type:varchar(120)" json:"created_by_name"`
	CreatedAt     time.Time  `gorm:"index" json:"created_at"`
	ExpiresAt     time.Time  `json:"expires_at"`
	Status        string     `gorm:"type:varchar(12);index;not null" json:"status"`
	RespondedAt   *time.Time `json:"responded_at"`
	TypedName     string     `gorm:"type:varchar(80)" json:"typed_name"`
	DisputeNote   string     `gorm:"type:varchar(255)" json:"dispute_note"`
	ResponseIP    string     `gorm:"column:response_ip_hash;type:varchar(64)" json:"-"`
	ResponseAgent string     `gorm:"type:varchar(120)" json:"-"`
}

func (ConfirmLink) TableName() string { return "fin_confirm_links" }
