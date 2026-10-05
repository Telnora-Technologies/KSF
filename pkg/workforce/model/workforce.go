package model

import (
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/dbmigrate"
)

// Organization is the top-level tenant boundary for the platform (KSF,
// KMEDIA, and any future organization). Code is the short, admin-defined
// segment used as the first part of every ID label, e.g. "KSF" in
// "KSF/SEC/LAG/0001" — never hardcoded in application code.
type Organization struct {
	ID        uint             `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt time.Time        `bson:"created_at" json:"created_at"`
	UpdatedAt time.Time        `bson:"updated_at" json:"updated_at"`
	Creator   *userModel.Users `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId uint             `gorm:"not null" bson:"creator_id" json:"creator_id"`
	Name      string           `gorm:"not null" bson:"name" json:"name"`
	Code      string           `gorm:"unique; not null" bson:"code" json:"code"`
	// IssuedCount is populated the same way Operations.IncidentCount is — a
	// single batch query (see usecase.attachOrganizationIssuedCounts), never
	// a per-row query. Not stored; used by the frontend to lock the Code
	// field once badges have been issued under it.
	IssuedCount int64 `gorm:"-" json:"issued_count"`
}

// Location is a simple named place (e.g. "Abuja") that belongs to exactly
// one Organization — "KMEDIA/ABJ/0001". It used to require a
// COUNTRY->STATE->CITY->OPERATIONAL_REGION parent chain (via a ParentId)
// before it could be created at all, which blocked creating a single
// standalone place with nothing to nest it under; that hierarchy and the
// cross-organization sharing it implied are both gone. Old Type/ParentId
// columns are left in the database (untouched, unused) so no existing row
// is affected by this change.
type Location struct {
	ID             uint             `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt      time.Time        `bson:"created_at" json:"created_at"`
	UpdatedAt      time.Time        `bson:"updated_at" json:"updated_at"`
	Creator        *userModel.Users `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId      uint             `gorm:"not null" bson:"creator_id" json:"creator_id"`
	Name           string           `gorm:"not null" bson:"name" json:"name"`
	Expression     string           `gorm:"not null;index:idx_org_loc_expr,unique" bson:"expression" json:"expression"`
	OrganizationId uint             `gorm:"not null;index:idx_org_loc_expr,unique" bson:"organization_id" json:"organization_id"`
	Organization   *Organization    `gorm:"foreignKey:OrganizationId" json:"organization,omitempty"`
	// IssuedCount is populated the same way Operations.IncidentCount is — a
	// single batch query (see usecase.attachLocationIssuedCounts), never a
	// per-row query. Not stored; used by the frontend to lock the
	// Expression field once badges have been issued under it.
	IssuedCount int64 `gorm:"-" json:"issued_count"`
}

// Departments belong to exactly one Organization. A department can operate
// in many Locations — the Location is chosen per Workforce assignment /
// per ID slot, not fixed on the department itself.
type Departments struct {
	ID             uint          `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt      time.Time     `bson:"created_at" json:"created_at"`
	UpdatedAt      time.Time     `bson:"updated_at" json:"updated_at"`
	Creator        *userModel.Users `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId      uint          `gorm:"not null" bson:"creator_id" json:"creator_id"`
	Name           string        `gorm:"not null" bson:"name" json:"name"`
	Expression     string        `gorm:"not null;index:idx_org_expr,unique" bson:"expression" json:"expression"`
	OrganizationId uint          `gorm:"not null;index:idx_org_expr,unique" bson:"organization_id" json:"organization_id"`
	Organization   *Organization `gorm:"foreignKey:OrganizationId" json:"organization,omitempty"`
	// IssuedCount is populated the same way Operations.IncidentCount is — a
	// single batch query (see usecase.attachDepartmentIssuedCounts), never a
	// per-row query. Not stored; used by the frontend to lock the
	// Expression field once badges have been issued under it.
	IssuedCount int64 `gorm:"-" json:"issued_count"`
}

// Workforce is a person's assignment record. Label/OrganizationId are
// copied from the WorkforceIDSlot at assignment time (see
// workforce_id_usecase.go) rather than computed here.
type Workforce struct {
	ID                uint             `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt         time.Time        `bson:"created_at" json:"created_at"`
	UpdatedAt         time.Time        `bson:"updated_at" json:"updated_at"`
	Creator           *userModel.Users `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId         uint             `gorm:"not null" bson:"creator_id" json:"creator_id"`
	// Not unique: the same label is expected to appear on more than one
	// Workforce row over the ID's lifetime (one row per past/current
	// holder) — "only one active holder at a time" is enforced by
	// WorkforceIDAssignment.IsCurrentFlag's unique index, not here.
	Label             string           `gorm:"index;not null" bson:"label" json:"label"`
	// A workforce record is an OUTSIDE person the organisation manages (not an app
	// user): these are the details that matter about them. Branch is the Location
	// below (Abuja, Lagos, Kogi, Kaduna...).
	Name              string           `gorm:"type:varchar(120);not null" bson:"name" json:"name"`
	Age               uint             `gorm:"not null;default:0" bson:"age" json:"age"`
	PhoneNumber       string           `gorm:"type:varchar(30);not null" bson:"phone_number" json:"phone_number"`
	// Legacy only: older records were linked to an app user. New records never set it.
	User              *userModel.Users `gorm:"foreignKey:UserId" json:"user,omitempty"`
	UserId            *uint            `gorm:"index" bson:"user_id" json:"user_id,omitempty"`
	Department        *Departments     `gorm:"foreignKey:DepartmentId" json:"department,omitempty"`
	DepartmentId      uint             `gorm:"not null" bson:"department_id" json:"department_id"`
	Location          *Location        `gorm:"foreignKey:LocationId" json:"location,omitempty"`
	LocationId        uint             `gorm:"not null" bson:"location_id" json:"location_id"`
	OrganizationId    uint             `gorm:"not null" bson:"organization_id" json:"organization_id"`
	SlotId            uint             `gorm:"not null" bson:"slot_id" json:"slot_id"`
	IsActive          bool             `gorm:"default:true" bson:"is_active" json:"is_active"`
}

// WorkforceIDSlot is the durable ID identity ("KSF/SEC/LAG/0001") —
// separate from Workforce, which represents a person's current or past
// occupancy of that identity. Uniqueness/allocation are scoped by
// (OrganizationId, DepartmentId, LocationId, Sequence): the same department
// can hand out an independent 0001..N sequence per location.
type WorkforceIDSlot struct {
	ID              uint       `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt       time.Time  `bson:"created_at" json:"created_at"`
	UpdatedAt       time.Time  `bson:"updated_at" json:"updated_at"`
	OrganizationId  uint       `gorm:"not null;index:idx_slot_scope,unique" bson:"organization_id" json:"organization_id"`
	DepartmentId    uint       `gorm:"not null;index:idx_slot_scope,unique" bson:"department_id" json:"department_id"`
	LocationId      uint       `gorm:"not null;index:idx_slot_scope,unique" bson:"location_id" json:"location_id"`
	Sequence        uint       `gorm:"not null;index:idx_slot_scope,unique" bson:"sequence" json:"sequence"`
	Label           string     `gorm:"unique;not null" bson:"label" json:"label"`
	// C6b: see the identical Type field's comment above.
	Status          string     `gorm:"type:varchar(20);not null;default:'AVAILABLE'" bson:"status" json:"status"`
	AvailableAt     *time.Time `bson:"available_at" json:"available_at,omitempty"`
	CurrentHolderId *uint      `bson:"current_holder_id" json:"current_holder_id,omitempty"`
	// Filled in when listing (not stored): who holds the ID now.
	HolderName string `gorm:"-" json:"holder_name,omitempty"`
}

// WorkforceIDAssignment is the append-only history of who has held a given
// slot. IsCurrentFlag is the mechanism that makes "at most one active
// holder per slot" a database guarantee rather than an application-level
// promise: MySQL unique indexes treat every NULL as distinct, so storing
// SlotId here only while the assignment is open (and NULL once revoked)
// gives a real unique constraint on "one open assignment per slot".
type WorkforceIDAssignment struct {
	ID               uint       `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt        time.Time  `bson:"created_at" json:"created_at"`
	OrganizationId   uint       `gorm:"not null;index" bson:"organization_id" json:"organization_id"`
	SlotId           uint       `gorm:"not null;index" bson:"slot_id" json:"slot_id"`
	WorkforceId      uint       `gorm:"not null" bson:"workforce_id" json:"workforce_id"`
	// Legacy only (see Workforce.UserId); WorkforceId identifies the person.
	UserId           *uint      `bson:"user_id" json:"user_id,omitempty"`
	// Filled in when listing history (not stored).
	PersonName       string     `gorm:"-" json:"person_name,omitempty"`
	AssignedAt       time.Time  `gorm:"not null" bson:"assigned_at" json:"assigned_at"`
	AssignedBy       uint       `gorm:"not null" bson:"assigned_by" json:"assigned_by"`
	RevokedAt        *time.Time `bson:"revoked_at" json:"revoked_at,omitempty"`
	RevokedBy        *uint      `bson:"revoked_by" json:"revoked_by,omitempty"`
	RevocationReason string     `bson:"revocation_reason" json:"revocation_reason,omitempty"`
	IsCurrentFlag    *uint      `gorm:"index:idx_slot_current,unique" bson:"is_current_flag" json:"-"`
}

// IsCurrent reports whether this assignment is the slot's open occupancy —
// exposed to API consumers as a plain bool rather than the raw nullable flag.
func (a WorkforceIDAssignment) IsCurrent() bool {
	return a.IsCurrentFlag != nil
}

func Init() {
	// One table at a time. GORM stops at the FIRST failure when it is given a
	// list, so a single bad table used to silently leave every table after it
	// unbuilt. On the live system a leftover orphaned row made the Departments
	// step fail, so workforce_id_slots (next in the old list) was never created
	// and adding a workforce person died with "Table workforce_id_slots doesn't
	// exist". Each table is now built - and reported - on its own.
	db := database.GetDB()
	dbmigrate.Check(dbmigrate.Tolerant(db, &Organization{}))
	dbmigrate.Check(dbmigrate.Tolerant(db, &Location{}))
	dbmigrate.Check(dbmigrate.Tolerant(db, &Workforce{}))
	dbmigrate.Check(dbmigrate.Tolerant(db, &Departments{}))
	dbmigrate.Check(dbmigrate.Tolerant(db, &WorkforceIDSlot{}))
	dbmigrate.Check(dbmigrate.Tolerant(db, &WorkforceIDAssignment{}))
}

func (d Departments) ValidateCreateDepartment() error {
	return validation.ValidateStruct(&d,
		validation.Field(&d.Name, validation.Required),
		validation.Field(&d.Expression, validation.Required),
		validation.Field(&d.OrganizationId, validation.Required),
	)
}

func (l Location) ValidateCreateLocation() error {
	return validation.ValidateStruct(&l,
		validation.Field(&l.Name, validation.Required),
		validation.Field(&l.Expression, validation.Required),
		validation.Field(&l.OrganizationId, validation.Required),
	)
}

func (o Organization) ValidateCreateOrganization() error {
	return validation.ValidateStruct(&o,
		validation.Field(&o.Name, validation.Required),
		validation.Field(&o.Code, validation.Required),
	)
}
