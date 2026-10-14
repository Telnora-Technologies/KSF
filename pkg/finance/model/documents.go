package model

// Official documents the Steward gives out: a receipt for money received, a payment voucher for money paid
// out and an advance slip for cash handed to a person. The documents themselves are never stored: a PDF is
// regenerated from the (append-only) ledger line or advance whenever it is needed. What IS stored is the
// record of each time one was issued, so a second printing is always marked as a duplicate.

import "time"

const (
	// Document kinds.
	DocReceipt = "receipt" // money received: a ledger line of kind income
	DocVoucher = "voucher" // money paid out: a ledger line of kind expense
	DocAdvance = "advance" // cash handed to a person: a fin_advances row

	// Document statuses.
	DocOriginal  = "original"
	DocDuplicate = "duplicate"
	DocCancelled = "cancelled"
)

// DocumentNumber hands out the printable numbers of vouchers (PV-2026-0001) and advance slips (AS-2026-0001),
// one sequence per kind and year. (Receipt numbers are given when the income is recorded: fin_receipt_numbers.)
type DocumentNumber struct {
	ID        uint      `json:"id"`
	CreatedAt time.Time `json:"created_at"`
	Kind      string    `gorm:"type:varchar(10);uniqueIndex:fin_dn_kind_year_seq;not null" json:"kind"`
	Year      int       `gorm:"uniqueIndex:fin_dn_kind_year_seq;not null" json:"year"`
	Seq       int       `gorm:"uniqueIndex:fin_dn_kind_year_seq;not null" json:"seq"`
	Number    string    `gorm:"type:varchar(20);uniqueIndex;not null" json:"number"`
}

func (DocumentNumber) TableName() string { return "fin_doc_numbers" }

// DocumentIssue is one time a document was issued. The first issue of a subject is the ORIGINAL, every later
// one a DUPLICATE. Rows are written once and never changed or removed. Party and amount are snapshots (the
// ledger lines they come from can never change, so they stay true).
type DocumentIssue struct {
	ID           uint      `json:"id"`
	DocKind      string    `gorm:"type:varchar(10);uniqueIndex:fin_di_subject_copy;index:fin_di_subject;not null" json:"doc_kind"`
	SubjectID    uint      `gorm:"uniqueIndex:fin_di_subject_copy;index:fin_di_subject;not null" json:"subject_id"` // ledger id (receipt, voucher) or advance id
	CopyNo       int       `gorm:"uniqueIndex:fin_di_subject_copy;not null" json:"copy_no"`                         // 1 = the original, 2 = the first duplicate...
	Number       string    `gorm:"type:varchar(20);index;not null" json:"number"`
	Status       string    `gorm:"type:varchar(10);not null" json:"status"` // original | duplicate | cancelled, as it was when issued
	PartyName    string    `gorm:"type:varchar(120)" json:"party_name"`
	AmountKobo   int64     `json:"amount_kobo"`
	IssuedByID   uint      `gorm:"index" json:"issued_by_id"`
	IssuedByName string    `gorm:"type:varchar(120)" json:"issued_by_name"`
	IssuedAt     time.Time `gorm:"index" json:"issued_at"`
	Note         string    `gorm:"type:varchar(255)" json:"note,omitempty"`
}

func (DocumentIssue) TableName() string { return "fin_document_issues" }
