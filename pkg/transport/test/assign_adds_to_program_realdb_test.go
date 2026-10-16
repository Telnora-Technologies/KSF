package test

// Proves the one-step assign: a Lead picks a Coordinator or Conductor who holds
// the role but is not on the program's team yet, and the person is added to the
// team and assigned in the same step. Real local MySQL, same as the other
// transport tests. Everything created here is named zz_ and removed after.

import (
	"fmt"
	"testing"
	"time"

	transportModel "github.com/ksf-service/pkg/transport/model"
	"github.com/ksf-service/pkg/transport/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

type assignFixture struct {
	db       *gorm.DB
	program  transportModel.TransportProgram
	route    transportModel.TransportRoute
	lead     userModel.Users
	plain    userModel.Users // dispatcher: on the program, not Admin/Lead
	coord    userModel.Users // holds Coordinator, not on the program
	cond     userModel.Users // holds Conductor, not on the program
	noRole   userModel.Users // holds nothing
	onTeam   userModel.Users // coordinator already on the program
	userIDs  []uint
	roleRows map[userModel.Role]uint
}

func setupAssignFixture(t *testing.T) *assignFixture {
	db := setupRealDB(t)
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{},
		&transportModel.TransportProgram{}, &transportModel.TransportRoute{},
		&transportModel.TransportProgramStaff{}, &transportModel.RouteCoordinator{},
		&transportModel.RouteConductor{}, &transportModel.TransportOperationsLog{},
	))
	f := &assignFixture{db: db, roleRows: map[userModel.Role]uint{}}
	for _, r := range []userModel.Role{
		userModel.ROLE_TRANSPORT_LEAD, userModel.ROLE_TRANSPORT_COORDINATOR,
		userModel.ROLE_TRANSPORT_CONDUCTOR, userModel.ROLE_TRANSPORT_DISPATCHER,
	} {
		row := userModel.Roles{Name: r}
		require.NoError(t, db.Where("name = ?", r).FirstOrCreate(&row).Error)
		f.roleRows[r] = row.ID
	}
	mk := func(tag string, roles ...userModel.Role) userModel.Users {
		u := userModel.Users{
			Firstname: "AA", Lastname: tag,
			UserName: fmt.Sprintf("zz_aa_%s_%d", tag, time.Now().UnixNano()),
			Password: "not-a-real-hash", Contact: "0000000000",
			Status: userModel.USER_STATUS_ACTIVE,
		}
		require.NoError(t, db.Create(&u).Error)
		f.userIDs = append(f.userIDs, u.ID)
		for _, r := range roles {
			rid := f.roleRows[r]
			require.NoError(t, db.Create(&userModel.UserRoles{RoleID: &rid, UserId: u.ID}).Error)
		}
		require.NoError(t, u.GetRoles())
		return u
	}
	f.lead = mk("lead", userModel.ROLE_TRANSPORT_LEAD)
	f.plain = mk("plain", userModel.ROLE_TRANSPORT_DISPATCHER)
	f.coord = mk("coord", userModel.ROLE_TRANSPORT_COORDINATOR)
	f.cond = mk("cond", userModel.ROLE_TRANSPORT_CONDUCTOR)
	f.noRole = mk("norole")
	f.onTeam = mk("onteam", userModel.ROLE_TRANSPORT_COORDINATOR)

	f.program = transportModel.TransportProgram{
		Name: "zz_aa_program", VenueName: "V", VenueAddress: "A",
		PickupWindow: "08:00-09:00", ReturnWindow: "17:00-18:00",
		ProgramDate: time.Now(), CreatorId: f.lead.ID,
	}
	require.NoError(t, db.Create(&f.program).Error)
	f.route = transportModel.TransportRoute{
		Name: "zz_aa_route", ProgramID: f.program.ID,
		MeetingPointAddress: "M", PickupTimeWindow: "08:00-09:00", CreatorId: f.lead.ID,
	}
	require.NoError(t, db.Create(&f.route).Error)
	for _, s := range []struct {
		u userModel.Users
		r userModel.Role
	}{{f.plain, userModel.ROLE_TRANSPORT_DISPATCHER}, {f.onTeam, userModel.ROLE_TRANSPORT_COORDINATOR}} {
		require.NoError(t, db.Create(&transportModel.TransportProgramStaff{
			ProgramID: f.program.ID, UserID: s.u.ID, Role: string(s.r), AddedBy: f.lead.ID,
		}).Error)
	}

	t.Cleanup(func() {
		time.Sleep(300 * time.Millisecond)
		db.Exec("DELETE FROM route_conductors WHERE route_id = ?", f.route.ID)
		db.Exec("DELETE FROM route_coordinators WHERE route_id = ?", f.route.ID)
		db.Where("program_id = ?", f.program.ID).Delete(&transportModel.TransportProgramStaff{})
		db.Unscoped().Delete(&f.route)
		db.Unscoped().Delete(&f.program)
		for _, id := range f.userIDs {
			db.Exec("DELETE FROM transport_operations_logs WHERE user_id = ?", id)
			db.Exec("DELETE FROM user_roles WHERE user_id = ?", id)
			db.Exec("DELETE FROM audits WHERE user_id = ?", id)
		}
		db.Unscoped().Delete(&userModel.Users{}, f.userIDs)
	})
	return f
}

func (f *assignFixture) staffRows(userID uint, role userModel.Role) int64 {
	var n int64
	f.db.Model(&transportModel.TransportProgramStaff{}).
		Where("program_id = ? AND user_id = ? AND role = ?", f.program.ID, userID, string(role)).Count(&n)
	return n
}

func TestAssignCoordinator_AddsHolderToProgramTeam(t *testing.T) {
	f := setupAssignFixture(t)

	require.NoError(t, usecase.AssignCoordinator(f.route.ID, f.coord.ID, f.lead))
	assert.Equal(t, int64(1), f.staffRows(f.coord.ID, userModel.ROLE_TRANSPORT_COORDINATOR), "joined the program team")

	// Assigning again (or someone already on the team) never doubles the team row.
	require.NoError(t, usecase.AssignCoordinator(f.route.ID, f.coord.ID, f.lead))
	assert.Equal(t, int64(1), f.staffRows(f.coord.ID, userModel.ROLE_TRANSPORT_COORDINATOR))
	require.NoError(t, usecase.AssignCoordinator(f.route.ID, f.onTeam.ID, f.lead))
	assert.Equal(t, int64(1), f.staffRows(f.onTeam.ID, userModel.ROLE_TRANSPORT_COORDINATOR))
}

func TestAssignCoordinator_RefusesPersonWithoutTheRole(t *testing.T) {
	f := setupAssignFixture(t)
	err := usecase.AssignCoordinator(f.route.ID, f.noRole.ID, f.lead)
	require.Error(t, err)
	assert.Equal(t, "selected user is not a coordinator on this transport program", err.Error())
	assert.Equal(t, int64(0), f.staffRows(f.noRole.ID, userModel.ROLE_TRANSPORT_COORDINATOR))

	// A conductor is not a coordinator.
	err = usecase.AssignCoordinator(f.route.ID, f.cond.ID, f.lead)
	require.Error(t, err)
	assert.Equal(t, int64(0), f.staffRows(f.cond.ID, userModel.ROLE_TRANSPORT_COORDINATOR))
}

func TestAssignCoordinator_NonLeadCannotAddAnyone(t *testing.T) {
	f := setupAssignFixture(t)
	err := usecase.AssignCoordinator(f.route.ID, f.coord.ID, f.plain)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "only an Admin or a Transport Lead")
	assert.Equal(t, int64(0), f.staffRows(f.coord.ID, userModel.ROLE_TRANSPORT_COORDINATOR))

	// M&E alone is refused before anything happens.
	me := userModel.Users{}
	me.ID = 0
	me.Roles = []userModel.UserRoles{{Role: &userModel.Roles{Name: userModel.ROLE_MONITORING}}}
	require.Error(t, usecase.AssignCoordinator(f.route.ID, f.coord.ID, me))
	assert.Equal(t, int64(0), f.staffRows(f.coord.ID, userModel.ROLE_TRANSPORT_COORDINATOR))
}

func TestAssignCoordinator_FailureLeavesNoTeamRow(t *testing.T) {
	f := setupAssignFixture(t)
	// An acting Admin that does not exist in the users table: the team row
	// can be written, but the route assignment is refused by the database.
	ghost := userModel.Users{}
	ghost.ID = 987654321
	ghost.Roles = []userModel.UserRoles{{Role: &userModel.Roles{Name: userModel.ROLE_ADMIN}}}
	require.Error(t, usecase.AssignCoordinator(f.route.ID, f.coord.ID, ghost))
	assert.Equal(t, int64(0), f.staffRows(f.coord.ID, userModel.ROLE_TRANSPORT_COORDINATOR), "team row must be taken back")
}

func TestAssignConductor_AddsHolderAndRefusesOthers(t *testing.T) {
	f := setupAssignFixture(t)
	req := transportModel.AssignRouteConductorRequest{ConductorID: f.cond.ID}

	require.NoError(t, usecase.AssignConductorToRoute(f.route.ID, req, f.lead))
	assert.Equal(t, int64(1), f.staffRows(f.cond.ID, userModel.ROLE_TRANSPORT_CONDUCTOR))
	// Already rostered: refused as before, and still only one team row.
	require.Error(t, usecase.AssignConductorToRoute(f.route.ID, req, f.lead))
	assert.Equal(t, int64(1), f.staffRows(f.cond.ID, userModel.ROLE_TRANSPORT_CONDUCTOR))

	err := usecase.AssignConductorToRoute(f.route.ID, transportModel.AssignRouteConductorRequest{ConductorID: f.noRole.ID}, f.lead)
	require.Error(t, err)
	assert.Equal(t, "selected user is not a conductor on this transport program", err.Error())

	err = usecase.AssignConductorToRoute(f.route.ID, transportModel.AssignRouteConductorRequest{ConductorID: f.coord.ID}, f.plain)
	require.Error(t, err)
	assert.Equal(t, int64(0), f.staffRows(f.coord.ID, userModel.ROLE_TRANSPORT_CONDUCTOR))
}

func TestAssignConductor_FailureLeavesNoTeamRow(t *testing.T) {
	f := setupAssignFixture(t)
	ghost := userModel.Users{}
	ghost.ID = 987654321
	ghost.Roles = []userModel.UserRoles{{Role: &userModel.Roles{Name: userModel.ROLE_ADMIN}}}
	require.Error(t, usecase.AssignConductorToRoute(f.route.ID, transportModel.AssignRouteConductorRequest{ConductorID: f.cond.ID}, ghost))
	assert.Equal(t, int64(0), f.staffRows(f.cond.ID, userModel.ROLE_TRANSPORT_CONDUCTOR))
}

func TestEligiblePickers_StaffFirstThenPool(t *testing.T) {
	f := setupAssignFixture(t)

	people, err := usecase.GetProgramEligibleCoordinators(f.program.ID, f.lead)
	require.NoError(t, err)
	var order []uint
	seenOnTeam, seenPool := false, false
	for _, p := range people {
		order = append(order, p.ID)
		switch p.ID {
		case f.onTeam.ID:
			assert.True(t, p.OnProgram)
			seenOnTeam = true
			assert.False(t, seenPool, "program staff come before everyone else")
		case f.coord.ID:
			assert.False(t, p.OnProgram)
			seenPool = true
		case f.noRole.ID, f.cond.ID, f.lead.ID:
			t.Errorf("person %d does not hold the Coordinator role", p.ID)
		}
	}
	assert.True(t, seenOnTeam && seenPool, "both groups listed: %v", order)

	// Someone who only works the program (not Admin/Lead) sees just the team.
	people, err = usecase.GetProgramEligibleCoordinators(f.program.ID, f.plain)
	require.NoError(t, err)
	for _, p := range people {
		assert.True(t, p.OnProgram)
		assert.NotEqual(t, f.coord.ID, p.ID)
	}

	// Conductors: Lead sees the pool person, flagged as not yet on the program.
	people, err = usecase.GetProgramEligibleConductors(f.program.ID, f.lead)
	require.NoError(t, err)
	found := false
	for _, p := range people {
		if p.ID == f.cond.ID {
			found = true
			assert.False(t, p.OnProgram)
		}
	}
	assert.True(t, found)

	// After the assign, the person is on the program in the list.
	require.NoError(t, usecase.AssignConductorToRoute(f.route.ID, transportModel.AssignRouteConductorRequest{ConductorID: f.cond.ID}, f.lead))
	people, err = usecase.GetProgramEligibleConductors(f.program.ID, f.lead)
	require.NoError(t, err)
	for _, p := range people {
		if p.ID == f.cond.ID {
			assert.True(t, p.OnProgram)
		}
	}
}
