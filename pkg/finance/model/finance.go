package model

// Finance (the Faithful Steward's role). The department's own money, in whole kobo (never decimals).
//
// The ledger (fin_ledger) is APPEND-ONLY: a line is written once and never changed or removed. A mistake is
// fixed by a reversal line that points at the original. Balances are never stored; they are SUMS of the lines.
// Money lives only in this package: Inventory and Secretariat never touch it.

import (
	"strconv"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/utils/dbmigrate"
	"gorm.io/gorm"
)

const (
	// Account types.
	AccountCash  = "cash"
	AccountBank  = "bank"
	AccountPetty = "petty"
	AccountFund  = "fund"

	// Category kinds.
	KindIncomeCat  = "income"
	KindExpenseCat = "expense"

	// Ledger directions.
	DirIn  = "in"
	DirOut = "out"

	// Ledger line kinds.
	LineOpening       = "opening"
	LineIncome        = "income"
	LineExpense       = "expense"
	LineTransferIn    = "transfer_in"
	LineTransferOut   = "transfer_out"
	LineAdvance       = "advance"        // cash given to a person (out of the account)
	LineAdvanceReturn = "advance_return" // an advance being settled: money back in (spent or handed back)
	LineReversal      = "reversal"

	// Payment methods.
	MethodCash     = "cash"
	MethodTransfer = "transfer"
	MethodOther    = "other"

	// Budget scopes.
	ScopeCategory = "category"
	ScopeProject  = "project"

	// Month states.
	MonthOpen   = "open"
	MonthClosed = "closed"
)

// Account is a place the department's money sits (cash on hand, a bank, petty cash, a named fund). It never
// stores a balance: the opening balance is an "opening" ledger line.
type Account struct {
	ID        uint      `json:"id"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
	Name      string    `gorm:"type:varchar(80);uniqueIndex;not null" json:"name"`
	Type      string    `gorm:"type:varchar(10);not null" json:"type"`
	Currency  string    `gorm:"type:varchar(3);not null;default:NGN" json:"currency"`
	Active    bool      `gorm:"not null;default:true" json:"active"`
}

func (Account) TableName() string { return "fin_accounts" }

type Category struct {
	ID        uint      `json:"id"`
	CreatedAt time.Time `json:"created_at"`
	Name      string    `gorm:"type:varchar(80);uniqueIndex:fin_cat_name_kind;not null" json:"name"`
	Kind      string    `gorm:"type:varchar(10);uniqueIndex:fin_cat_name_kind;not null" json:"kind"`
	Active    bool      `gorm:"not null;default:true" json:"active"`
}

func (Category) TableName() string { return "fin_categories" }

// Project is an optional event or project (a camp, an outreach) that money can be tagged with.
type Project struct {
	ID          uint      `json:"id"`
	CreatedAt   time.Time `json:"created_at"`
	Name        string    `gorm:"type:varchar(120);uniqueIndex;not null" json:"name"`
	StartOn     string    `gorm:"type:varchar(10)" json:"start_on,omitempty"`
	EndOn       string    `gorm:"type:varchar(10)" json:"end_on,omitempty"`
	OperationID *uint     `gorm:"index" json:"operation_id,omitempty"`
	Active      bool      `gorm:"not null;default:true" json:"active"`
	Note        string    `gorm:"type:varchar(255)" json:"note,omitempty"`
}

func (Project) TableName() string { return "fin_projects" }

// LedgerEntry is one line of the append-only ledger. There is deliberately no update or delete function for
// it anywhere in the code.
type LedgerEntry struct {
	ID           uint      `json:"id"`
	CreatedAt    time.Time `json:"created_at"`
	AccountID    uint      `gorm:"index;not null" json:"account_id"`
	Direction    string    `gorm:"type:varchar(3);not null" json:"direction"`
	AmountKobo   int64     `gorm:"not null" json:"amount_kobo"`
	Currency     string    `gorm:"type:varchar(3);not null;default:NGN" json:"currency"`
	Kind         string    `gorm:"type:varchar(16);index;not null" json:"kind"`
	CategoryID   *uint     `gorm:"index" json:"category_id,omitempty"`
	ProjectID    *uint     `gorm:"index" json:"project_id,omitempty"`
	OperationID  *uint     `gorm:"index" json:"operation_id,omitempty"`
	Counterparty string    `gorm:"type:varchar(120)" json:"counterparty,omitempty"`
	Method       string    `gorm:"type:varchar(10)" json:"method,omitempty"`
	Reference    string    `gorm:"type:varchar(80)" json:"reference,omitempty"`
	Note         string    `gorm:"type:varchar(255)" json:"note,omitempty"`
	// ReceiptNumber is the printable number given to a piece of income ("KSF-2026-0001").
	ReceiptNumber string `gorm:"type:varchar(20);index" json:"receipt_number,omitempty"`
	// RestrictedCategoryID / RestrictedProjectID mark income that was given for one purpose only.
	RestrictedCategoryID *uint `json:"restricted_category_id,omitempty"`
	RestrictedProjectID  *uint `json:"restricted_project_id,omitempty"`
	// ReversesID is the line this one undoes. Unique, so a line can be reversed only once.
	ReversesID    *uint  `gorm:"uniqueIndex" json:"reverses_id,omitempty"`
	GroupID       string `gorm:"type:varchar(36);index" json:"group_id,omitempty"` // links the two lines of a transfer
	Month         string `gorm:"type:varchar(7);index;not null" json:"month"`      // YYYY-MM, Nigerian time
	OccurredOn    string `gorm:"type:varchar(10);index;not null" json:"occurred_on"`
	CreatedByID   uint   `gorm:"not null" json:"created_by_id"`
	CreatedByName string `gorm:"type:varchar(120)" json:"created_by_name"`
}

func (LedgerEntry) TableName() string { return "fin_ledger" }

// Receipt is a photo of a paper receipt. Several can belong to one line (a replaced photo is never removed);
// the newest is the current one. Keeping the link here, not on the ledger line, keeps the ledger append-only.
type Receipt struct {
	ID           uint      `json:"id"`
	CreatedAt    time.Time `json:"created_at"`
	LedgerID     uint      `gorm:"index;not null" json:"ledger_id"`
	URL          string    `gorm:"type:varchar(500);not null" json:"url"`
	ContentType  string    `gorm:"type:varchar(30)" json:"content_type"`
	SizeBytes    int       `json:"size_bytes"`
	UploadedByID uint      `json:"uploaded_by_id"`
}

func (Receipt) TableName() string { return "fin_receipts" }

// ReceiptNumber hands out the printable income receipt numbers, one sequence per year.
type ReceiptNumber struct {
	ID        uint      `json:"id"`
	CreatedAt time.Time `json:"created_at"`
	Year      int       `gorm:"uniqueIndex:fin_rn_year_seq;not null" json:"year"`
	Seq       int       `gorm:"uniqueIndex:fin_rn_year_seq;not null" json:"seq"`
	Number    string    `gorm:"type:varchar(20);uniqueIndex;not null" json:"number"`
}

func (ReceiptNumber) TableName() string { return "fin_receipt_numbers" }

type Budget struct {
	ID          uint      `json:"id"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
	Scope       string    `gorm:"type:varchar(10);not null" json:"scope"`
	Period      string    `gorm:"type:varchar(10);not null" json:"period"` // YYYY-MM, YYYY, or "project"
	AmountKobo  int64     `gorm:"not null" json:"amount_kobo"`
	CategoryID  *uint     `gorm:"index" json:"category_id,omitempty"`
	ProjectID   *uint     `gorm:"index" json:"project_id,omitempty"`
	CreatedByID uint      `json:"created_by_id"`
}

func (Budget) TableName() string { return "fin_budgets" }

type BudgetChange struct {
	ID        uint      `json:"id"`
	CreatedAt time.Time `json:"created_at"`
	BudgetID  uint      `gorm:"index;not null" json:"budget_id"`
	OldKobo   int64     `json:"old_kobo"`
	NewKobo   int64     `json:"new_kobo"`
	Reason    string    `gorm:"type:varchar(200)" json:"reason"`
	ByID      uint      `json:"by_id"`
	ByName    string    `gorm:"type:varchar(120)" json:"by_name"`
}

func (BudgetChange) TableName() string { return "fin_budget_changes" }

// Allocation is money the church (Koinonia Global) releases to the department.
type Allocation struct {
	ID          uint      `json:"id"`
	CreatedAt   time.Time `json:"created_at"`
	Period      string    `gorm:"type:varchar(10);index;not null" json:"period"` // YYYY, YYYY-Qn or YYYY-MM
	AmountKobo  int64     `gorm:"not null" json:"amount_kobo"`
	Note        string    `gorm:"type:varchar(255)" json:"note,omitempty"`
	Received    bool      `gorm:"not null;default:false" json:"received"`
	ReceivedOn  string    `gorm:"type:varchar(10)" json:"received_on,omitempty"`
	LedgerID    *uint     `json:"ledger_id,omitempty"`
	CreatedByID uint      `json:"created_by_id"`
}

func (Allocation) TableName() string { return "fin_allocations" }

// MonthStatus records that a month is closed. A month with no row is open.
type MonthStatus struct {
	ID         uint       `json:"id"`
	Month      string     `gorm:"type:varchar(7);uniqueIndex;not null" json:"month"`
	Status     string     `gorm:"type:varchar(8);not null" json:"status"`
	ClosedByID uint       `json:"closed_by_id,omitempty"`
	ClosedAt   *time.Time `json:"closed_at,omitempty"`
	Note       string     `gorm:"type:varchar(255)" json:"note,omitempty"`
}

func (MonthStatus) TableName() string { return "fin_months" }

type Setting struct {
	Key       string    `gorm:"primaryKey;type:varchar(60)" json:"key"`
	Value     string    `gorm:"type:varchar(120);not null" json:"value"`
	UpdatedAt time.Time `json:"updated_at"`
}

func (Setting) TableName() string { return "fin_settings" }

// Audit is Finance's own detailed trail (who, when, what, with the numbers). It is private to the Finance
// holders. The shared audit log the Admin can read never gets a line about money.
type Audit struct {
	ID        uint      `json:"id"`
	CreatedAt time.Time `gorm:"index" json:"created_at"`
	UserID    uint      `gorm:"index" json:"user_id"`
	UserName  string    `gorm:"type:varchar(120)" json:"user_name"`
	Action    string    `gorm:"type:varchar(40)" json:"action"`
	Details   string    `gorm:"type:text" json:"details"`
}

func (Audit) TableName() string { return "fin_audit" }

// Tables lists every Finance table (used by migration and by tests).
func Tables() []interface{} {
	return []interface{}{&Account{}, &Category{}, &Project{}, &LedgerEntry{}, &Receipt{}, &ReceiptNumber{},
		&Budget{}, &BudgetChange{}, &Allocation{}, &MonthStatus{}, &Setting{}, &Audit{},
		&Advance{}, &Retirement{}, &RetirementLine{}, &AdvanceReminder{}, &Count{}, &BankCheck{}, &Warning{}, &WarningSetting{}, &JobRun{}, &DocumentNumber{}, &DocumentIssue{},
		&SeatCode{}, &Device{}, &SeatProposal{}, &SeatDecision{}, &ConfirmLink{}}
}

// DefaultExpenseCategories and DefaultIncomeCategories are seeded once; the Steward edits them afterwards.
var DefaultExpenseCategories = []string{"Transport", "Welfare", "Equipment running costs", "Communication", "Training", "Events", "Administration", "Other"}
var DefaultIncomeCategories = []string{"Church allocation", "Contributions", "Donations", "Other income"}

// SeedDefaults adds the default categories the first time only (never touches ones the Steward changed).
func SeedDefaults(db *gorm.DB) {
	var n int64
	db.Model(&Category{}).Count(&n)
	if n > 0 {
		return
	}
	for _, name := range DefaultExpenseCategories {
		db.Create(&Category{Name: name, Kind: KindExpenseCat, Active: true})
	}
	for _, name := range DefaultIncomeCategories {
		db.Create(&Category{Name: name, Kind: KindIncomeCat, Active: true})
	}
}

func Init() {
	db := database.GetDB()
	dbmigrate.Check(db.AutoMigrate(Tables()...))
	SeedDefaults(db)
	OpenWaitingAdvances(db)
}

// OpenWaitingAdvances is the one-time safe handling for advances that were still "waiting_confirm" when the
// owner removed the person's confirmation step (2026-10-15): the Steward records every advance as handed over in
// person, so each such advance becomes open at once and none is left stuck. It is safe to run on every start
// (it does nothing when no row is waiting). It returns how many advances it opened.
//
// Each advance it opens gets ONE line in Finance's own trail, and is marked as "migrated" (not as a real
// in-person confirmation) with the confirmed time set to the day the advance was given, not the day the server
// was started.
func OpenWaitingAdvances(db *gorm.DB) int64 {
	var waiting []Advance
	if err := db.Where("status = ?", AdvWaitingConfirm).Find(&waiting).Error; err != nil {
		return 0
	}
	wat := time.FixedZone("WAT", 3600) // Nigerian time, the clock Finance works to
	var opened int64
	for _, a := range waiting {
		when := time.Now()
		if g, err := time.ParseInLocation("2006-01-02", a.GivenOn, wat); err == nil {
			when = g
		}
		done := false
		err := db.Transaction(func(tx *gorm.DB) error {
			// Only the row still waiting is changed, so a second run (or a second server) cannot open it twice.
			res := tx.Model(&Advance{}).Where("id = ? AND status = ?", a.ID, AdvWaitingConfirm).
				Updates(map[string]interface{}{"status": AdvOpen, "collected_in_person": true, "confirmed_at": when, "confirm_method": "migrated"})
			if res.Error != nil {
				return res.Error
			}
			if res.RowsAffected == 0 {
				return nil
			}
			done = true
			return tx.Create(&Audit{UserName: "System", Action: "advance_opened",
				Details: "advance #" + itoaU(a.ID) + " for " + a.PersonName + " opened at upgrade: recorded as handed over in person"}).Error
		})
		// A failed one stays waiting and is tried again at the next start.
		if err == nil && done {
			opened++
		}
	}
	return opened
}

func itoaU(n uint) string { return strconv.FormatUint(uint64(n), 10) }
