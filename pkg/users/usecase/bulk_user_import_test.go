package usecase

// E6c follow-up: real tests for runBulkUserImport - the CSV-row loop that
// orchestrates RegisterUser and generateUniqueUsername (both already tested
// in register_user_test.go) into an actual bulk-import job: per-row
// validation, privileged-role refusal, and the job's own recorded progress/
// results. Genuinely untested before this. Against the real local database,
// since it creates real accounts and a real bulk-import job row.

import (
	"encoding/json"
	"fmt"
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	bulkjobModel "github.com/ksf-service/pkg/bulkjob/model"
	bulkjobUsecase "github.com/ksf-service/pkg/bulkjob/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

// bulkImportColIndex is the fixed column order every test in this file uses.
var bulkImportColIndex = map[string]int{"firstname": 0, "lastname": 1, "email": 2, "phone": 3, "role": 4}

func bulkImportRow(firstname, lastname, email, phone, role string) []string {
	return []string{firstname, lastname, email, phone, role}
}

func makeBulkImportJob(t *testing.T, createdBy uint) bulkjobModel.BulkImportJob {
	t.Helper()
	job, err := bulkjobUsecase.CreateJob("user_register", createdBy, 0)
	require.NoError(t, err)
	t.Cleanup(func() { database.GetDB().Unscoped().Delete(&job) })
	return job
}

func rereadBulkImportJob(t *testing.T, jobID uint) bulkjobModel.BulkImportJob {
	t.Helper()
	var job bulkjobModel.BulkImportJob
	require.NoError(t, database.GetDB().First(&job, jobID).Error)
	return job
}

func cleanupBulkImportUser(t *testing.T, username string) {
	t.Helper()
	t.Cleanup(func() {
		db := database.GetDB()
		var u userModel.Users
		if err := db.Where("user_name = ?", username).First(&u).Error; err != nil {
			return
		}
		time.Sleep(300 * time.Millisecond)
		db.Exec("DELETE FROM audits WHERE user_id = ? OR target_user_id = ?", u.ID, u.ID)
		db.Exec("DELETE FROM user_roles WHERE user_id = ?", u.ID)
		db.Unscoped().Delete(&u)
	})
}

func TestRunBulkUserImport_CreatesValidRowsAndRecordsFailuresForInvalidOnes(t *testing.T) {
	setupRealDBAndRedisForLogin(t)
	admin := actingAdmin(2000)
	tag := time.Now().UnixNano()
	goodOne := fmt.Sprintf("zzbulk%d.one", tag)
	goodTwo := fmt.Sprintf("zzbulk%d.two", tag)
	cleanupBulkImportUser(t, goodOne)
	cleanupBulkImportUser(t, goodTwo)
	job := makeBulkImportJob(t, admin.ID)

	records := [][]string{
		bulkImportRow(fmt.Sprintf("zzbulk%d", tag), "One", "", "0000000001", ""),
		bulkImportRow(fmt.Sprintf("zzbulk%d", tag), "", "", "0000000002", ""), // missing lastname
		bulkImportRow(fmt.Sprintf("zzbulk%d", tag), "Two", "", "0000000003", ""),
	}

	runBulkUserImport(job.ID, bulkImportColIndex, records, admin)

	reread := rereadBulkImportJob(t, job.ID)
	require.Equal(t, bulkjobModel.StatusCompleted, reread.Status)
	require.Equal(t, 2, reread.SuccessCount)
	require.Equal(t, 1, reread.FailedCount)

	var results []BulkImportRowResult
	require.NoError(t, json.Unmarshal([]byte(reread.ResultsJSON), &results))
	require.Len(t, results, 3)
	require.True(t, results[0].Success)
	require.False(t, results[1].Success)
	require.Contains(t, results[1].Error, "required")
	require.True(t, results[2].Success)

	var count int64
	require.NoError(t, database.GetDB().Model(&userModel.Users{}).
		Where("user_name IN ?", []string{goodOne, goodTwo}).Count(&count).Error)
	require.EqualValues(t, 2, count, "exactly the 2 valid rows must become real accounts")
}

func TestRunBulkUserImport_RefusesAnOperationalRoleName(t *testing.T) {
	setupRealDBAndRedisForLogin(t)
	admin := actingAdmin(2001)
	tag := time.Now().UnixNano()
	username := fmt.Sprintf("zzbulkrole%d.refused", tag)
	cleanupBulkImportUser(t, username)
	job := makeBulkImportJob(t, admin.ID)

	records := [][]string{
		bulkImportRow(fmt.Sprintf("zzbulkrole%d", tag), "Refused", "", "0000000004", "access_control"),
	}

	runBulkUserImport(job.ID, bulkImportColIndex, records, admin)

	reread := rereadBulkImportJob(t, job.ID)
	require.Equal(t, 0, reread.SuccessCount)
	require.Equal(t, 1, reread.FailedCount)

	var results []BulkImportRowResult
	require.NoError(t, json.Unmarshal([]byte(reread.ResultsJSON), &results))
	require.Contains(t, results[0].Error, "granted by rostering")

	var count int64
	require.NoError(t, database.GetDB().Model(&userModel.Users{}).Where("user_name = ?", username).Count(&count).Error)
	require.Zero(t, count, "a row refused for its role must never create an account anyway")
}

func TestRunBulkUserImport_UnknownRoleNameFailsCleanlyWithoutCrashing(t *testing.T) {
	setupRealDBAndRedisForLogin(t)
	admin := actingAdmin(2002)
	tag := time.Now().UnixNano()
	job := makeBulkImportJob(t, admin.ID)

	records := [][]string{
		bulkImportRow(fmt.Sprintf("zzbulkunknown%d", tag), "Role", "", "0000000005", "not_a_real_role"),
	}

	runBulkUserImport(job.ID, bulkImportColIndex, records, admin)

	reread := rereadBulkImportJob(t, job.ID)
	require.Equal(t, 0, reread.SuccessCount)
	require.Equal(t, 1, reread.FailedCount)
	var results []BulkImportRowResult
	require.NoError(t, json.Unmarshal([]byte(reread.ResultsJSON), &results))
	require.Contains(t, results[0].Error, "unknown role")
}

func TestRunBulkUserImport_GivesDuplicateNamesDistinctUsernames(t *testing.T) {
	setupRealDBAndRedisForLogin(t)
	admin := actingAdmin(2003)
	tag := time.Now().UnixNano()
	firstname := fmt.Sprintf("zzbulkdup%d", tag)
	base := fmt.Sprintf("%s.same", firstname)
	cleanupBulkImportUser(t, base)
	cleanupBulkImportUser(t, base+"2")
	job := makeBulkImportJob(t, admin.ID)

	records := [][]string{
		bulkImportRow(firstname, "Same", "", "0000000006", ""),
		bulkImportRow(firstname, "Same", "", "0000000007", ""),
	}

	runBulkUserImport(job.ID, bulkImportColIndex, records, admin)

	reread := rereadBulkImportJob(t, job.ID)
	require.Equal(t, 2, reread.SuccessCount)
	var results []BulkImportRowResult
	require.NoError(t, json.Unmarshal([]byte(reread.ResultsJSON), &results))
	require.Equal(t, base, results[0].UserName)
	require.Equal(t, base+"2", results[1].UserName, "the second identically-named row must get a distinct, suffixed username")
}
