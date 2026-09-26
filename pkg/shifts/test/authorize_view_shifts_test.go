package test

import (
	"fmt"
	"testing"

	"github.com/ksf-service/config/database"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	"github.com/ksf-service/pkg/shifts/model"
	"github.com/ksf-service/pkg/shifts/usecase"
	specialRolesModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

// setupOpsTestDB is setupTestDB (shifts_test.go) plus operations, needed for
// the team-lead scoping scenarios below. A shared-cache DSN (rather than a
// plain ":memory:") keeps every pooled connection pointed at the same
// in-memory database - see the same fix and its full explanation in this
// file's own history, where a plain ":memory:" DSN intermittently handed a
// real query a second, empty connection that never saw AutoMigrate's tables.
func setupOpsTestDB(t *testing.T) *gorm.DB {
	dsn := fmt.Sprintf("file:%s?mode=memory&cache=shared", t.Name())
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{},
		&model.Shift{},
		&specialRolesModel.SpecialRoleAssignment{},
		&operationsModel.Operations{},
	))
	database.SetTestDB(db)
	return db
}

// G7/C2c: AuthorizeViewShifts replaced a check that let anyone holding the
// (now retired) Unit Head role view ANY employee's shifts org-wide. Proves
// the real replacement: always your own; otherwise Admin, or actually scoped
// via a team you lead — never a stranger.
func TestAuthorizeViewShifts(t *testing.T) {
	db := setupOpsTestDB(t)

	admin := createTestUser(t, db, 1, "Admin")
	admin.Roles = []userModel.UserRoles{{Role: &userModel.Roles{Name: userModel.ROLE_ADMIN}}}

	stranger := createTestUser(t, db, 4, "Stranger")
	teamLead := createTestUser(t, db, 5, "TeamLead")
	teamMember := createTestUser(t, db, 6, "TeamMember")

	op := operationsModel.Operations{Name: "Test Op", Venue: "v", EventDate: "2026-01-01", Status: operationsModel.OperationStatusActive, CreatorId: admin.ID}
	require.NoError(t, db.Create(&op).Error)
	require.NoError(t, db.Create(&specialRolesModel.SpecialRoleAssignment{
		Role: "logistics", UserID: teamLead.ID, OperationID: op.ID, AssignedByID: admin.ID, IsLead: true,
	}).Error)
	require.NoError(t, db.Create(&specialRolesModel.SpecialRoleAssignment{
		Role: "logistics", UserID: teamMember.ID, OperationID: op.ID, AssignedByID: admin.ID, IsLead: false,
	}).Error)

	t.Run("anyone may always view their own shifts", func(t *testing.T) {
		assert.NoError(t, usecase.AuthorizeViewShifts(*stranger, stranger.ID))
	})

	t.Run("admin may view anyone's shifts", func(t *testing.T) {
		assert.NoError(t, usecase.AuthorizeViewShifts(*admin, stranger.ID))
	})

	t.Run("a stranger may not view someone else's shifts", func(t *testing.T) {
		assert.Error(t, usecase.AuthorizeViewShifts(*stranger, teamMember.ID))
	})

	t.Run("a team lead may view their own team's member shifts", func(t *testing.T) {
		assert.NoError(t, usecase.AuthorizeViewShifts(*teamLead, teamMember.ID))
	})

	t.Run("a team lead may NOT view a stranger's shifts outside their team", func(t *testing.T) {
		assert.Error(t, usecase.AuthorizeViewShifts(*teamLead, stranger.ID))
	})
}
