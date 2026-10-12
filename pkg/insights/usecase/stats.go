package usecase

// Plain statistics: least-squares trend, weekday pattern, a forecast with a range, and simple anomaly detection.
// Everything is computed from the numbers given; every forecast is labelled an estimate.

import (
	"fmt"
	"math"
	"time"

	"github.com/ksf-service/pkg/insights/model"
)

func sum(v []float64) float64 {
	s := 0.0
	for _, x := range v {
		s += x
	}
	return s
}

func mean(v []float64) float64 {
	if len(v) == 0 {
		return 0
	}
	return sum(v) / float64(len(v))
}

func stddev(v []float64) float64 {
	if len(v) < 2 {
		return 0
	}
	m := mean(v)
	s := 0.0
	for _, x := range v {
		s += (x - m) * (x - m)
	}
	return math.Sqrt(s / float64(len(v)-1))
}

// fit returns the least-squares line y = a + b*i and how well it fits (R squared).
func fit(y []float64) (a, b, r2 float64) {
	n := float64(len(y))
	if n < 2 {
		return mean(y), 0, 0
	}
	var sx, sy, sxx, sxy float64
	for i, v := range y {
		x := float64(i)
		sx, sy, sxx, sxy = sx+x, sy+v, sxx+x*x, sxy+x*v
	}
	den := n*sxx - sx*sx
	if den == 0 {
		return mean(y), 0, 0
	}
	b = (n*sxy - sx*sy) / den
	a = (sy - b*sx) / n
	my := sy / n
	var ssTot, ssRes float64
	for i, v := range y {
		f := a + b*float64(i)
		ssTot += (v - my) * (v - my)
		ssRes += (v - f) * (v - f)
	}
	if ssTot == 0 {
		return a, b, 0
	}
	r2 = 1 - ssRes/ssTot
	if r2 < 0 {
		r2 = 0
	}
	return a, b, r2
}

func round(v float64, places int) float64 {
	p := math.Pow(10, float64(places))
	return math.Round(v*p) / p
}

// pctChange is the change from prev to cur in percent; ok=false when there is nothing to compare with.
func pctChange(cur, prev float64) (float64, bool) {
	if prev == 0 {
		return 0, false
	}
	return (cur - prev) / prev * 100, true
}

// weekdayFactors measures how much each weekday differs from the average (daily series only, 4+ weeks).
func weekdayFactors(labels []string, y []float64) map[time.Weekday]float64 {
	if len(y) < 28 {
		return nil
	}
	m := mean(y)
	if m <= 0 {
		return nil
	}
	sums := map[time.Weekday]float64{}
	cnt := map[time.Weekday]int{}
	for i, l := range labels {
		t, err := time.Parse("2006-01-02", l)
		if err != nil {
			return nil
		}
		sums[t.Weekday()] += y[i]
		cnt[t.Weekday()]++
	}
	out := map[time.Weekday]float64{}
	spread := 0.0
	for wd, s := range sums {
		f := (s / float64(cnt[wd])) / m
		if f < 0.5 {
			f = 0.5
		}
		if f > 1.5 {
			f = 1.5
		}
		out[wd] = f
		spread += math.Abs(f - 1)
	}
	if spread < 0.2 { // no real weekday pattern: do not pretend there is one
		return nil
	}
	return out
}

// forecastSeries projects the next `horizon` buckets from a straight-line trend (and a weekday pattern for daily
// numbers) and gives a range from how far the past numbers strayed from that line.
func forecastSeries(labels []string, y []float64, bucket string, horizon int, unitCounts bool) *model.Forecast {
	n := len(y)
	if n < 8 || horizon <= 0 {
		return nil
	}
	factors := map[time.Weekday]float64(nil)
	if bucket == "day" {
		factors = weekdayFactors(labels, y)
	}
	// remove the weekday pattern before fitting the trend, put it back after
	adj := make([]float64, n)
	for i, v := range y {
		adj[i] = v
		if factors != nil {
			if t, err := time.Parse("2006-01-02", labels[i]); err == nil && factors[t.Weekday()] > 0 {
				adj[i] = v / factors[t.Weekday()]
			}
		}
	}
	a, b, r2 := fit(adj)
	// residual spread on the original scale
	res := make([]float64, n)
	for i := range y {
		f := a + b*float64(i)
		if factors != nil {
			if t, err := time.Parse("2006-01-02", labels[i]); err == nil {
				f *= factors[t.Weekday()]
			}
		}
		res[i] = y[i] - f
	}
	sd := stddev(res)
	conf := "low"
	switch {
	case n >= 28 && r2 >= 0.5:
		conf = "high"
	case n >= 14 && r2 >= 0.25:
		conf = "medium"
	}
	last, err := time.Parse("2006-01-02", labels[n-1])
	if len(labels[n-1]) == 7 {
		last, err = time.Parse("2006-01", labels[n-1])
	}
	if err != nil {
		return nil
	}
	fc := &model.Forecast{Horizon: horizon, Confidence: conf}
	method := "a straight-line trend"
	if factors != nil {
		method += " with the usual weekday pattern"
	}
	fc.Method = method
	for h := 1; h <= horizon; h++ {
		var t time.Time
		var label string
		switch bucket {
		case "week":
			t = last.AddDate(0, 0, 7*h)
			label = t.Format("2006-01-02")
		case "month":
			t = last.AddDate(0, h, 0)
			label = t.Format("2006-01")
		default:
			t = last.AddDate(0, 0, h)
			label = t.Format("2006-01-02")
		}
		v := a + b*float64(n-1+h)
		if factors != nil {
			v *= factors[t.Weekday()]
		}
		if v < 0 {
			v = 0
		}
		lo, hi := v-1.96*sd, v+1.96*sd
		if lo < 0 {
			lo = 0
		}
		places := 1
		if unitCounts {
			places = 0
		}
		fc.Points = append(fc.Points, model.ForecastPoint{Label: label, Value: round(v, places), Low: round(lo, places), High: round(hi, places)})
	}
	fc.Note = fmt.Sprintf("An estimate from the last %d %ss using %s. It is not a promise: new operations, holidays or changes in how people report can make real numbers differ.", n, bucket, method)
	return fc
}

// anomalies flags buckets far outside the usual (more than 2.2 standard deviations), when there is enough history.
func anomalies(labels []string, y []float64, unit string) []model.Anomaly {
	if len(y) < 14 {
		return nil
	}
	m, sd := mean(y), stddev(y)
	if sd == 0 || m < 1 {
		return nil
	}
	var out []model.Anomaly
	for i, v := range y {
		z := (v - m) / sd
		switch {
		case z > 2.2:
			out = append(out, model.Anomaly{Label: labels[i], Value: v, Reason: fmt.Sprintf("much higher than usual (about %.1f times the average)", v/m)})
		case z < -2.2 && m > 3:
			out = append(out, model.Anomaly{Label: labels[i], Value: v, Reason: "much lower than usual"})
		}
	}
	if len(out) > 5 {
		out = out[:5]
	}
	return out
}
