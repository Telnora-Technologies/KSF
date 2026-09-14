package model

import (
	"time"

	userModel "github.com/ksf-service/pkg/users/model"
)

// RouteDataLog represents field data submissions from coordinators
type RouteDataLog struct {
	ID                 uint             `json:"id" gorm:"primaryKey;autoIncrement"`
	CreatedAt          time.Time        `json:"created_at" gorm:"autoCreateTime"`
	RouteID            uint             `json:"route_id" gorm:"not null;index"`
	Route              *TransportRoute  `gorm:"foreignKey:RouteID" json:"route,omitempty"`
	CoordinatorID      uint             `json:"coordinator_id" gorm:"not null"`
	Coordinator        *userModel.Users `gorm:"foreignKey:CoordinatorID" json:"coordinator,omitempty"`
	ConfirmedLiveCount int              `json:"confirmed_live_count" gorm:"not null;default:0"`
	RouteStatus        string           `json:"route_status,omitempty"`
	IssueFlags         string           `json:"issue_flags,omitempty"`
	Notes              string           `json:"notes" gorm:"type:text"`
	SubmissionType     string           `json:"submission_type" gorm:"default:'regular'"` // regular, return, issue
	PhotoURL           string           `json:"photo_url,omitempty"`
	Latitude           *float64         `json:"latitude,omitempty"`
	Longitude          *float64         `json:"longitude,omitempty"`
}

// RouteDataLogView for displaying data log entries
type RouteDataLogView struct {
	ID                 uint      `json:"id"`
	CreatedAt          time.Time `json:"created_at"`
	ConfirmedLiveCount int       `json:"confirmed_live_count"`
	RouteStatus        string    `json:"route_status"`
	IssueFlags         string    `json:"issue_flags"`
	Notes              string    `json:"notes"`
	SubmissionType     string    `json:"submission_type"`
	CoordinatorName    string    `json:"coordinator_name"`
}

// LatestRouteData represents the most recent submission for a route
type LatestRouteData struct {
	RouteID              uint       `json:"route_id"`
	LatestConfirmedCount int        `json:"latest_confirmed_count"`
	LatestSubmittedAt    *time.Time `json:"latest_submitted_at"`
	TotalSubmissions     int64      `json:"total_submissions"`
}

// CoordinatorSubmissionData represents the latest coordinator submission with coordinator info
type CoordinatorSubmissionData struct {
	CoordinatorID   uint      `json:"coordinator_id"`
	CoordinatorName string    `json:"coordinator_name"`
	ConfirmedCount  int       `json:"confirmed_count"`
	SubmittedAt     time.Time `json:"submitted_at"`
}
