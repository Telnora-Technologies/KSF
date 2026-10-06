package model

import "time"

// FoundPerson is one match of the "Where is...?" search: who they are, what
// they do on a running operation (if anything) and their last known position.
type FoundPerson struct {
	UserID        uint       `json:"user_id"`
	Name          string     `json:"name"`
	Role          string     `json:"role"`
	OperationID   uint       `json:"operation_id"`
	OperationName string     `json:"operation_name"`
	HasPosition   bool       `json:"has_position"`
	Latitude      *float64   `json:"latitude"`
	Longitude     *float64   `json:"longitude"`
	Address       string     `json:"address"`
	LastSeenAt    *time.Time `json:"last_seen_at"`
	MinutesAgo    *int       `json:"minutes_ago"`
	Stale         bool       `json:"stale"`
	Online        bool       `json:"online"`
}
