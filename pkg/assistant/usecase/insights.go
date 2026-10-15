package usecase

// The Admin's analytics through the Assistant: "show incidents by severity as a pie chart", "check-in trend for the
// last 90 days", "predict check-ins for next week", "compare this month with last month", "why did incidents go up",
// "give me the overview". It reads the sentence (metric, period, chart type, split, forecast, compare, top N), builds
// the chart with the insights engine (real numbers, statistics only, no AI) and shows it under the answer.

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	insModel "github.com/ksf-service/pkg/insights/model"
	insUsecase "github.com/ksf-service/pkg/insights/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

func init() {
	flows = append(flows, insightsFlows()...)
}

var metricWords = []struct {
	id      string
	phrases []string
}{
	{"attendance_rate", []string{"attendance rate", "turnout rate", "rate per operation", "roster attendance", "showed up"}},
	{"response_time", []string{"response time", "how fast", "accept time", "time to accept", "speed of response", "response speed"}},
	{"refused_checkins", []string{"refused", "turned away", "rejected check", "blocked check", "denied check"}},
	{"routine_checks", []string{"routine check", "routine checks", "status update"}},
	{"hours", []string{"hours worked", "working hours", "time worked", "hours"}},
	{"operations", []string{"operations created", "new operations", "operations opened"}},
	{"users", []string{"new users", "users added", "accounts", "signups", "sign ups", "registrations"}},
	{"broadcasts", []string{"broadcast", "announcements sent"}},
	{"equipment", []string{"equipment", "stock movements", "inventory moves", "issues and returns", "gear"}},
	{"incidents", []string{"incident", "incidents", "emergencies", "security events", "reports filed"}},
	{"checkins", []string{"check in", "check ins", "checkin", "checkins", "checked in", "turnout", "attendance", "people present"}},
}

// removedMeasureRe: things the Secretariat does. The Admin only receives from the Secretariat, so there is no
// measure for them; such a sentence must not be read as a neighbouring one (for example "attendance at meetings"
// as check-in turnout).
var removedMeasureRe = regexp.MustCompile(`\b(roll ?calls?|meeting attendance|attendance (at|in|for) (the )?meetings?|overdue actions?|late actions?|overdue tasks?|late tasks?|actions created|secretariat actions|tasks created|letters?( sealed)?|correspondence)\b`)

func detectMetric(text string) string {
	n := " " + normalise(text) + " "
	if removedMeasureRe.MatchString(n) {
		return ""
	}
	best, bestLen := "", 0
	for _, m := range metricWords {
		for _, p := range m.phrases {
			if strings.Contains(n, " "+p+" ") || strings.Contains(n, " "+p+"s ") {
				if l := len(p); l > bestLen {
					best, bestLen = m.id, l
				}
			}
		}
	}
	return best
}

var (
	periodRes = []struct {
		re *regexp.Regexp
		p  string
	}{
		{regexp.MustCompile(`\b(last|past|previous) (month|30 days)\b.*\bbefore\b|\blast month\b|\bprevious month\b`), "last_month"},
		{regexp.MustCompile(`\bthis month\b|\bmonth to date\b|\bso far this month\b`), "this_month"},
		{regexp.MustCompile(`\b(90 days|ninety days|quarter|three months|3 months)\b`), "90d"},
		{regexp.MustCompile(`\b(7 days|seven days|this week|past week|last week|week)\b`), "7d"},
		{regexp.MustCompile(`\b(30 days|thirty days|past month|last 30|month)\b`), "30d"},
		{regexp.MustCompile(`\b(today|yesterday|last few days)\b`), "7d"},
	}
	typeRes = []struct {
		re *regexp.Regexp
		t  string
	}{
		{regexp.MustCompile(`\b(donut|doughnut)\b`), "donut"},
		{regexp.MustCompile(`\bpie\b`), "pie"},
		{regexp.MustCompile(`\b(horizontal|ranking|ranked|league)\b`), "hbar"},
		{regexp.MustCompile(`\b(bar|bars|column|columns)\b`), "bar"},
		{regexp.MustCompile(`\b(area)\b`), "area"},
		{regexp.MustCompile(`\b(table|list|grid)\b`), "table"},
		{regexp.MustCompile(`\b(line|trend|trends|graph|over time|timeline)\b`), "line"},
	}
	groupRe       = regexp.MustCompile(`\b(?:by|per|for each|each|split by|broken down by|grouped by|across)\s+(operation|operations|severity|status|type|team|teams|role|reason|reasons|kind|owner|person)\b`)
	forecastRe    = regexp.MustCompile(`\b(predict|prediction|predictions|forecast|projection|project|expect|expected|future|going to|next week|next month|next few days|coming days|will be|will there be)\b`)
	compareRe     = regexp.MustCompile(`\b(compare|compared|comparison|versus|vs|against|than last|difference between)\b`)
	groupBeforeRe = regexp.MustCompile(`\b(operations|operation|severities|severity|statuses|status|types|type|teams|team|reasons|reason|owners|owner)\s+by\s+`)
	futureRe      = regexp.MustCompile(`\bnext (week|month|few days|days)\b|\bcoming (days|week|weeks)\b|\bin the future\b`)
	topNRe        = regexp.MustCompile(`\btop (\d{1,2})\b`)
	groupAlias    = map[string]string{"operations": "operation", "teams": "team", "role": "team", "reasons": "reason", "person": "owner"}
	periodTitle   = map[string]string{"7d": "the last 7 days", "30d": "the last 30 days", "90d": "the last 90 days", "this_month": "this month", "last_month": "last month"}
)

func detectPeriod(n string) string {
	for _, r := range periodRes {
		if r.re.MatchString(n) {
			return r.p
		}
	}
	return ""
}

func detectType(n string) string {
	for _, r := range typeRes {
		if r.re.MatchString(n) {
			return r.t
		}
	}
	return ""
}

func metricInfo(id string) (insModel.MetricInfo, bool) {
	for _, m := range insUsecase.MetricList() {
		if m.ID == id {
			return m, true
		}
	}
	return insModel.MetricInfo{}, false
}

func metricOptions(db *gorm.DB, f fields) []model.Option {
	var out []model.Option
	for _, m := range insUsecase.MetricList() {
		out = append(out, model.Option{Value: m.ID, Label: m.Title})
	}
	return out
}

func periodOptions2(db *gorm.DB, f fields) []model.Option {
	return []model.Option{{Value: "7d", Label: "Last 7 days"}, {Value: "30d", Label: "Last 30 days"}, {Value: "90d", Label: "Last 90 days"},
		{Value: "this_month", Label: "This month"}, {Value: "last_month", Label: "Last month"}}
}

// insightsPre reads a sentence into the chart settings.
func insightsPre(db *gorm.DB, text string, f fields) []string {
	var said []string
	n := normalise(text)
	if removedMeasureRe.MatchString(n) {
		said = append(said, "I do not have that measure. Here is what I can chart.")
	}
	if id := detectMetric(text); id != "" {
		f["metric"] = id
		if mi, ok := metricInfo(id); ok {
			said = append(said, "Showing: "+mi.Title)
		}
	}
	// "next week" / "coming days" talk about the future, not about which past period to read
	if p := detectPeriod(futureRe.ReplaceAllString(n, " ")); p != "" {
		f["period"] = p
		said = append(said, "Period: "+periodTitle[p])
	}
	if t := detectType(n); t != "" {
		f["type"] = t
		said = append(said, "Chart: "+t)
	}
	if m := groupRe.FindStringSubmatch(n); m != nil {
		g := m[1]
		if a, ok := groupAlias[g]; ok {
			g = a
		}
		f["group"] = g
		said = append(said, "Split by: "+g)
	}
	// "operations by incidents": the thing before "by" is what to split on
	if f["group"] == "" {
		if m := groupBeforeRe.FindStringSubmatch(n); m != nil {
			g := strings.TrimSuffix(m[1], "s")
			if a, ok := groupAlias[m[1]]; ok {
				g = a
			}
			if g == "severitie" {
				g = "severity"
			}
			f["group"] = g
			said = append(said, "Split by: "+g)
		}
	}
	if forecastRe.MatchString(n) {
		f["forecast"] = "yes"
		said = append(said, "With a forecast")
	}
	if compareRe.MatchString(n) {
		f["compare"] = "yes"
		said = append(said, "Compared with the period before")
	}
	if m := topNRe.FindStringSubmatch(n); m != nil {
		f["top_n"] = m[1]
		if f["type"] == "" {
			f["type"] = "hbar"
		}
		said = append(said, "Top "+m[1])
	}
	return said
}

func queryFrom(f fields) insModel.Query {
	q := insModel.Query{Metric: f["metric"], Period: f["period"], Type: f["type"], GroupBy: f["group"], Forecast: f["forecast"] == "yes", Compare: f["compare"] == "yes"}
	if q.Period == "" || q.Period == model.Skip {
		q.Period = "30d"
	}
	if q.Forecast && q.Period == "7d" {
		q.Period = "30d" // a forecast needs enough past numbers to learn from
	}
	if q.Type == model.Skip {
		q.Type = ""
	}
	if q.GroupBy == model.Skip {
		q.GroupBy = ""
	}
	if n, err := strconv.Atoi(f["top_n"]); err == nil {
		q.TopN = n
	}
	return q
}

func fieldsFrom(q insModel.Query) map[string]string {
	m := map[string]string{"metric": q.Metric, "period": q.Period, "type": orAuto(q.Type), "group": q.GroupBy}
	if q.GroupBy == "" {
		m["group"] = model.Skip
	}
	if q.Forecast {
		m["forecast"] = "yes"
	}
	if q.Compare {
		m["compare"] = "yes"
	}
	if q.TopN > 0 {
		m["top_n"] = strconv.Itoa(q.TopN)
	}
	return m
}

func orAuto(t string) string {
	if t == "" {
		return "auto"
	}
	return t
}

// chartFollowUps are the other ways to look at the same thing, one tap each.
func chartFollowUps(q insModel.Query, c insModel.Chart) []model.Option {
	mi, ok := metricInfo(q.Metric)
	if !ok {
		return nil
	}
	flow := func(label string, mod func(*insModel.Query)) model.Option {
		nq := q
		mod(&nq)
		return model.Option{Value: "ins-" + strings.ToLower(strings.ReplaceAll(label, " ", "-")), Label: label, Flow: "ins-chart", Fields: fieldsFrom(nq)}
	}
	var out []model.Option
	isBreakdown := c.Type == "pie" || c.Type == "donut" || c.Type == "hbar" || c.Type == "table"
	if isBreakdown {
		out = append(out, flow("Show it over time", func(x *insModel.Query) { x.Type = "line"; x.GroupBy = "" }))
		if c.Type != "table" {
			out = append(out, flow("As a table", func(x *insModel.Query) { x.Type = "table" }))
		}
		if c.Type != "pie" && len(mi.Groups) > 0 {
			out = append(out, flow("As a pie chart", func(x *insModel.Query) { x.Type = "pie" }))
		}
		if c.Type != "hbar" {
			out = append(out, flow("As a ranking", func(x *insModel.Query) { x.Type = "hbar" }))
		}
	} else {
		if len(mi.Groups) > 0 {
			g := mi.Groups[0]
			if q.GroupBy == "" || q.GroupBy == g {
				out = append(out, flow("As a pie chart", func(x *insModel.Query) { x.Type = "pie"; x.Forecast = false; x.Compare = false }))
			}
			out = append(out, flow("As a table", func(x *insModel.Query) { x.Type = "table"; x.Forecast = false; x.Compare = false }))
		}
		if mi.SupportsForecast && !q.Forecast {
			out = append(out, flow("Predict the next days", func(x *insModel.Query) { x.Forecast = true; x.Compare = false; x.Type = "line" }))
		}
		if !q.Compare {
			out = append(out, flow("Compare with the period before", func(x *insModel.Query) { x.Compare = true; x.Forecast = false; x.Type = "bar" }))
		}
		if q.Period != "90d" {
			out = append(out, flow("Last 90 days", func(x *insModel.Query) { x.Period = "90d" }))
		}
	}
	if len(mi.Groups) > 0 {
		out = append(out, model.Option{Value: "ins-why", Label: "Why did it change?", Flow: "ins-why", Fields: map[string]string{"metric": q.Metric, "period": q.Period, "group": model.Skip}})
	}
	if len(out) > 5 {
		out = out[:5]
	}
	return out
}

func chartMessages(c insModel.Chart) []string {
	msgs := []string{fmt.Sprintf("%s: %s.", c.Title, strings.TrimSuffix(c.Subtitle, " (Nigerian time)"))}
	for i, s := range c.Insights {
		if i >= 4 {
			break
		}
		msgs = append(msgs, "• "+s)
	}
	return msgs
}

func insightsFlows() []flowDef {
	return []flowDef{
		{
			ID: "ins-chart", Title: "Show a chart, trend or forecast", Who: adminOnlyWho,
			Keywords: []string{"show a chart", "make a chart", "draw a chart", "pie chart", "bar chart", "line graph", "show a graph", "trend of", "show the trend", "forecast", "predict", "visualise", "visualize", "analytics for", "chart of", "graph of", "breakdown of", "distribution of"},
			Pre:      insightsPre,
			Fields: []fieldDef{
				{Key: "metric", Kind: model.KindChoice, Prompt: "What should I chart?", Options: metricOptions, Why: "Every chart is built from the real records of one thing, such as check-ins or incidents."},
				{Key: "period", Kind: model.KindChoice, Prompt: "For which period?", Options: periodOptions2, Default: "30d"},
				{Key: "type", Kind: model.KindText, Prompt: "Which kind of chart?", Optional: true, SkipLabel: "Choose for me", Default: model.Skip, Silent: true},
				{Key: "group", Kind: model.KindText, Prompt: "Split by?", Optional: true, SkipLabel: "No split", Default: model.Skip, Silent: true},
			},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				q := queryFrom(f)
				if mi, ok := metricInfo(q.Metric); ok && q.GroupBy != "" {
					found := false
					for _, g := range mi.Groups {
						if g == q.GroupBy {
							found = true
						}
					}
					if !found {
						q.GroupBy = ""
					}
				}
				c, err := insUsecase.Build(actor, q)
				if err != nil {
					return result{}, err
				}
				return result{Messages: chartMessages(c), Charts: []insModel.Chart{c}, Follow: chartFollowUps(q, c)}, nil
			},
			Explain: func(db *gorm.DB, f fields) []string {
				return []string{"Every number comes from the real records for that period; nothing is made up.",
					"A forecast is a straight-line trend (with the weekday pattern when there is enough history) and a range from how much past numbers varied. It is an estimate, shown as one, with a confidence level.",
					"An unusual day is flagged when it is far outside the usual spread of that period."}
			},
		},
		{
			ID: "ins-overview", Title: "The analytics overview", Who: adminOnlyWho,
			Keywords: []string{"analytics overview", "show the dashboard", "analytics dashboard", "give me the overview", "overview of everything", "how are we doing", "big picture", "show me everything"},
			Pre: func(db *gorm.DB, text string, f fields) []string {
				if p := detectPeriod(normalise(text)); p != "" {
					f["period"] = p
				}
				return nil
			},
			Fields: []fieldDef{{Key: "period", Kind: model.KindChoice, Prompt: "For which period?", Options: periodOptions2, Default: "30d"}},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				p := f["period"]
				if p == "" || p == model.Skip {
					p = "30d"
				}
				charts, err := insUsecase.Overview(actor, p)
				if err != nil {
					return result{}, err
				}
				msgs := []string{fmt.Sprintf("Here is the overview for %s: %d charts.", periodTitle[p], len(charts))}
				for _, c := range charts {
					if len(c.Insights) > 0 {
						msgs = append(msgs, "• "+c.Title+": "+c.Insights[0])
					}
				}
				return result{Messages: msgs, Charts: charts,
					Follow: []model.Option{{Value: "ins-ov-90", Label: "Last 90 days", Flow: "ins-overview", Fields: map[string]string{"period": "90d"}},
						{Value: "ins-ov-7", Label: "Last 7 days", Flow: "ins-overview", Fields: map[string]string{"period": "7d"}}}}, nil
			},
		},
		{
			ID: "ins-why", Title: "Why did something change?", Who: adminOnlyWho,
			Keywords: []string{"why did", "what caused", "what drove", "what changed in", "reason for the rise", "reason for the drop"},
			Pre:      insightsPre,
			Fields: []fieldDef{
				{Key: "metric", Kind: model.KindChoice, Prompt: "What changed?", Options: metricOptions},
				{Key: "period", Kind: model.KindChoice, Prompt: "For which period?", Options: periodOptions2, Default: "30d"},
				{Key: "group", Kind: model.KindText, Prompt: "Look at it by?", Optional: true, SkipLabel: "Choose for me", Default: model.Skip, Silent: true},
			},
			Lookup: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
				q := queryFrom(f)
				c, err := insUsecase.Drivers(actor, q)
				if err != nil {
					return result{}, err
				}
				return result{Messages: chartMessages(c), Charts: []insModel.Chart{c},
					Follow: []model.Option{{Value: "ins-back", Label: "Show it as a chart", Flow: "ins-chart", Fields: fieldsFrom(insModel.Query{Metric: q.Metric, Period: q.Period})}}}, nil
			},
			Explain: func(db *gorm.DB, f fields) []string {
				return []string{"I compare each group (for example each operation) with the same group in the period before, and show which ones account for the change."}
			},
		},
	}
}

// insightsIntent: sentences that clearly ask for a chart, a trend or a forecast; everything else is left to the
// other rules. Only the Admin can use these tasks, so for anyone else this never matches.
var (
	insVisualRe   = regexp.MustCompile(`\b(chart|charts|graph|graphs|plot|trend|trends|pie|donut|doughnut|visuali[sz]e|forecast|predict|prediction|projection|breakdown|distribution)\b|\btop \d{1,2}\b`)
	insOverviewRe = regexp.MustCompile(`\b(analytics overview|analytics dashboard|overview of everything|how are we doing|big picture|show me everything|give me the overview|show the dashboard)\b`)
	insWhyRe      = regexp.MustCompile(`\bwhy\b.*\b(up|down|rise|rose|risen|drop|dropped|fell|increase|increased|decrease|decreased|change|changed|higher|lower|more|fewer|spike|spiked)\b|\bwhat (caused|drove)\b`)
)
