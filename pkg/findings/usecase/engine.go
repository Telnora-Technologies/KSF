package usecase

// The findings engine. Each detector is a read-only function that says what is wrong right now; the engine turns
// that into findings that are told to the Admin ONCE:
//
//	new condition            -> a finding opens, every active Admin is notified
//	same condition, again    -> the finding is refreshed (last seen, numbers), nobody is notified
//	acknowledged             -> stays acknowledged while the condition lasts
//	condition gone           -> the finding resolves by itself
//	condition returns        -> the same finding reopens and the Admins are notified again
//
// A critical finding nobody has looked at after 24 hours gets ONE escalation notification. Nothing is ever deleted.

import (
	"fmt"
	"log"
	"sort"
	"sync"
	"time"

	"github.com/ksf-service/pkg/findings/model"
	"github.com/ksf-service/pkg/findings/repository"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	"gorm.io/gorm"
)

// NotifFinding is the notification type used for findings (tapping it opens the finding).
const NotifFinding notificationsModel.NotificationType = "finding"

const (
	// FindingsEverySeconds is how often the findings job is expected to run.
	FindingsEverySeconds = 300
	// EscalateAfter is how long a critical finding may stay unseen before the one escalation.
	EscalateAfter = 24 * time.Hour
	findingsJob   = "findings"
)

// Detected is one condition a detector sees right now.
type Detected struct {
	SubjectType  string
	SubjectID    uint
	SubjectLabel string
	Severity     string
	Title        string
	Why          string
	Suggestion   string
	OperationID  uint // 0 = none
}

// Detector is a read-only check. Detect must only read; it is given the moment to judge by.
type Detector struct {
	Kind   string
	Detect func(db *gorm.DB, now time.Time, cfg Settings) ([]Detected, error)
}

// Result counts what one detector's round did.
type Result struct {
	Kind     string `json:"kind"`
	Seen     int    `json:"seen"`
	Opened   int    `json:"opened"`
	Reopened int    `json:"reopened"`
	Updated  int    `json:"updated"`
	Resolved int    `json:"resolved"`
	Notified int    `json:"notified"`
	Error    string `json:"error,omitempty"`
}

// RunSummary is what one full round did.
type RunSummary struct {
	StartedAt time.Time `json:"started_at"`
	Detectors int       `json:"detectors"`
	Seen      int       `json:"seen"`
	Opened    int       `json:"opened"`
	Reopened  int       `json:"reopened"`
	Updated   int       `json:"updated"`
	Resolved  int       `json:"resolved"`
	Notified  int       `json:"notified"`
	Escalated int       `json:"escalated"`
	Failed    []string  `json:"failed_detectors"`
	Results   []Result  `json:"results"`
}

func dedupeKey(kind, subjectType string, subjectID uint) string {
	return fmt.Sprintf("%s:%s:%d", kind, subjectType, subjectID)
}

func validSeverity(s string) string {
	switch s {
	case model.SevCritical, model.SevWarning, model.SevInfo:
		return s
	}
	return model.SevWarning
}

// Upsert applies one detector's list of conditions (see the file comment). Conditions of this kind that are not in
// the list any more are resolved. Safe to run repeatedly and from two places at once.
func Upsert(kind string, detected []Detected) (Result, error) {
	return upsertAt(dbh(), kind, detected, time.Now())
}

// checkOffNote is written on findings closed because the Admin turned their check off.
const checkOffNote = "this check was turned off"

func upsertAt(db *gorm.DB, kind string, detected []Detected, now time.Time) (Result, error) {
	return upsertNote(db, kind, detected, now, "")
}

// upsertNote is upsertAt; closeNote (if any) is written on the findings it resolves.
func upsertNote(db *gorm.DB, kind string, detected []Detected, now time.Time, closeNote string) (Result, error) {
	res := Result{Kind: kind}
	seen := map[string]bool{}
	var fresh []*model.Finding // opened or reopened in this round; the Admins are told after the loop
	for _, d := range detected {
		key := dedupeKey(kind, d.SubjectType, d.SubjectID)
		if seen[key] {
			continue // one detector listing the same thing twice is one finding
		}
		seen[key] = true
		res.Seen++
		d.Severity = validSeverity(d.Severity)

		existing, err := repository.FindByKey(db, key)
		if err != nil {
			return res, err
		}
		if existing == nil {
			f := model.Finding{
				DedupeKey: key, Kind: kind, SubjectType: d.SubjectType, SubjectID: d.SubjectID, SubjectLabel: trim(d.SubjectLabel, 200),
				Severity: d.Severity, Title: trim(d.Title, 200), Why: d.Why, Suggestion: d.Suggestion, Status: model.StatusOpen,
				FirstSeen: now, LastSeen: now, OpenedAt: now, Occurrences: 1, OperationID: uptr(d.OperationID),
			}
			created, err := repository.CreateIfAbsent(db, &f)
			if err != nil {
				return res, err
			}
			if created {
				res.Opened++
				fresh = append(fresh, &f)
				continue
			}
			// somebody else created it a moment ago: treat it as already there
			if existing, err = repository.FindByKey(db, key); err != nil || existing == nil {
				return res, fmt.Errorf("could not read back finding %s: %v", key, err)
			}
		}
		vals := map[string]interface{}{
			"last_seen": now, "why": d.Why, "suggestion": d.Suggestion, "severity": d.Severity, "title": trim(d.Title, 200),
			"subject_label": trim(d.SubjectLabel, 200),
		}
		if existing.Status == model.StatusResolved {
			vals["status"] = model.StatusOpen
			vals["resolved_at"] = nil
			vals["opened_at"] = now
			vals["occurrences"] = gorm.Expr("occurrences + 1")
			vals["acknowledged_by_id"] = nil
			vals["acknowledged_at"] = nil
			vals["note"] = "" // a new episode starts without the old closing note
			vals["escalated_at"] = nil
			vals["notified_at"] = nil
			// only the run that really reopens it tells the Admins
			won, err := repository.Reopen(db, existing.ID, vals)
			if err != nil {
				return res, err
			}
			if won {
				res.Reopened++
				if re, err := repository.FindByID(db, existing.ID); err == nil {
					fresh = append(fresh, re)
				}
			}
			continue
		}
		if err := repository.Refresh(db, existing.ID, vals); err != nil {
			return res, err
		}
		res.Updated++
	}

	res.Notified += tellAdmins(db, fresh, now)

	live, err := repository.Live(db, kind)
	if err != nil {
		return res, err
	}
	for _, f := range live {
		if seen[f.DedupeKey] {
			continue
		}
		var extra map[string]interface{}
		if closeNote != "" {
			extra = map[string]interface{}{"note": closeNote}
		}
		if won, err := repository.Close(db, f.ID, now, extra); err != nil {
			return res, err
		} else if won {
			res.Resolved++
		}
	}
	return res, nil
}

// maxSeparateAlerts is how many new problems one round may tell the Admins about one by one. More than that (the first
// round on a system with a long history, or a check that has just been added) is ONE summary alert instead, so a deploy
// never floods every phone with old problems.
const maxSeparateAlerts = 5

// tellAdmins tells the Admins about the problems a round opened: each on its own when there are a few, otherwise one
// summary. It returns how many problems the Admins were told about.
func tellAdmins(db *gorm.DB, fresh []*model.Finding, now time.Time) int {
	if len(fresh) == 0 {
		return 0
	}
	if len(fresh) <= maxSeparateAlerts {
		n := 0
		for _, f := range fresh {
			if notifyOpened(db, f, false, now) {
				n++
			}
		}
		return n
	}
	ids := adminIDs(db)
	if len(ids) == 0 {
		return 0
	}
	crit := 0
	for _, f := range fresh {
		if f.Severity == model.SevCritical {
			crit++
		}
	}
	title := fmt.Sprintf("%d problems found", len(fresh))
	if crit > 0 {
		title = fmt.Sprintf("%d problems found (%d critical)", len(fresh), crit)
	}
	body := "Several problems were found in one check, so they are not sent one by one. Open Problems to see and clear them."
	told := false
	for _, id := range ids {
		if _, err := notificationsUsecase.CreateNotification(id, NotifFinding, trim(title, 200), body, "finding", nil); err != nil {
			log.Println("findings: could not notify admin", id, err)
			continue
		}
		told = true
	}
	if !told {
		return 0
	}
	for _, f := range fresh {
		_ = repository.MarkNotified(db, f.ID, now)
	}
	return len(fresh)
}

// notifyOpened tells every active Admin once about a finding that has just opened (or reopened, or escalated).
// It returns true if at least one Admin was told.
func notifyOpened(db *gorm.DB, f *model.Finding, escalation bool, now time.Time) bool {
	ids := adminIDs(db)
	if len(ids) == 0 {
		return false
	}
	title := severityWord(f.Severity) + ": " + f.Title
	body := f.Why
	if f.Suggestion != "" {
		body += " What to do: " + f.Suggestion
	}
	if escalation {
		title = "Still not looked at after 24 hours - " + title
	}
	told := false
	fid := f.ID
	for _, id := range ids {
		if _, err := notificationsUsecase.CreateNotification(id, NotifFinding, trim(title, 200), body, "finding", &fid); err != nil {
			log.Println("findings: could not notify admin", id, err)
			continue
		}
		told = true
	}
	if told && !escalation {
		_ = repository.MarkNotified(db, f.ID, now)
	}
	return told
}

func severityWord(s string) string {
	switch s {
	case model.SevCritical:
		return "Critical"
	case model.SevInfo:
		return "FYI"
	}
	return "Warning"
}

// escalate sends the one escalation for every critical finding still open (never acknowledged) after 24 hours.
func escalate(db *gorm.DB, now time.Time) int {
	due, err := repository.DueForEscalation(db, now.Add(-EscalateAfter))
	if err != nil {
		log.Println("findings: could not look for escalations:", err)
		return 0
	}
	n := 0
	for i := range due {
		won, err := repository.MarkEscalated(db, due[i].ID, now)
		if err != nil || !won {
			continue
		}
		notifyOpened(db, &due[i], true, now)
		n++
	}
	return n
}

var runMu sync.Mutex

// safeDetect runs one detector so that neither an error nor a panic can stop the others.
func safeDetect(db *gorm.DB, d Detector, now time.Time, cfg Settings) (out []Detected, err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("detector crashed: %v", r)
		}
	}()
	return d.Detect(db, now, cfg)
}

// RunAll runs every detector once, then the 24-hour escalation, and records heartbeats. One detector failing does
// not stop the others (its error is kept in job_runs as "detector:<kind>").
func RunAll() RunSummary { return runAllAt(dbh(), Detectors(), time.Now()) }

func runAllAt(db *gorm.DB, detectors []Detector, now time.Time) RunSummary {
	runMu.Lock()
	defer runMu.Unlock()
	sum := RunSummary{StartedAt: now, Detectors: len(detectors), Failed: []string{}, Results: []Result{}}
	_ = repository.StartJob(db, findingsJob, FindingsEverySeconds, now)
	retireRemovedChecks(db)
	cfg := LoadSettings(db) // read once for the whole run
	for _, d := range detectors {
		job := "detector:" + d.Kind
		_ = repository.StartJob(db, job, FindingsEverySeconds, now)
		var r Result
		var err error
		if !cfg.Enabled(d.Kind) {
			// A check the Admin turned off is not run: it sees nothing, so what it had open closes by itself
			// and it never opens anything new.
			r, err = upsertNote(db, d.Kind, nil, now, checkOffNote)
		} else {
			var found []Detected
			found, err = safeDetect(db, d, now, cfg)
			if err == nil {
				r, err = upsertAt(db, d.Kind, found, now)
			}
		}
		r.Kind = d.Kind
		if err != nil {
			r.Error = err.Error()
			sum.Failed = append(sum.Failed, d.Kind)
			log.Printf("findings: detector %s failed: %v", d.Kind, err)
		}
		_ = repository.FinishJob(db, job, FindingsEverySeconds, now, r.Error)
		sum.Results = append(sum.Results, r)
		sum.Seen += r.Seen
		sum.Opened += r.Opened
		sum.Reopened += r.Reopened
		sum.Updated += r.Updated
		sum.Resolved += r.Resolved
		sum.Notified += r.Notified
	}
	sum.Escalated = escalate(db, now)
	errText := ""
	if len(sum.Failed) > 0 {
		sort.Strings(sum.Failed)
		errText = fmt.Sprintf("%d detector(s) failed", len(sum.Failed))
	}
	_ = repository.FinishJob(db, findingsJob, FindingsEverySeconds, now, errText)
	return sum
}

// retiredKinds are checks that no longer exist. The Admin only receives from the Secretariat, so the two checks
// that looked into its letters and actions were removed (2026-10-15).
var retiredKinds = []string{"letters_no_owner", "actions_no_owner"}

// retireRemovedChecks clears what the removed checks left behind, so the Admin never sees it again: their findings
// (open or old) and their heartbeat rows (otherwise the "background job stopped" check would raise them as stale).
// Stored limits for them (check.<kind>.*) are simply never read. Safe to run every time; a failure is only logged.
func retireRemovedChecks(db *gorm.DB) {
	for _, k := range retiredKinds {
		if err := db.Where("kind = ?", k).Delete(&model.Finding{}).Error; err != nil {
			log.Printf("findings: could not clear the removed check %s: %v", k, err)
		}
		if err := db.Where("name = ?", "detector:"+k).Delete(&model.JobRun{}).Error; err != nil {
			log.Printf("findings: could not clear the heartbeat of the removed check %s: %v", k, err)
		}
	}
}

// RunScheduled is what the scheduler calls every few minutes.
func RunScheduled() {
	if dbh() == nil {
		return
	}
	s := RunAll()
	if s.Opened+s.Reopened+s.Resolved+s.Escalated > 0 {
		log.Printf("findings: %d opened, %d reopened, %d resolved, %d escalated\n", s.Opened, s.Reopened, s.Resolved, s.Escalated)
	}
}
