package init

// Init for bulkjob — no routes of its own; job status is exposed through
// the users/workforce routers that own each job type, so this only needs
// to run the migration.
import (
	"github.com/ksf-service/pkg/bulkjob/model"
)

func InitBulkJob() {
	model.Init()
}
