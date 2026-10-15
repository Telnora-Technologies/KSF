package usecase

// The M&E / Admin "My Team" overview: the M&E team itself, plus every team on every
// running operation (Gideon on their own, each roster role with its team lead first).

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

func oversightUser(t *testing.T, db *gorm.DB, name string, role userModel.Role) userModel.Users {
	t.Helper()
	u := userModel.Users{Firstname: name, Lastname: "X", UserName: name, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&u).Error)
	if role != "" {
		r := userModel.Roles{}
		require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
		require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
	}
	return u
}

func TestOversight_MonitoringTeamAndOperationTeams(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &operationsModel.Operations{}, &model.SpecialRoleAssignment{}))
	database.SetTestDB(db)

	me1 := oversightUser(t, db, "Mia", userModel.ROLE_MONITORING)
	me2 := oversightUser(t, db, "Ben", userModel.ROLE_MONITORING)
	oversightUser(t, db, "Admin", userModel.ROLE_ADMIN) // not M&E
	gideon := oversightUser(t, db, "Gid", userModel.ROLE_GIDEON)
	lead := oversightUser(t, db, "Lead", "")
	member := oversightUser(t, db, "Mem", "")
	stranger := oversightUser(t, db, "Stranger", "")

	running := operationsModel.Operations{Name: "Running Op", Status: operationsModel.OperationStatusActive, GideonId: gideon.ID}
	require.NoError(t, db.Create(&running).Error)
	ended := operationsModel.Operations{Name: "Ended Op", Status: "completed"}
	require.NoError(t, db.Create(&ended).Error)
	require.NoError(t, db.Create(&model.SpecialRoleAssignment{OperationID: running.ID, UserID: member.ID, Role: "surveillance"}).Error)
	require.NoError(t, db.Create(&model.SpecialRoleAssignment{OperationID: running.ID, UserID: lead.ID, Role: "surveillance", IsLead: true}).Error)
	require.NoError(t, db.Create(&model.SpecialRoleAssignment{OperationID: ended.ID, UserID: stranger.ID, Role: "surveillance"}).Error)

	team, err := GetMonitoringTeam()
	require.NoError(t, err)
	require.Len(t, team, 2, "only the two M&E accounts, not Admin or anyone else")
	ids := map[uint]bool{team[0].UserID: true, team[1].UserID: true}
	require.True(t, ids[me1.ID] && ids[me2.ID])

	groups, err := GetOversightTeams(userModel.Users{})
	require.NoError(t, err)
	require.Len(t, groups, 2, "the Gideon's own group and the surveillance team, on the running operation only")
	require.Equal(t, "gideon", groups[0].Role)
	require.Equal(t, gideon.ID, groups[0].Members[0].UserID)
	require.Equal(t, "surveillance", groups[1].Role)
	require.Len(t, groups[1].Members, 2)
	require.True(t, groups[1].Members[0].IsLead, "the team lead is listed first")
	require.Equal(t, lead.ID, groups[1].Members[0].UserID)
	for _, g := range groups {
		require.Equal(t, running.ID, g.OperationID, "teams on an ended operation never appear")
	}
}

// An M&E-only account gets no Transport data in the overview. Admin, and anyone who also holds a Transport role,
// still see the transport teams.
func TestOversight_TransportTeamsHiddenFromMonitoringOnly(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &operationsModel.Operations{}, &model.SpecialRoleAssignment{}))
	database.SetTestDB(db)

	meUser := oversightUser(t, db, "Mia", userModel.ROLE_MONITORING)
	adminUser := oversightUser(t, db, "Ada", userModel.ROLE_ADMIN)
	driver := oversightUser(t, db, "Dan", "")
	scout := oversightUser(t, db, "Sue", "")
	running := operationsModel.Operations{Name: "Running Op", Status: operationsModel.OperationStatusActive}
	require.NoError(t, db.Create(&running).Error)
	require.NoError(t, db.Create(&model.SpecialRoleAssignment{OperationID: running.ID, UserID: driver.ID, Role: "transport_driver"}).Error)
	require.NoError(t, db.Create(&model.SpecialRoleAssignment{OperationID: running.ID, UserID: scout.ID, Role: "surveillance"}).Error)

	load := func(u userModel.Users) userModel.Users {
		require.NoError(t, u.GetRoles())
		return u
	}
	rolesOf := func(groups []OversightGroup) []string {
		out := []string{}
		for _, g := range groups {
			out = append(out, g.Role)
		}
		return out
	}

	groups, err := GetOversightTeams(load(meUser))
	require.NoError(t, err)
	require.Equal(t, []string{"surveillance"}, rolesOf(groups), "M&E only: no transport team")

	groups, err = GetOversightTeams(load(adminUser))
	require.NoError(t, err)
	require.ElementsMatch(t, []string{"surveillance", "transport_driver"}, rolesOf(groups), "Admin sees everything")

	// M&E who is also in a Transport role is decided by the transport role.
	r := userModel.Roles{}
	require.NoError(t, db.Where("name = ?", string(userModel.ROLE_TRANSPORT_LEAD)).FirstOrCreate(&r, userModel.Roles{Name: userModel.ROLE_TRANSPORT_LEAD}).Error)
	require.NoError(t, db.Create(&userModel.UserRoles{UserId: meUser.ID, RoleID: &r.ID}).Error)
	groups, err = GetOversightTeams(load(userModel.Users{ID: meUser.ID}))
	require.NoError(t, err)
	require.ElementsMatch(t, []string{"surveillance", "transport_driver"}, rolesOf(groups))
}
