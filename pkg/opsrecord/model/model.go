package model

// The Operation Record: one place where the Admin browses everything that happened on one operation. Nothing here
// is stored; every type is the shape of an answer built from tables other parts of the system already keep.

// Categories the Admin can browse.
const (
	CatTimeline      = "timeline"
	CatIncidents     = "incidents"
	CatRoutineChecks = "routine_checks"
	CatAttendance    = "attendance"
	CatActivity      = "activity"
	CatGPS           = "gps"
	CatAll           = "all"
)

// Limits.
const (
	DefaultLimit  = 50
	MaxLimit      = 200
	MaxExportRows = 50000
	MaxPDFRows    = 2000
	DefaultMaxGPS = 500
	MaxGPSPoints  = 2000
	// GPSRetentionDays is how long the server keeps location history (pkg/users, pruned by the scheduler).
	GPSRetentionDays = 90
)

// Person is who an item is about. Never carries a phone number or an email.
type Person struct {
	ID         uint     `json:"id"`
	Name       string   `json:"name"`
	RoleLabels []string `json:"role_labels"`
}

// Ref points at the underlying record.
type Ref struct {
	Type string `json:"type"`
	ID   uint   `json:"id"`
}

// Filters is the set of narrowing choices the Admin made (and what the screens show as "filters used").
type Filters struct {
	From     string `json:"from,omitempty"`
	To       string `json:"to,omitempty"`
	PersonID uint   `json:"person_id,omitempty"`
	Person   string `json:"person_name,omitempty"`
	Q        string `json:"q,omitempty"`
	Severity string `json:"severity,omitempty"`
	Status   string `json:"status,omitempty"`
	Kind     string `json:"kind,omitempty"`
	Order    string `json:"order,omitempty"`
}

// Page is a page of items.
type Page struct {
	Items       []map[string]interface{} `json:"items"`
	Total       int                      `json:"total"`
	Page        int                      `json:"page"`
	Limit       int                      `json:"limit"`
	FiltersUsed Filters                  `json:"filters_used"`
}

// OperationInfo is the header of the record.
type OperationInfo struct {
	ID         uint   `json:"id"`
	Name       string `json:"name"`
	Status     string `json:"status"`
	Venue      string `json:"venue"`
	EventDate  string `json:"event_date"`
	EndDate    string `json:"end_date,omitempty"`
	StartTime  string `json:"start_time"`
	EndTime    string `json:"end_time"`
	GideonName string `json:"gideon_name"`
}

// Counts is how much is on file in each category.
type Counts struct {
	Incidents       int `json:"incidents"`
	RoutineChecks   int `json:"routine_checks"`
	RoutineRequests int `json:"routine_requests"`
	Attendance      int `json:"attendance"`
	Activity        int `json:"activity"`
	GPSPeople       int `json:"gps_people"`
	GPSPoints       int `json:"gps_points"`
}

// Summary answers GET .../summary.
type Summary struct {
	Operation    OperationInfo `json:"operation"`
	Counts       Counts        `json:"counts"`
	FirstEventAt *string       `json:"first_event_at"`
	LastEventAt  *string       `json:"last_event_at"`
	PeopleTotal  int           `json:"people_total"`
	// Notes are plain sentences about anything that could not be read (a section that failed is left out, not hidden).
	Notes          []string `json:"notes,omitempty"`
	GPSRetentionDs int      `json:"gps_retention_days"`
}

// GPSPoint is one remembered position.
type GPSPoint struct {
	Lat       float64  `json:"lat"`
	Lng       float64  `json:"lng"`
	At        string   `json:"at"`
	AccuracyM *float64 `json:"accuracy_m"`
}

// GPSPerson is one person's trail on the operation.
type GPSPerson struct {
	Person     Person     `json:"person"`
	PointCount int        `json:"point_count"`
	FirstAt    string     `json:"first_at"`
	LastAt     string     `json:"last_at"`
	DistanceM  float64    `json:"distance_m"`
	Points     []GPSPoint `json:"points"`
}

// GPSResult answers GET .../gps.
type GPSResult struct {
	People      []GPSPerson `json:"people"`
	TotalPoints int         `json:"total_points"`
	Downsampled bool        `json:"downsampled"`
	// Additive: the rule the trails follow, in plain words.
	Note string `json:"note,omitempty"`
}

// Query is what a caller asks for.
type Query struct {
	From, To  string
	PersonID  uint
	Q         string
	Severity  string
	Status    string
	Kind      string
	Order     string // asc or desc
	Page      int
	Limit     int
	MaxPoints int
}
