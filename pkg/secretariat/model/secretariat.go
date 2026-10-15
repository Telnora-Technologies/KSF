package model

// Secretariat (the Secretary's role): the force's paperwork and memory. Meetings and invitations, minutes with
// decisions and actions, letters and circulars with reference numbers, notices with read receipts, the
// correspondence register, the document library, and the Operation File.
//
// Owner decision 2026-10-14: the Secretariat is the Secretary's alone. The Admin only RECEIVES what the Secretary
// sends (notices, invitations, reminders), like everyone else; a letter needs no approval. Nothing is ever deleted: a
// record is withdrawn with a reason and stays in the history. No money anywhere. No AI.

import (
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/utils/dbmigrate"
	"gorm.io/gorm"
)

const (
	// Meeting status.
	MeetPlanned   = "planned"
	MeetHeld      = "held"
	MeetCancelled = "cancelled"

	// Replies to an invitation.
	ReplyPending = "pending"
	ReplyComing  = "coming"
	ReplyCannot  = "cannot"

	// Records: filed or withdrawn (never deleted).
	StatusFiled     = "filed"
	StatusWithdrawn = "withdrawn"

	// Action status.
	ActionOpen      = "open"
	ActionDone      = "done"
	ActionWithdrawn = "withdrawn"

	// Document kinds.
	KindLetter   = "letter"
	KindMemo     = "memo"
	KindCircular = "circular"

	// Document status. A letter, memo or circular is drafted by the Secretary and sealed (numbered and sent) when
	// she sends it. DocAwaiting is legacy: documents an older version left waiting for the Admin become drafts.
	DocDraft     = "draft"
	DocAwaiting  = "awaiting"
	DocSealed    = "sealed"
	DocWithdrawn = "withdrawn"

	// Who may open a record.
	ConfNormal     = "normal"
	ConfRestricted = "restricted" // only the named people (meeting people / addressee) and the Secretary
	ConfAdminOnly  = "admin"      // only whoever wrote it and the people named on it (the Admin gets no exemption)

	// Reference kinds: KSF/MIN/2026/0007.
	RefMinutes  = "MIN"
	RefOutgoing = "OUT"
	RefIncoming = "IN"
	RefCircular = "CIR"
	RefMemo     = "MEM"

	// Register.
	DirIn  = "in"
	DirOut = "out"

	RegReceived = "received"
	RegWith     = "with"
	RegAnswered = "answered"
	RegClosed   = "closed"
)

func (Meeting) TableName() string           { return "sec_meetings" }
func (MeetingPerson) TableName() string     { return "sec_meeting_people" }
func (Minute) TableName() string            { return "sec_minutes" }
func (Decision) TableName() string          { return "sec_decisions" }
func (Action) TableName() string            { return "sec_actions" }
func (Document) TableName() string          { return "sec_documents" }
func (Notice) TableName() string            { return "sec_notices" }
func (DocumentRecipient) TableName() string { return "sec_document_recipients" }
func (NoticeRecipient) TableName() string   { return "sec_notice_recipients" }
func (RegisterEntry) TableName() string     { return "sec_register" }
func (LibraryItem) TableName() string       { return "sec_library" }
func (Counter) TableName() string           { return "sec_counters" }

// Counter hands out the next reference number per kind and year.
type Counter struct {
	ID   uint   `json:"id"`
	Kind string `gorm:"type:varchar(8);uniqueIndex:idx_sec_counter;not null" json:"kind"`
	Year int    `gorm:"uniqueIndex:idx_sec_counter;not null" json:"year"`
	N    int    `gorm:"not null;default:0" json:"n"`
}

// Meeting is a planned or held meeting. StartsAt is stored as a real moment; the screens show Nigerian time.
type Meeting struct {
	ID        uint       `json:"id"`
	CreatedAt time.Time  `json:"created_at"`
	UpdatedAt time.Time  `json:"updated_at"`
	Title     string     `gorm:"type:varchar(160);not null" json:"title"`
	Venue     string     `gorm:"type:varchar(160)" json:"venue,omitempty"`
	Agenda    string     `gorm:"type:text" json:"agenda,omitempty"`
	StartsAt  time.Time  `gorm:"index;not null" json:"starts_at"`
	EndsAt    *time.Time `json:"ends_at,omitempty"`
	Status    string     `gorm:"type:varchar(12);index;not null;default:'planned'" json:"status"`
	// Recurrence: "", "weekly" or "monthly". The next one is created when this one is marked held.
	Recurrence string `gorm:"type:varchar(10)" json:"recurrence,omitempty"`
	// CancelReason is filled when a meeting is cancelled.
	CancelReason string `gorm:"type:varchar(255)" json:"cancel_reason,omitempty"`
	CreatedBy    uint   `gorm:"index;not null" json:"created_by"`
	Remindered   bool   `gorm:"default:false" json:"-"`                 // the one-hour reminder went out
	Reschedules  int    `gorm:"default:0" json:"reschedules,omitempty"` // how many times the time or place was changed
	MatterID     uint   `gorm:"index" json:"matter_id,omitempty"`
	Confidential string `gorm:"type:varchar(12);default:'normal'" json:"confidentiality"`
}

// MeetingPerson is one invited person (an account) or guest (a typed name, no account).
type MeetingPerson struct {
	ID        uint   `json:"id"`
	MeetingID uint   `gorm:"index;not null" json:"meeting_id"`
	UserID    uint   `gorm:"index" json:"user_id"` // 0 for a guest
	GuestName string `gorm:"type:varchar(120)" json:"guest_name,omitempty"`
	Reply     string `gorm:"type:varchar(10);not null;default:'pending'" json:"reply"`
	Reason    string `gorm:"type:varchar(255)" json:"reason,omitempty"`
	Present   bool   `gorm:"default:false" json:"present"`
	Apology   bool   `gorm:"default:false" json:"apology"`
}

// Minute is the formatted minutes of one meeting (a meeting may have a later correction as a new minute).
type Minute struct {
	ID           uint      `json:"id"`
	CreatedAt    time.Time `gorm:"index" json:"created_at"`
	MeetingID    uint      `gorm:"index" json:"meeting_id"`
	RefCode      string    `gorm:"type:varchar(30);uniqueIndex;not null" json:"ref_code"`
	Title        string    `gorm:"type:varchar(160)" json:"title"`
	Body         string    `gorm:"type:text" json:"body"` // the finished, formatted minutes
	Status       string    `gorm:"type:varchar(12);index;not null;default:'filed'" json:"status"`
	Withdrawn    string    `gorm:"type:varchar(255)" json:"withdrawn_reason,omitempty"`
	Confidential string    `gorm:"type:varchar(12);default:'normal'" json:"confidentiality"`
	CreatedBy    uint      `gorm:"index;not null" json:"created_by"`
}

// Decision is one decision recorded in a minute.
type Decision struct {
	ID        uint      `json:"id"`
	CreatedAt time.Time `json:"created_at"`
	MinuteID  uint      `gorm:"index;not null" json:"minute_id"`
	MeetingID uint      `gorm:"index" json:"meeting_id"`
	Text      string    `gorm:"type:text;not null" json:"text"`
}

// Action is something a person must do by a day. It chases itself (see chase.go); escalation goes to the Secretary.
type Action struct {
	ID        uint       `json:"id"`
	CreatedAt time.Time  `gorm:"index" json:"created_at"`
	UpdatedAt time.Time  `json:"updated_at"`
	MeetingID uint       `gorm:"index" json:"meeting_id,omitempty"`
	MinuteID  uint       `gorm:"index" json:"minute_id,omitempty"`
	Text      string     `gorm:"type:varchar(500);not null" json:"text"`
	OwnerID   uint       `gorm:"index" json:"owner_id"`                            // 0 = nobody yet (the morning view flags it)
	OwnerText string     `gorm:"type:varchar(120)" json:"owner_text,omitempty"`    // the name as typed, when no account matched
	DueDate   string     `gorm:"type:varchar(10);index" json:"due_date,omitempty"` // YYYY-MM-DD, Nigerian time
	Status    string     `gorm:"type:varchar(12);index;not null;default:'open'" json:"status"`
	DoneAt    *time.Time `json:"done_at,omitempty"`
	DoneNote  string     `gorm:"type:varchar(255)" json:"done_note,omitempty"`
	Withdrawn string     `gorm:"type:varchar(255)" json:"withdrawn_reason,omitempty"`
	CreatedBy uint       `gorm:"index" json:"created_by"`
	// Chase memory so each step happens once.
	NudgedDay string `gorm:"type:varchar(10)" json:"-"` // the day the "due tomorrow" nudge went out
	ChasedDay string `gorm:"type:varchar(10)" json:"-"` // the last day the owner was chased for being overdue
	AdminTold bool   `gorm:"default:false" json:"-"`    // the escalation (Secretary told) was done
	// MatterID ties it to a matter (the thread of everything about one subject).
	MatterID uint `gorm:"index" json:"matter_id,omitempty"`
	// BlockedByID: this action cannot start until that other action is done (0 = not blocked).
	BlockedByID uint `gorm:"index" json:"blocked_by_id,omitempty"`
	// Reschedules counts how many times the date was moved; CarriedCount how many meeting agendas it was carried to.
	Reschedules  int  `gorm:"default:0" json:"reschedules,omitempty"`
	CarriedCount int  `gorm:"default:0" json:"carried_count,omitempty"`
	OperationID  uint `gorm:"index" json:"operation_id,omitempty"`
}

// Document is a letter, memo or circular. RefCode is empty until it is sealed.
type Document struct {
	ID           uint       `json:"id"`
	CreatedAt    time.Time  `gorm:"index" json:"created_at"`
	UpdatedAt    time.Time  `json:"updated_at"`
	Kind         string     `gorm:"type:varchar(10);index;not null" json:"kind"`
	Template     string     `gorm:"type:varchar(40)" json:"template,omitempty"`
	RefCode      string     `gorm:"type:varchar(30);index" json:"ref_code,omitempty"`
	Subject      string     `gorm:"type:varchar(200);not null" json:"subject"`
	To           string     `gorm:"column:addressee;type:varchar(200)" json:"to,omitempty"` // addressee as written on the letter
	Body         string     `gorm:"type:text" json:"body"`
	Audience     string     `gorm:"type:varchar(1000)" json:"audience,omitempty"` // who in KSF receives it: "all", "role:<name>", "operation:<id>" or "user:<id>[,<id>...]"
	Status       string     `gorm:"type:varchar(12);index;not null;default:'draft'" json:"status"`
	ReturnNote   string     `gorm:"type:varchar(255)" json:"return_note,omitempty"` // legacy: why it was sent back, or the note that an old waiting letter is ready to send
	Withdrawn    string     `gorm:"type:varchar(255)" json:"withdrawn_reason,omitempty"`
	Confidential string     `gorm:"type:varchar(12);default:'normal'" json:"confidentiality"`
	OperationID  uint       `gorm:"index" json:"operation_id,omitempty"`
	CreatedBy    uint       `gorm:"index;not null" json:"created_by"`
	ApprovedBy   uint       `json:"approved_by,omitempty"`
	SealedAt     *time.Time `json:"sealed_at,omitempty"`
	NoticeID     uint       `gorm:"index" json:"notice_id,omitempty"` // the notice a sealed circular became
	MatterID     uint       `gorm:"index" json:"matter_id,omitempty"`
}

// DocumentRecipient is one person in KSF a sealed letter or memo was delivered to (owner decision 2026-10-15: every
// role has a "Letters sent to me" list). Circulars do not use this table: they reach people as notices, and the
// combined list joins those in. Legacy letters have no rows here and simply do not appear in anybody's list.
type DocumentRecipient struct {
	ID         uint       `json:"id"`
	CreatedAt  time.Time  `json:"created_at"`
	DocumentID uint       `gorm:"uniqueIndex:idx_sec_doc_user;index;not null" json:"document_id"`
	UserID     uint       `gorm:"uniqueIndex:idx_sec_doc_user;index;not null" json:"user_id"`
	ReadAt     *time.Time `json:"read_at,omitempty"`
}

// Notice is something sent to a group, with read receipts (who has not read it is a live list).
type Notice struct {
	ID         uint      `json:"id"`
	CreatedAt  time.Time `gorm:"index" json:"created_at"`
	Title      string    `gorm:"type:varchar(200);not null" json:"title"`
	Body       string    `gorm:"type:text" json:"body"`
	Audience   string    `gorm:"type:varchar(1000)" json:"audience"`
	RefCode    string    `gorm:"type:varchar(30)" json:"ref_code,omitempty"`
	DocumentID uint      `gorm:"index" json:"document_id,omitempty"`
	CreatedBy  uint      `gorm:"index;not null" json:"created_by"`
	Withdrawn  string    `gorm:"type:varchar(255)" json:"withdrawn_reason,omitempty"`
}

// NoticeRecipient is one person the notice was sent to; ReadAt is set when they open it.
type NoticeRecipient struct {
	ID       uint       `json:"id"`
	NoticeID uint       `gorm:"uniqueIndex:idx_sec_notice_user;index;not null" json:"notice_id"`
	UserID   uint       `gorm:"uniqueIndex:idx_sec_notice_user;index;not null" json:"user_id"`
	ReadAt   *time.Time `json:"read_at,omitempty"`
	// RemindedAt: the last time this person was reminded to read it.
	RemindedAt *time.Time `json:"-"`
}

// RegisterEntry is one line of the correspondence book (letters in and out).
type RegisterEntry struct {
	ID         uint      `json:"id"`
	CreatedAt  time.Time `gorm:"index" json:"created_at"`
	UpdatedAt  time.Time `json:"updated_at"`
	Direction  string    `gorm:"type:varchar(4);index;not null" json:"direction"`
	RefCode    string    `gorm:"type:varchar(30);uniqueIndex;not null" json:"ref_code"`
	Party      string    `gorm:"type:varchar(160);not null" json:"party"` // from (in) or to (out)
	Subject    string    `gorm:"type:varchar(200);not null" json:"subject"`
	DateOn     string    `gorm:"type:varchar(10);index" json:"date_on"` // the date on the letter, YYYY-MM-DD
	Status     string    `gorm:"type:varchar(10);index;not null;default:'received'" json:"status"`
	WithUserID uint      `gorm:"index" json:"with_user_id,omitempty"` // who is dealing with it
	ReplyDue   string    `gorm:"type:varchar(10)" json:"reply_due,omitempty"`
	Notes      string    `gorm:"type:varchar(500)" json:"notes,omitempty"`
	Photo      string    `gorm:"type:text" json:"-"`                           // legacy column (raw picture text): no longer written or sent out
	PhotoURL   *string   `gorm:"type:varchar(500)" json:"photo_url,omitempty"` // the stored photo of the letter
	DocumentID uint      `gorm:"index" json:"document_id,omitempty"`
	CreatedBy  uint      `gorm:"index;not null" json:"created_by"`
	Withdrawn  string    `gorm:"type:varchar(255)" json:"withdrawn_reason,omitempty"`
	// Chase memory for "waiting for a reply".
	ChasedDay    string `gorm:"type:varchar(10)" json:"-"`
	Confidential string `gorm:"type:varchar(12);default:'normal'" json:"confidentiality"`
	MatterID     uint   `gorm:"index" json:"matter_id,omitempty"`
}

func (Matter) TableName() string        { return "sec_matters" }
func (RollCall) TableName() string      { return "sec_roll_calls" }
func (RollCallEntry) TableName() string { return "sec_roll_call_entries" }

const (
	// Roll call kinds. A meeting is NOT an operation: its roll call is kept apart from operation check-ins.
	RollOperation = "operation"
	RollMeeting   = "meeting"
	RollOther     = "other" // a parade, a training, a service: anything that is neither

	RollOpen   = "open"
	RollClosed = "closed"

	AttPresent  = "present"
	AttLate     = "late"
	AttAbsent   = "absent"
	AttExcused  = "excused"
	AttUnmarked = "unmarked"
)

// RollCall is one taking of attendance: for an operation (pre-filled from the roster and the check-ins), for a
// meeting (pre-filled from the invitations) or for any other gathering (people added by hand). It never changes
// the operation's own check-in records: those stay exactly as the phones made them.
type RollCall struct {
	ID          uint       `json:"id"`
	CreatedAt   time.Time  `gorm:"index" json:"created_at"`
	UpdatedAt   time.Time  `json:"updated_at"`
	Kind        string     `gorm:"type:varchar(10);index;not null" json:"kind"`
	Title       string     `gorm:"type:varchar(160);not null" json:"title"`
	OperationID uint       `gorm:"index" json:"operation_id,omitempty"`
	MeetingID   uint       `gorm:"index" json:"meeting_id,omitempty"`
	Day         string     `gorm:"type:varchar(10);index;not null" json:"day"` // Nigerian date it was taken for
	Status      string     `gorm:"type:varchar(8);index;not null;default:'open'" json:"status"`
	Note        string     `gorm:"type:varchar(255)" json:"note,omitempty"`
	TakenBy     uint       `gorm:"index;not null" json:"taken_by"`
	ClosedAt    *time.Time `json:"closed_at,omitempty"`
}

// RollCallEntry is one person (an account, or a guest typed by name) on a roll call.
type RollCallEntry struct {
	ID         uint       `json:"id"`
	RollCallID uint       `gorm:"index:idx_sec_roll_entry;index;not null" json:"roll_call_id"`
	UserID     uint       `gorm:"index:idx_sec_roll_entry;index" json:"user_id"` // 0 for a guest
	GuestName  string     `gorm:"type:varchar(120)" json:"guest_name,omitempty"`
	Status     string     `gorm:"type:varchar(10);not null;default:'unmarked'" json:"status"`
	Source     string     `gorm:"type:varchar(10)" json:"source"` // "checkin" (from the phone) or "secretary"
	ArrivedAt  *time.Time `json:"arrived_at,omitempty"`
	Note       string     `gorm:"type:varchar(255)" json:"note,omitempty"`
	MarkedBy   uint       `json:"marked_by,omitempty"`
	// Withdrawn from an open roll call (owner decision 2026-10-13: nothing is deleted). A removed entry stays as
	// history and is ignored by every count, list, closing step and attendance record (see NotRemoved).
	RemovedAt     *time.Time `gorm:"index" json:"removed_at,omitempty"`
	RemovedByID   *uint      `json:"removed_by_id,omitempty"`
	RemovedReason string     `gorm:"type:varchar(200)" json:"removed_reason,omitempty"`
}

// NotRemoved is the scope every query on roll-call entries uses so withdrawn entries are never counted.
func NotRemoved(db *gorm.DB) *gorm.DB { return db.Where("removed_at IS NULL") }

const (
	MatterOpen   = "open"
	MatterClosed = "closed"
)

// Matter is a thread: everything about one subject (meetings, decisions, actions, letters, notices) so its whole
// history can be traced from the records. Records join a matter automatically when their words clearly match its
// title, or by hand.
type Matter struct {
	ID          uint      `json:"id"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
	Title       string    `gorm:"type:varchar(160);not null;index" json:"title"`
	Keywords    string    `gorm:"type:varchar(255)" json:"keywords,omitempty"` // extra words that also belong to it
	Status      string    `gorm:"type:varchar(10);index;not null;default:'open'" json:"status"`
	OperationID uint      `gorm:"index" json:"operation_id,omitempty"`
	ClosedNote  string    `gorm:"type:varchar(255)" json:"closed_note,omitempty"`
	CreatedBy   uint      `gorm:"index" json:"created_by"`
}

// LibraryItem is a standing document everyone can read (constitution, policy, standing orders).
type LibraryItem struct {
	ID        uint      `json:"id"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
	Title     string    `gorm:"type:varchar(200);not null;index" json:"title"`
	Category  string    `gorm:"type:varchar(60);index" json:"category"`
	Body      string    `gorm:"type:text" json:"body"`
	Version   int       `gorm:"default:1" json:"version"`
	Active    bool      `gorm:"default:true;index" json:"active"`
	AddedBy   uint      `json:"added_by"`
}

// Init creates the tables (additive, safe to repeat).
func Init() {
	db := database.GetDB()
	dbmigrate.Check(db.AutoMigrate(&Counter{}, &Meeting{}, &MeetingPerson{}, &Minute{}, &Decision{}, &Action{},
		&Document{}, &DocumentRecipient{}, &Notice{}, &NoticeRecipient{}, &RegisterEntry{}, &LibraryItem{}, &Matter{}, &RollCall{}, &RollCallEntry{}))
	// The old UNIQUE (roll_call_id, user_id) index cannot coexist with withdrawn entries (the same person may be
	// added again after being withdrawn, and guests all share user_id 0). The plain index above replaces it.
	if m := db.Migrator(); m.HasIndex(&RollCallEntry{}, "idx_sec_roll_user") {
		dbmigrate.Check(m.DropIndex(&RollCallEntry{}, "idx_sec_roll_user"))
	}
}
