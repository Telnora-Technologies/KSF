package usecase

// The insights engine: turns a Query into a Chart. Admin only (checked here, on the server). Results are cached for
// about 90 seconds, and the dashboard builds its charts in parallel, so it stays fast.

import (
	"github.com/ksf-service/utils/safego"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/insights/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"github.com/ksf-service/utils/timeutil"
	"gorm.io/gorm"
)

var wat = timeutil.WAT

func dbh() *gorm.DB { return database.GetDB() }

func requireAdmin(actor userModel.Users) error {
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return errors.New("only the Admin can use the insights")
	}
	return nil
}

// ---------------------------------------------------------------- windows

type window struct {
	From, To time.Time // To is exclusive
	Days     int
	Label    string
}

func dayStart(t time.Time) time.Time {
	n := t.In(wat)
	return time.Date(n.Year(), n.Month(), n.Day(), 0, 0, 0, 0, wat)
}

func resolveWindow(q model.Query, now time.Time) (cur, prev window, err error) {
	today := dayStart(now)
	switch q.Period {
	case "", "30d":
		cur = window{From: today.AddDate(0, 0, -29), To: today.AddDate(0, 0, 1), Label: "the last 30 days"}
	case "7d":
		cur = window{From: today.AddDate(0, 0, -6), To: today.AddDate(0, 0, 1), Label: "the last 7 days"}
	case "90d":
		cur = window{From: today.AddDate(0, 0, -89), To: today.AddDate(0, 0, 1), Label: "the last 90 days"}
	case "this_month":
		first := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, wat)
		cur = window{From: first, To: today.AddDate(0, 0, 1), Label: "this month so far"}
	case "last_month":
		first := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, wat)
		cur = window{From: first.AddDate(0, -1, 0), To: first, Label: "last month"}
	case "custom":
		f, e1 := time.ParseInLocation("2006-01-02", q.From, wat)
		t, e2 := time.ParseInLocation("2006-01-02", q.To, wat)
		if e1 != nil || e2 != nil || t.Before(f) {
			return cur, prev, errors.New("give the dates as year-month-day, with the end on or after the start")
		}
		cur = window{From: f, To: t.AddDate(0, 0, 1), Label: f.Format("2 Jan") + " to " + t.Format("2 Jan 2006")}
	default:
		return cur, prev, errors.New("the period must be 7d, 30d, 90d, this_month, last_month or custom")
	}
	cur.Days = int(cur.To.Sub(cur.From).Hours()/24 + 0.5)
	if cur.Days > 400 {
		return cur, prev, errors.New("that period is too long: choose 400 days or fewer")
	}
	prev = window{From: cur.From.AddDate(0, 0, -cur.Days), To: cur.From, Days: cur.Days, Label: "the period before"}
	return cur, prev, nil
}

func pickBucket(q model.Query, days int) string {
	switch q.Bucket {
	case "day", "week", "month":
		return q.Bucket
	}
	switch {
	case days <= 45:
		return "day"
	case days <= 200:
		return "week"
	}
	return "month"
}

func bucketLabel(t time.Time, bucket string) string {
	n := t.In(wat)
	switch bucket {
	case "week":
		d := (int(n.Weekday()) + 6) % 7 // Monday = 0
		return time.Date(n.Year(), n.Month(), n.Day()-d, 0, 0, 0, 0, wat).Format("2006-01-02")
	case "month":
		return n.Format("2006-01")
	}
	return n.Format("2006-01-02")
}

func allLabels(w window, bucket string) []string {
	var out []string
	seen := map[string]bool{}
	for t := w.From; t.Before(w.To); t = t.AddDate(0, 0, 1) {
		l := bucketLabel(t, bucket)
		if !seen[l] {
			seen[l] = true
			out = append(out, l)
		}
	}
	return out
}

// ---------------------------------------------------------------- cache

type cached struct {
	chart model.Chart
	until time.Time
}

var (
	cacheMu sync.Mutex
	cacheM  = map[string]cached{}
)

const cacheTTL = 90 * time.Second

func cacheKey(q model.Query) string {
	b, _ := json.Marshal(q)
	return string(b) + "|" + dayStart(time.Now()).Format("2006-01-02")
}

func cacheGet(k string) (model.Chart, bool) {
	cacheMu.Lock()
	defer cacheMu.Unlock()
	c, ok := cacheM[k]
	if !ok || time.Now().After(c.until) {
		return model.Chart{}, false
	}
	out := c.chart
	out.Cached = true
	return out, true
}

func cachePut(k string, c model.Chart) {
	cacheMu.Lock()
	defer cacheMu.Unlock()
	if len(cacheM) > 300 {
		for key, v := range cacheM {
			if time.Now().After(v.until) {
				delete(cacheM, key)
			}
		}
		if len(cacheM) > 300 {
			cacheM = map[string]cached{}
		}
	}
	cacheM[k] = cached{chart: c, until: time.Now().Add(cacheTTL)}
}

// ClearCache forgets cached charts (used by tests).
func ClearCache() {
	cacheMu.Lock()
	cacheM = map[string]cached{}
	cacheMu.Unlock()
}

// ---------------------------------------------------------------- the catalogue for the pickers

func Metrics(actor userModel.Users) ([]model.MetricInfo, error) {
	if err := requireAdmin(actor); err != nil {
		return nil, err
	}
	out := make([]model.MetricInfo, 0, len(catalog))
	for _, m := range catalog {
		types := []string{"line", "area", "bar", "hbar", "pie", "donut", "table"}
		if m.Special != "" {
			types = []string{"hbar", "bar", "table"}
		}
		g := m.Groups
		if g == nil {
			g = []string{}
		}
		out = append(out, model.MetricInfo{ID: m.ID, Title: m.Title, Description: m.Desc, Groups: g, ChartTypes: types, SupportsForecast: m.Forecast, DefaultType: m.DefaultType})
	}
	return out, nil
}

// MetricList is the catalogue without the Admin check, for the Assistant's own look-up (the Assistant has already
// checked the role, and the charts themselves are built through Build, which checks again).
func MetricList() []model.MetricInfo {
	out := make([]model.MetricInfo, 0, len(catalog))
	for _, m := range catalog {
		g := m.Groups
		if g == nil {
			g = []string{}
		}
		out = append(out, model.MetricInfo{ID: m.ID, Title: m.Title, Description: m.Desc, Groups: g, SupportsForecast: m.Forecast, DefaultType: m.DefaultType})
	}
	return out
}

// ---------------------------------------------------------------- building a chart

// Build makes one chart. Admin only.
func Build(actor userModel.Users, q model.Query) (model.Chart, error) {
	if err := requireAdmin(actor); err != nil {
		return model.Chart{}, err
	}
	return build(q)
}

func build(q model.Query) (model.Chart, error) {
	m := metricByID(q.Metric)
	if m == nil {
		return model.Chart{}, fmt.Errorf("I do not have a metric called %q", q.Metric)
	}
	if q.GroupBy != "" && !hasGroup(m, q.GroupBy) {
		return model.Chart{}, fmt.Errorf("%s cannot be split by %s", m.Title, q.GroupBy)
	}
	key := cacheKey(q)
	if c, ok := cacheGet(key); ok {
		return c, nil
	}
	now := time.Now()
	cur, prev, err := resolveWindow(q, now)
	if err != nil {
		return model.Chart{}, err
	}
	db := dbh()
	var c model.Chart
	switch m.Special {
	case "attendance_rate":
		c = buildAttendanceRate(db, m, q, cur)
	case "overdue_actions":
		c = buildOverdue(db, m, q)
	default:
		t := q.Type
		if t == "" || t == model.TypeAuto {
			t = m.DefaultType
		}
		switch {
		case t == model.TypePie || t == model.TypeDonut || t == model.TypeHBar || t == model.TypeTable:
			c = buildBreakdown(db, m, q, t, cur)
		case q.Compare:
			c = buildCompare(db, m, q, t, cur, prev)
		default:
			c = buildSeries(db, m, q, t, cur, prev)
		}
	}
	c.GeneratedAt = now
	if c.Insights == nil {
		c.Insights = []string{}
	}
	noNullLists(&c)
	cachePut(key, c)
	return c, nil
}

// noNullLists turns every empty list of a chart into [] instead of null. A chart with no data (for example "no open
// action is past its date") used to send "points": null, and the Analytics Studio page crashed on it.
func noNullLists(c *model.Chart) {
	if c.Series == nil {
		c.Series = []model.Series{}
	}
	for i := range c.Series {
		if c.Series[i].Points == nil {
			c.Series[i].Points = []model.Point{}
		}
	}
	if c.Forecast != nil && c.Forecast.Points == nil {
		c.Forecast.Points = []model.ForecastPoint{}
	}
}

func title(m *metricDef, group string) string {
	if group != "" {
		return m.Title + " by " + strings.ReplaceAll(group, "_", " ")
	}
	return m.Title
}

func fmtNum(v float64, unit string) string {
	if unit == "%" {
		return fmt.Sprintf("%.0f%%", v)
	}
	if v == float64(int64(v)) {
		return fmt.Sprintf("%d", int64(v))
	}
	return fmt.Sprintf("%.1f", v)
}

func tone(pol int, change float64) string {
	switch {
	case pol == 0 || change == 0:
		return "neutral"
	case (pol > 0) == (change > 0):
		return "good"
	}
	return "bad"
}

// bucketTotals aggregates records into per-group, per-bucket numbers and fills the empty buckets with zero.
func bucketTotals(m *metricDef, recs []rec, labels []string, bucket string, grouped bool) (map[string]map[string]float64, map[string]map[string]int) {
	vals := map[string]map[string]float64{}
	cnt := map[string]map[string]int{}
	for _, r := range recs {
		k := "all"
		if grouped {
			k = r.K
		}
		l := bucketLabel(r.T, bucket)
		if vals[k] == nil {
			vals[k], cnt[k] = map[string]float64{}, map[string]int{}
		}
		v := r.V
		if m.Agg == "count" {
			v = 1
		}
		vals[k][l] += v
		cnt[k][l]++
	}
	if m.Agg == "avg" {
		for k := range vals {
			for l := range vals[k] {
				vals[k][l] = vals[k][l] / float64(cnt[k][l])
			}
		}
	}
	return vals, cnt
}

func totalOver(m *metricDef, recs []rec) float64 {
	if len(recs) == 0 {
		return 0
	}
	if m.Agg == "count" {
		return float64(len(recs))
	}
	s := 0.0
	for _, r := range recs {
		s += r.V
	}
	if m.Agg == "avg" {
		return s / float64(len(recs))
	}
	return s
}

func buildSeries(db *gorm.DB, m *metricDef, q model.Query, t string, cur, prev window) model.Chart {
	if t != model.TypeLine && t != model.TypeArea && t != model.TypeBar {
		t = model.TypeLine
	}
	bucket := pickBucket(q, cur.Days)
	labels := allLabels(cur, bucket)
	group := q.GroupBy
	recs := m.Load(db, q.OperationID, group, cur.From, cur.To)
	vals, _ := bucketTotals(m, recs, labels, bucket, group != "")
	c := model.Chart{ID: fmt.Sprintf("%s-%s", m.ID, q.Period), Title: title(m, group), Subtitle: cur.Label + " (Nigerian time)", Type: t, Unit: m.Unit, Insights: []string{}}

	// groups: the biggest six, the rest together
	type g struct {
		k   string
		tot float64
	}
	var gs []g
	for k, byL := range vals {
		s := 0.0
		for _, v := range byL {
			s += v
		}
		gs = append(gs, g{k, s})
	}
	sort.Slice(gs, func(i, j int) bool { return gs[i].tot > gs[j].tot })
	keep := map[string]bool{}
	for i, x := range gs {
		if i < 6 {
			keep[x.k] = true
		}
	}
	var names []string
	for _, x := range gs {
		if keep[x.k] {
			names = append(names, x.k)
		}
	}
	other := map[string]float64{}
	for k, byL := range vals {
		if !keep[k] {
			for l, v := range byL {
				other[l] += v
			}
		}
	}
	mk := func(name string, byL map[string]float64) model.Series {
		s := model.Series{Name: prettyKey(name), Points: make([]model.Point, 0, len(labels))}
		for _, l := range labels {
			s.Points = append(s.Points, model.Point{Label: l, Value: round(byL[l], 1)})
		}
		return s
	}
	if len(names) == 0 {
		c.Series = []model.Series{mk(m.Title, map[string]float64{})}
	}
	for _, n := range names {
		nm := n
		if group == "" {
			nm = m.Title
		}
		c.Series = append(c.Series, mk(nm, vals[n]))
	}
	if len(other) > 0 {
		c.Series = append(c.Series, mk("Other", other))
	}
	c.Stacked = len(c.Series) > 1 && m.Agg != "avg"

	// the total line used for the numbers, the trend and the forecast
	total := make([]float64, len(labels))
	for _, s := range c.Series {
		for i, p := range s.Points {
			if m.Agg == "avg" && len(c.Series) > 1 {
				total[i] = mean([]float64{total[i], p.Value})
			} else {
				total[i] += p.Value
			}
		}
	}
	allTotal := totalOver(m, recs)
	prevRecs := m.Load(db, q.OperationID, "", prev.From, prev.To)
	prevTotal := totalOver(m, prevRecs)
	describeSeries(&c, m, labels, total, bucket, allTotal, prevTotal, len(prevRecs) > 0, cur)
	if q.Forecast {
		if !m.Forecast {
			c.Insights = append(c.Insights, fmt.Sprintf("A forecast does not make sense for %s, so none is shown.", strings.ToLower(m.Title)))
		} else {
			h := 7
			if bucket == "week" {
				h = 4
			} else if bucket == "month" {
				h = 3
			}
			if fc := forecastSeries(labels, total, bucket, h, m.Unit != "hours" && m.Unit != "minutes"); fc != nil {
				c.Forecast = fc
				c.Insights = append(c.Insights, forecastSentence(fc, m, bucket))
			} else {
				c.Insights = append(c.Insights, "There is not enough history yet for a forecast (it needs at least 8 data points).")
			}
		}
	}
	return c
}

func forecastSentence(fc *model.Forecast, m *metricDef, bucket string) string {
	tot := 0.0
	for _, p := range fc.Points {
		tot += p.Value
	}
	span := map[string]string{"day": "days", "week": "weeks", "month": "months"}[bucket]
	if m.Agg == "avg" {
		return fmt.Sprintf("Estimate for the next %d %s: about %s %s on average (confidence %s).", fc.Horizon, span, fmtNum(tot/float64(len(fc.Points)), m.Unit), m.Unit, fc.Confidence)
	}
	return fmt.Sprintf("Estimate for the next %d %s: about %s %s in total (confidence %s).", fc.Horizon, span, fmtNum(tot, m.Unit), m.Unit, fc.Confidence)
}

func describeSeries(c *model.Chart, m *metricDef, labels []string, total []float64, bucket string, allTotal, prevTotal float64, havePrev bool, cur window) {
	span := map[string]string{"day": "day", "week": "week", "month": "month"}[bucket]
	if m.Agg == "avg" {
		c.Stats = append(c.Stats, model.Stat{Label: "Average", Value: fmtNum(allTotal, m.Unit) + " " + m.Unit, Tone: "neutral"})
	} else {
		c.Stats = append(c.Stats, model.Stat{Label: "Total", Value: fmtNum(allTotal, m.Unit), Hint: m.Unit, Tone: "neutral"})
		c.Stats = append(c.Stats, model.Stat{Label: "Average per " + span, Value: fmtNum(mean(total), m.Unit), Tone: "neutral"})
	}
	if havePrev || prevTotal > 0 {
		if ch, ok := pctChange(allTotal, prevTotal); ok {
			word := "up"
			if ch < 0 {
				word = "down"
			}
			hint := fmt.Sprintf("%s %.0f%% on %s", word, absf(ch), "the period before")
			c.Stats = append(c.Stats, model.Stat{Label: "Change", Value: fmt.Sprintf("%+.0f%%", ch), Hint: hint, Tone: tone(m.Polarity, ch)})
			if absf(ch) >= 10 {
				c.Insights = append(c.Insights, fmt.Sprintf("%s is %s %.0f%% compared with the period before (%s now against %s).", m.Title, word, absf(ch), fmtNum(allTotal, m.Unit), fmtNum(prevTotal, m.Unit)))
			} else {
				c.Insights = append(c.Insights, fmt.Sprintf("%s is steady: within 10%% of the period before.", m.Title))
			}
		}
	} else if allTotal > 0 {
		c.Insights = append(c.Insights, "There is nothing from the period before to compare with.")
	}
	if len(total) > 0 {
		pi := 0
		for i, v := range total {
			if v > total[pi] {
				pi = i
			}
		}
		if total[pi] > 0 {
			c.Insights = append(c.Insights, fmt.Sprintf("The peak was %s %s on %s.", fmtNum(total[pi], m.Unit), strings.TrimSpace(unitWord(m.Unit, total[pi])), labels[pi]))
		}
	}
	if len(total) >= 8 {
		_, b, r2 := fit(total)
		mn := mean(total)
		if mn > 0 && r2 >= 0.2 {
			end := b * float64(len(total)-1)
			dir := "upward"
			if b < 0 {
				dir = "downward"
			}
			if absf(end)/mn >= 0.15 {
				c.Insights = append(c.Insights, fmt.Sprintf("The trend is %s over this period (about %.0f%% across it).", dir, absf(end)/mn*100))
			} else {
				c.Insights = append(c.Insights, "The trend is flat.")
			}
		} else if mn > 0 {
			c.Insights = append(c.Insights, "There is no clear trend: the numbers move up and down without a steady direction.")
		}
		c.Anomalies = anomalies(labels, total, m.Unit)
		for _, a := range c.Anomalies {
			c.Insights = append(c.Insights, fmt.Sprintf("%s stands out: %s %s, %s.", a.Label, fmtNum(a.Value, m.Unit), m.Unit, a.Reason))
		}
	} else if allTotal > 0 {
		c.Insights = append(c.Insights, fmt.Sprintf("Only %d %ss of data: too little for a trend or forecast.", len(total), span))
	}
	if allTotal == 0 {
		c.Insights = append(c.Insights, "There is no data for this in "+cur.Label+".")
	}
}

func absf(v float64) float64 {
	if v < 0 {
		return -v
	}
	return v
}

func buildBreakdown(db *gorm.DB, m *metricDef, q model.Query, t string, cur window) model.Chart {
	group := q.GroupBy
	if group == "" {
		group = m.DefaultGroup
	}
	if group == "" {
		group = "all"
	}
	recs := m.Load(db, q.OperationID, group, cur.From, cur.To)
	sums := map[string]float64{}
	counts := map[string]int{}
	for _, r := range recs {
		k := r.K
		if group == "all" {
			k = m.Title
		}
		v := r.V
		if m.Agg == "count" {
			v = 1
		}
		sums[k] += v
		counts[k]++
	}
	type kv struct {
		k string
		v float64
	}
	var list []kv
	for k, v := range sums {
		if m.Agg == "avg" {
			v = v / float64(counts[k])
		}
		list = append(list, kv{k, v})
	}
	sort.Slice(list, func(i, j int) bool { return list[i].v > list[j].v })
	top := q.TopN
	if top <= 0 || top > 20 {
		top = 8
	}
	if len(list) > top {
		rest := 0.0
		for _, x := range list[top:] {
			rest += x.v
		}
		list = append(list[:top], kv{"Other", rest})
	}
	c := model.Chart{ID: fmt.Sprintf("%s-%s-%s", m.ID, group, q.Period), Title: title(m, strings.TrimPrefix(group, "all")), Subtitle: cur.Label + " (Nigerian time)", Type: t, Unit: m.Unit, Insights: []string{}}
	s := model.Series{Name: m.Title}
	total := 0.0
	for _, x := range list {
		total += x.v
	}
	for _, x := range list {
		s.Points = append(s.Points, model.Point{Label: prettyKey(x.k), Value: round(x.v, 1)})
	}
	c.Series = []model.Series{s}
	if t == model.TypeTable {
		c.Columns = []string{prettyKey(group), m.Unit, "Share"}
		for _, x := range list {
			share := 0.0
			if total > 0 {
				share = x.v / total * 100
			}
			c.Rows = append(c.Rows, []string{prettyKey(x.k), fmtNum(x.v, m.Unit), fmt.Sprintf("%.0f%%", share)})
		}
	}
	if len(list) == 0 || total == 0 {
		c.Insights = append(c.Insights, "There is no data for this in "+cur.Label+".")
		return c
	}
	c.Stats = append(c.Stats, model.Stat{Label: "Total", Value: fmtNum(total, m.Unit), Hint: m.Unit, Tone: "neutral"})
	c.Insights = append(c.Insights, fmt.Sprintf("%s has the largest share: %s (%.0f%% of the %s).", prettyKey(list[0].k), fmtNum(list[0].v, m.Unit), list[0].v/total*100, strings.ToLower(m.Title)))
	if len(list) >= 3 {
		top3 := list[0].v + list[1].v + list[2].v
		if top3/total >= 0.75 && len(list) > 3 {
			c.Insights = append(c.Insights, fmt.Sprintf("The top three account for %.0f%% of the total: it is concentrated.", top3/total*100))
		}
	}
	return c
}

func buildCompare(db *gorm.DB, m *metricDef, q model.Query, t string, cur, prev window) model.Chart {
	if t != model.TypeLine && t != model.TypeBar && t != model.TypeArea {
		t = model.TypeBar
	}
	bucket := pickBucket(q, cur.Days)
	labels := allLabels(cur, bucket)
	prevLabels := allLabels(prev, bucket)
	cr := m.Load(db, q.OperationID, "", cur.From, cur.To)
	pr := m.Load(db, q.OperationID, "", prev.From, prev.To)
	cv, _ := bucketTotals(m, cr, labels, bucket, false)
	pv, _ := bucketTotals(m, pr, prevLabels, bucket, false)
	c := model.Chart{ID: fmt.Sprintf("%s-compare-%s", m.ID, q.Period), Title: m.Title + ": this period against the one before", Subtitle: cur.Label + " (Nigerian time)", Type: t, Unit: m.Unit, Insights: []string{}}
	a, b := model.Series{Name: "This period"}, model.Series{Name: "Previous period"}
	for i, l := range labels {
		a.Points = append(a.Points, model.Point{Label: l, Value: round(cv["all"][l], 1)})
		pvv := 0.0
		if i < len(prevLabels) {
			pvv = pv["all"][prevLabels[i]]
		}
		b.Points = append(b.Points, model.Point{Label: l, Value: round(pvv, 1), Note: "previous: " + func() string {
			if i < len(prevLabels) {
				return prevLabels[i]
			}
			return ""
		}()})
	}
	c.Series = []model.Series{a, b}
	ct, pt := totalOver(m, cr), totalOver(m, pr)
	c.Stats = append(c.Stats, model.Stat{Label: "This period", Value: fmtNum(ct, m.Unit), Tone: "neutral"}, model.Stat{Label: "Previous period", Value: fmtNum(pt, m.Unit), Tone: "neutral"})
	if ch, ok := pctChange(ct, pt); ok {
		c.Stats = append(c.Stats, model.Stat{Label: "Change", Value: fmt.Sprintf("%+.0f%%", ch), Tone: tone(m.Polarity, ch)})
		word := "up"
		if ch < 0 {
			word = "down"
		}
		c.Insights = append(c.Insights, fmt.Sprintf("%s is %s %.0f%%: %s now against %s before.", m.Title, word, absf(ch), fmtNum(ct, m.Unit), fmtNum(pt, m.Unit)))
	} else if ct > 0 {
		c.Insights = append(c.Insights, "There is nothing from the previous period to compare with.")
	} else {
		c.Insights = append(c.Insights, "There is no data in either period.")
	}
	return c
}

// ---------------------------------------------------------------- the two special metrics

func buildAttendanceRate(db *gorm.DB, m *metricDef, q model.Query, cur window) model.Chart {
	c := model.Chart{ID: "attendance-rate", Title: m.Title, Subtitle: "Operations in " + cur.Label, Type: model.TypeHBar, Unit: "%", Insights: []string{}}
	if q.Type == model.TypeTable || q.Type == model.TypeBar {
		c.Type = q.Type
	}
	if !has(db, "operations") {
		return c
	}
	var ops []struct {
		ID       uint
		Name     string
		GideonID uint
	}
	db.Raw(`SELECT id, name, gideon_id FROM operations WHERE status <> 'archived' AND status <> 'cancelled' AND created_at < ? AND
		(status IN ('active','scheduled') OR event_date >= ?) ORDER BY id DESC LIMIT 60`, cur.To, cur.From.Format("2006-01-02")).Scan(&ops)
	type rate struct {
		name         string
		roster, came int
		pct          float64
	}
	var rs []rate
	for _, o := range ops {
		var roster int64
		if has(db, "special_role_assignments") {
			db.Table("special_role_assignments").Where("operation_id = ?", o.ID).Distinct("user_id").Count(&roster)
		}
		if o.GideonID != 0 {
			roster++
		}
		if roster == 0 {
			continue
		}
		var came int64
		if has(db, "attendances") {
			db.Table("attendances").Where("operation_id = ?", o.ID).Distinct("user_id").Count(&came)
		}
		if came > roster {
			came = roster
		}
		rs = append(rs, rate{o.Name, int(roster), int(came), float64(came) / float64(roster) * 100})
	}
	sort.Slice(rs, func(i, j int) bool { return rs[i].pct > rs[j].pct })
	s := model.Series{Name: "Attendance rate"}
	tr, tc := 0, 0
	for _, r := range rs {
		s.Points = append(s.Points, model.Point{Label: r.name, Value: round(r.pct, 0), Note: fmt.Sprintf("%d of %d checked in", r.came, r.roster)})
		tr += r.roster
		tc += r.came
	}
	c.Series = []model.Series{s}
	if c.Type == model.TypeTable {
		c.Columns = []string{"Operation", "On the roster", "Checked in", "Rate"}
		for _, r := range rs {
			c.Rows = append(c.Rows, []string{r.name, fmt.Sprint(r.roster), fmt.Sprint(r.came), fmt.Sprintf("%.0f%%", r.pct)})
		}
	}
	if len(rs) == 0 {
		c.Insights = append(c.Insights, "No operation with a roster in "+cur.Label+".")
		return c
	}
	overall := float64(tc) / float64(tr) * 100
	c.Stats = append(c.Stats, model.Stat{Label: "Overall rate", Value: fmt.Sprintf("%.0f%%", overall), Hint: fmt.Sprintf("%d of %d checked in", tc, tr), Tone: "neutral"})
	c.Insights = append(c.Insights, fmt.Sprintf("Overall %.0f%% of people on rosters have checked in (%d of %d).", overall, tc, tr))
	low := rs[len(rs)-1]
	if low.pct < 70 {
		c.Insights = append(c.Insights, fmt.Sprintf("%s has the lowest turnout: %.0f%% (%d of %d).", low.name, low.pct, low.came, low.roster))
	}
	return c
}

func buildOverdue(db *gorm.DB, m *metricDef, q model.Query) model.Chart {
	c := model.Chart{ID: "overdue-actions", Title: m.Title, Subtitle: "Open actions past their date, as of today", Type: model.TypeHBar, Unit: "actions", Insights: []string{}}
	if q.Type == model.TypeTable || q.Type == model.TypeBar || q.Type == model.TypePie || q.Type == model.TypeDonut {
		c.Type = q.Type
	}
	if !has(db, "sec_actions") {
		return c
	}
	var rows []struct {
		Owner string
		N     int
		Worst int
	}
	today := dayStart(time.Now()).Format("2006-01-02")
	var acts []struct {
		OwnerID   uint
		OwnerText string
		DueDate   string
	}
	db.Raw(`SELECT owner_id, owner_text, due_date FROM sec_actions WHERE status = 'open' AND due_date <> '' AND due_date < ?`, today).Scan(&acts)
	by := map[string]*struct{ n, worst int }{}
	for _, a := range acts {
		name := strings.TrimSpace(a.OwnerText)
		if a.OwnerID != 0 {
			var u struct{ Firstname, Lastname string }
			db.Raw(`SELECT firstname, lastname FROM users WHERE id = ?`, a.OwnerID).Scan(&u)
			name = strings.TrimSpace(u.Firstname + " " + u.Lastname)
		}
		if name == "" {
			name = "Nobody yet"
		}
		d1, _ := time.Parse("2006-01-02", a.DueDate)
		d2, _ := time.Parse("2006-01-02", today)
		late := int(d2.Sub(d1).Hours() / 24)
		if by[name] == nil {
			by[name] = &struct{ n, worst int }{}
		}
		by[name].n++
		if late > by[name].worst {
			by[name].worst = late
		}
	}
	_ = rows
	type kv struct {
		k     string
		n     int
		worst int
	}
	var list []kv
	for k, v := range by {
		list = append(list, kv{k, v.n, v.worst})
	}
	sort.Slice(list, func(i, j int) bool {
		if list[i].n != list[j].n {
			return list[i].n > list[j].n
		}
		return list[i].worst > list[j].worst
	})
	s := model.Series{Name: "Overdue actions"}
	total := 0
	for _, x := range list {
		s.Points = append(s.Points, model.Point{Label: x.k, Value: float64(x.n), Note: fmt.Sprintf("longest %d day(s) late", x.worst)})
		total += x.n
	}
	c.Series = []model.Series{s}
	if c.Type == model.TypeTable {
		c.Columns = []string{"Owner", "Overdue", "Longest late (days)"}
		for _, x := range list {
			c.Rows = append(c.Rows, []string{x.k, fmt.Sprint(x.n), fmt.Sprint(x.worst)})
		}
	}
	if total == 0 {
		c.Insights = append(c.Insights, "No open action is past its date.")
		return c
	}
	c.Stats = append(c.Stats, model.Stat{Label: "Overdue", Value: fmt.Sprint(total), Tone: "bad"})
	c.Insights = append(c.Insights, fmt.Sprintf("%d action(s) are overdue; %s holds the most (%d).", total, list[0].k, list[0].n))
	return c
}

// ---------------------------------------------------------------- why did it change (drivers)

// Drivers shows which groups account for a change against the period before, e.g. which operations explain a rise
// in incidents. Admin only.
func Drivers(actor userModel.Users, q model.Query) (model.Chart, error) {
	if err := requireAdmin(actor); err != nil {
		return model.Chart{}, err
	}
	m := metricByID(q.Metric)
	if m == nil || m.Special != "" || m.Load == nil {
		return model.Chart{}, errors.New("I can explain a change for counted metrics such as incidents or check-ins")
	}
	group := q.GroupBy
	if group == "" {
		group = m.DefaultGroup
	}
	if group == "" || !hasGroup(m, group) {
		return model.Chart{}, fmt.Errorf("%s cannot be broken down, so I cannot say what drove it", m.Title)
	}
	cur, prev, err := resolveWindow(q, time.Now())
	if err != nil {
		return model.Chart{}, err
	}
	db := dbh()
	agg := func(w window) (map[string]float64, float64) {
		out := map[string]float64{}
		tot := 0.0
		for _, r := range m.Load(db, q.OperationID, group, w.From, w.To) {
			v := r.V
			if m.Agg == "count" {
				v = 1
			}
			out[r.K] += v
			tot += v
		}
		return out, tot
	}
	cm, ct := agg(cur)
	pm, pt := agg(prev)
	keys := map[string]bool{}
	for k := range cm {
		keys[k] = true
	}
	for k := range pm {
		keys[k] = true
	}
	type d struct {
		k      string
		change float64
		was    float64
		now    float64
	}
	var ds []d
	for k := range keys {
		ds = append(ds, d{k, cm[k] - pm[k], pm[k], cm[k]})
	}
	sort.Slice(ds, func(i, j int) bool { return absf(ds[i].change) > absf(ds[j].change) })
	if len(ds) > 8 {
		ds = ds[:8]
	}
	c := model.Chart{ID: m.ID + "-drivers", Title: "What changed in " + strings.ToLower(m.Title), Subtitle: "Change by " + strings.ReplaceAll(group, "_", " ") + ", " + cur.Label + " against the period before", Type: model.TypeHBar, Unit: m.Unit, Insights: []string{}, GeneratedAt: time.Now()}
	s := model.Series{Name: "Change"}
	for _, x := range ds {
		s.Points = append(s.Points, model.Point{Label: prettyKey(x.k), Value: round(x.change, 1), Note: fmt.Sprintf("was %s, now %s", fmtNum(x.was, m.Unit), fmtNum(x.now, m.Unit))})
	}
	c.Series = []model.Series{s}
	change := ct - pt
	c.Stats = append(c.Stats, model.Stat{Label: "Now", Value: fmtNum(ct, m.Unit), Tone: "neutral"}, model.Stat{Label: "Before", Value: fmtNum(pt, m.Unit), Tone: "neutral"})
	switch {
	case ct == 0 && pt == 0:
		c.Insights = append(c.Insights, "There is no data in either period.")
	case change == 0:
		c.Insights = append(c.Insights, fmt.Sprintf("%s did not change overall (%s in both periods).", m.Title, fmtNum(ct, m.Unit)))
	default:
		word := "rose"
		if change < 0 {
			word = "fell"
		}
		line := fmt.Sprintf("%s %s by %s (from %s to %s).", m.Title, word, fmtNum(absf(change), m.Unit), fmtNum(pt, m.Unit), fmtNum(ct, m.Unit))
		c.Insights = append(c.Insights, line)
		var parts []string
		for _, x := range ds {
			if len(parts) >= 3 {
				break
			}
			if x.change != 0 && (x.change > 0) == (change > 0) {
				parts = append(parts, fmt.Sprintf("%s %+.0f", prettyKey(x.k), x.change))
			}
		}
		if len(parts) > 0 {
			c.Insights = append(c.Insights, "Biggest contributors: "+strings.Join(parts, ", ")+".")
		}
	}
	noNullLists(&c)
	return c, nil
}

// ---------------------------------------------------------------- the default dashboard

// Overview builds the default set of charts in parallel. Admin only.
func Overview(actor userModel.Users, period string) ([]model.Chart, error) {
	if err := requireAdmin(actor); err != nil {
		return nil, err
	}
	if period == "" {
		period = "30d"
	}
	queries := []model.Query{
		{Metric: "checkins", Period: period, Type: "line", Forecast: true},
		{Metric: "incidents", Period: period, Type: "donut", GroupBy: "severity"},
		{Metric: "attendance_rate", Period: period},
		{Metric: "routine_checks", Period: period, Type: "bar", GroupBy: "status"},
		{Metric: "refused_checkins", Period: period, Type: "pie", GroupBy: "reason"},
		{Metric: "overdue_actions", Period: period},
	}
	out := make([]model.Chart, len(queries))
	errs := make([]error, len(queries))
	var wg sync.WaitGroup
	for i, q := range queries {
		wg.Add(1)
		go func(i int, q model.Query) {
			defer wg.Done()
			defer safego.Recover("insights overview chart")
			out[i], errs[i] = build(q)
		}(i, q)
	}
	wg.Wait()
	var charts []model.Chart
	for i := range out {
		if errs[i] == nil {
			charts = append(charts, out[i])
		}
	}
	return charts, nil
}
