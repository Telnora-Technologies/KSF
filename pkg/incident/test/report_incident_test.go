package test

// E6c: real tests for ReportIncident (tracker row 7 of the original 15) -
// the strict "no operation, no report" rule, the mass-assignment backstop
// (a client-supplied id must never let a report overwrite an existing row),
// the invalid-assignee guard, and the roster side effect (a Gideon/field
// role filing into an operation they have no explicit roster row for yet
// gets one auto-created). Genuinely untested before this - the existing
// tests in this package only cover AcceptIncident and a bare no-crash smoke
// test. Uses the same in-memory sqlite pattern already established in this
// file's own package (incident_test.go), extended with the roster table
// ReportIncident's strict-report path also needs.

import (
	"fmt"
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/incident/model"
	"github.com/ksf-service/pkg/incident/usecase"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	specialRolesModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func setupReportIncidentTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{},
		&operationsModel.Operations{},
		&model.IncidentLocation{}, &model.Incident{},
		&specialRolesModel.SpecialRoleAssignment{},
	))
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1) // see roster_lead_test.go's own note on this gotcha
	database.SetTestDB(db)
	return db
}

func seedReportUser(t *testing.T, db *gorm.DB, username string, role userModel.Role) userModel.Users {
	t.Helper()
	user := userModel.Users{Firstname: "Z", Lastname: username, UserName: username, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&user).Error)
	user.Roles = []userModel.UserRoles{{Role: &userModel.Roles{Name: role}}}
	return user
}

// testOperationCounter guarantees a unique Operations.Name even when two
// calls land close enough together that time.Now().UnixNano() alone isn't a
// reliable tiebreaker - the exact same flakiness class already documented
// and fixed in this package's own incident_test.go (createTestIncident).
var testOperationCounter int

func seedReportOperation(t *testing.T, db *gorm.DB, status string, creatorID uint) operationsModel.Operations {
	t.Helper()
	testOperationCounter++
	op := operationsModel.Operations{
		Name: fmt.Sprintf("Op %d %d", time.Now().UnixNano(), testOperationCounter), Venue: "v", EventDate: "2026-01-01",
		Status: status, CreatorId: creatorID,
	}
	require.NoError(t, db.Create(&op).Error)
	return op
}

func seedRosterRow(t *testing.T, db *gorm.DB, userID, opID uint, role specialRolesModel.SpecialRole) {
	t.Helper()
	require.NoError(t, db.Create(&specialRolesModel.SpecialRoleAssignment{
		Role: role, UserID: userID, OperationID: opID, AssignedByID: userID,
	}).Error)
}

func TestReportIncident_RefusedWhenNoActiveOperationExistsAtAll(t *testing.T) {
	db := setupReportIncidentTestDB(t)
	reporter := seedReportUser(t, db, "lone_reporter", userModel.ROLE_ACCESS_CONTROL)

	_, err := usecase.ReportIncident(model.Incident{Type: "Theft", Description: "d", Severity: "moderate"}, reporter)

	require.Error(t, err)
	require.Contains(t, err.Error(), "no active operation right now")
}

func TestReportIncident_AutoPicksTheOperationWhenRosteredOnExactlyOne(t *testing.T) {
	db := setupReportIncidentTestDB(t)
	admin := seedReportUser(t, db, "admin_r1", userModel.ROLE_ADMIN)
	reporter := seedReportUser(t, db, "single_op_reporter", userModel.ROLE_ACCESS_CONTROL)
	op := seedReportOperation(t, db, operationsModel.OperationStatusActive, admin.ID)
	seedRosterRow(t, db, reporter.ID, op.ID, specialRolesModel.SpecialRole(userModel.ROLE_ACCESS_CONTROL))

	saved, err := usecase.ReportIncident(model.Incident{Type: "Theft", Description: "d", Severity: "moderate"}, reporter)

	require.NoError(t, err)
	require.NotNil(t, saved.OperationId)
	require.Equal(t, op.ID, *saved.OperationId)
}

func TestReportIncident_RefusedWhenRosteredOnMultipleActiveOperations(t *testing.T) {
	db := setupReportIncidentTestDB(t)
	admin := seedReportUser(t, db, "admin_r2", userModel.ROLE_ADMIN)
	reporter := seedReportUser(t, db, "multi_op_reporter", userModel.ROLE_ACCESS_CONTROL)
	opA := seedReportOperation(t, db, operationsModel.OperationStatusActive, admin.ID)
	opB := seedReportOperation(t, db, operationsModel.OperationStatusActive, admin.ID)
	seedRosterRow(t, db, reporter.ID, opA.ID, specialRolesModel.SpecialRole(userModel.ROLE_ACCESS_CONTROL))
	seedRosterRow(t, db, reporter.ID, opB.ID, specialRolesModel.SpecialRole(userModel.ROLE_ACCESS_CONTROL))

	_, err := usecase.ReportIncident(model.Incident{Type: "Theft", Description: "d", Severity: "moderate"}, reporter)

	require.Error(t, err)
	require.Contains(t, err.Error(), "choose which operation")
}

func TestReportIncident_IgnoresAClientSuppliedID(t *testing.T) {
	db := setupReportIncidentTestDB(t)
	admin := seedReportUser(t, db, "admin_r3", userModel.ROLE_ADMIN)
	reporter := seedReportUser(t, db, "id_spoof_reporter", userModel.ROLE_ACCESS_CONTROL)
	op := seedReportOperation(t, db, operationsModel.OperationStatusActive, admin.ID)
	seedRosterRow(t, db, reporter.ID, op.ID, specialRolesModel.SpecialRole(userModel.ROLE_ACCESS_CONTROL))
	existing := createTestIncident(t, db, false, 0)

	saved, err := usecase.ReportIncident(model.Incident{ID: existing.ID, Type: "Theft", Description: "spoofed", Severity: "moderate"}, reporter)

	require.NoError(t, err)
	require.NotEqual(t, existing.ID, saved.ID, "a client-supplied id must never make this a save-over of an existing report")

	var untouched model.Incident
	require.NoError(t, db.First(&untouched, existing.ID).Error)
	require.NotEqual(t, "spoofed", untouched.Description, "the pre-existing report must be completely untouched")
}

func TestReportIncident_RefusesAnInvalidAssignee(t *testing.T) {
	db := setupReportIncidentTestDB(t)
	admin := seedReportUser(t, db, "admin_r4", userModel.ROLE_ADMIN)
	reporter := seedReportUser(t, db, "assignee_reporter", userModel.ROLE_ACCESS_CONTROL)
	op := seedReportOperation(t, db, operationsModel.OperationStatusActive, admin.ID)
	seedRosterRow(t, db, reporter.ID, op.ID, specialRolesModel.SpecialRole(userModel.ROLE_ACCESS_CONTROL))

	_, err := usecase.ReportIncident(model.Incident{
		Type: "Theft", Description: "d", Severity: "moderate", AssignedTo: 999999,
	}, reporter)

	require.Error(t, err)
	require.Contains(t, err.Error(), "invalid assignment")
}

// Owner decision, 2026-09-27: filing a report must never, by itself, put
// anyone on an operation's roster - the only way onto a roster is an Admin
// explicitly adding someone. This used to be a real, deliberate side effect
// (EnsureOperationRosterEntry, removed at the same time as this test was
// rewritten) - now proven to genuinely NOT happen, not just left untested.
func TestReportIncident_FilingAReportNeverCreatesARosterEntry(t *testing.T) {
	db := setupReportIncidentTestDB(t)
	gideon := seedReportUser(t, db, "gideon_r1", userModel.ROLE_GIDEON)
	op := seedReportOperation(t, db, operationsModel.OperationStatusActive, gideon.ID)
	require.NoError(t, db.Model(&op).Update("gideon_id", gideon.ID).Error)

	var before int64
	require.NoError(t, db.Model(&specialRolesModel.SpecialRoleAssignment{}).
		Where("user_id = ? AND operation_id = ?", gideon.ID, op.ID).Count(&before).Error)
	require.EqualValues(t, 0, before, "the Gideon must not already have an explicit roster row for their own command")

	saved, err := usecase.ReportIncident(model.Incident{Type: "Theft", Description: "d", Severity: "moderate"}, gideon)

	require.NoError(t, err)
	require.NotNil(t, saved.OperationId)
	require.Equal(t, op.ID, *saved.OperationId)

	var after int64
	require.NoError(t, db.Model(&specialRolesModel.SpecialRoleAssignment{}).
		Where("user_id = ? AND operation_id = ?", gideon.ID, op.ID).Count(&after).Error)
	require.EqualValues(t, 0, after, "filing a report must never create a roster entry - only an Admin explicitly adding someone may")
}
