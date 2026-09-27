package usecase

// E6c: real tests for SetRosterLead and IsRosterLeadOfReporter (tracker row
// 11 of the original 15) - team-lead roster powers, genuinely untested
// before this (roster_audit_test.go in this same package only covers the
// pure rosterAuditText helper). IsRosterLeadOfReporter in particular decides
// who may act on someone else's incident report (authorizeCloseIncident,
// EscalateIncidentToQRF) - a wrong answer here silently grants or denies
// real incident authority. Uses an in-memory sqlite database, the same
// pattern already established elsewhere in this session (get_roles_test.go,
// can_create_group_test.go).

import (
	"testing"

	"github.com/ksf-service/config/database"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	"github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func setupRosterLeadTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{},
		&operationsModel.Operations{}, &model.SpecialRoleAssignment{},
	))
	// SetRosterLead opens its own transaction internally, which can pull a
	// second connection from the pool once the first is returned - and a
	// second connection to ":memory:" is otherwise a completely separate,
	// never-migrated database. Pinning the pool to one connection is the
	// standard fix for this well-known GORM+SQLite-in-memory gotcha.
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	database.SetTestDB(db)
	return db
}

func seedRosterUser(t *testing.T, db *gorm.DB, username string) userModel.Users {
	t.Helper()
	user := userModel.Users{Firstname: "Z", Lastname: username, UserName: username, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&user).Error)
	return user
}

func seedRosterOperation(t *testing.T, db *gorm.DB, status string, creatorID uint) operationsModel.Operations {
	t.Helper()
	op := operationsModel.Operations{Name: "Op " + status, Venue: "v", EventDate: "2026-01-01", Status: status, CreatorId: creatorID}
	require.NoError(t, db.Create(&op).Error)
	return op
}

func seedRosterAssignment(t *testing.T, db *gorm.DB, role model.SpecialRole, userID, opID, assignedByID uint, isLead bool) model.SpecialRoleAssignment {
	t.Helper()
	a := model.SpecialRoleAssignment{Role: role, UserID: userID, OperationID: opID, AssignedByID: assignedByID, IsLead: isLead}
	require.NoError(t, db.Create(&a).Error)
	return a
}

func adminActorForRoster() userModel.Users {
	return userModel.Users{ID: 1000, Roles: []userModel.UserRoles{
		{Role: &userModel.Roles{Name: userModel.ROLE_ADMIN}},
	}}
}

func TestSetRosterLead_MarksExactlyOneLeadPerRoleGroup(t *testing.T) {
	db := setupRosterLeadTestDB(t)
	admin := seedRosterUser(t, db, "admin1")
	alice := seedRosterUser(t, db, "alice_lead")
	bob := seedRosterUser(t, db, "bob_lead")
	op := seedRosterOperation(t, db, operationsModel.OperationStatusActive, admin.ID)
	aliceRow := seedRosterAssignment(t, db, "access_control", alice.ID, op.ID, admin.ID, true)
	bobRow := seedRosterAssignment(t, db, "access_control", bob.ID, op.ID, admin.ID, false)

	_, err := SetRosterLead(bobRow.ID, adminActorForRoster())
	require.NoError(t, err)

	var aliceReread, bobReread model.SpecialRoleAssignment
	require.NoError(t, db.First(&aliceReread, aliceRow.ID).Error)
	require.NoError(t, db.First(&bobReread, bobRow.ID).Error)
	require.False(t, aliceReread.IsLead, "the previous lead must be un-marked")
	require.True(t, bobReread.IsLead, "the newly designated lead must be marked")
}

func TestSetRosterLead_DoesNotAffectADifferentRoleGroup(t *testing.T) {
	db := setupRosterLeadTestDB(t)
	admin := seedRosterUser(t, db, "admin2")
	alice := seedRosterUser(t, db, "alice_ac")
	carol := seedRosterUser(t, db, "carol_qrf")
	op := seedRosterOperation(t, db, operationsModel.OperationStatusActive, admin.ID)
	acRow := seedRosterAssignment(t, db, "access_control", alice.ID, op.ID, admin.ID, true)
	qrfRow := seedRosterAssignment(t, db, "quick_response", carol.ID, op.ID, admin.ID, false)

	_, err := SetRosterLead(qrfRow.ID, adminActorForRoster())
	require.NoError(t, err)

	var acReread model.SpecialRoleAssignment
	require.NoError(t, db.First(&acReread, acRow.ID).Error)
	require.True(t, acReread.IsLead, "a different role group on the same operation must be completely unaffected")
}

func TestSetRosterLead_RefusedForNonAdmin(t *testing.T) {
	db := setupRosterLeadTestDB(t)
	admin := seedRosterUser(t, db, "admin3")
	alice := seedRosterUser(t, db, "alice3")
	op := seedRosterOperation(t, db, operationsModel.OperationStatusActive, admin.ID)
	row := seedRosterAssignment(t, db, "access_control", alice.ID, op.ID, admin.ID, false)

	plainActor := userModel.Users{ID: 2000}
	_, err := SetRosterLead(row.ID, plainActor)

	require.Error(t, err)
	require.Contains(t, err.Error(), "only an admin can manage")
}

func TestSetRosterLead_RefusedOnEndedOperation(t *testing.T) {
	db := setupRosterLeadTestDB(t)
	admin := seedRosterUser(t, db, "admin4")
	alice := seedRosterUser(t, db, "alice4")
	op := seedRosterOperation(t, db, operationsModel.OperationStatusCompleted, admin.ID)
	row := seedRosterAssignment(t, db, "access_control", alice.ID, op.ID, admin.ID, false)

	_, err := SetRosterLead(row.ID, adminActorForRoster())

	require.Error(t, err)
	require.Contains(t, err.Error(), "already ended")
}

func TestIsRosterLeadOfReporter_TrueWhenActorLeadsTheReportersRoleOnAnActiveOperation(t *testing.T) {
	db := setupRosterLeadTestDB(t)
	admin := seedRosterUser(t, db, "admin5")
	lead := seedRosterUser(t, db, "lead5")
	reporter := seedRosterUser(t, db, "reporter5")
	op := seedRosterOperation(t, db, operationsModel.OperationStatusActive, admin.ID)
	seedRosterAssignment(t, db, "access_control", lead.ID, op.ID, admin.ID, true)
	seedRosterAssignment(t, db, "access_control", reporter.ID, op.ID, admin.ID, false)

	is, err := IsRosterLeadOfReporter(op.ID, lead.ID, reporter.ID)

	require.NoError(t, err)
	require.True(t, is)
}

func TestIsRosterLeadOfReporter_FalseWhenTheOperationHasEnded(t *testing.T) {
	db := setupRosterLeadTestDB(t)
	admin := seedRosterUser(t, db, "admin6")
	lead := seedRosterUser(t, db, "lead6")
	reporter := seedRosterUser(t, db, "reporter6")
	op := seedRosterOperation(t, db, operationsModel.OperationStatusCompleted, admin.ID)
	seedRosterAssignment(t, db, "access_control", lead.ID, op.ID, admin.ID, true)
	seedRosterAssignment(t, db, "access_control", reporter.ID, op.ID, admin.ID, false)

	is, err := IsRosterLeadOfReporter(op.ID, lead.ID, reporter.ID)

	require.NoError(t, err)
	require.False(t, is, "a team lead's authority must end the moment the operation is no longer active")
}

func TestIsRosterLeadOfReporter_FalseWhenActorIsNotTheDesignatedLead(t *testing.T) {
	db := setupRosterLeadTestDB(t)
	admin := seedRosterUser(t, db, "admin7")
	notLead := seedRosterUser(t, db, "notlead7")
	reporter := seedRosterUser(t, db, "reporter7")
	op := seedRosterOperation(t, db, operationsModel.OperationStatusActive, admin.ID)
	seedRosterAssignment(t, db, "access_control", notLead.ID, op.ID, admin.ID, false)
	seedRosterAssignment(t, db, "access_control", reporter.ID, op.ID, admin.ID, false)

	is, err := IsRosterLeadOfReporter(op.ID, notLead.ID, reporter.ID)

	require.NoError(t, err)
	require.False(t, is)
}

func TestIsRosterLeadOfReporter_FalseWhenLeadsADifferentRoleThanTheReporter(t *testing.T) {
	db := setupRosterLeadTestDB(t)
	admin := seedRosterUser(t, db, "admin8")
	acLead := seedRosterUser(t, db, "aclead8")
	qrfReporter := seedRosterUser(t, db, "qrfreporter8")
	op := seedRosterOperation(t, db, operationsModel.OperationStatusActive, admin.ID)
	seedRosterAssignment(t, db, "access_control", acLead.ID, op.ID, admin.ID, true)
	seedRosterAssignment(t, db, "quick_response", qrfReporter.ID, op.ID, admin.ID, false)

	is, err := IsRosterLeadOfReporter(op.ID, acLead.ID, qrfReporter.ID)

	require.NoError(t, err)
	require.False(t, is, "leading access_control must not grant authority over a quick_response reporter")
}
