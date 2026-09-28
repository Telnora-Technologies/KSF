package usecase

import (
	"encoding/json"
	"fmt"
	"log"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/bulkjob/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	"github.com/ksf-service/utils/exception"
)

// jobTypeLabel names a job type the way a person reads it, for the
// finished/failed notice — falls back to the raw type for one not listed here
// rather than showing nothing.
var jobTypeLabel = map[string]string{
	"user_register":    "spreadsheet import (people)",
	"workforce_assign": "spreadsheet import (workforce)",
	"blacklist_import": "spreadsheet import (blacklist)",
}

func labelFor(jobType string) string {
	if label, ok := jobTypeLabel[jobType]; ok {
		return label
	}
	return jobType
}

// resultsRetention is how long a finished job (and the per-row results it
// holds — for user imports that includes one-time temp passwords) is kept.
const resultsRetention = 24 * time.Hour

// CreateJob records a new bulk import as "processing" before the caller
// hands the row-by-row work off to a goroutine. It also drops jobs older
// than resultsRetention so temp passwords don't sit in the table forever.
func CreateJob(jobType string, createdBy uint, total int) (model.BulkImportJob, error) {
	database.GetDB().Where("created_at < ?", time.Now().Add(-resultsRetention)).Delete(&model.BulkImportJob{})

	job := model.BulkImportJob{
		JobType:   jobType,
		CreatedBy: createdBy,
		Status:    model.StatusProcessing,
		Total:     total,
	}
	// G7f: this was the one unwrapped DB-insert error in the whole bulk-import
	// path - every other DB error on this route already goes through
	// HandleDBError first, this one alone reached the caller raw.
	if err := database.GetDB().Create(&job).Error; err != nil {
		return job, exception.HandleDBError(err)
	}
	return job, nil
}

// UpdateProgress is called periodically by the background worker so a
// client polling GetJob mid-run sees how far it's gotten.
func UpdateProgress(jobId uint, processed int) {
	database.GetDB().Model(&model.BulkImportJob{}).Where("id = ?", jobId).
		Update("processed", processed)
}

// CompleteJob marks the job done and stores the per-row results (whatever
// shape the caller's result slice/map is) as JSON for GetJob to return, and
// tells the Admin who started it — a background import used to finish with
// nothing telling them so, only the results screen if they happened to go
// back and check it.
func CompleteJob(jobId uint, successCount, failedCount int, results interface{}) {
	resultsJSON, _ := json.Marshal(results)
	database.GetDB().Model(&model.BulkImportJob{}).Where("id = ?", jobId).
		Updates(map[string]interface{}{
			"status":        model.StatusCompleted,
			"processed":     successCount + failedCount,
			"success_count": successCount,
			"failed_count":  failedCount,
			"results_json":  string(resultsJSON),
		})
	notifyJobDone(jobId, fmt.Sprintf("%d done, %d failed", successCount, failedCount))
}

// FailJob is for failures that stop the whole import (e.g. the worker
// panicked) rather than a single row failing. Also tells the Admin who
// started it, same as CompleteJob.
func FailJob(jobId uint, errMsg string) {
	database.GetDB().Model(&model.BulkImportJob{}).Where("id = ?", jobId).
		Updates(map[string]interface{}{
			"status": model.StatusFailed,
			"error":  errMsg,
		})
	notifyJobDone(jobId, "failed: "+errMsg)
}

// notifyJobDone looks the job back up for its type and who started it — those
// weren't passed to CompleteJob/FailJob, and re-reading a row that was just
// updated is cheaper than changing every call site's signature for it — and
// notifies that one person, not every Admin: they're the one who is waiting
// on it, and everyone else has no reason to be told about it.
func notifyJobDone(jobId uint, outcome string) {
	var job model.BulkImportJob
	if err := database.GetDB().First(&job, jobId).Error; err != nil {
		log.Printf("bulk import job %d: could not look it up to notify %v", jobId, err)
		return
	}
	title := "Import finished: " + labelFor(job.JobType)
	body := fmt.Sprintf("Your %s (%d rows): %s", labelFor(job.JobType), job.Total, outcome)
	if _, err := notificationsUsecase.CreateNotification(job.CreatedBy, notificationsModel.NotifOperationalUpdate, title, body, "bulk_import_job", &jobId); err != nil {
		log.Printf("bulk import job %d: notification failed: %v", jobId, err)
	}
}

// RecoverJob is deferred by every background worker: a panic in the import
// loop marks the job failed instead of crashing the whole server (a goroutine
// panic is fatal to the process) or leaving the client polling forever.
func RecoverJob(jobId uint) {
	if r := recover(); r != nil {
		log.Printf("bulk import job %d panicked: %v", jobId, r)
		FailJob(jobId, fmt.Sprintf("The import stopped unexpectedly: %v", r))
	}
}

// GetJob returns a job only if it is of the expected type and was started by
// requesterId — results can contain temp passwords, so one admin can't read
// another's job, and a workforce route can't be used to read a user import.
func GetJob(jobId uint, jobType string, requesterId uint) (model.BulkImportJob, error) {
	var job model.BulkImportJob
	err := database.GetDB().Where("id = ? AND job_type = ? AND created_by = ?", jobId, jobType, requesterId).First(&job).Error
	return job, err
}

// tempPasswordKey is the per-row field of a user-import result that holds the
// one-time password.
const tempPasswordKey = "temp_password"

// unclaimedPasswordLifetime is how long a finished import may keep its temp
// passwords if the Admin's phone never came back to read them.
const unclaimedPasswordLifetime = 1 * time.Hour

// StripTempPasswords removes every "temp_password" from a stored results list.
// It reports whether anything was removed; text that is not a list of objects
// is returned unchanged.
func StripTempPasswords(resultsJSON string) (string, bool) {
	if resultsJSON == "" {
		return resultsJSON, false
	}
	var rows []map[string]interface{}
	if err := json.Unmarshal([]byte(resultsJSON), &rows); err != nil {
		return resultsJSON, false
	}
	changed := false
	for _, row := range rows {
		if _, ok := row[tempPasswordKey]; ok {
			delete(row, tempPasswordKey)
			changed = true
		}
	}
	if !changed {
		return resultsJSON, false
	}
	cleaned, err := json.Marshal(rows)
	if err != nil {
		return resultsJSON, false
	}
	return string(cleaned), true
}

// ScrubTempPasswords erases the temp passwords stored for one finished job.
// Call it right after the results have been handed to the Admin: the passwords
// are shown once, and never sit in the database afterwards.
func ScrubTempPasswords(jobId uint) {
	db := database.GetDB()
	var job model.BulkImportJob
	if err := db.Where("id = ?", jobId).First(&job).Error; err != nil {
		return
	}
	if cleaned, changed := StripTempPasswords(job.ResultsJSON); changed {
		db.Model(&model.BulkImportJob{}).Where("id = ?", jobId).UpdateColumn("results_json", cleaned)
	}
}

// ScrubUnclaimedTempPasswords erases the temp passwords of imports that
// finished more than an hour ago and were never read back. Returns how many
// jobs were cleaned.
func ScrubUnclaimedTempPasswords() int {
	db := database.GetDB()
	var jobs []model.BulkImportJob
	if err := db.Where("status <> ? AND updated_at < ? AND results_json LIKE ?",
		model.StatusProcessing, time.Now().Add(-unclaimedPasswordLifetime), "%"+tempPasswordKey+"%").
		Find(&jobs).Error; err != nil {
		log.Println("bulk import: could not look for unclaimed temp passwords:", err)
		return 0
	}
	cleaned := 0
	for _, job := range jobs {
		if text, changed := StripTempPasswords(job.ResultsJSON); changed {
			db.Model(&model.BulkImportJob{}).Where("id = ?", job.ID).UpdateColumn("results_json", text)
			cleaned++
		}
	}
	return cleaned
}

// ToResponse shapes a job for the API — Results is only populated once the
// job leaves "processing" so a mid-run poll doesn't pay to unmarshal an
// empty string.
func ToResponse(job model.BulkImportJob) map[string]interface{} {
	resp := map[string]interface{}{
		"id":            job.ID,
		"job_type":      job.JobType,
		"status":        job.Status,
		"total":         job.Total,
		"processed":     job.Processed,
		"success_count": job.SuccessCount,
		"failed_count":  job.FailedCount,
	}
	if job.Error != "" {
		resp["error"] = job.Error
	}
	if job.Status != model.StatusProcessing && job.ResultsJSON != "" {
		var results interface{}
		if err := json.Unmarshal([]byte(job.ResultsJSON), &results); err == nil {
			resp["results"] = results
		}
	}
	return resp
}
