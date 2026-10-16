package model

import (
	"fmt"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/utils/dbmigrate"
)

// WAT is the clock the organisation works to. "One check-in per day" means one
// per calendar day on this clock, not on the server's.
var WAT = time.FixedZone("WAT", 60*60)

// DayKey is the calendar day (YYYY-MM-DD, Nigerian time) a moment falls on.
func DayKey(t time.Time) string { return t.In(WAT).Format("2006-01-02") }

// Attendance is one person's check-in (and later check-out) for one operation
// on one day. The unique index is what enforces "once a day per operation".
// OperationId is 0 when the person is not on any active operation (Admin, M&E).
type Attendance struct {
	ID          uint      `json:"id,omitempty"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
	UserId      uint      `gorm:"not null;uniqueIndex:idx_attendance_user_op_day" json:"user_id"`
	OperationId uint      `gorm:"not null;default:0;uniqueIndex:idx_attendance_user_op_day;index" json:"operation_id"`
	Day         string    `gorm:"type:varchar(10);not null;uniqueIndex:idx_attendance_user_op_day;index" json:"day"`

	CheckedInAt time.Time `gorm:"not null" json:"checked_in_at"`
	InLatitude  float64   `json:"in_latitude"`
	InLongitude float64   `json:"in_longitude"`
	InAddress   string    `gorm:"type:varchar(255)" json:"in_address"`

	CheckedOutAt *time.Time `json:"checked_out_at,omitempty"`
	OutLatitude  *float64   `json:"out_latitude,omitempty"`
	OutLongitude *float64   `json:"out_longitude,omitempty"`
	OutAddress   string     `gorm:"type:varchar(255)" json:"out_address,omitempty"`

	// How far from the operation's venue pin the person was, in metres, when
	// they checked in / out - nil when the operation has no venue pin (nothing
	// to measure against). *Outside means beyond the pin's radius. Informational
	// only: a check-in is never blocked for being far away.
	InDistanceM     *float64 `json:"in_distance_m,omitempty"`
	InOutsideVenue  bool     `gorm:"default:false" json:"in_outside_venue"`
	OutDistanceM    *float64 `json:"out_distance_m,omitempty"`
	OutOutsideVenue bool     `gorm:"default:false" json:"out_outside_venue"`

	// Left-the-venue watch (Step 4). OutsideSince is when the person was first seen
	// beyond the venue circle in the current stretch (nil while inside); LeftAlerted
	// is true once the "left the area" alert went out for this stretch, so one exit
	// gives one alert and, on return, one "back" alert.
	OutsideSince *time.Time `json:"-"`
	LeftAlerted  bool       `gorm:"default:false" json:"-"`
	// QuietAlerted: the "gone quiet" alert (no signal from the phone for a while)
	// went out for the current stretch; cleared when the signal returns.
	QuietAlerted bool `gorm:"default:false" json:"-"`
	// When the last "left the area" / "gone quiet" alert was sent for this check-in.
	// Used only as a cooldown so a flapping GPS or network does not repeat the same
	// alert over and over. Nullable: older rows simply have none.
	LeftAlertedAt  *time.Time `json:"-"`
	QuietAlertedAt *time.Time `json:"-"`

	HoursWorked float64 `json:"hours_worked"`
	// The phone says the position came from a mock-location app.
	MockLocation bool `gorm:"default:false" json:"mock_location"`

	// Which registered device made the check-in (never shown). UnlockMethod is UNUSED since 2026-10-15 (no
	// fingerprint or PIN at check-in); the column stays so old rows and the table stay valid.
	DeviceId     string `gorm:"type:varchar(64)" json:"-"`
	UnlockMethod string `gorm:"type:varchar(16)" json:"unlock_method,omitempty"`
}

// UserDevice is the one phone (or browser) a person's check-ins must come from. Registered by the person's
// first accepted check-in; the Admin can reset it (new phone). One row per person, shared by the phone app
// and the website.
type UserDevice struct {
	ID           uint      `json:"id"`
	UserId       uint      `gorm:"not null;uniqueIndex" json:"user_id"`
	DeviceId     string    `gorm:"type:varchar(64);not null" json:"-"`
	RegisteredAt time.Time `json:"registered_at"`
}

// Reasons a check-in or check-out is refused (CheckAttempt.Reason).
const (
	ReasonOutside      = "outside_venue"
	ReasonWeakSignal   = "weak_signal"
	ReasonMockLocation = "mock_location"
	// ReasonNoVenue: the operation has no venue pin, so there is nothing to measure against (2026-10-15: refused
	// for everyone except Admin and M&E, and the Admin's Problems page warns about it).
	ReasonNoVenue = "no_venue"
	ReasonWrongPhone   = "wrong_phone"
	ReasonNoUnlock     = "not_verified"
)

// CheckAttempt is one refused check-in or check-out, kept so the Admin can see who is trying
// from where. Accepted check-ins are the attendance rows themselves.
type CheckAttempt struct {
	ID          uint      `json:"id"`
	CreatedAt   time.Time `gorm:"index" json:"created_at"`
	UserId      uint      `gorm:"index" json:"user_id"`
	OperationId uint      `gorm:"index" json:"operation_id"`
	Kind        string    `gorm:"type:varchar(8)" json:"kind"` // "in" or "out"
	Reason      string    `gorm:"type:varchar(24)" json:"reason"`
	Message     string    `gorm:"type:varchar(255)" json:"message"`
	DistanceM   *float64  `json:"distance_m,omitempty"`
	AccuracyM   *float64  `json:"accuracy_m,omitempty"`
}

// View is an Attendance with the names the screens show.
type View struct {
	Attendance
	Firstname     string `json:"firstname"`
	Lastname      string `json:"lastname"`
	OperationName string `json:"operation_name"`
	// The operation's venue circle, so a screen can say "85 m of 150 m". Nil
	// radius means the operation has no venue pin.
	VenueRadiusM *uint `json:"venue_radius_m,omitempty"`
	// Online: the person's app is open right now (filled in by the usecase from
	// presence; never stored).
	Online bool `gorm:"-" json:"online"`
}

// OperationRef is an operation the person can check in to.
type OperationRef struct {
	ID   uint   `json:"id"`
	Name string `json:"name"`
	// The venue circle,  Nil when the
	// operation has no venue pin. The server still decides; this is only so the phone can warn early.
	VenueLatitude  *float64 `json:"venue_latitude,omitempty"`
	VenueLongitude *float64 `json:"venue_longitude,omitempty"`
	VenueRadiusM   *uint    `json:"venue_radius_m,omitempty"`
}

// MyStatus is what the Check In card needs: where the person may check in,
// and today's records (one per operation).
type MyStatus struct {
	Day        string         `json:"day"`
	Operations []OperationRef `json:"operations"`
	Records    []View         `json:"records"`
	// CanSeeList: this person may open the list of who has checked in (Admin, M&E,
	// a Gideon, a team lead). Everyone else sees only their own check-in.
	CanSeeList bool `json:"can_see_list"`
}

type CheckRequest struct {
	OperationId  uint    `json:"operation_id"`
	Latitude     float64 `json:"latitude"`
	Longitude    float64 `json:"longitude"`
	Address      string  `json:"address"`
	MockLocation bool    `json:"mock_location"`
	// AccuracyM is used for the location rule. DeviceId is the one-device rule (2026-10-16): an install/browser
	// id, never shown. UnlockMethod is sent by app versions 1.0.6-1.0.10 and is IGNORED (no fingerprint/PIN).
	AccuracyM    *float64 `json:"accuracy_m"`    // how precise the phone says its position is, metres
	DeviceId     string   `json:"device_id"`     // random id the app/browser keeps for this install
	UnlockMethod string   `json:"unlock_method"` // ignored
}

// Validate refuses a request with no usable position - a check-in is only worth
// recording if it says where the person is.
func (c CheckRequest) Validate() error {
	if c.Latitude < -90 || c.Latitude > 90 || c.Longitude < -180 || c.Longitude > 180 {
		return fmt.Errorf("the location is not a real position")
	}
	if c.Latitude == 0 && c.Longitude == 0 {
		return fmt.Errorf("location is required - turn on your phone's location and try again")
	}
	return nil
}

func Init() {
	dbmigrate.Check(database.GetDB().AutoMigrate(&Attendance{}, &UserDevice{}, &CheckAttempt{}))
}
