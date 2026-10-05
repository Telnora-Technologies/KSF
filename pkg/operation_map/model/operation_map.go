package model

import "time"

// OperationMap is everything one operation's map needs in a single answer: the
// venue circle, every person the viewer may see (with their name, role, where
// they are, whether their app is open and their check-in) and the incidents on
// the operation.
type OperationMap struct {
	Operation OperationInfo `json:"operation"`
	People    []Person      `json:"people"`
	Incidents []Incident    `json:"incidents"`
}

type OperationInfo struct {
	ID             uint     `json:"id"`
	Name           string   `json:"name"`
	Venue          string   `json:"venue"`
	Status         string   `json:"status"`
	VenueLatitude  *float64 `json:"venue_latitude,omitempty"`
	VenueLongitude *float64 `json:"venue_longitude,omitempty"`
	VenueRadiusM   *uint    `json:"venue_radius_m,omitempty"`
}

// Person is one pin on the map. Latitude/Longitude are nil when the person has
// never reported a position (they still appear in the list, just not on the map).
type Person struct {
	UserID         uint       `json:"user_id"`
	Name           string     `json:"name"`
	Role           string     `json:"role"` // roster role, or "gideon"
	IsLead         bool       `json:"is_lead"`
	Latitude       *float64   `json:"latitude,omitempty"`
	Longitude      *float64   `json:"longitude,omitempty"`
	Address        string     `json:"address,omitempty"`
	LastSeenAt     *time.Time `json:"last_seen_at,omitempty"`
	Online         bool       `json:"online"`
	CheckedIn      bool       `json:"checked_in"`
	CheckedInAt    *time.Time `json:"checked_in_at,omitempty"`
	CheckedOut     bool       `json:"checked_out"`
	InDistanceM    *float64   `json:"in_distance_m,omitempty"`
	InOutsideVenue bool       `json:"in_outside_venue"`
	// How far the person is from the venue pin right now (metres); nil when the
	// operation has no pin or the person has no position.
	DistanceNowM *float64 `json:"distance_now_m,omitempty"`
}

type Incident struct {
	ID        uint      `json:"id"`
	Type      string    `json:"type"`
	Severity  string    `json:"severity"`
	Status    string    `json:"status"`
	Latitude  float64   `json:"latitude"`
	Longitude float64   `json:"longitude"`
	Address   string    `json:"address,omitempty"`
	CreatedAt time.Time `json:"created_at"`
}

// Responder is one person in a "who is closest to this incident" answer.
type Responder struct {
	UserID     uint      `json:"user_id"`
	Name       string    `json:"name"`
	Role       string    `json:"role"`
	IsLead     bool      `json:"is_lead"`
	DistanceM  float64   `json:"distance_m"`
	Online     bool      `json:"online"`
	LastSeenAt time.Time `json:"last_seen_at"`
	MinutesAgo int       `json:"minutes_ago"` // how old their position is
}

// NearestResponders: the people checked in on the incident's operation, nearest
// first, with only positions from the last few minutes.
type NearestResponders struct {
	IncidentID uint        `json:"incident_id"`
	Latitude   float64     `json:"latitude"`
	Longitude  float64     `json:"longitude"`
	Address    string      `json:"address,omitempty"`
	Responders []Responder `json:"responders"`
	// Left out: people checked in whose position is missing or older than the limit.
	NoRecentPosition int `json:"no_recent_position"`
}

// TrailPoint is one saved position on a person's path.
type TrailPoint struct {
	Latitude  float64   `json:"latitude"`
	Longitude float64   `json:"longitude"`
	At        time.Time `json:"at"`
}

// Trail is where one person has been on one operation since a chosen moment,
// oldest first, ending with their current position.
type Trail struct {
	UserID      uint         `json:"user_id"`
	Name        string       `json:"name"`
	Role        string       `json:"role"`
	From        time.Time    `json:"from"`
	To          time.Time    `json:"to"`
	CheckedOut  bool         `json:"checked_out"`
	Points      []TrailPoint `json:"points"`
	LengthM     float64      `json:"length_m"` // total distance walked along the path
}