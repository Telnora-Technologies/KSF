package model

import (
	"fmt"
	"time"

	validation "github.com/go-ozzo/ozzo-validation/v4"
	"github.com/ksf-service/config/database"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
	"github.com/ksf-service/utils/dbmigrate"
)

type IncidentLocation struct {
	ID        uint      `bson:"_id,omitempty" json:"id,omitempty"`
	Longitude float64   `json:"longitude" bson:"longitude"`
	Latitude  float64   `json:"latitude" bson:"latitude"`
	Address   string    `json:"address" bson:"address"`
	Region    string    `json:"region" bson:"region"`
	CreatedAt time.Time `bson:"created_at" json:"created_at"`
	UpdatedAt time.Time `bson:"updated_at" json:"updated_at"`
}

// Validate ensures required location fields
func (l IncidentLocation) Validate() error {
	return validation.ValidateStruct(&l,
		validation.Field(&l.Address, validation.Required.Error("address is required")),
		validation.Field(&l.Region, validation.Required.Error("region is required")),
	)
}

// UnitReportType constrains a report to one of the operational-unit report
// categories named in the Koinonia Security Hub requirements doc (section 11) —
// each unit's report is tagged with its category so unit-specific forms/filters
// can distinguish them without forking the underlying report schema.
const (
	ReportTypeAccessControl = "access_control"
	ReportTypeSurveillance  = "surveillance"
	ReportTypeCrowdControl  = "crowd_control"
	ReportTypeQRF           = "qrf"
	ReportTypeTraffic       = "traffic"
	ReportTypeME            = "me"
	ReportTypeGideon        = "gideon"
	ReportTypeTransport     = "transport"
	// ReportTypeGeneral is the safe fallback for any role reportTypeFromRole
	// doesn't recognize (deliberately, like Admin, or simply because a new
	// role hasn't been added to that lookup yet) — the report_type column
	// only accepts these enum values, so this replaces what used to be an
	// empty string, which the database rejected outright and caused the
	// save to fail silently.
	ReportTypeGeneral = "general"
)

type Incident struct {
	ID                 int               `json:"id" gorm:"primaryKey;autoIncrement"`
	IncidentCode       string            `json:"incident_code" gorm:"size:191;uniqueIndex"`
	Title              string            `json:"title"`
	// C6b: was a MySQL-only enum(...) column - switched to a plain varchar
	// so SQLite-backed tests can build this table too.
	ReportType         string            `json:"report_type" gorm:"type:varchar(30)"`
	Unit               string            `json:"unit"`
	Type               string            `json:"type"`
	Description        string            `json:"description"`
	IncidentLocation   *IncidentLocation `gorm:"foreignKey:IncidentLocationID" json:"incident_location" bson:"incident_location"`
	IncidentLocationID *uint             `json:"-"`
	Severity           string            `json:"severity"`
	MediaURLs          string            `json:"media_urls"`
	AssignedTo         uint              `json:"assigned_to"`
	AssignedBy         uint              `json:"assigned_by"`
	SuspectName        string            `json:"suspect_name"`
	VehiclePlate       string            `json:"vehicle_plate"`
	SuspectID          *uint             `json:"suspect_id"`
	OtherSuspectID     *uint             `json:"other_suspect_id"`
	SuspectType        string            `json:"suspect_type"`
	CreatedAt          time.Time         `json:"created_at"`
	UpdatedAt          time.Time         `json:"updated_at"`
	Creator            *userModel.Users  `gorm:"foreignKey:CreatorId" json:"creator,omitempty"`
	CreatorId          uint              `gorm:"not null" bson:"creator_id" json:"creator_id"`
	// C6b: was a MySQL-only enum(...) column - switched to a plain varchar
	// so SQLite-backed tests can build this table too.
	Status             string            `json:"status" gorm:"type:varchar(20);default:'Open'"`
	TimeResolved       *time.Time        `json:"time_resolved,omitempty"`
	TimeAccepted       *time.Time        `json:"time_accepted,omitempty"`
	TimeEnRoute        *time.Time        `json:"time_en_route,omitempty"`
	TimeOnScene        *time.Time        `json:"time_on_scene,omitempty"`
	ResolutionType     string            `json:"resolution_type"`
	ActionTaken        string            `json:"action_taken"`
	NameOfResponder    string            `json:"name_of_responder"`
	Outcome            string            `json:"outcome"`
	Notes              string            `json:"notes"`
	// C6b: was a MySQL-only enum(...) column - switched to a plain varchar
	// so SQLite-backed tests can build this table too.
	QRFStatus          string            `json:"qrf_status" gorm:"type:varchar(20);default:'Pending'"`
	// EscalatedToQRF marks that a Unit Head deliberately pushed this incident
	// into the shared QRF queue — QRFStatus alone can't signal that, since it
	// defaults to "Pending" on every incident regardless of QRF involvement.
	EscalatedToQRF bool `json:"escalated_to_qrf" gorm:"default:false"`
	// EscalatedRole is the shared-queue equivalent of EscalatedToQRF for the
	// other 4 field-response roles a Gideon can reassign an incident to
	// (access_control, surveillance, crowd_control, traffic) — nil means the
	// incident isn't currently queued for any of them. QRF keeps its own
	// dedicated boolean rather than sharing this field, since that queue
	// predates this one and other code already depends on its exact shape.
	// C6b: was a MySQL-only enum(...) column - switched to a plain varchar
	// so SQLite-backed tests can build this table too.
	EscalatedRole *string                     `json:"escalated_role,omitempty" gorm:"type:varchar(30)"`
	Operation     *operationsModel.Operations `gorm:"foreignKey:OperationId" json:"operation,omitempty"`
	OperationId   *uint                       `json:"operation_id,omitempty"`
	ReviewedBy     *userModel.Users            `gorm:"foreignKey:ReviewedById" json:"reviewed_by,omitempty"`
	ReviewedById   *uint                       `json:"reviewed_by_id,omitempty"`
	Remarks        string                      `json:"remarks"`
	// Archived (E5): incidents are the real operational record and are NEVER
	// deleted - this only hides an old one (from an operation that ended long
	// ago) from the default active list, so that list stays a manageable,
	// currently-relevant size instead of growing with the org's entire
	// history. An archived incident's row and all its data are untouched.
	Archived bool `json:"archived" gorm:"default:false;index"`
}

func (i *Incident) BeforeCreate(*gorm.DB) (err error) {
	if i.IncidentCode == "" {
		// C6c: IncidentLocation is genuinely optional - NewReportFromRequest
		// only sets it when the request actually included one - so reading
		// .Region off it unconditionally crashed every report filed with no
		// location data at all (GPS off, or any caller that omits it).
		location := "unknown"
		if i.IncidentLocation != nil {
			location = i.IncidentLocation.Region
		}

		timestamp := time.Now().UnixNano()
		i.IncidentCode = fmt.Sprintf("INC-%s-%d", location, timestamp)
	}
	return
}

func (i Incident) Validate() error {
	return validation.ValidateStruct(&i,
		// Title and ReportType are populated server-side with sane defaults if
		// omitted (see usecase.ReportIncident), so older/other call sites that
		// predate the unit-typed-report screens keep working unchanged — only
		// validate ReportType's shape when the caller does supply one.
		validation.Field(&i.ReportType,
			validation.In(
				"", ReportTypeAccessControl, ReportTypeSurveillance, ReportTypeCrowdControl,
				ReportTypeQRF, ReportTypeTraffic, ReportTypeME, ReportTypeGideon,
				ReportTypeTransport, ReportTypeGeneral,
			).Error("report_type must be one of: access_control, surveillance, crowd_control, qrf, traffic, me, gideon, transport, general"),
		),
		validation.Field(&i.Type, validation.Required.Error("incident type is required")),
		validation.Field(&i.Description, validation.Required.Error("description is required")),
		validation.Field(&i.Severity,
			validation.Required.Error("severity is required"),
			validation.In("minor", "moderate", "critical").Error("severity must be one of: minor, moderate, critical"),
		),
		validation.Field(&i.Status,
			validation.In("Open", "In Progress", "Resolved", "Closed").
				Error("status must be one of: Open, In Progress, Resolved, Closed"),
		),
		validation.Field(&i.ResolutionType,
			validation.In("", "Resolved", "Transferred", "False Alarm", "Pending").
				Error("resolution type must be one of: Resolved, Transferred, False Alarm"),
		),
		validation.Field(&i.QRFStatus,
			validation.In("Pending", "Accepted", "EnRoute", "OnScene", "Completed").
				Error("QRF status must be one of: Pending, Accepted, EnRoute, OnScene, Completed"),
		),
		validation.Field(&i.IncidentLocation,
			validation.Required.Error("incident location is required"),
			validation.By(func(value interface{}) error {
				if loc, ok := value.(*IncidentLocation); ok && loc != nil {
					return loc.Validate()
				}
				return validation.NewError("validation_incident_location", "invalid location data")
			}),
		),
	)
}

func Init() {
	var db = database.GetDB()
	dbmigrate.Check(db.AutoMigrate(&Incident{}))
	// AutoMigrate doesn't widen an existing enum column's allowed values on
	// its own, so newly-added ReportType categories (like "transport") need
	// a forced ALTER on databases that already have this table.
	if db.Migrator().HasColumn(&Incident{}, "ReportType") {
		db.Migrator().AlterColumn(&Incident{}, "ReportType")
	}
}
