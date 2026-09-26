package test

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
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

// setupTeamIncidentTestDB is setupIncidentTestDB plus special_role_assignments
// - GetIncidentsByTeamLead needs a real leader/team roster to scope against,
// which the other incident tests in this package never touch. A shared-cache
// SQLite DSN (rather than setupIncidentTestDB's plain ":memory:") keeps every
// pooled connection pointed at the same in-memory database - see the same
// fix and its full explanation in pkg/shifts/test/authorize_view_shifts_test.go,
// where a plain ":memory:" DSN intermittently handed a real query a second,
// empty connection that never saw AutoMigrate's tables.
func setupTeamIncidentTestDB(t *testing.T) *gorm.DB {
	dsn := fmt.Sprintf("file:%s?mode=memory&cache=shared", t.Name())
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{},
		&operationsModel.Operations{},
		&model.IncidentLocation{},
		&model.Incident{},
		&specialRolesModel.SpecialRoleAssignment{},
	))
	database.SetTestDB(db)
	return db
}

var teamIncidentTestCounter int

func makeIncident(t *testing.T, db *gorm.DB, creatorId uint) *model.Incident {
	teamIncidentTestCounter++
	inc := &model.Incident{
		IncidentCode: fmt.Sprintf("INC-TEAM-TEST-%d-%d", time.Now().UnixNano(), teamIncidentTestCounter),
		Type:         "Security Breach",
		Description:  "test incident",
		Severity:     "critical",
		CreatorId:    creatorId,
	}
	require.NoError(t, db.Create(inc).Error)
	return inc
}

// C2c: GetIncidentsByTeamLead is the Team Lead equivalent of
// GetIncidentsByUnitID, which only a permanent Unit Head could use before.
// Proves it against a real (in-memory) database: sees incidents filed by
// people they lead, never a stranger's, and refuses someone who isn't
// currently leading anyone at all.
func TestGetIncidentsByTeamLead(t *testing.T) {
	db := setupTeamIncidentTestDB(t)

	mkUser := func(id uint, name string) userModel.Users {
		u := userModel.Users{ID: id, UserName: name, Firstname: name, Lastname: "U", Contact: name}
		require.NoError(t, db.Create(&u).Error)
		return u
	}
	admin := mkUser(1, "admin")
	leader := mkUser(2, "leader")
	teamMember := mkUser(3, "team_member")
	stranger := mkUser(4, "stranger")
	nonLeader := mkUser(5, "non_leader")

	op := operationsModel.Operations{Name: "Op", Venue: "v", EventDate: "2026-01-01", Status: operationsModel.OperationStatusActive, CreatorId: admin.ID}
	require.NoError(t, db.Create(&op).Error)
	require.NoError(t, db.Create(&specialRolesModel.SpecialRoleAssignment{
		Role: "logistics", UserID: leader.ID, OperationID: op.ID, AssignedByID: admin.ID, IsLead: true,
	}).Error)
	require.NoError(t, db.Create(&specialRolesModel.SpecialRoleAssignment{
		Role: "logistics", UserID: teamMember.ID, OperationID: op.ID, AssignedByID: admin.ID, IsLead: false,
	}).Error)

	teamIncident := makeIncident(t, db, teamMember.ID)
	strangerIncident := makeIncident(t, db, stranger.ID)

	t.Run("a team lead sees incidents their team members filed", func(t *testing.T) {
		incidents, err := usecase.GetIncidentsByTeamLead(leader)
		require.NoError(t, err)
		ids := make([]interface{}, len(incidents))
		for i, inc := range incidents {
			ids[i] = inc.ID
		}
		assert.Contains(t, ids, teamIncident.ID)
	})

	t.Run("a team lead never sees a stranger's incident", func(t *testing.T) {
		incidents, err := usecase.GetIncidentsByTeamLead(leader)
		require.NoError(t, err)
		for _, inc := range incidents {
			assert.NotEqual(t, strangerIncident.ID, inc.ID)
		}
	})

	t.Run("someone not currently leading anyone is refused, not shown an empty list silently", func(t *testing.T) {
		_, err := usecase.GetIncidentsByTeamLead(nonLeader)
		assert.Error(t, err)
	})
}
