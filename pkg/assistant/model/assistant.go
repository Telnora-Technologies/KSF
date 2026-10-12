package model

import insightsModel "github.com/ksf-service/pkg/insights/model"

// KSF Assistant (Admin only, rule-based, NOT AI): it does things for the Admin in steps. It asks one
// question at a time, shows a summary, and only acts after the Admin taps "Yes". The conversation is
// stateless on the server: the app sends back the answers collected so far with every message, and the
// server re-checks all of them before acting.

// Option is one button the Admin can tap. A field choice sets that field to Value. An option with Flow
// set starts that action instead (with Fields already filled in, e.g. the operation just created).
type Option struct {
	Value  string            `json:"value"`
	Label  string            `json:"label"`
	Flow   string            `json:"flow,omitempty"`
	Fields map[string]string `json:"fields,omitempty"`
}

// Ask is the question the Assistant is waiting for an answer to.
//
// Kind says how the app should offer it: "text" (type), "date", "time", "choice" (tap an option),
// "person" (type a name to search, then tap), "yesno".
type Ask struct {
	Field    string   `json:"field"`
	Kind     string   `json:"kind"`
	Prompt   string   `json:"prompt"`
	Options  []Option `json:"options,omitempty"`
	Optional bool     `json:"optional,omitempty"`
}

// Request is what the app sends. Flow is "" at the start (the Assistant then looks at Answer to work
// out what is wanted, or offers the menu). Answer is typed text; Choice is a tapped option's value.
type Request struct {
	Flow    string            `json:"flow"`
	Fields  map[string]string `json:"fields"`
	Answer  string            `json:"answer"`
	Choice  string            `json:"choice"`
	Confirm bool              `json:"confirm"`
}

// Response is what the Assistant says back.
type Response struct {
	Messages []string          `json:"messages"`
	Flow     string            `json:"flow"`
	Fields   map[string]string `json:"fields"`
	Ask      *Ask              `json:"ask,omitempty"`
	// Summary + NeedsConfirm: "here is what I will do, shall I go ahead?"
	Summary      []string `json:"summary,omitempty"`
	NeedsConfirm bool     `json:"needs_confirm"`
	// Done: the action (or look-up) is finished; Menu holds the next steps on offer.
	Done bool     `json:"done"`
	Menu []Option `json:"menu,omitempty"`
	// Secret is a temporary password, shown once on screen and never repeated.
	Secret string `json:"secret,omitempty"`
	// Understood lists, as tappable chips, what the Assistant took from the person so far ("Item: 10 Vest").
	// Tapping one sends Choice "edit:<field>" to change just that answer.
	Understood []Option `json:"understood,omitempty"`
	// Extras are small helper buttons ("Why?", "Go back", "Start again"). Tapping one sends its Value as the
	// typed answer, which the Assistant reads as a command.
	Extras []Option `json:"extras,omitempty"`
	// Charts are drawn under the messages (Admin Insights: pie, bar, line, forecast...).
	Charts []insightsModel.Chart `json:"charts,omitempty"`
}

const (
	KindText   = "text"
	KindDate   = "date"
	KindTime   = "time"
	KindChoice = "choice"
	KindPerson = "person"
	KindYesNo  = "yesno"

	// Skip is the value stored when an optional question is skipped.
	Skip = "-"

	MaxFields     = 20
	MaxValueBytes = 500
)
