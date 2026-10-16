package model

// Command Analytics (Admin): one report that answers "how are we doing" for a day or a range of days,
// worked out from the real check-ins, routine checks and incidents. Everything is read-only.
//
// Definitions (so the numbers can be checked):
//   - An operation counts on a day when that day falls between its event date and its end date and it
//     is running, ended or archived (scheduled and cancelled ones do not count).
//   - Rostered = the people on its roster that day, plus its Gideon. Present = those with a check-in
//     for that operation on that day. Attendance = present / rostered, summed over the days (person-days).
//   - Late = checked in more than 15 minutes after the operation's start time that day.
//   - Response time = from the incident being filed to someone accepting it.
//   - Routine-check compliance = rostered people who sent at least one routine check that day.
//   - The previous period is the same number of days immediately before.

// Person is somebody who has not done what was expected (checked in, sent a routine check).
type Person struct {
	ID        uint   `json:"id"`
	Name      string `json:"name"`
	Operation string `json:"operation"`
	Role      string `json:"role"`
}

// KPI is one headline number with its comparison and a small trend.
type KPI struct {
	ID      string  `json:"id"`
	Title   string  `json:"title"`
	Value   float64 `json:"value"`
	Prev    float64 `json:"prev"`
	HasPrev bool    `json:"has_prev"`
	// Format says how to write it: "percent", "count" or "minutes".
	Format string `json:"format"`
	// Better is the direction that is good news: "up" or "down".
	Better string    `json:"better"`
	Detail string    `json:"detail"`
	Series []float64 `json:"series"`
	// HasValue is false when there is nothing to measure (no incidents, no roster): shown as a dash.
	HasValue bool `json:"has_value"`
}

// DayPoint is one day of the range.
type DayPoint struct {
	Day             string `json:"day"`
	Rostered        int    `json:"rostered"`
	Present         int    `json:"present"`
	Late            int    `json:"late"`
	Incidents       int    `json:"incidents"`
	Serious         int    `json:"serious"`
	Critical        int    `json:"critical"`
	High            int    `json:"high"`
	Medium          int    `json:"medium"`
	Low             int    `json:"low"`
	RoutineSent     int    `json:"routine_sent"`
	RoutineExpected int    `json:"routine_expected"`
}

// TeamRow is one team's attendance over the range, and who is missing on the last day.
type TeamRow struct {
	Role     string   `json:"role"`
	Label    string   `json:"label"`
	Rostered int      `json:"rostered"`
	Present  int      `json:"present"`
	Rate     float64  `json:"rate"`
	Late     int      `json:"late"`
	Missing  []Person `json:"missing"`
}

// OperationRow is one operation's figures over the range.
type OperationRow struct {
	ID             uint     `json:"id"`
	Name           string   `json:"name"`
	Status         string   `json:"status"`
	Gideon         string   `json:"gideon"`
	Rostered       int      `json:"rostered"`
	Present        int      `json:"present"`
	Rate           float64  `json:"rate"`
	Late           int      `json:"late"`
	Incidents      int      `json:"incidents"`
	OpenIncidents  int      `json:"open_incidents"`
	RoutineRate    float64  `json:"routine_rate"`
	HasRoutineRate bool     `json:"has_routine_rate"`
	Missing        []Person `json:"missing"`
}

// IncidentRow is one incident in the "still open" list.
type IncidentRow struct {
	ID          uint   `json:"id"`
	Title       string `json:"title"`
	Type        string `json:"type"`
	Severity    string `json:"severity"`
	Status      string `json:"status"`
	Operation   string `json:"operation"`
	CreatedAt   string `json:"created_at"`
	MinutesOpen int    `json:"minutes_open"`
}

// Count is a label with a number (incident types, statuses).
type Count struct {
	Label string `json:"label"`
	Count int    `json:"count"`
}

type Incidents struct {
	Total           int           `json:"total"`
	Open            int           `json:"open"`
	Serious         int           `json:"serious"`
	BySeverity      []Count       `json:"by_severity"`
	ByStatus        []Count       `json:"by_status"`
	ByType          []Count       `json:"by_type"`
	ResponseBuckets []Count       `json:"response_buckets"`
	AvgResponseMin  float64       `json:"avg_response_min"`
	HasResponse     bool          `json:"has_response"`
	AvgResolveMin   float64       `json:"avg_resolve_min"`
	HasResolve      bool          `json:"has_resolve"`
	OpenList        []IncidentRow `json:"open_list"`
}

type Routine struct {
	Compliance    float64  `json:"compliance"`
	HasCompliance bool     `json:"has_compliance"`
	Sent          int      `json:"sent"`
	Expected      int      `json:"expected"`
	Issues        int      `json:"issues"`
	Missing       []Person `json:"missing"`
}

// Insight is a plain-words finding. Level: "good", "info", "warn" or "bad".
type Insight struct {
	Level string `json:"level"`
	Text  string `json:"text"`
}

type Range struct {
	From     string `json:"from"`
	To       string `json:"to"`
	Days     int    `json:"days"`
	Label    string `json:"label"`
	PrevFrom string `json:"prev_from"`
	PrevTo   string `json:"prev_to"`
	// IncludesToday: the range ends today, so "on duty now" and the missing lists are live.
	IncludesToday bool `json:"includes_today"`
}

type Filters struct {
	OperationID uint   `json:"operation_id"`
	Role        string `json:"role"`
}

type OperationOption struct {
	ID   uint   `json:"id"`
	Name string `json:"name"`
}

type RoleOption struct {
	Role  string `json:"role"`
	Label string `json:"label"`
}

// RefusedAttempt is one check-in or check-out the server turned away (secure check-in).
type RefusedAttempt struct {
	UserID    uint    `json:"user_id"`
	Name      string  `json:"name"`
	Operation string  `json:"operation"`
	Kind      string  `json:"kind"`   // "in" or "out"
	Reason    string  `json:"reason"` // outside_venue, weak_signal, mock_location, wrong_phone
	Message   string  `json:"message"`
	DistanceM float64 `json:"distance_m"`
	When      string  `json:"when"`
	// CanReset: a wrong-phone row whose registered phone is still the one in place (not yet reset).
	CanReset bool `json:"can_reset"`
}

// Refused summarises the turned-away attempts in the period.
type Refused struct {
	Total    int              `json:"total"`
	People   int              `json:"people"`
	ByReason []Count          `json:"by_reason"`
	List     []RefusedAttempt `json:"list"`
}

// Overview is the whole report.
type Overview struct {
	Range            Range             `json:"range"`
	Filters          Filters           `json:"filters"`
	GeneratedAt      string            `json:"generated_at"`
	OnDutyNow        int               `json:"on_duty_now"`
	HasData          bool              `json:"has_data"`
	KPIs             []KPI             `json:"kpis"`
	Daily            []DayPoint        `json:"daily"`
	Hourly           []int             `json:"hourly"`
	Teams            []TeamRow         `json:"teams"`
	Operations       []OperationRow    `json:"operations"`
	Incidents        Incidents         `json:"incidents"`
	Routine          Routine           `json:"routine"`
	Refused          Refused           `json:"refused"`
	Insights        []Insight         `json:"insights"`
	OperationOptions []OperationOption `json:"operation_options"`
	RoleOptions      []RoleOption      `json:"role_options"`
}

// Request is what the screen asks for.
type Request struct {
	Period      string // today, yesterday, 7d, 30d, custom
	From        string
	To          string
	OperationID uint
	Role        string
}
