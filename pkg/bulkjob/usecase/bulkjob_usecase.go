package usecase

import (
	"encoding/json"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/bulkjob/model"
)

// CreateJob records a new bulk import as "processing" before the caller
// hands the row-by-row work off to a goroutine.
func CreateJob(jobType string, createdBy uint, total int) (model.BulkImportJob, error) {
	job := model.BulkImportJob{
		JobType:   jobType,
		CreatedBy: createdBy,
		Status:    model.StatusProcessing,
		Total:     total,
	}
	err := database.GetDB().Create(&job).Error
	return job, err
}

// UpdateProgress is called periodically by the background worker so a
// client polling GetJob mid-run sees how far it's gotten.
func UpdateProgress(jobId uint, processed int) {
	database.GetDB().Model(&model.BulkImportJob{}).Where("id = ?", jobId).
		Update("processed", processed)
}

// CompleteJob marks the job done and stores the per-row results (whatever
// shape the caller's result slice/map is) as JSON for GetJob to return.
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
}

// FailJob is for failures that stop the whole import (e.g. the CSV became
// unreadable partway through) rather than a single row failing.
func FailJob(jobId uint, errMsg string) {
	database.GetDB().Model(&model.BulkImportJob{}).Where("id = ?", jobId).
		Updates(map[string]interface{}{
			"status": model.StatusFailed,
			"error":  errMsg,
		})
}

func GetJob(jobId uint) (model.BulkImportJob, error) {
	var job model.BulkImportJob
	err := database.GetDB().First(&job, jobId).Error
	return job, err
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
