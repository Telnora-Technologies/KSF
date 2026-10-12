package model

// Admin Insights: charts, trends and forecasts built from the real tables with plain statistics (sums, averages,
// linear trend, weekday pattern). No AI and no invented numbers. The JSON shape is the contract in
// INSIGHTS_CONTRACT.md that the website and the phone draw from.

import "time"

const (
	TypeAuto  = "auto"
	TypeLine  = "line"
	TypeArea  = "area"
	TypeBar   = "bar"
	TypeHBar  = "hbar"
	TypePie   = "pie"
	TypeDonut = "donut"
	TypeStat  = "stat"
	TypeTable = "table"
)

// Query is what a person (or the Assistant) asks for.
type Query struct {
	Metric      string `json:"metric"`
	Period      string `json:"period"` // 7d, 30d, 90d, this_month, last_month, custom
	From        string `json:"from,omitempty"`
	To          string `json:"to,omitempty"`
	Bucket      string `json:"bucket,omitempty"`   // auto, day, week, month
	GroupBy     string `json:"group_by,omitempty"` // operation, severity, status, type, team, reason, kind, owner
	Type        string `json:"type,omitempty"`
	OperationID uint   `json:"operation_id,omitempty"`
	TopN        int    `json:"top_n,omitempty"`
	Forecast    bool   `json:"forecast,omitempty"`
	Compare     bool   `json:"compare,omitempty"`
}

type Point struct {
	Label string  `json:"label"`
	Value float64 `json:"value"`
	Note  string  `json:"note,omitempty"`
}

type Series struct {
	Name   string  `json:"name"`
	Points []Point `json:"points"`
}

type Stat struct {
	Label string `json:"label"`
	Value string `json:"value"`
	Hint  string `json:"hint,omitempty"`
	Tone  string `json:"tone,omitempty"` // good, bad, neutral
}

type ForecastPoint struct {
	Label string  `json:"label"`
	Value float64 `json:"value"`
	Low   float64 `json:"low"`
	High  float64 `json:"high"`
}

type Forecast struct {
	Method     string          `json:"method"`
	Horizon    int             `json:"horizon"`
	Confidence string          `json:"confidence"` // low, medium, high
	Note       string          `json:"note"`
	Points     []ForecastPoint `json:"points"`
}

type Anomaly struct {
	Label  string  `json:"label"`
	Value  float64 `json:"value"`
	Reason string  `json:"reason"`
}

type Chart struct {
	ID          string     `json:"id"`
	Title       string     `json:"title"`
	Subtitle    string     `json:"subtitle,omitempty"`
	Type        string     `json:"type"`
	Unit        string     `json:"unit,omitempty"`
	Stacked     bool       `json:"stacked,omitempty"`
	Series      []Series   `json:"series"`
	Columns     []string   `json:"columns,omitempty"`
	Rows        [][]string `json:"rows,omitempty"`
	Stats       []Stat     `json:"stats,omitempty"`
	Insights    []string   `json:"insights"`
	Forecast    *Forecast  `json:"forecast,omitempty"`
	Anomalies   []Anomaly  `json:"anomalies,omitempty"`
	GeneratedAt time.Time  `json:"generated_at"`
	Cached      bool       `json:"cached"`
}

// MetricInfo describes one thing that can be charted (for the pickers).
type MetricInfo struct {
	ID               string   `json:"id"`
	Title            string   `json:"title"`
	Description      string   `json:"description"`
	Groups           []string `json:"groups"`
	ChartTypes       []string `json:"chart_types"`
	SupportsForecast bool     `json:"supports_forecast"`
	DefaultType      string   `json:"default_type"`
}
