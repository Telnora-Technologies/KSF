package repository

// Database operations for findings and job heartbeats. Nothing here decides anything: the use case does.

import (
	"time"

	"github.com/ksf-service/pkg/findings/model"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func FindByKey(db *gorm.DB, key string) (*model.Finding, error) {
	var fs []model.Finding
	if err := db.Where("dedupe_key = ?", key).Limit(1).Find(&fs).Error; err != nil {
		return nil, err
	}
	if len(fs) == 0 {
		return nil, nil // not found is not an error
	}
	return &fs[0], nil
}

func FindByID(db *gorm.DB, id uint) (*model.Finding, error) {
	var fs []model.Finding
	if err := db.Where("id = ?", id).Limit(1).Find(&fs).Error; err != nil {
		return nil, err
	}
	if len(fs) == 0 {
		return nil, gorm.ErrRecordNotFound
	}
	return &fs[0], nil
}

// CreateIfAbsent inserts the finding unless one with the same key already exists (two runs at once can never make
// two rows: the unique key decides, the loser simply gets created == false).
func CreateIfAbsent(db *gorm.DB, f *model.Finding) (bool, error) {
	res := db.Clauses(clause.OnConflict{DoNothing: true}).Create(f)
	if res.Error != nil {
		return false, res.Error
	}
	return res.RowsAffected > 0, nil
}

// Live returns the open and acknowledged findings of one kind.
func Live(db *gorm.DB, kind string) ([]model.Finding, error) {
	var out []model.Finding
	err := db.Where("kind = ? AND status IN ?", kind, []string{model.StatusOpen, model.StatusAcknowledged}).Find(&out).Error
	return out, err
}

// Refresh updates what the detector sees now on a finding that stays open or acknowledged (never its status).
func Refresh(db *gorm.DB, id uint, vals map[string]interface{}) error {
	return db.Model(&model.Finding{}).Where("id = ? AND status IN ?", id, []string{model.StatusOpen, model.StatusAcknowledged}).Updates(vals).Error
}

// Reopen brings a resolved finding back. Only the caller that really changes the row gets true, so a second run at
// the same moment cannot notify twice.
func Reopen(db *gorm.DB, id uint, vals map[string]interface{}) (bool, error) {
	res := db.Model(&model.Finding{}).Where("id = ? AND status = ?", id, model.StatusResolved).Updates(vals)
	return res.RowsAffected > 0, res.Error
}

// Close marks a live finding resolved. true only for the caller that really changed it.
func Close(db *gorm.DB, id uint, now time.Time, extra map[string]interface{}) (bool, error) {
	vals := map[string]interface{}{"status": model.StatusResolved, "resolved_at": now}
	for k, v := range extra {
		vals[k] = v
	}
	res := db.Model(&model.Finding{}).Where("id = ? AND status IN ?", id, []string{model.StatusOpen, model.StatusAcknowledged}).Updates(vals)
	return res.RowsAffected > 0, res.Error
}

// Acknowledge moves an open finding to acknowledged. true only if it really was open.
func Acknowledge(db *gorm.DB, id, byID uint, now time.Time, note string) (bool, error) {
	res := db.Model(&model.Finding{}).Where("id = ? AND status = ?", id, model.StatusOpen).
		Updates(map[string]interface{}{"status": model.StatusAcknowledged, "acknowledged_by_id": byID, "acknowledged_at": now, "note": note})
	return res.RowsAffected > 0, res.Error
}

func MarkNotified(db *gorm.DB, id uint, now time.Time) error {
	return db.Model(&model.Finding{}).Where("id = ?", id).Update("notified_at", now).Error
}

// MarkEscalated records the escalation; true only for the caller that really set it (once, never more).
func MarkEscalated(db *gorm.DB, id uint, now time.Time) (bool, error) {
	res := db.Model(&model.Finding{}).Where("id = ? AND escalated_at IS NULL AND status = ?", id, model.StatusOpen).Update("escalated_at", now)
	return res.RowsAffected > 0, res.Error
}

// DueForEscalation: critical, still open (never looked at), the current episode older than the cutoff, not escalated yet.
func DueForEscalation(db *gorm.DB, cutoff time.Time) ([]model.Finding, error) {
	var out []model.Finding
	err := db.Where("severity = ? AND status = ? AND escalated_at IS NULL AND opened_at < ?", model.SevCritical, model.StatusOpen, cutoff).Find(&out).Error
	return out, err
}

// List returns findings with the given statuses (empty = all), optionally of one kind, newest seen first.
func List(db *gorm.DB, statuses []string, kind string, cap int) ([]model.Finding, error) {
	q := db.Model(&model.Finding{})
	if len(statuses) > 0 {
		q = q.Where("status IN ?", statuses)
	}
	if kind != "" {
		q = q.Where("kind = ?", kind)
	}
	var out []model.Finding
	err := q.Order("last_seen DESC, id DESC").Limit(cap).Find(&out).Error
	return out, err
}

type Count struct {
	Status   string
	Severity string
	N        int
}

func Counts(db *gorm.DB) ([]Count, error) {
	var out []Count
	err := db.Model(&model.Finding{}).Select("status, severity, COUNT(*) AS n").Group("status, severity").Scan(&out).Error
	return out, err
}

// ---- heartbeats

// StartJob records that a job started (creating its row the first time).
func StartJob(db *gorm.DB, name string, every uint, now time.Time) error {
	res := db.Model(&model.JobRun{}).Where("name = ?", name).
		Updates(map[string]interface{}{"last_started_at": now, "expected_every_seconds": every})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected > 0 {
		return nil
	}
	j := model.JobRun{Name: name, ExpectedEverySeconds: every, LastStartedAt: &now, LastOK: true}
	return db.Clauses(clause.OnConflict{DoNothing: true}).Create(&j).Error
}

// FinishJob records how a run ended.
func FinishJob(db *gorm.DB, name string, every uint, now time.Time, runErr string) error {
	vals := map[string]interface{}{
		"last_finished_at": now, "expected_every_seconds": every,
		"runs": gorm.Expr("runs + 1"),
	}
	if runErr == "" {
		vals["last_ok"] = true
		vals["last_error"] = ""
		vals["fail_streak"] = 0
	} else {
		vals["last_ok"] = false
		vals["last_error"] = runErr
		vals["fail_streak"] = gorm.Expr("fail_streak + 1")
	}
	for attempt := 0; attempt < 2; attempt++ {
		res := db.Model(&model.JobRun{}).Where("name = ?", name).Updates(vals)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected > 0 {
			return nil
		}
		j := model.JobRun{Name: name, ExpectedEverySeconds: every, LastStartedAt: &now, LastOK: true}
		if err := db.Clauses(clause.OnConflict{DoNothing: true}).Create(&j).Error; err != nil {
			return err
		}
	}
	return nil
}

func Jobs(db *gorm.DB) ([]model.JobRun, error) {
	var out []model.JobRun
	err := db.Order("name").Find(&out).Error
	return out, err
}
