package model

// KSF Guide: a rule-based (NOT AI) helper. It greets a person from real facts about their day and
// teaches them how to do things from guides we write ourselves, so it can never make things up.

import (
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/utils/dbmigrate"
)

// Who a guide is for. A guide is shown to a person when it is for "everyone" or for any of the
// audiences they belong to (their roles, their roster roles, team lead, Gideon).
const (
	AudienceEveryone  = "everyone"
	AudienceLead      = "team_lead"
	AudienceTraffic   = "traffic_unit"
	AudienceAccess    = "access_control"
	AudienceSurv      = "surveillance"
	AudienceCrowd     = "crowd_control"
	AudienceQRF       = "quick_response"
	AudienceGideon    = "gideon"
	AudienceAdmin     = "admin"
	AudienceME        = "monitoring_evaluation"
	AudienceInventory = "inventory"
	// AudienceSecretariat: the Secretary (role name "secretariat").
	AudienceSecretariat = "secretariat"
	// AudienceFinance: the Finance role (the Faithful Steward, at most two people). Nobody else, the Admin included.
	AudienceFinance = "finance"
)

// Topic is one how-to guide.
type Topic struct {
	ID       string   `json:"id"`
	Title    string   `json:"title"`
	Category string   `json:"category"`
	Audience []string `json:"-"`
	Keywords []string `json:"-"`
	Intro    string   `json:"intro,omitempty"`
	Steps    []string `json:"steps"`
	Tip      string   `json:"tip,omitempty"`
	// Route is the phone screen the "Take me there" button opens; RouteLabel is its words.
	Route      string `json:"route,omitempty"`
	RouteLabel string `json:"route_label,omitempty"`
}

// TopicSummary is a topic as it appears in a list.
type TopicSummary struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Category string `json:"category"`
}

// OperationFact is one running operation the person is on, and where they stand on it today.
type OperationFact struct {
	OperationID   uint       `json:"operation_id"`
	Name          string     `json:"name"`
	Role          string     `json:"role"`
	RoleLabel     string     `json:"role_label"`
	IsLead        bool       `json:"is_lead"`
	IsGideon      bool       `json:"is_gideon"`
	CheckedIn     bool       `json:"checked_in"`
	CheckedInAt   *time.Time `json:"checked_in_at,omitempty"`
	CheckedOutAt  *time.Time `json:"checked_out_at,omitempty"`
	TeamLeads     []string   `json:"team_leads"`
	TeamSize      int        `json:"team_size,omitempty"`
	TeamCheckedIn int        `json:"team_checked_in,omitempty"`
}

// Me is the greeting and the topics a person can open.
type Me struct {
	FirstName  string          `json:"first_name"`
	Greeting   string          `json:"greeting"`
	Lines      []string        `json:"lines"`
	Operations []OperationFact `json:"operations"`
	Topics     []TopicSummary  `json:"topics"`
}

// AskResult answers a typed question: sometimes a direct answer about the person, and the guides
// that match. NotFound is true when nothing matched, so the screen can offer to ask a person.
type AskResult struct {
	Answer      string         `json:"answer,omitempty"`
	AnswerRoute string         `json:"answer_route,omitempty"`
	Topics      []TopicSummary `json:"topics"`
	NotFound    bool           `json:"not_found"`
}

// Question is a question the Guide could not answer, saved so we learn which guide to write next.
// SentTo is "team_lead" or "admin" when the person also asked it to be forwarded.
type Question struct {
	ID        uint      `json:"id"`
	CreatedAt time.Time `json:"created_at"`
	UserId    uint      `gorm:"not null;index" json:"user_id"`
	Text      string    `gorm:"type:varchar(500);not null" json:"text"`
	SentTo    string    `gorm:"type:varchar(20);not null;default:''" json:"sent_to"`
}

func (Question) TableName() string { return "guide_questions" }

// QuestionView is a saved question with the asker's name, for Admin.
type QuestionView struct {
	Question
	Firstname string `json:"firstname"`
	Lastname  string `json:"lastname"`
}

// AskRequest is what the phone sends: a question to answer, or (with SendTo) to forward.
type AskRequest struct {
	Text   string `json:"text"`
	SendTo string `json:"send_to"`
}

const MaxQuestionLength = 500

func Init() {
	dbmigrate.Check(database.GetDB().AutoMigrate(&Question{}))
}
