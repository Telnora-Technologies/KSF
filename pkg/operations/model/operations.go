package model

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"time"

	validation "github.com/go-ozzo/ozzo-validation"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"github.com/ksf-service/utils/dbmigrate"
)

type OperationalZones struct {
	ID           uint             `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt    time.Time        `bson:"created_at" json:"created_at"`
	UpdatedAt    time.Time        `bson:"updated_at" json:"updated_at"`
	Name         string           `gorm:"not null;unique" bson:"name" json:"name"`
	Zone         string           `gorm:"not null;unique" bson:"zone" json:"zone"`
	Creator      *userModel.Users `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId    uint             `gorm:"not null" bson:"creator_id" json:"creator_id"`
	IsRestricted bool             `gorm:"default:false" json:"is_restricted"`
	Longitude    float64          `json:"longitude" bson:"longitude"`
	Latitude     float64          `json:"latitude" bson:"latitude"`
	Address      string           `json:"address" bson:"address"`
}

type AttachOperationalZoneRequest struct {
	UserId      uint `json:"user_id"`
	OperationId uint `json:"operation_id"`
}

type JSONB map[string]interface{}

func (j *JSONB) Scan(value interface{}) error {
	bytes, ok := value.([]byte)
	if !ok {
		return fmt.Errorf("type assertion to []byte failed")
	}
	return json.Unmarshal(bytes, &j)
}

func (j JSONB) Value() (driver.Value, error) {
	return json.Marshal(j)
}

type Operations struct {
	ID                uint              `bson:"_id,omitempty" json:"id,omitempty"`
	CreatedAt         time.Time         `bson:"created_at" json:"created_at"`
	UpdatedAt         time.Time         `bson:"updated_at" json:"updated_at"`
	Name              string            `gorm:"not null;unique" bson:"name" json:"name"`
	Venue             string            `gorm:"not null" bson:"venue" json:"venue"`
	EventDate         string            `gorm:"not null" bson:"venue" json:"event_date"`
	// C14a: real start/end time. StartTime/EndTime are "HH:MM" 24-hour
	// wall-clock strings, interpreted in UTC — same convention the rest of
	// this package already uses for EventDate/the expiry job, so no new
	// timezone concept is introduced. EndDate is only set for a multi-day
	// event; nil means the event ends the same calendar day it starts.
	// All three are blank on any operation created before this fix — left
	// alone rather than backfilled, so isOperationExpired falls back to the
	// old one-day-grace rule for those until someone edits them.
	StartTime         string            `gorm:"type:varchar(5)" json:"start_time,omitempty"`
	EndDate           *string           `gorm:"type:varchar(10)" json:"end_date,omitempty"`
	EndTime           string            `gorm:"type:varchar(5)" json:"end_time,omitempty"`
	// Venue pin: the exact spot of the venue and how far around it still counts
	// as "at the venue" (metres). All optional - an operation without a pin keeps
	// working exactly as before. Everything map-based (check-in distance, the
	// operation map, left-the-area alerts) builds on these.
	VenueLatitude  *float64 `json:"venue_latitude,omitempty"`
	VenueLongitude *float64 `json:"venue_longitude,omitempty"`
	VenueRadiusM   *uint    `json:"venue_radius_m,omitempty"`
	// ClearVenueLocation is a request flag, never stored: an edit that omits the
	// pin leaves it alone, so removing one needs this explicit "clear it".
	ClearVenueLocation bool `gorm:"-" json:"clear_venue_location,omitempty"`
	// C6b: was a MySQL-only enum(...) column (with an unquoted default,
	// itself a latent bug) - switched to a plain varchar so SQLite-backed
	// tests can build this table too. Go-level validation already restricts
	// the real values written here.
	Status            string            `gorm:"type:varchar(20);default:'active'" json:"status"`
	// StartReminderSent: the "starts in about an hour" reminder of a scheduled operation went
	// out (once). Cleared again when its start date or time is edited.
	StartReminderSent bool `gorm:"default:false" json:"-"`
	// OperationalZoneId is nullable: APK 1's UI does not expose Zones, so an
	// Operation must be able to exist without one. The Zone model, its CRUD
	// endpoints, and this column are all kept intact — only the requirement
	// that an operation have one was removed. Existing operations that
	// already have a zone are unaffected either way.
	OperationalZone   *OperationalZones `gorm:"foreignKey:OperationalZoneId" bson:"operational_zone" json:"operational_zone,omitempty"`
	OperationalZoneId *uint             `json:"operational_zone_id,omitempty"`
	Creator           *userModel.Users  `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId         uint              `gorm:"not null" bson:"creator_id" json:"creator_id"`
	// Gideon is intentionally not a GORM belongs-to association: GideonId is
	// 0 (not null) for every unassigned operation, and turning this into a
	// real foreign key would make AutoMigrate try to add a
	// gideon_id -> users(id) constraint that every zero-value row violates.
	// It's populated instead by a batch lookup (see usecase.attachGideonNames)
	// so callers still get a real name with a single extra query, no schema
	// change, and no per-operation user request.
	Gideon       *GideonSummary `gorm:"-" json:"gideon,omitempty"`
	GideonId     uint           `gorm:"omitempty" bson:"creator_id" json:"gideon_id,omitempty"`
	EventSummary JSONB          `gorm:"type:json" bson:"event_summary" json:"event_summary,omitempty"`
	// IncidentCount is populated the same way Gideon is — a single batch
	// query (see usecase.attachIncidentCounts), never a per-row query. Before
	// this, the frontend always read a JSON field named incidentCount that
	// never existed in this response at all and silently fell back to 0 for
	// every operation, on every screen and in the CSV export.
	IncidentCount int64 `gorm:"-" json:"incidentCount"`
	// PersonnelCount/CheckinCount (C8b) are populated the same way — a single
	// batch query (see usecase.attachPersonnelAndCheckinCounts) — once a
	// shift can actually be linked to the operation it happened on
	// (Shift.OperationId). Before this there was no database link at all, so
	// no real count could ever be computed; the frontend already read a
	// checkinCount field (always missing, silently 0) and faked personnel as
	// "1 if there's a Gideon, else 0".
	PersonnelCount int64 `gorm:"-" json:"personnelCount"`
	CheckinCount   int64 `gorm:"-" json:"checkinCount"`
}

// GideonSummary is the minimal, non-sensitive projection of a Gideon user
// shown on an Operation — just enough to render a real name, not the full
// Users record (avoids leaking contact info, rank, etc. via this endpoint).
type GideonSummary struct {
	ID        uint   `json:"id"`
	Firstname string `json:"firstname"`
	Lastname  string `json:"lastname"`
}

const (
	// DefaultVenueRadiusM is used when a pin is set without a radius.
	DefaultVenueRadiusM uint = 150
	MinVenueRadiusM     uint = 20
	MaxVenueRadiusM     uint = 5000
)

// ValidateVenueLocation checks the optional venue pin: latitude and longitude
// come together (or not at all), they must be a real position, and the radius
// must be sensible.
func (u *Operations) ValidateVenueLocation() error {
	if (u.VenueLatitude == nil) != (u.VenueLongitude == nil) {
		return fmt.Errorf("the venue location needs both a latitude and a longitude")
	}
	if u.VenueLatitude != nil {
		lat, lng := *u.VenueLatitude, *u.VenueLongitude
		if lat < -90 || lat > 90 || lng < -180 || lng > 180 {
			return fmt.Errorf("the venue location is not a real position")
		}
		if lat == 0 && lng == 0 {
			return fmt.Errorf("the venue location is not set - choose a point on the map")
		}
	}
	if u.VenueRadiusM != nil && (*u.VenueRadiusM < MinVenueRadiusM || *u.VenueRadiusM > MaxVenueRadiusM) {
		return fmt.Errorf("the venue radius must be between %d and %d metres", MinVenueRadiusM, MaxVenueRadiusM)
	}
	return nil
}

const (
	// OperationStatusScheduled: created ahead of time; becomes active by itself at its start
	// time (date + start time, Nigerian time). Nothing of the running operation is open yet.
	OperationStatusScheduled = "scheduled"
	OperationStatusActive    = "active"
	OperationStatusCompleted = "completed"
	OperationStatusArchived  = "archived"
	OperationStatusCancelled = "cancelled"
)

func (u *Operations) Validate() error {
	if err := validation.ValidateStruct(
		u,
		validation.Field(&u.Name, validation.Required),
		validation.Field(&u.Venue, validation.Required),
		// G8: only checked EventDate was non-empty - "tomorrow", "TBD", or a
		// typo'd year all passed. CreateOperations separately calls
		// ValidateEventDateNotPast, which does reject those, but editing an
		// existing operation never went through that check at all, so a bad
		// date saved through an edit passed silently: isOperationExpired
		// compares EventDate as a plain string, so "tomorrow" < "2026-09-24"
		// is false forever, and that operation would never be picked up as
		// expired. This only checks the SHAPE (a real YYYY-MM-DD date), not
		// whether it's in the past, so it's safe to run on every edit too.
		validation.Field(&u.EventDate, validation.Required, validation.By(func(value interface{}) error {
			eventDate, _ := value.(string)
			return ValidateEventDateFormat(eventDate)
		})),
		validation.Field(&u.Status, validation.In(
			OperationStatusScheduled, OperationStatusActive, OperationStatusCompleted, OperationStatusArchived, OperationStatusCancelled,
		)),
		validation.Field(&u.StartTime, validation.By(func(value interface{}) error {
			v, _ := value.(string)
			return ValidateTimeOfDayFormat(v)
		})),
		validation.Field(&u.EndTime, validation.By(func(value interface{}) error {
			v, _ := value.(string)
			return ValidateTimeOfDayFormat(v)
		})),
		validation.Field(&u.EndDate, validation.By(func(value interface{}) error {
			v, _ := value.(*string)
			if v == nil || *v == "" {
				return nil
			}
			return ValidateEventDateFormat(*v)
		})),
	); err != nil {
		return err
	}
	if err := u.ValidateVenueLocation(); err != nil {
		return err
	}
	// Unlike ValidateEventDateNotPast (deliberately create-only, see its own
	// comment), an end before a start is never valid on ANY save, create or
	// edit — there's no legitimate reason for it, so this always runs.
	return ValidateEndNotBeforeStart(u.EventDate, u.StartTime, u.EndDate, u.EndTime)
}

// ValidateTimeOfDayFormat only checks the SHAPE of a "HH:MM" 24-hour
// wall-clock string. Blank is accepted here (an operation created before
// C14a, or a save that hasn't set a time yet) — Validate() only rejects a
// value that was actually supplied but malformed.
func ValidateTimeOfDayFormat(value string) error {
	if value == "" {
		return nil
	}
	if _, err := time.Parse("15:04", value); err != nil {
		return fmt.Errorf("time must be in HH:MM (24-hour) format")
	}
	return nil
}

// ValidateEndNotBeforeStart compares the effective end moment (endDate, or
// startDate if no end date was given, plus endTime) against the effective
// start moment (startDate plus startTime). Either side is skipped entirely
// when its own time is blank — a legacy operation with no times at all, or a
// save that only ever fills in one side, is left alone rather than guessed
// at; only a start AND end that are both actually present and backwards get
// rejected.
func ValidateEndNotBeforeStart(startDate, startTime string, endDate *string, endTime string) error {
	if startTime == "" || endTime == "" {
		return nil
	}
	start, err := time.Parse("2006-01-02 15:04", startDate+" "+startTime)
	if err != nil {
		return nil // malformed values are already reported by the field-level checks above
	}
	endDateStr := startDate
	if endDate != nil && *endDate != "" {
		endDateStr = *endDate
	}
	end, err := time.Parse("2006-01-02 15:04", endDateStr+" "+endTime)
	if err != nil {
		return nil
	}
	if end.Before(start) {
		return fmt.Errorf("end date/time cannot be before the start date/time")
	}
	return nil
}

// ValidateEventDateFormat only checks that eventDate is a real date in
// "YYYY-MM-DD" form - unlike ValidateEventDateNotPast, it says nothing about
// whether that date is in the past, so it's safe to run on every edit too
// (editing a past operation's Venue, say, must still work).
func ValidateEventDateFormat(eventDate string) error {
	if _, err := time.Parse("2006-01-02", eventDate); err != nil {
		return fmt.Errorf("event date must be a valid date in YYYY-MM-DD format")
	}
	return nil
}

// ValidateEventDateNotPast rejects an EventDate ("YYYY-MM-DD") that falls
// before today. Comparison is date-only (no time component exists yet), so
// a date equal to today is allowed — an operation can reasonably start
// today.
//
// Deliberately NOT called from Validate() itself: Validate() runs on both
// create AND edit, and an edit always resends the operation's existing date
// along with everything else — so a shared check here would also block
// editing unrelated fields (e.g. fixing a typo in Venue) on any operation
// whose date has already passed, which is the normal case for a completed
// or archived operation (owner decision, C14: only block a PAST date at
// creation time, never when editing an existing operation). Called directly
// by usecase.CreateOperations instead.
func ValidateEventDateNotPast(eventDate string) error {
	d, err := time.Parse("2006-01-02", eventDate)
	if err != nil {
		return fmt.Errorf("event date must be a valid date in YYYY-MM-DD format")
	}
	now := time.Now().UTC()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	if d.Before(today) {
		return fmt.Errorf("event date cannot be in the past")
	}
	return nil
}

func (u *AttachOperationalZoneRequest) Validate() error {
	return validation.ValidateStruct(
		u,
		validation.Field(&u.OperationId, validation.Required),
		validation.Field(&u.UserId, validation.Required),
	)
}

func (u *OperationalZones) Validate() error {
	return validation.ValidateStruct(
		u,
		validation.Field(&u.Name, validation.Required),
		validation.Field(&u.Zone, validation.Required),
		validation.Field(&u.Address, validation.Required),
		validation.Field(&u.Longitude, validation.Required),
		validation.Field(&u.Latitude, validation.Required),
	)
}

func (u *Operations) BeforeCreate(tx *gorm.DB) (err error) {
	// A zone is optional now — only validate/attach one if the caller
	// actually supplied an id. Nothing here runs at all for a zone-less
	// operation, which is exactly what lets one be created without one.
	if u.OperationalZoneId == nil {
		return nil
	}
	var operations OperationalZones
	if err := database.GetDB().Clauses(clause.Locking{Strength: "UPDATE"}).First(&operations, *u.OperationalZoneId).Error; err != nil {
		return fmt.Errorf("invalid operational zone id")
	}
	u.OperationalZone = &operations
	return nil
}

// func (u *Operations) AfterFind(tx *gorm.DB) (err error) {
// 	fmt.Println("AfterFind triggered")
// 	if u.EventSummary != "" {
// 		var summary interface{}
// 		jsonSummary, _ := json.Marshal(u.EventSummary)
// 		json.Unmarshal(jsonSummary, &summary)
// 		log.Println(summary)
// 		// if err := json.Unmarshal([u.EventSummary, &summary); err != nil {
// 		// 	return fmt.Errorf("failed to unmarshal event summary: %v", err)
// 		// }
// 		u.EventSummary = summary
// 	}
// 	return
// }

func Init() {
	dbmigrate.Check(database.GetDB().AutoMigrate(&OperationalZones{}))
	dbmigrate.Check(database.GetDB().AutoMigrate(&Operations{}))
}
