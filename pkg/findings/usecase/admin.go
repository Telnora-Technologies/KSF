package usecase

// What the Admin can do with findings: see them (ranked in a way that explains itself), acknowledge, resolve, run now.
// Every function checks again that the actor is an Admin. Nothing is ever deleted.

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/pkg/findings/model"
	"github.com/ksf-service/pkg/findings/repository"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// Finding is the stored finding (re-exported so callers such as the Assistant need only this package).
type Finding = model.Finding

const (
	defaultListLimit = 50
	maxListLimit     = 200
)

// ---- ranking, in the open

func severityWeight(s string) int {
	switch s {
	case model.SevCritical:
		return 100
	case model.SevWarning:
		return 50
	}
	return 10
}

func openFor(f model.Finding, now time.Time) time.Duration {
	since := f.OpenedAt
	if since.IsZero() {
		since = f.FirstSeen
	}
	if d := now.Sub(since); d > 0 {
		return d
	}
	return 0
}

// Score ranks a live finding: severity (critical 100, warning 50, info 10), plus one point for every hour it has
// been open (at most 24), plus 10 if the Admin has never looked at it.
func Score(f model.Finding, now time.Time) int {
	hours := int(openFor(f, now).Hours())
	if hours > 24 {
		hours = 24
	}
	score := severityWeight(f.Severity) + hours
	if f.Status == model.StatusOpen && f.AcknowledgedAt == nil {
		score += 10
	}
	return score
}

// ScoreReason says in words why a finding ranks where it does, e.g. "critical, open 5 h, not yet seen".
func ScoreReason(f model.Finding, now time.Time) string {
	parts := []string{f.Severity}
	d := openFor(f, now)
	if d >= time.Hour {
		parts = append(parts, fmt.Sprintf("open %d h", int(d.Hours())))
	} else {
		parts = append(parts, "just opened")
	}
	if f.Status == model.StatusOpen && f.AcknowledgedAt == nil {
		parts = append(parts, "not yet seen")
	} else if f.Status == model.StatusAcknowledged {
		parts = append(parts, "acknowledged")
	}
	return strings.Join(parts, ", ")
}

// View is a finding as the screens show it.
type View struct {
	model.Finding
	Score       int    `json:"score"`
	ScoreReason string `json:"score_reason"`
	OpenHours   int    `json:"open_hours"`
}

func rank(list []model.Finding, now time.Time) []View {
	views := make([]View, 0, len(list))
	for _, f := range list {
		views = append(views, View{Finding: f, Score: Score(f, now), ScoreReason: ScoreReason(f, now), OpenHours: int(openFor(f, now).Hours())})
	}
	sort.SliceStable(views, func(i, j int) bool {
		if views[i].Score != views[j].Score {
			return views[i].Score > views[j].Score
		}
		return views[i].ID > views[j].ID
	})
	return views
}

func statusFilter(status string) ([]string, error) {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "":
		return []string{model.StatusOpen, model.StatusAcknowledged}, nil
	case "open":
		return []string{model.StatusOpen}, nil
	case "acknowledged":
		return []string{model.StatusAcknowledged}, nil
	case "resolved":
		return []string{model.StatusResolved}, nil
	case "all":
		return nil, nil
	}
	return nil, errors.New("status must be open, acknowledged, resolved or all")
}

// ListViews returns findings with their score and the reason for it, most important first. status "" means open and
// acknowledged; "all" means every status.
func ListViews(actor userModel.Users, status, kind string, limit int) ([]View, error) {
	if err := requireAdmin(actor); err != nil {
		return nil, err
	}
	statuses, err := statusFilter(status)
	if err != nil {
		return nil, err
	}
	if limit <= 0 {
		limit = defaultListLimit
	}
	if limit > maxListLimit {
		limit = maxListLimit
	}
	list, err := repository.List(dbh(), statuses, strings.TrimSpace(kind), 1000)
	if err != nil {
		return nil, errors.New("could not load the findings")
	}
	views := rank(list, time.Now())
	if len(views) > limit {
		views = views[:limit]
	}
	return views, nil
}

// ListForAdmin is ListViews as plain findings (still most important first).
func ListForAdmin(actor userModel.Users, status string, limit int) ([]Finding, error) {
	views, err := ListViews(actor, status, "", limit)
	if err != nil {
		return nil, err
	}
	out := make([]Finding, 0, len(views))
	for _, v := range views {
		out = append(out, v.Finding)
	}
	return out, nil
}

// Get returns one finding with its score.
func Get(actor userModel.Users, id uint) (View, error) {
	if err := requireAdmin(actor); err != nil {
		return View{}, err
	}
	f, err := repository.FindByID(dbh(), id)
	if err != nil {
		return View{}, errors.New("that finding was not found")
	}
	return rank([]model.Finding{*f}, time.Now())[0], nil
}

// Acknowledge says "I have seen this". It stays acknowledged (and quiet) while the cause lasts and resolves by
// itself when the cause goes away.
func Acknowledge(actor userModel.Users, id uint, note string) (View, error) {
	if err := requireAdmin(actor); err != nil {
		return View{}, err
	}
	db := dbh()
	f, err := repository.FindByID(db, id)
	if err != nil {
		return View{}, errors.New("that finding was not found")
	}
	note = trim(note, 500)
	switch f.Status {
	case model.StatusResolved:
		return View{}, errors.New("that finding is already resolved")
	case model.StatusAcknowledged:
		return rank([]model.Finding{*f}, time.Now())[0], nil // nothing to do, nothing to audit
	}
	if _, err := repository.Acknowledge(db, id, actor.ID, time.Now(), note); err != nil {
		return View{}, errors.New("could not acknowledge that finding")
	}
	audit(actor, fmt.Sprintf("Acknowledged finding #%d (%s: %s)", f.ID, f.Kind, f.SubjectLabel))
	return Get(actor, id)
}

// Resolve closes a finding by hand. If the cause is still there the next round may open it again.
func Resolve(actor userModel.Users, id uint, note string) (View, error) {
	if err := requireAdmin(actor); err != nil {
		return View{}, err
	}
	db := dbh()
	f, err := repository.FindByID(db, id)
	if err != nil {
		return View{}, errors.New("that finding was not found")
	}
	if f.Status == model.StatusResolved {
		return View{}, errors.New("that finding is already resolved")
	}
	extra := map[string]interface{}{"note": trim(note, 500)}
	if f.AcknowledgedAt == nil {
		extra["acknowledged_by_id"] = actor.ID
		extra["acknowledged_at"] = time.Now()
	}
	if _, err := repository.Close(db, id, time.Now(), extra); err != nil {
		return View{}, errors.New("could not resolve that finding")
	}
	audit(actor, fmt.Sprintf("Resolved finding #%d by hand (%s: %s)", f.ID, f.Kind, f.SubjectLabel))
	return Get(actor, id)
}

// SummaryOut is the numbers for a badge or a dashboard card, and the health of the background jobs.
type SummaryOut struct {
	Open         int         `json:"open"`
	Acknowledged int         `json:"acknowledged"`
	Resolved     int         `json:"resolved"`
	Critical     int         `json:"critical"`
	Warning      int         `json:"warning"`
	Info         int         `json:"info"`
	Jobs         []JobHealth `json:"jobs"`
	// JobsOK is false when any job is stale or failing.
	JobsOK bool `json:"jobs_ok"`
}

// Summary counts findings (open and acknowledged ones by severity) and lists the job heartbeats.
func Summary(actor userModel.Users) (SummaryOut, error) {
	if err := requireAdmin(actor); err != nil {
		return SummaryOut{}, err
	}
	db := dbh()
	return summaryAt(db, time.Now(), LoadSettings(db))
}

func summaryAt(db *gorm.DB, now time.Time, cfg Settings) (SummaryOut, error) {
	out := SummaryOut{Jobs: []JobHealth{}, JobsOK: true}
	counts, err := repository.Counts(db)
	if err != nil {
		return out, errors.New("could not count the findings")
	}
	for _, c := range counts {
		switch c.Status {
		case model.StatusOpen:
			out.Open += c.N
		case model.StatusAcknowledged:
			out.Acknowledged += c.N
		case model.StatusResolved:
			out.Resolved += c.N
			continue
		}
		switch c.Severity {
		case model.SevCritical:
			out.Critical += c.N
		case model.SevWarning:
			out.Warning += c.N
		default:
			out.Info += c.N
		}
	}
	jobs, err := repository.Jobs(db)
	if err != nil {
		return out, errors.New("could not load the job heartbeats")
	}
	for _, j := range jobs {
		h := healthOf(j, now, cfg.Num(KindJobStale, "multiplier"))
		if h.Status == "stale" || h.Status == "failing" {
			out.JobsOK = false
		}
		out.Jobs = append(out.Jobs, h)
	}
	return out, nil
}

// RunNow runs every detector right away and says what changed.
func RunNow(actor userModel.Users) (RunSummary, error) {
	if err := requireAdmin(actor); err != nil {
		return RunSummary{}, err
	}
	s := RunAll()
	audit(actor, fmt.Sprintf("Ran the findings check now: %d opened, %d reopened, %d resolved", s.Opened, s.Reopened, s.Resolved))
	return s, nil
}
