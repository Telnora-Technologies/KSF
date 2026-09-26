package usecase

import (
	"testing"

	"github.com/ksf-service/config/database"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	specialRolesModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

// C2c: a currently-active Team Lead now gets the same group-chat privilege a
// permanent Unit Head has (previously Team Lead was left out entirely). Proves
// the new branch against a real (in-memory) database - GetRoles/addRosterRoles
// and IsCurrentlyATeamLead all run their real queries, nothing stubbed.
func TestCanCreateGroup_TeamLead(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{},
		&userModel.Roles{},
		&userModel.UserRoles{},
		&operationsModel.Operations{},
		&specialRolesModel.SpecialRoleAssignment{},
	))
	database.SetTestDB(db)

	admin := userModel.Users{ID: 1, Firstname: "Admin", Lastname: "U", UserName: "admin_u", Contact: "1"}
	require.NoError(t, db.Create(&admin).Error)
	teamLead := userModel.Users{ID: 2, Firstname: "Lead", Lastname: "U", UserName: "lead_u", Contact: "2"}
	require.NoError(t, db.Create(&teamLead).Error)
	plain := userModel.Users{ID: 3, Firstname: "Plain", Lastname: "U", UserName: "plain_u", Contact: "3"}
	require.NoError(t, db.Create(&plain).Error)

	op := operationsModel.Operations{Name: "Op", Venue: "v", EventDate: "2026-01-01", Status: operationsModel.OperationStatusActive, CreatorId: admin.ID}
	require.NoError(t, db.Create(&op).Error)
	require.NoError(t, db.Create(&specialRolesModel.SpecialRoleAssignment{
		Role: "logistics", UserID: teamLead.ID, OperationID: op.ID, AssignedByID: admin.ID, IsLead: true,
	}).Error)

	t.Run("a currently active team lead can create a group", func(t *testing.T) {
		assert.True(t, canCreateGroup(teamLead))
	})

	t.Run("a plain user with no role and no leadership cannot", func(t *testing.T) {
		assert.False(t, canCreateGroup(plain))
	})
}
