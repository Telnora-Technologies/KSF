package model

// Inventory (the Guardian's role). What the force owns, where it is and who has it. No money in the ledger:
// stock moves never carry prices (owner decision 2026-10-12). Since 2026-10-16 the Guardian may note WHAT AN ADD
// STOCK COST (price per item, supplier, receipt number, date bought) in a separate small table, for reference only:
// it is not linked to Finance and makes no ledger entry.
//
// Stock is never stored as a number that can drift. Every change is a row in the ledger (Move) with the
// effect it has on the store and on the holder worked out when it is written; what is on hand and what a
// person holds are SUMS of the ledger. A mistake is corrected by a new row (an undo), never by editing.

import (
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/utils/dbmigrate"
)

const (
	KindCounted = "counted" // identical things counted in numbers (100 vests)
	KindTracked = "tracked" // single things followed one by one (radio 14)

	CondGood         = "good"
	CondNeedsService = "needs_service"
	CondDamaged      = "damaged"
	CondLost         = "lost"

	// Move kinds.
	MoveReceive  = "receive"  // new stock arrives in the store
	MoveIssue    = "issue"    // store -> a person or an operation
	MoveReturn   = "return"   // a person or an operation -> store
	MoveLost     = "lost"     // gone from the holder, never came back
	MoveWriteOff = "writeoff" // removed from the store (worn out, destroyed)
	MoveAdjust   = "adjust"   // correct the store count after a count (stock-take)
	MoveUndo     = "undo"     // reverses an earlier move

	HolderUser      = "user"
	HolderOperation = "operation"

	// Requests.
	ReqRequested = "requested"
	ReqApproved  = "approved"
	ReqIssued    = "issued"
	ReqRefused   = "refused"

	// UndoWindow is how long after a move the Guardian can still undo it.
	UndoWindowMinutes = 10
)

// Location is a named storage place.
type Location struct {
	ID        uint      `json:"id"`
	CreatedAt time.Time `json:"created_at"`
	Name      string    `gorm:"type:varchar(80);uniqueIndex;not null" json:"name"`
}

func (Location) TableName() string { return "inventory_locations" }
func (Item) TableName() string     { return "inventory_items" }
func (Move) TableName() string     { return "inventory_moves" }

// Item is one kind of thing (counted) or one single thing (tracked).
// Name is what people call it ("Vest", "Radio"); Code is unique ("Vest", "Radio 14").
type Item struct {
	ID        uint      `json:"id"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
	Code      string    `gorm:"type:varchar(80);uniqueIndex;not null" json:"code"`
	Name      string    `gorm:"type:varchar(80);index;not null" json:"name"`
	// Renamed: somebody gave this item a new name. Then the name is always shown first with the code beside it, even
	// when the new name is just the code's own word ("Radio" for "Radio 3").
	Renamed   bool   `gorm:"default:false;not null" json:"renamed"`
	Category  string `gorm:"type:varchar(60);index" json:"category"`
	Kind      string `gorm:"type:varchar(10);not null" json:"kind"`
	Serial    string `gorm:"type:varchar(80)" json:"serial,omitempty"`
	Condition string `gorm:"type:varchar(20);not null;default:'good'" json:"condition"`
	// LocationID: where it is kept when it is in the store.
	LocationID *uint  `gorm:"index" json:"location_id,omitempty"`
	Notes      string `gorm:"type:varchar(255)" json:"notes,omitempty"`
	// Tags are extra words people may use to find it ("light, torch, lamp").
	Tags string `gorm:"type:varchar(255)" json:"tags,omitempty"`
	// MinLevel: warn when the store holds fewer than this (counted items).
	MinLevel int  `gorm:"default:0" json:"min_level"`
	Active   bool `gorm:"default:true;index" json:"active"`
	// ServiceEveryDays: a tracked item is due for service this many days after the last service.
	ServiceEveryDays int        `gorm:"default:0" json:"service_every_days,omitempty"`
	LastServicedAt   *time.Time `json:"last_serviced_at,omitempty"`
	Photo            string     `gorm:"type:text" json:"photo,omitempty"`
}

// Move is one row of the ledger.
type Move struct {
	ID        uint      `json:"id"`
	CreatedAt time.Time `gorm:"index" json:"created_at"`
	ItemID    uint      `gorm:"index;not null" json:"item_id"`
	Kind      string    `gorm:"type:varchar(10);not null" json:"kind"`
	// Quantity is what the person asked for (always positive, except an adjust which may be negative).
	Quantity int `gorm:"not null" json:"quantity"`
	// The effect on the store and on the holder, worked out when the row is written.
	StoreDelta  int    `gorm:"not null" json:"store_delta"`
	HolderDelta int    `gorm:"not null" json:"holder_delta"`
	HolderType  string `gorm:"type:varchar(10);index" json:"holder_type,omitempty"`
	HolderID    uint   `gorm:"index" json:"holder_id,omitempty"`
	OperationID uint   `gorm:"index" json:"operation_id,omitempty"` // the operation it was issued for / came back from
	ActorID     uint   `gorm:"index;not null" json:"actor_id"`      // who did it (the Guardian)
	Condition   string `gorm:"type:varchar(20)" json:"condition,omitempty"`
	Note        string `gorm:"type:varchar(255)" json:"note,omitempty"`
	// DueAt: when an issued item is expected back.
	DueAt *time.Time `json:"due_at,omitempty"`
	// UndoOf is set on an undo row (the move it reverses); UndoneBy is set on the reversed move.
	UndoOf   *uint `gorm:"index" json:"undo_of,omitempty"`
	UndoneBy *uint `gorm:"index" json:"undone_by,omitempty"`
	// GroupID ties together the moves of one action (a kit, or "the whole roster").
	GroupID string `gorm:"type:varchar(40);index" json:"group_id,omitempty"`
	// Handover confirmation: the receiver confirms in their own app with fingerprint or PIN.
	ConfirmedAt   *time.Time `json:"confirmed_at,omitempty"`
	ConfirmMethod string     `gorm:"type:varchar(10)" json:"confirm_method,omitempty"`
	ConfirmLat    *float64   `json:"confirm_lat,omitempty"`
	ConfirmLng    *float64   `json:"confirm_lng,omitempty"`
}

// Request is an operation's ask for equipment: made by its Gideon or a team lead, decided by the Guardian.
type Request struct {
	ID           uint       `json:"id"`
	CreatedAt    time.Time  `json:"created_at"`
	UpdatedAt    time.Time  `json:"updated_at"`
	OperationID  uint       `gorm:"index;not null" json:"operation_id"`
	RequesterID  uint       `gorm:"index;not null" json:"requester_id"`
	Status       string     `gorm:"type:varchar(10);index;not null" json:"status"`
	Note         string     `gorm:"type:varchar(255)" json:"note,omitempty"`
	DecidedByID  uint       `json:"decided_by_id,omitempty"`
	DecidedAt    *time.Time `json:"decided_at,omitempty"`
	DecisionNote string     `gorm:"type:varchar(255)" json:"decision_note,omitempty"`
	// ReceivedAt / ReceivedNote: the requester said the equipment approved to the operation arrived (2026-10-16).
	ReceivedAt   *time.Time `json:"received_at,omitempty"`
	ReceivedNote string     `gorm:"type:varchar(255)" json:"received_note,omitempty"`
}

func (Request) TableName() string { return "inventory_requests" }

// RequestLine is one thing asked for: by name ("Vest"), and how many.
type RequestLine struct {
	ID        uint   `json:"id"`
	RequestID uint   `gorm:"index;not null" json:"request_id"`
	Name      string `gorm:"type:varchar(80);not null" json:"name"`
	Quantity  int    `gorm:"not null" json:"quantity"`
}

func (RequestLine) TableName() string { return "inventory_request_lines" }

// Kit is a standard set of things ("Access Control kit"), issued to each person in one go.
type Kit struct {
	ID        uint      `json:"id"`
	CreatedAt time.Time `json:"created_at"`
	Name      string    `gorm:"type:varchar(80);uniqueIndex;not null" json:"name"`
	// Role (optional): the team the kit is for, so "issue the kit to everyone on the roster" gives each
	// person the kit of their own team.
	Role string `gorm:"type:varchar(40);index" json:"role,omitempty"`
}

func (Kit) TableName() string { return "inventory_kits" }

type KitLine struct {
	ID       uint   `json:"id"`
	KitID    uint   `gorm:"index;not null" json:"kit_id"`
	Name     string `gorm:"type:varchar(80);not null" json:"name"`
	Quantity int    `gorm:"not null" json:"quantity"`
}

func (KitLine) TableName() string { return "inventory_kit_lines" }

// NeedRule says how much of a thing one person on an operation needs ("1 radio per 3 people"), so the
// readiness check can size what an operation needs from its roster. PerPeople people share Quantity.
type NeedRule struct {
	ID        uint   `json:"id"`
	Name      string `gorm:"type:varchar(80);uniqueIndex;not null" json:"name"`
	Quantity  int    `gorm:"not null" json:"quantity"`
	PerPeople int    `gorm:"not null" json:"per_people"`
}

func (NeedRule) TableName() string { return "inventory_need_rules" }

// StockTake records a finished count of one storage place.
type StockTake struct {
	ID          uint      `json:"id"`
	CreatedAt   time.Time `json:"created_at"`
	ActorID     uint      `json:"actor_id"`
	LocationID  *uint     `json:"location_id,omitempty"`
	Note        string    `gorm:"type:varchar(255)" json:"note,omitempty"`
	Differences int       `json:"differences"`
}

func (StockTake) TableName() string { return "inventory_stock_takes" }

// Notes written on the ledger row of a retire / bring-back (both are MoveAdjust rows; the note tells them apart, and
// Undo refuses them: a retire is reversed with Bring back).
const (
	RetiredNotePrefix  = "Retired: "
	RestoredNotePrefix = "Brought back: "
)

// Purchase is what one Add stock cost, noted by the Guardian: optional, for reference, NOT in Finance, no ledger
// entry. One row per receive move that carried any purchase detail (price, supplier or receipt number).
type Purchase struct {
	ID        uint      `json:"id"`
	CreatedAt time.Time `json:"created_at"`
	ItemID    uint      `gorm:"index;not null" json:"item_id"`
	MoveID    uint      `gorm:"index;not null" json:"move_id"`
	Quantity  int       `gorm:"not null" json:"quantity"`
	// UnitPriceKobo: price of ONE item in kobo (whole numbers only, so nothing drifts). Nil = no price given.
	UnitPriceKobo *int64 `json:"unit_price_kobo,omitempty"`
	Supplier      string `gorm:"type:varchar(120)" json:"supplier,omitempty"`
	Invoice       string `gorm:"type:varchar(60)" json:"invoice,omitempty"`
	BoughtOn      string `gorm:"type:varchar(10);index" json:"bought_on"` // YYYY-MM-DD
	ActorID       uint   `gorm:"index;not null" json:"actor_id"`
}

func (Purchase) TableName() string { return "inventory_purchases" }

func Init() {
	db := database.GetDB()
	dbmigrate.Check(db.AutoMigrate(&Location{}, &Item{}, &Move{}, &Request{}, &RequestLine{}, &Kit{}, &KitLine{}, &NeedRule{}, &StockTake{}, &Purchase{}))
}
