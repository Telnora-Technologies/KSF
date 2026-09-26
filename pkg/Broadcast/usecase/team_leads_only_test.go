package usecase

import (
	"fmt"
	"testing"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/Broadcast/model"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	specialRolesModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

// C2c: "team_leads_only" is the Team Lead equivalent of "unit_heads_only",
// but standalone rather than nested inside a unit target - a Team Lead isn't
// scoped to any one unit, so it must resolve to every currently active team
// lead org-wide on its own. Proves the real resolver against a real
// (in-memory) database: reaches every current team lead, never a plain
// team member or someone who used to lead but no longer does (their
// operation ended), and a currently-active team lead viewing their own
// broadcasts is actually shown one sent this way.
func setupTeamLeadsOnlyTestDB(t *testing.T) *gorm.DB {
	dsn := fmt.Sprintf("file:%s?mode=memory&cache=shared", t.Name())
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{},
		&operationsModel.Operations{},
		&specialRolesModel.SpecialRoleAssignment{},
		&model.Broadcast{},
		&model.BroadcastTarget{},
	))
	database.SetTestDB(db)
	return db
}

func mkBroadcastUser(t *testing.T, db *gorm.DB, id uint, name string) userModel.Users {
	u := userModel.Users{ID: id, UserName: name, Firstname: name, Lastname: "U", Contact: name}
	require.NoError(t, db.Create(&u).Error)
	return u
}

func TestResolveRecipientUserIds_TeamLeadsOnly(t *testing.T) {
	db := setupTeamLeadsOnlyTestDB(t)

	admin := mkBroadcastUser(t, db, 1, "admin")
	activeLead := mkBroadcastUser(t, db, 2, "active_lead")
	teamMember := mkBroadcastUser(t, db, 3, "team_member")
	endedOpLead := mkBroadcastUser(t, db, 4, "ended_op_lead")

	activeOp := operationsModel.Operations{Name: "Active Op", Venue: "v", EventDate: "2026-01-01", Status: operationsModel.OperationStatusActive, CreatorId: admin.ID}
	require.NoError(t, db.Create(&activeOp).Error)
	endedOp := operationsModel.Operations{Name: "Ended Op", Venue: "v", EventDate: "2026-01-01", Status: operationsModel.OperationStatusCompleted, CreatorId: admin.ID}
	require.NoError(t, db.Create(&endedOp).Error)

	require.NoError(t, db.Create(&specialRolesModel.SpecialRoleAssignment{
		Role: "logistics", UserID: activeLead.ID, OperationID: activeOp.ID, AssignedByID: admin.ID, IsLead: true,
	}).Error)
	require.NoError(t, db.Create(&specialRolesModel.SpecialRoleAssignment{
		Role: "logistics", UserID: teamMember.ID, OperationID: activeOp.ID, AssignedByID: admin.ID, IsLead: false,
	}).Error)
	require.NoError(t, db.Create(&specialRolesModel.SpecialRoleAssignment{
		Role: "logistics", UserID: endedOpLead.ID, OperationID: endedOp.ID, AssignedByID: admin.ID, IsLead: true,
	}).Error)

	broadcast := model.Broadcast{
		Title: "Command notice", Type: "text", Message: "test", CreatorId: admin.ID,
		Targets: []model.BroadcastTarget{{TeamLeadsOnly: true}},
	}
	require.NoError(t, db.Create(&broadcast).Error)

	ids := resolveRecipientUserIds(broadcast)

	assert.Contains(t, ids, activeLead.ID, "a currently active team lead must be reached")
	assert.NotContains(t, ids, teamMember.ID, "a plain team member must not be reached")
	assert.NotContains(t, ids, endedOpLead.ID, "a lead of an ENDED operation must not be reached")

	t.Run("GetBroadcast shows it to the active team lead", func(t *testing.T) {
		activeLead.Roles = nil
		broadcasts, err := GetBroadcast(activeLead)
		require.NoError(t, err)
		found := false
		for _, b := range broadcasts {
			if b.ID == broadcast.ID {
				found = true
			}
		}
		assert.True(t, found, "the active team lead must see this broadcast in their own list")
	})

	t.Run("GetBroadcast hides it from a plain team member", func(t *testing.T) {
		teamMember.Roles = nil
		broadcasts, err := GetBroadcast(teamMember)
		require.NoError(t, err)
		for _, b := range broadcasts {
			assert.NotEqual(t, broadcast.ID, b.ID, "a plain team member must not see a team-leads-only broadcast")
		}
	})
}
