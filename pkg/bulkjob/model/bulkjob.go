package model

import (
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/utils/dbmigrate"
)

// BulkImportJob tracks a CSV import that would otherwise have to finish
// inside a single HTTP request. The upload handler parses the file, creates
// one of these, and hands the actual row-by-row work off to a goroutine, so
// the client gets the job id back immediately and polls GetJob for progress
// instead of holding the upload connection open until every row is done.
type BulkImportJob struct {
	ID           uint      `gorm:"primaryKey" json:"id"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
	JobType      string    `gorm:"not null;index" json:"job_type"`
	CreatedBy    uint      `gorm:"not null;index" json:"created_by"`
	Status       string    `gorm:"type:varchar(20);not null;default:'processing'" json:"status"`
	Total        int       `json:"total"`
	Processed    int       `json:"processed"`
	SuccessCount int       `json:"success_count"`
	FailedCount  int       `json:"failed_count"`
	ResultsJSON  string    `gorm:"type:longtext" json:"-"`
	Error        string    `json:"error,omitempty"`
}

const (
	StatusProcessing = "processing"
	StatusCompleted  = "completed"
	StatusFailed     = "failed"
)

func Init() {
	db := database.GetDB()
	dbmigrate.Check(db.AutoMigrate(&BulkImportJob{}))
	// A job still "processing" at startup belonged to a process that has
	// since died (its goroutine is gone), so it can never finish — fail it
	// instead of leaving the client polling forever.
	db.Model(&BulkImportJob{}).Where("status = ?", StatusProcessing).
		Updates(map[string]interface{}{
			"status": StatusFailed,
			"error":  "Interrupted by a server restart. Rows processed before the restart were saved; check the list before uploading again.",
		})
}
