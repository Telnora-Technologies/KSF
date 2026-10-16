package model

import (
	"errors"
	"fmt"
	"log"
	"net/mail"
	"strings"
	"time"
	"unicode/utf8"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"github.com/ksf-service/utils/dbmigrate"
)

type Role string
type Tag string

const (
	TAG_REGULAR Tag = "regular"
	TAG_VIP     Tag = "VIP"
)

const (
	ROLE_GIDEON                Role = "gideon"
	ROLE_ADMIN                 Role = "admin"
	ROLE_MONITORING            Role = "monitoring_evaluation"
	ROLE_SURVEILLANCE          Role = "surveillance"
	ROLE_ACCESS_CONTROL        Role = "access_control"
	ROLE_TRAFFIC_UNIT          Role = "traffic_unit"
	ROLE_CROWD_CONTROL         Role = "crowd_control"
	ROLE_QUICK_RESPONSE        Role = "quick_response"
	ROLE_TRANSPORT_LEAD        Role = "transport_lead"
	ROLE_TRANSPORT_DISPATCHER  Role = "transport_dispatcher"
	ROLE_TRANSPORT_COORDINATOR Role = "transport_coordinator"
	ROLE_TRANSPORT_CONDUCTOR   Role = "transport_conductor"
	// ROLE_INVENTORY: the Guardian. A permanent account role like M&E (given by the Admin, never from
	// an operation roster) for the one who keeps what the force owns and issues it.
	ROLE_INVENTORY Role = "inventory"
	// ROLE_SECRETARIAT: the Secretary. A permanent account role (given by the Admin) for the force's paperwork
	// and memory. The Secretary works with, and answers to, the Admin (never to a Gideon).
	ROLE_SECRETARIAT Role = "secretariat"
	// ROLE_FINANCE: the Faithful Steward. A permanent account role (given by the Admin) for the department's
	// money. Only TWO people may hold it at once. The Admin can give and take it but sees nothing about money.
	ROLE_FINANCE Role = "finance"
)

type CurrentLocation struct {
	ID        uint      `json:"id,omitempty"`
	Longitude float64   `json:"longitude"`
	Latitude  float64   `json:"latitude"`
	Address   string    `json:"address"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

// LocationHistory logs every location ping a user submits, unlike
// CurrentLocation which only ever holds the latest one. Backs the GPS
// Tracking "History" screen (replay a user's past movement).
type LocationHistory struct {
	ID        uint      `gorm:"primaryKey" json:"id,omitempty"`
	CreatedAt time.Time `json:"created_at"`
	UserId    uint      `gorm:"not null;index" json:"user_id"`
	Longitude float64   `json:"longitude"`
	Latitude  float64   `json:"latitude"`
	Address   string    `json:"address"`
}

type Users struct {
	ID                uint                     `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt         time.Time                `bson:"created_at" json:"created_at"`
	UpdatedAt         time.Time                `bson:"updated_at" json:"updated_at"`
	Firstname         string                   `gorm:"not null" bson:"firstname" json:"firstname"`
	Lastname          string                   `gorm:"not null;" bson:"lastname" json:"lastname"`
	Othername         string                   `gorm:"not null" bson:"othername" json:"othername"`
	UserName          string                   `gorm:"not null;unique" bson:"user_name" json:"user_name"`
	Password          string                   `gorm:"not null"  json:"-"`
	// MustChangePassword is set when an Admin resets someone's password. The
	// person is then held to the change-password screen until they choose
	// their own (see request.go's fetchUserFromToken and ChangePassword).
	MustChangePassword bool                    `gorm:"not null;default:false" json:"must_change_password"`
	CurrentLocation  *CurrentLocation         `gorm:"foreignKey:CurrentLocationID" json:"current_location" bson:"current_location"`
	CurrentLocationID *uint                    `json:"-"`
	Photo             string                   `gorm:"not null" json:"photo"`
	Contact           string                   `gorm:"not null" json:"contact"`
	Email             *string                  `gorm:"unique" bson:"email" json:"email,omitempty"`
	Rank              string                   `bson:"rank" json:"rank"`
	// C6b: was a MySQL-only enum(...) column - switched to a plain varchar
	// so SQLite-backed tests can build this table too (this is what broke
	// pkg/shifts/test and others). Go-level validation (ValidateUpdateUser)
	// already restricts the real values written here.
	Status            string                   `gorm:"type:varchar(20);default:'active'" bson:"status" json:"status"`
	Roles             []UserRoles              `gorm:"-" json:"roles,omitempty"`
	// ActingRole is the "hat": the one role the person is acting as on this request (the X-Acting-Role header).
	// Never stored and never sent. Empty means no hat (all roles count). See acting_role.go.
	ActingRole Role `gorm:"-" json:"-"`
	// DeviceID is the Finance phone/browser id the request came with (the X-Device-Id header, Assistant/Guide/Tutor
	// routes). DeviceChecked says a real request set it (so an empty id means "the app sent none"). Never stored.
	DeviceID      string `gorm:"-" json:"-"`
	DeviceChecked bool   `gorm:"-" json:"-"`
	LastLogin         *time.Time               `json:"last_login" bson:"last_login"`
	// Soft delete: without this, db.Delete(&user) hard-deletes the row, which
	// fails with a foreign key violation for any user referenced by shifts,
	// incidents, operations, broadcasts, chat, etc. (i.e. almost every real
	// user). Soft-deleting preserves those historical records' accountability
	// trail and GORM automatically excludes soft-deleted users from queries.
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

// DeletedAccountReservation (G8c) records a deleted account's username/email
// so a brand-new signup or bulk import can be refused with a clear, specific
// message ("this belonged to a recently deleted account") instead of a raw
// duplicate-key error - and so that value automatically frees up for reuse
// once the owner's chosen 90-day grace period has passed, rather than being
// blocked forever (the deleted Users row itself keeps its history under its
// own numeric id; only its own UserName/Email columns are renamed away, see
// usecase.reserveUsernameAndEmailForDeletion, so the real unique constraint
// on Users never blocks a new signup during the grace period either).
type DeletedAccountReservation struct {
	ID uint `json:"id,omitempty"`
	// Named AccountDeletedAt, not DeletedAt: this is a plain time.Time
	// recording when the ASSOCIATED Users account was deleted — a bare
	// "DeletedAt" name invites confusion with GORM's own soft-delete
	// convention (which only actually applies to a gorm.DeletedAt-typed
	// field; this row itself is never soft-deleted).
	AccountDeletedAt time.Time `gorm:"not null" json:"account_deleted_at"`
	UserName         string    `gorm:"not null;index" json:"user_name"`
	Email            *string   `gorm:"index" json:"email,omitempty"`
}

const (
	USER_STATUS_ACTIVE    = "active"
	USER_STATUS_INACTIVE  = "inactive"
	USER_STATUS_SUSPENDED = "suspended"
)

// NameOnly returns a copy of the person that keeps only who they are (id and
// name): no phone, email, photo, rank, username or location. Used wherever a
// colleague may see WHO did something but not how to reach them.
func (u *Users) NameOnly() *Users {
	if u == nil {
		return nil
	}
	return &Users{ID: u.ID, Firstname: u.Firstname, Lastname: u.Lastname}
}

// ActiveAccounts is a query scope that keeps only accounts that may use the app
// (same rule as IsActive: a blank status counts as active). Use it wherever a
// list of people is offered or notified, so suspended and deactivated accounts
// do not show up or get things.
func ActiveAccounts(db *gorm.DB) *gorm.DB {
	return db.Where("(users.status IS NULL OR users.status = '' OR users.status = 'active')")
}

// IsActive reports whether the account may sign in and use the app. A blank
// status counts as active (the column defaults to "active"), so no account is
// locked out by a missing value; any other status, suspended or inactive, is
// refused at login and on every request.
func (u Users) IsActive() bool {
	return u.Status == "" || u.Status == USER_STATUS_ACTIVE
}

type Audit struct {
	ID        uint      `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt time.Time `bson:"created_at" json:"created_at"`
	UpdatedAt time.Time `bson:"updated_at" json:"updated_at"`
	Action    string    `gorm:"not null" bson:"action" json:"action"`
	// User is the person who DID the thing (the actor); every entry is filed under them.
	User   *Users `gorm:"foreignKey:UserId" json:"user,omitempty"`
	UserId uint   `gorm:"not null" bson:"user_id" json:"user_id"`
	// TargetUserId is the person it was done TO, when an Admin acts on someone
	// else's account (reset password, edit, delete, roles, roster...). Empty for
	// actions with no other person, and for entries written before this existed.
	TargetUser   *Users `gorm:"foreignKey:TargetUserId" json:"target_user,omitempty"`
	TargetUserId *uint  `gorm:"index" bson:"target_user_id" json:"target_user_id,omitempty"`
	Details      string `gorm:"type:text" bson:"details" json:"details"`
}

// AuditName names a person the way audit entries do: "Grace Mensah (grace.m)",
// falling back to "user #ID" when the record has no name. Lives on the model so
// every package that writes audit lines can use it without importing the users
// use case.
func (u Users) AuditName() string {
	name := strings.TrimSpace(u.Firstname + " " + u.Lastname)
	switch {
	case name != "" && u.UserName != "":
		return fmt.Sprintf("%s (%s)", name, u.UserName)
	case name != "":
		return name
	case u.UserName != "":
		return u.UserName
	default:
		return fmt.Sprintf("user #%d", u.ID)
	}
}

type OtherUsers struct {
	ID          uint      `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt   time.Time `bson:"created_at" json:"created_at"`
	UpdatedAt   time.Time `bson:"updated_at" json:"updated_at"`
	Name        string    `gorm:"not null" bson:"name" json:"name"`
	Identity    string    `bson:"identity" json:"identity"`
	Contact     string    `gorm:"unique; not null" json:"contact"`
	Photo       string    `json:"photo"`
	PlateNumber string    `json:"plate_number"`
	Tag         string    `gorm:"not null" bson:"tag" json:"tag"`
	Creator     *Users    `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId   uint      `gorm:"not null" bson:"creator_id" json:"creator_id"`
}

// RoleHeadInfo is a lightweight, non-persisted view of the user heading a
// role, populated manually (see GetAllRoles) purely for JSON responses.
// `gorm:"-"` is required here — omitting it is exactly the bug that broke
// Units.UnitHead (see pkg/units/model/units.go), where GORM silently
// inferred a bogus foreign key from a typo'd struct tag.
type RoleHeadInfo struct {
	ID        uint   `json:"id"`
	Firstname string `json:"firstname"`
	Lastname  string `json:"lastname"`
	Photo     string `json:"photo"`
}

type Roles struct {
	ID        uint      `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt time.Time `bson:"created_at" json:"created_at"`
	UpdatedAt time.Time `bson:"updated_at" json:"updated_at"`
	Name      Role      `gorm:"not null" bson:"name" json:"name"`
	// HeadUserId is the person designated as head of this functional role
	// (e.g. the head of the "access_control" role). Assigning it requires
	// the target user to already hold this role (enforced in AssignRoleHead)
	// so "head of Access Control" is always someone who actually holds it.
	HeadUserId *uint         `gorm:"default:null" json:"head_user_id,omitempty"`
	Head       *RoleHeadInfo `gorm:"-" json:"head,omitempty"`
}

// FunctionalRoles lists the roles that represent an operational function and
// can therefore have a designated head. Excludes org-wide roles (gideon,
// admin, unit_head) since "head of Admin" isn't a meaningful per-role
// headship the same way "head of Traffic Unit" is.
//
// Transport is a single unit with Transport Lead at its head — dispatcher,
// coordinator, and conductor are positions within that one unit, not
// separate headable functions of their own, so only ROLE_TRANSPORT_LEAD
// appears here (mirrors how Access Control or Quick Response have exactly
// one head, not one per role that touches that unit).
var FunctionalRoles = []Role{
	ROLE_MONITORING,
	ROLE_SURVEILLANCE,
	ROLE_ACCESS_CONTROL,
	ROLE_TRAFFIC_UNIT,
	ROLE_CROWD_CONTROL,
	ROLE_QUICK_RESPONSE,
	ROLE_TRANSPORT_LEAD,
}

func IsFunctionalRole(name Role) bool {
	for _, r := range FunctionalRoles {
		if r == name {
			return true
		}
	}
	return false
}

// OperationalRoles is the canonical list of "real" field/operational roles —
// the ones worth recording on an operation's roster and categorizing a
// report by. Deliberately excludes Admin, which isn't an operational
// function in that sense. This is the single source of truth:
// other packages (incident categorization, the operation roster/special
// roles system) build their own role lookups FROM this list rather than
// retyping the role names, so the set can't silently drift out of sync
// between packages.
var OperationalRoles = []Role{
	ROLE_GIDEON,
	ROLE_MONITORING,
	ROLE_SURVEILLANCE,
	ROLE_ACCESS_CONTROL,
	ROLE_TRAFFIC_UNIT,
	ROLE_CROWD_CONTROL,
	ROLE_QUICK_RESPONSE,
	ROLE_TRANSPORT_LEAD,
	ROLE_TRANSPORT_DISPATCHER,
	ROLE_TRANSPORT_COORDINATOR,
	ROLE_TRANSPORT_CONDUCTOR,
}

// RosterGrantedRoles are the roles a person holds only while they are
// rostered on an ACTIVE operation with that role (see addRosterRoles). They
// are never stored as permanent user_roles rows. Gideon, Unit Head and
// Monitoring/M&E are deliberately absent — those are handled another way
// (auto-granted on commanding an operation / heading a unit, or set by Admin).
var RosterGrantedRoles = []Role{
	ROLE_SURVEILLANCE,
	ROLE_ACCESS_CONTROL,
	ROLE_TRAFFIC_UNIT,
	ROLE_CROWD_CONTROL,
	ROLE_QUICK_RESPONSE,
	ROLE_TRANSPORT_LEAD,
	ROLE_TRANSPORT_DISPATCHER,
	ROLE_TRANSPORT_COORDINATOR,
	ROLE_TRANSPORT_CONDUCTOR,
}

// TransportRoles are the four Transport roles. Owner decision 2026-10-06 (hybrid):
// they are BOTH roster roles (an operation's roster may still list them, which says
// the person works that event) AND may be held PERMANENTLY on the account (Admin
// grants them, like M&E), so a Transport person never loses the role when an
// operation ends. Which programs they see comes from the program's staff list,
// not from the roster.
var TransportRoles = []Role{
	ROLE_TRANSPORT_LEAD,
	ROLE_TRANSPORT_DISPATCHER,
	ROLE_TRANSPORT_COORDINATOR,
	ROLE_TRANSPORT_CONDUCTOR,
}

func IsTransportRole(name Role) bool {
	for _, r := range TransportRoles {
		if r == name {
			return true
		}
	}
	return false
}

// AccountGrantableRoles are the roles an Admin may give permanently on a person's
// account: Admin, M&E, Inventory (the Guardian) and the four Transport roles. Every other operational
// role comes only from an operation's roster (and Gideon from commanding one).
func AccountGrantableRoles() []Role {
	return append([]Role{ROLE_ADMIN, ROLE_MONITORING, ROLE_INVENTORY, ROLE_SECRETARIAT, ROLE_FINANCE}, TransportRoles...)
}

func IsAccountGrantableRole(name Role) bool {
	for _, r := range AccountGrantableRoles() {
		if r == name {
			return true
		}
	}
	return false
}

func IsOperationalRole(name Role) bool {
	for _, r := range OperationalRoles {
		if r == name {
			return true
		}
	}
	return false
}

type UserRoles struct {
	ID        uint      `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt time.Time `bson:"created_at" json:"created_at"`
	UpdatedAt time.Time `bson:"updated_at" json:"updated_at"`
	Role      *Roles    `gorm:"foreignKey:RoleID" json:"role,omitempty"`
	RoleID    *uint     `json:"-"`
	// GetRoles (below) runs "WHERE user_id = ?" on every authenticated
	// request in the app (it's the core of the shared auth-check path) -
	// without an index this was a full table scan every time. Confirmed live
	// against the real database before this fix: no index existed on this
	// column at all.
	UserId uint `gorm:"not null;index" bson:"user_id" json:"user_id"`
}

type UserRequest struct {
	Firstname string `json:"firstname"`
	Lastname  string `json:"lastname"`
	Othername string `json:"othername"`
	UserName  string `json:"user_name"`
	Password  string `json:"password"`
	Contact   string `json:"contact"`
	Photo     string `json:"photo"`
	Email     string `json:"email"`
	Rank      string `json:"rank"`
	Status    string `json:"status"`
	Roles     []uint `json:"roles"`
}

type ChangePasswordRequest struct {
	OldPassword string `json:"old_password"`
	NewPassword string `json:"new_password"`
}

// Password rules. One rule for every place a password is chosen (change
// password, Add User): at least MinPasswordLength characters, and at most
// MaxPasswordBytes bytes, because the password is locked with bcrypt, which only
// reads the first 72 bytes and refuses anything longer.
const (
	MinPasswordLength = 8
	MaxPasswordBytes  = 72
)

// CheckNewPassword returns a plain-language reason a new password is not
// acceptable, or nil. username may be empty when it is not known.
func CheckNewPassword(password, username string) error {
	if strings.TrimSpace(password) == "" {
		return fmt.Errorf("Password cannot be empty or only spaces.")
	}
	if utf8.RuneCountInString(password) < MinPasswordLength {
		return fmt.Errorf("Password must be at least %d characters.", MinPasswordLength)
	}
	if len(password) > MaxPasswordBytes {
		return fmt.Errorf("Password is too long: use at most %d characters (symbols and emoji can count as more than one).", MaxPasswordBytes)
	}
	if username != "" && strings.EqualFold(strings.TrimSpace(password), strings.TrimSpace(username)) {
		return fmt.Errorf("Password cannot be the same as the username.")
	}
	return nil
}

func (u ChangePasswordRequest) Validate() error {
	if err := validation.ValidateStruct(&u,
		validation.Field(&u.OldPassword, validation.Required),
		validation.Field(&u.NewPassword, validation.Required),
	); err != nil {
		return err
	}
	return CheckNewPassword(u.NewPassword, "")
}

// GetRoles populates u.Roles from user_roles. Having zero roles (e.g. a
// freshly created user Admin hasn't assigned a role to yet) is a valid state,
// not an error — AuthMiddleware treats any error here as "invalid user" and
// rejects the request entirely, which used to lock a roleless user out of
// every authenticated endpoint, not just role-gated ones.
func (u *Users) GetRoles() error {
	// Explicit condition: with a struct condition, a user id of 0 (the "unknown
	// username" path in LoginUser) was dropped and this returned EVERY user's
	// roles. With user_id = 0 it returns none, still costing one query.
	if roles := database.GetDB().Preload(clause.Associations).Where("user_id = ?", u.ID).Find(&u.Roles); roles.Error != nil {
		return exception.HandleDBError(roles.Error)
	}
	u.addRosterRoles()
	u.narrowRoles() // a person wearing a hat keeps only that role, however often the roles are reloaded
	return nil
}

// addRosterRoles adds, in memory only, every role the user holds through the
// operation roster: a roster row whose role is in RosterGrantedRoles counts as
// that role for as long as its operation is still "active". Nothing is
// written to user_roles, so the role disappears on its own the moment the
// operation is archived, completed or deleted. Raw table names are used
// because pkg/special_roles imports this package (an import here would loop).
// A failure here just means no roster roles this time — it never blocks login.
func (u *Users) addRosterRoles() {
	db := database.GetDB()
	granted := make([]string, len(RosterGrantedRoles))
	for i, r := range RosterGrantedRoles {
		granted[i] = string(r)
	}
	var names []string
	err := db.Table("special_role_assignments AS sra").
		Joins("JOIN operations AS o ON o.id = sra.operation_id").
		Where("sra.user_id = ? AND o.status = ? AND sra.role IN ?", u.ID, "active", granted).
		Distinct().Pluck("sra.role", &names).Error
	if err != nil {
		log.Println("addRosterRoles: could not read the roster:", err)
		return
	}
	held := map[Role]bool{}
	for _, ur := range u.Roles {
		if ur.Role != nil {
			held[ur.Role.Name] = true
		}
	}
	for _, name := range names {
		if held[Role(name)] {
			continue
		}
		var role Roles
		if err := db.Where("name = ?", name).First(&role).Error; err != nil {
			continue
		}
		roleID := role.ID
		u.Roles = append(u.Roles, UserRoles{UserId: u.ID, RoleID: &roleID, Role: &role})
	}
}

func (u UserRequest) ValidateCreateUser() error {
	return validation.ValidateStruct(&u,
		validation.Field(&u.Firstname, validation.Required),
		validation.Field(&u.Lastname, validation.Required),
		validation.Field(&u.Roles, validation.Required),
		validation.Field(&u.Password, validation.Required),
		validation.Field(&u.Contact, validation.Required),
		validation.Field(&u.UserName, validation.Required, validation.Length(3, 50)),
		validation.Field(&u.Photo, validation.Required),
	)
}

// ValidateAdminCreateUser is used when a Super Admin creates a user account.
// Unlike self-registration, Photo is NOT required here — the user uploads
// their own profile photo after first login (PATCH /api/v1/user/photo).
func (u UserRequest) ValidateAdminCreateUser() error {
	// Contact is intentionally not required here — AddUserScreen labels phone
	// "(Optional)" and omits it from the request entirely when blank; this
	// used to require it anyway, so every admin-created account without a
	// phone number failed with no client-side warning.
	//
	// Roles is intentionally NOT required either, and deliberately not
	// checked here at all: a new account now starts with no role. Access
	// control, surveillance, and every other operational role only ever get
	// granted by rostering the person onto an operation; Admin/M&E get
	// granted afterward, separately, via UpdateUserRole.
	if err := validation.ValidateStruct(&u,
		validation.Field(&u.Firstname, validation.Required),
		validation.Field(&u.Lastname, validation.Required),
		validation.Field(&u.Password, validation.Required),
		validation.Field(&u.UserName, validation.Required, validation.Length(3, 50)),
	); err != nil {
		return err
	}
	if err := CheckEmail(u.Email); err != nil {
		return err
	}
	return CheckNewPassword(u.Password, u.UserName)
}

func (u UserRequest) ValidateLogin() error {
	return validation.ValidateStruct(&u,
		validation.Field(&u.UserName, validation.Required),
		validation.Field(&u.Password, validation.Required),
	)
}

// CheckEmail accepts a blank email (it is optional) or a plain address such as
// name@place.com. A display form like "Name <a@b.com>" is not accepted.
func CheckEmail(email string) error {
	if email == "" {
		return nil
	}
	addr, err := mail.ParseAddress(email)
	if err != nil || addr.Address != email || !strings.Contains(addr.Address[strings.LastIndex(addr.Address, "@")+1:], ".") {
		return fmt.Errorf("That does not look like an email address (for example name@place.com).")
	}
	return nil
}

func (u UserRequest) ValidateUpdateUser() error {
	if err := CheckEmail(u.Email); err != nil {
		return err
	}
	return validation.ValidateStruct(&u,
		validation.Field(&u.Firstname),
		validation.Field(&u.Lastname),
		validation.Field(&u.Contact),
		validation.Field(&u.Photo),
		validation.Field(&u.Email, validation.Length(0, 191)),
		validation.Field(&u.Rank),
		validation.Field(&u.Status, validation.In(USER_STATUS_ACTIVE, USER_STATUS_INACTIVE, USER_STATUS_SUSPENDED)),
	)
}

func (u CurrentLocation) ValidateUpdateLocation() error {
	return validation.ValidateStruct(&u,
		validation.Field(&u.Longitude, validation.Required, validation.Min(-180.0), validation.Max(180.0)),
		validation.Field(&u.Latitude, validation.Required, validation.Min(-90.0), validation.Max(90.0)),
		validation.Field(&u.Address, validation.Required),
	)
}

func (u *OtherUsers) ValidateOtherUserCreate() error {
	return validation.ValidateStruct(
		u,
		validation.Field(&u.Name, validation.Required),
		validation.Field(&u.Identity, validation.Required),
		validation.Field(&u.Contact, validation.Required),
		validation.Field(&u.Tag,
			validation.Required,
			validation.In(string(TAG_REGULAR), string(TAG_VIP)),
		),
	)
}

func Init() {
	var db = database.GetDB()
	dbmigrate.Check(db.AutoMigrate(&Users{}))
	dbmigrate.Check(db.AutoMigrate(&UserRoles{}))
	dbmigrate.Check(db.AutoMigrate(&OtherUsers{}))
	dbmigrate.Check(db.AutoMigrate(&Audit{}))
	dbmigrate.Check(db.AutoMigrate(&LocationHistory{}))
	dbmigrate.Check(db.AutoMigrate(&DeletedAccountReservation{}))
	// Seed roles idempotently, per-role — not just "if the table is
	// completely empty". A one-time empty-table check meant a role added
	// after go-live (like transport_conductor) would never get seeded into
	// an already-running database, only a brand-new one.
	if db.Migrator().HasTable(&Roles{}) {
		allRoleNames := []Role{
			ROLE_GIDEON, ROLE_ADMIN,
			ROLE_MONITORING, ROLE_SURVEILLANCE, ROLE_ACCESS_CONTROL,
			ROLE_TRAFFIC_UNIT, ROLE_CROWD_CONTROL, ROLE_QUICK_RESPONSE,
			ROLE_TRANSPORT_LEAD, ROLE_TRANSPORT_DISPATCHER, ROLE_TRANSPORT_COORDINATOR,
			ROLE_TRANSPORT_CONDUCTOR, ROLE_INVENTORY, ROLE_SECRETARIAT, ROLE_FINANCE,
		}
		for _, name := range allRoleNames {
			var existing Roles
			if err := db.Where("name = ?", name).First(&existing).Error; errors.Is(err, gorm.ErrRecordNotFound) {
				if err := db.Create(&Roles{Name: name}).Error; err != nil {
					log.Println("Seeding error for role", name, err)
				}
			}
		}
	}
}
