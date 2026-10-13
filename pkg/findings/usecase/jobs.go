package usecase

// Job heartbeats. Every background job calls Beat at the end of each round so a job that stopped can be noticed.
//
// LIMITATION: the findings job also watches the other jobs, but nothing in the system can notice if the findings
// job itself stops (a dead watcher cannot raise its own alarm). The Admin-only summary (GET /findings/summary)
// shows every heartbeat including the findings one, worked out when the screen is opened, so a stopped findings job
// shows as "stale" there; it just cannot send a notification about itself.

import (
	"github.com/ksf-service/utils/safego"
	"fmt"
	"time"

	"github.com/ksf-service/pkg/findings/model"
	"github.com/ksf-service/pkg/findings/repository"
	"gorm.io/gorm"
)

const (
	KindJobStale = "job_stale"
)

// processStart is when this process began: a job that has not had a fair chance to run since then is not blamed.
var processStart = time.Now()

// Beat records that a background job finished a round. It never panics, never returns an error and never blocks
// the caller (the write happens in its own goroutine).
func Beat(name string, expectedEverySeconds int) {
	defer func() { _ = recover() }()
	go func() {
		defer safego.Recover("findings heartbeat")
		BeatNow(name, expectedEverySeconds)
	}()
}

// BeatNow is Beat done in the caller's goroutine (used by tests).
func BeatNow(name string, expectedEverySeconds int) {
	defer func() { _ = recover() }()
	db := dbh()
	if db == nil || name == "" {
		return
	}
	if expectedEverySeconds < 0 {
		expectedEverySeconds = 0
	}
	now := time.Now()
	every := uint(expectedEverySeconds)
	_ = repository.StartJob(db, name, every, now)
	_ = repository.FinishJob(db, name, every, now, "")
}

// JobHealth is how one heartbeat looks right now.
type JobHealth struct {
	Name                 string     `json:"name"`
	ExpectedEverySeconds uint       `json:"expected_every_seconds"`
	LastFinishedAt       *time.Time `json:"last_finished_at,omitempty"`
	LastOK               bool       `json:"last_ok"`
	LastError            string     `json:"last_error,omitempty"`
	FailStreak           uint       `json:"fail_streak"`
	Runs                 uint       `json:"runs"`
	// Status: "ok", "stale" (not finished for 3x its interval), "failing" (failed twice in a row) or "waiting"
	// (never finished a round yet).
	Status string `json:"status"`
	// Detail is the plain-language reason when Status is not "ok".
	Detail string `json:"detail,omitempty"`
}

// jobProblem: factor is how many times its interval a job may be silent (3 unless the Admin changed it).
func jobProblem(j model.JobRun, now time.Time, factor float64) (status, detail string) {
	if j.FailStreak >= 2 {
		return "failing", fmt.Sprintf("failed %d times in a row: %s", j.FailStreak, trim(j.LastError, 200))
	}
	if j.LastFinishedAt == nil {
		return "waiting", "has not finished a round yet"
	}
	if j.ExpectedEverySeconds > 0 {
		every := time.Duration(j.ExpectedEverySeconds) * time.Second
		silent := now.Sub(*j.LastFinishedAt)
		// right after a restart a job may simply not have come round yet
		upFor := now.Sub(processStart)
		if float64(silent) > factor*float64(every) && upFor > every+time.Minute {
			return "stale", fmt.Sprintf("has not run for %s (it should run about every %s)", human(silent), human(every))
		}
	}
	return "ok", ""
}

func healthOf(j model.JobRun, now time.Time, factor float64) JobHealth {
	st, detail := jobProblem(j, now, factor)
	return JobHealth{Name: j.Name, ExpectedEverySeconds: j.ExpectedEverySeconds, LastFinishedAt: j.LastFinishedAt, LastOK: j.LastOK,
		LastError: j.LastError, FailStreak: j.FailStreak, Runs: j.Runs, Status: st, Detail: detail}
}

// detectJobStale: a heartbeat that stopped, or a job (or detector) that failed twice in a row. Critical.
func detectJobStale(db *gorm.DB, now time.Time, cfg Settings) ([]Detected, error) {
	factor := cfg.Num(KindJobStale, "multiplier")
	jobs, err := repository.Jobs(db)
	if err != nil {
		return nil, err
	}
	out := []Detected{}
	for _, j := range jobs {
		st, detail := jobProblem(j, now, factor)
		if st != "stale" && st != "failing" {
			continue
		}
		out = append(out, Detected{
			SubjectType: "job", SubjectID: j.ID, SubjectLabel: j.Name, Severity: "critical",
			Title:      fmt.Sprintf("Background job \"%s\" is not running properly", j.Name),
			Why:        fmt.Sprintf("The background job \"%s\" %s.", j.Name, detail),
			Suggestion: "Ask the person who looks after the server to check the service logs; a restart of the service usually brings jobs back.",
		})
	}
	return out, nil
}

// Detectors is the full list, in the order they run.
func Detectors() []Detector {
	return []Detector{
		{KindOpNoGideon, detectOpNoGideon},
		{KindOpThinRoster, detectOpThinRoster},
		{KindOpenCheckinOld, detectOpenCheckinOld},
		{KindIncidentUnassigned, detectIncidentUnassigned},
		{KindIncidentStale, detectIncidentStale},
		{KindEquipmentOverdue, detectEquipmentOverdue},
		{KindLettersNoOwner, detectLettersNoOwner},
		{KindActionsNoOwner, detectActionsNoOwner},
		{KindCheckinRefusals, detectCheckinRefusals},
		{KindRoutineUnanswered, detectRoutineUnanswered},
		{KindOpStuck, detectOpStuck},
		{KindJobStale, detectJobStale},
		{KindNoPushTokenAdmin, detectNoPushTokenAdmin},
	}
}
