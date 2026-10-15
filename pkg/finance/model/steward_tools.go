package model

// Stage 3 to 6 tables: advances and their retirement, cash counts, bank checks, the Steward's private warnings
// and the private job rows. All of them are Finance-only; nothing here is read by any other module.

import "time"

const (
	// Extra ledger kind written by a cash count that found a difference.
	LineCountAdjustment = "count_adjustment"

	// Advance states.
	AdvWaitingConfirm    = "waiting_confirm"    // OLD: no longer used (2026-10-15); any such row is opened at start (OpenWaitingAdvances)
	AdvOpen              = "open"               // the person holds the cash
	AdvRetirementPending = "retirement_pending" // the person (or the Steward for them) reported; waiting for the Steward to accept
	AdvRetired           = "retired"            // accepted and booked
	AdvCancelled         = "cancelled"          // the advance line was reversed before any retirement

	// Retirement states.
	RetPending  = "pending"
	RetAccepted = "accepted"
	RetSentBack = "sent_back"

	// Warning statuses and severities.
	WarnOpen       = "open"
	WarnUnderstood = "understood"
	WarnResolved   = "resolved"

	SevInfo    = "info"
	SevWarning = "warning"
	SevSerious = "serious"
)

// Advance is cash given to a person to spend for the department. The ledger line (kind "advance") is the money
// leaving the account; this row is the story around it.
type Advance struct {
	ID                uint       `json:"id"`
	CreatedAt         time.Time  `json:"created_at"`
	UpdatedAt         time.Time  `json:"updated_at"`
	PersonID          uint       `gorm:"index;not null" json:"person_id"`
	PersonName        string     `gorm:"type:varchar(120)" json:"person_name"`
	AmountKobo        int64      `gorm:"not null" json:"amount_kobo"`
	AccountID         uint       `gorm:"not null" json:"account_id"`
	LedgerID          uint       `gorm:"index" json:"ledger_id"`
	Purpose           string     `gorm:"type:varchar(200)" json:"purpose"`
	CategoryID        *uint      `json:"category_id,omitempty"`
	ProjectID         *uint      `json:"project_id,omitempty"`
	OperationID       *uint      `json:"operation_id,omitempty"`
	GivenOn           string     `gorm:"type:varchar(10);not null" json:"given_on"`
	DueOn             string     `gorm:"type:varchar(10);index;not null" json:"due_on"`
	Status            string     `gorm:"type:varchar(20);index;not null" json:"status"`
	CollectedInPerson bool       `gorm:"not null;default:false" json:"collected_in_person"`
	ConfirmedAt       *time.Time `json:"confirmed_at,omitempty"`
	ConfirmMethod     string     `gorm:"type:varchar(12)" json:"confirm_method,omitempty"` // biometric | pin | in_person
	ConfirmLat        *float64   `json:"confirm_lat,omitempty"`
	ConfirmLng        *float64   `json:"confirm_lng,omitempty"`
	Note              string     `gorm:"type:varchar(255)" json:"note,omitempty"`
	SendBackNote      string     `gorm:"type:varchar(255)" json:"send_back_note,omitempty"`
	RetiredAt         *time.Time `json:"retired_at,omitempty"`
	CreatedByID       uint       `json:"created_by_id"`
}

func (Advance) TableName() string { return "fin_advances" }

// Retirement is the report of what an advance was spent on and what is handed back.
type Retirement struct {
	ID                uint       `json:"id"`
	CreatedAt         time.Time  `json:"created_at"`
	AdvanceID         uint       `gorm:"index;not null" json:"advance_id"`
	SubmittedByID     uint       `json:"submitted_by_id"`
	OnBehalf          bool       `gorm:"not null;default:false" json:"on_behalf"`
	SpentKobo         int64      `json:"spent_kobo"`
	ReturnedKobo      int64      `json:"returned_kobo"`
	ReturnedAccountID *uint      `json:"returned_account_id,omitempty"`
	DiffKobo          int64      `json:"diff_kobo"` // advance - spent - returned; 0 means it adds up
	Note              string     `gorm:"type:varchar(255)" json:"note,omitempty"`
	Status            string     `gorm:"type:varchar(12);index;not null" json:"status"`
	AcceptReason      string     `gorm:"type:varchar(200)" json:"accept_reason,omitempty"`
	SendBackNote      string     `gorm:"type:varchar(255)" json:"send_back_note,omitempty"`
	DecidedByID       uint       `json:"decided_by_id,omitempty"`
	DecidedAt         *time.Time `json:"decided_at,omitempty"`
}

func (Retirement) TableName() string { return "fin_retirements" }

type RetirementLine struct {
	ID           uint   `json:"id"`
	RetirementID uint   `gorm:"index;not null" json:"retirement_id"`
	Description  string `gorm:"type:varchar(200)" json:"description"`
	AmountKobo   int64  `gorm:"not null" json:"amount_kobo"`
	CategoryID   *uint  `json:"category_id,omitempty"`
	ReceiptURL   string `gorm:"type:varchar(500)" json:"receipt_url,omitempty"`
	ReceiptType  string `gorm:"type:varchar(30)" json:"-"`
	ReceiptSize  int    `json:"-"`
	LedgerID     *uint  `json:"ledger_id,omitempty"`                                // the expense line written when the Steward accepted
	NoReceipt    bool   `gorm:"not null;default:false" json:"no_receipt,omitempty"` // a system line (the accepted shortfall): never chased for a receipt
}

func (RetirementLine) TableName() string { return "fin_retirement_lines" }

// AdvanceReminder is the claim that one reminder milestone was sent (unique per advance and milestone).
type AdvanceReminder struct {
	ID        uint      `json:"id"`
	CreatedAt time.Time `json:"created_at"`
	AdvanceID uint      `gorm:"uniqueIndex:fin_adv_rem;not null" json:"advance_id"`
	Milestone int       `gorm:"uniqueIndex:fin_adv_rem;not null" json:"milestone"`
}

func (AdvanceReminder) TableName() string { return "fin_advance_reminders" }

// Count is a physical cash count against the ledger's expected balance.
type Count struct {
	ID            uint      `json:"id"`
	CreatedAt     time.Time `json:"created_at"`
	AccountID     uint      `gorm:"index;not null" json:"account_id"`
	CountedOn     string    `gorm:"type:varchar(10);index;not null" json:"counted_on"`
	ExpectedKobo  int64     `json:"expected_kobo"`
	CountedKobo   int64     `json:"counted_kobo"`
	DiffKobo      int64     `json:"diff_kobo"` // counted - expected
	Reason        string    `gorm:"type:varchar(200)" json:"reason,omitempty"`
	Note          string    `gorm:"type:varchar(255)" json:"note,omitempty"`
	LedgerID      *uint     `json:"ledger_id,omitempty"` // the adjustment line, when there was a difference
	CreatedByID   uint      `json:"created_by_id"`
	CreatedByName string    `gorm:"type:varchar(120)" json:"created_by_name"`
}

func (Count) TableName() string { return "fin_counts" }

// BankCheck is one comparison of a bank statement with the ledger. It changes nothing in the ledger.
type BankCheck struct {
	ID                   uint      `json:"id"`
	CreatedAt            time.Time `json:"created_at"`
	AccountID            uint      `gorm:"index;not null" json:"account_id"`
	StatementDate        string    `gorm:"type:varchar(10);index;not null" json:"statement_date"`
	StatementKobo        int64     `json:"statement_kobo"`
	LedgerKobo           int64     `json:"ledger_kobo"`
	DiffKobo             int64     `json:"diff_kobo"` // statement - ledger
	LinesGiven           int       `json:"lines_given"`
	UnmatchedStmtCount   int       `json:"unmatched_statement_count"`
	UnmatchedLedgerCount int       `json:"unmatched_ledger_count"`
	Result               string    `gorm:"type:text" json:"-"` // the full result as JSON
	CreatedByID          uint      `json:"created_by_id"`
}

func (BankCheck) TableName() string { return "fin_bank_checks" }

// Warning is one finding of the Steward's private engine. Never shown to anyone but the Finance holders.
type Warning struct {
	ID             uint       `json:"id"`
	CreatedAt      time.Time  `json:"created_at"`
	CheckKey       string     `gorm:"type:varchar(40);uniqueIndex:fin_warn_subject;not null" json:"check_key"`
	SubjectRef     string     `gorm:"type:varchar(80);uniqueIndex:fin_warn_subject;not null" json:"subject_ref"`
	Severity       string     `gorm:"type:varchar(10);index;not null" json:"severity"`
	Title          string     `gorm:"type:varchar(200);not null" json:"title"`
	Why            string     `gorm:"type:text" json:"why"`
	Data           string     `gorm:"type:text" json:"-"`
	Status         string     `gorm:"type:varchar(12);index;not null" json:"status"`
	UnderstoodNote string     `gorm:"type:varchar(200)" json:"understood_note,omitempty"`
	UnderstoodByID uint       `json:"understood_by_id,omitempty"`
	FirstSeen      time.Time  `json:"first_seen"`
	LastSeen       time.Time  `json:"last_seen"`
	ResolvedAt     *time.Time `json:"resolved_at,omitempty"`
}

func (Warning) TableName() string { return "fin_warnings" }

type WarningSetting struct {
	CheckKey  string    `gorm:"primaryKey;type:varchar(40)" json:"check_key"`
	Enabled   bool      `gorm:"not null" json:"enabled"`
	Params    string    `gorm:"type:text" json:"-"` // JSON object of integer parameters
	UpdatedAt time.Time `json:"updated_at"`
}

func (WarningSetting) TableName() string { return "fin_warning_settings" }

// JobRun is a private claim row: the once-a-day digest and the time of the last check round. Deliberately not
// the shared job_runs table, so the Admin never sees Finance jobs.
type JobRun struct {
	ID  uint      `json:"id"`
	Job string    `gorm:"type:varchar(30);uniqueIndex:fin_job_day;not null" json:"job"`
	Day string    `gorm:"type:varchar(10);uniqueIndex:fin_job_day;not null" json:"day"`
	At  time.Time `json:"at"`
}

func (JobRun) TableName() string { return "fin_job_runs" }
