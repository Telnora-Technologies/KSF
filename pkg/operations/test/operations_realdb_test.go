package test

// These tests exercise DeleteOperation and CreateOperations against the real
// local MySQL database (the same one the dev server uses), not the SQLite
// in-memory DB used by the rest of this package — a SQLite driver error
// never surfaces as the *mysql.MySQLError type exception.HandleDBError
// switches on, so the "clean error message, not a raw SQL string" behavior
// these tests guard can only be proven against real MySQL. They follow the
// same "skip, don't fail, when the environment isn't available" pattern as
// middleware/session_renewal_test.go's setupRedis, and every row each test
// creates is deleted before the test returns, pass or fail.

import (
	"fmt"
	"testing"
	"time"

	"github.com/joho/godotenv"
	"github.com/ksf-service/config/database"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	"github.com/ksf-service/pkg/operations/model"
	"github.com/ksf-service/pkg/operations/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// setupRealDB connects to the real local MySQL database used by the dev
// server. Skipped (not failed) when no .env is present or the database is
// unreachable, exactly like middleware/session_renewal_test.go's setupRedis.
func setupRealDB(t *testing.T) *gorm.DB {
	t.Helper()
	if err := godotenv.Load("../../../.env"); err != nil {
		t.Skip("no .env: skipping real-database operations tests")
	}
	defer func() {
		if r := recover(); r != nil {
			t.Skipf("database not reachable: %v", r)
		}
	}()
	database.ConnectDB()
	return database.GetDB()
}

// createRealTestUser inserts a real, uniquely-named user row (Operations.CreatorId
// is a real not-null FK) and registers its cleanup.
func createRealTestUser(t *testing.T, db *gorm.DB, tag string) userModel.Users {
	t.Helper()
	user := userModel.Users{
		Firstname: "C14",
		Lastname:  "Test",
		Othername: "",
		UserName:  fmt.Sprintf("zz_c14_%s_%d", tag, time.Now().UnixNano()),
		Password:  "not-a-real-hash",
		Photo:     "",
		Contact:   "0000000000",
		Status:    userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&user).Error)
	t.Cleanup(func() {
		// UpdateAuditLog writes its row on a goroutine (see
		// pkg/users/repository), so a short wait here gives an audit line
		// from this test's own actions time to land before cleanup runs.
		// Audit rows reference the user by a not-null FK — clean those up
		// first so the user delete below doesn't hit a foreign key
		// violation and silently leave the user behind.
		time.Sleep(300 * time.Millisecond)
		db.Exec("DELETE FROM audits WHERE user_id = ?", user.ID)
		db.Unscoped().Delete(&user)
	})
	return user
}

// futureDate returns a "YYYY-MM-DD" date safely in the future, so these tests
// aren't affected by the separate C14 "no past dates" validation.
func futureDate() string {
	return time.Now().AddDate(0, 0, 30).Format("2006-01-02")
}

// TestDeleteOperation_BlockedByReferencingIncident_CleanErrorMessage proves
// Fix 1 end to end against real MySQL: deleting an operation that a real
// incident still references fails with the clean, mapped error message (not
// a raw SQL string), and once that incident is gone the same delete succeeds.
func TestDeleteOperation_BlockedByReferencingIncident_CleanErrorMessage(t *testing.T) {
	db := setupRealDB(t)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &model.OperationalZones{}, &model.Operations{}, &incidentModel.IncidentLocation{}, &incidentModel.Incident{}))

	user := createRealTestUser(t, db, "del")

	op := model.Operations{
		Name:      fmt.Sprintf("zz_c14_del_op_%d", time.Now().UnixNano()),
		Venue:     "Test Venue",
		EventDate: futureDate(),
		Status:    model.OperationStatusActive,
		CreatorId: user.ID,
	}
	require.NoError(t, db.Create(&op).Error)
	t.Cleanup(func() {
		db.Unscoped().Delete(&model.Operations{}, op.ID)
	})

	opID := op.ID
	inc := incidentModel.Incident{
		IncidentCode: fmt.Sprintf("ZZ-C14-%d", time.Now().UnixNano()),
		ReportType:   incidentModel.ReportTypeGeneral,
		Type:         "test",
		Description:  "c14 regression test incident",
		Severity:     "low",
		CreatorId:    user.ID,
		OperationId:  &opID,
	}
	require.NoError(t, db.Create(&inc).Error)
	t.Cleanup(func() {
		db.Unscoped().Delete(&incidentModel.Incident{}, inc.ID)
	})

	// Attempting to delete the operation while the incident still references
	// it must fail with the clean, mapped message — not a raw SQL error.
	err := usecase.DeleteOperation(op.ID, user)
	require.Error(t, err)
	assert.Equal(t, "cannot delete: other records still reference this one", err.Error())

	// The operation must still exist.
	var stillThere model.Operations
	require.NoError(t, db.First(&stillThere, op.ID).Error)

	// Delete the referencing incident, then the operation delete must succeed.
	require.NoError(t, db.Unscoped().Delete(&incidentModel.Incident{}, inc.ID).Error)

	err = usecase.DeleteOperation(op.ID, user)
	require.NoError(t, err)

	var gone model.Operations
	err = db.First(&gone, op.ID).Error
	assert.ErrorIs(t, err, gorm.ErrRecordNotFound, "operation must be gone after the referencing incident was removed")
}

// TestCreateOperations_DuplicateName_CleanErrorMessage proves Fix 5 end to
// end against real MySQL: creating a second operation with the exact same
// name as an existing one fails with the clean, mapped duplicate-entry
// message (not a raw SQL error).
func TestCreateOperations_DuplicateName_CleanErrorMessage(t *testing.T) {
	db := setupRealDB(t)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &model.OperationalZones{}, &model.Operations{}))

	user := createRealTestUser(t, db, "dup")

	name := fmt.Sprintf("zz_c14_dup_op_%d", time.Now().UnixNano())
	first := model.Operations{
		Name:      name,
		Venue:     "Test Venue",
		EventDate: futureDate(),
		Status:    model.OperationStatusActive,
		CreatorId: user.ID,
	}
	created, err := usecase.CreateOperations(first)
	require.NoError(t, err)
	t.Cleanup(func() {
		db.Unscoped().Delete(&model.Operations{}, created.ID)
	})

	second := model.Operations{
		Name:      name,
		Venue:     "Other Venue",
		EventDate: futureDate(),
		Status:    model.OperationStatusActive,
		CreatorId: user.ID,
	}
	_, err = usecase.CreateOperations(second)
	require.Error(t, err)
	assert.Equal(t, "duplicate entry: this record already exists", err.Error())

	// Confirm only the first operation exists under this name.
	var count int64
	require.NoError(t, db.Model(&model.Operations{}).Where("name = ?", name).Count(&count).Error)
	assert.Equal(t, int64(1), count)
}

// TestArchiveOperation_AuditCreditsActor_NotCreator proves A17b end to end
// against real MySQL: archiving an operation that ADMIN A created, done by
// ADMIN B, must file the audit line under B (who actually did it), not A
// (who merely created the operation once, possibly long before).
func TestArchiveOperation_AuditCreditsActor_NotCreator(t *testing.T) {
	db := setupRealDB(t)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &model.OperationalZones{}, &model.Operations{}, &userModel.Audit{}))

	creator := createRealTestUser(t, db, "a17b_creator")
	actor := createRealTestUser(t, db, "a17b_actor")

	op := model.Operations{
		Name:      fmt.Sprintf("zz_a17b_archive_op_%d", time.Now().UnixNano()),
		Venue:     "Test Venue",
		EventDate: futureDate(),
		Status:    model.OperationStatusActive,
		CreatorId: creator.ID,
	}
	require.NoError(t, db.Create(&op).Error)
	t.Cleanup(func() {
		db.Unscoped().Delete(&model.Operations{}, op.ID)
	})

	_, err := usecase.ArchiveOperation(op.ID, actor)
	require.NoError(t, err)

	// UpdateAuditLog writes on a goroutine (see pkg/users/repository) - give
	// it time to land before reading it back.
	time.Sleep(300 * time.Millisecond)

	var auditActorId uint
	require.NoError(t, db.Raw(
		"SELECT user_id FROM audits WHERE action = ? AND details LIKE ? ORDER BY id DESC LIMIT 1",
		"operation", "%"+op.Name+"%",
	).Scan(&auditActorId).Error)

	assert.Equal(t, actor.ID, auditActorId, "audit line must credit the person who archived the operation")
	assert.NotEqual(t, creator.ID, auditActorId, "audit line must NOT credit the operation's original creator")
}
