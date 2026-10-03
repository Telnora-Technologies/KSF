package usecase

// Team-lead chat widening (tracker: "team leads should be able to chat with
// Gideon and Admin") - chatDirectoryUserIds previously scoped a team lead to
// only their own team (teammates + anyone they lead), the same as a plain
// team member. Owner decision: a team lead should also reach up - their
// operation's Gideon and every Admin - not just down to their team. A plain
// (non-lead) team member is unaffected. Uses the same in-memory sqlite
// pattern as get_conversations_test.go.

import (
	"testing"

	"github.com/ksf-service/config/database"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	specialRolesModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func setupChatDirectoryTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{},
		&operationsModel.Operations{}, &specialRolesModel.SpecialRoleAssignment{},
	))
	database.SetTestDB(db)
	return db
}

func seedDirectoryUser(t *testing.T, db *gorm.DB, username string) userModel.Users {
	t.Helper()
	user := userModel.Users{Firstname: "Z", Lastname: username, UserName: username, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&user).Error)
	return user
}

func seedAdmin(t *testing.T, db *gorm.DB, username string) userModel.Users {
	t.Helper()
	user := seedDirectoryUser(t, db, username)
	role := userModel.Roles{Name: userModel.ROLE_ADMIN}
	require.NoError(t, db.Create(&role).Error)
	roleID := role.ID
	require.NoError(t, db.Create(&userModel.UserRoles{UserId: user.ID, RoleID: &roleID}).Error)
	return user
}

func seedActiveOperation(t *testing.T, db *gorm.DB, name string, creatorID, gideonID uint) operationsModel.Operations {
	t.Helper()
	op := operationsModel.Operations{Name: name, Venue: "v", EventDate: "2026-01-01", Status: operationsModel.OperationStatusActive, CreatorId: creatorID, GideonId: gideonID}
	require.NoError(t, db.Create(&op).Error)
	return op
}

func seedRoster(t *testing.T, db *gorm.DB, userID, operationID, assignedByID uint, role specialRolesModel.SpecialRole, isLead bool) {
	t.Helper()
	require.NoError(t, db.Create(&specialRolesModel.SpecialRoleAssignment{
		UserID: userID, OperationID: operationID, Role: role, AssignedByID: assignedByID, IsLead: isLead,
	}).Error)
}

func TestChatDirectoryUserIds_TeamLeadReachesAdminAndTheirOperationsGideon(t *testing.T) {
	db := setupChatDirectoryTestDB(t)
	admin := seedAdmin(t, db, "admin1")
	gideon := seedDirectoryUser(t, db, "gideon1")
	lead := seedDirectoryUser(t, db, "lead1")
	teammate := seedDirectoryUser(t, db, "mate1")

	op := seedActiveOperation(t, db, "op1", admin.ID, gideon.ID)
	seedRoster(t, db, lead.ID, op.ID, admin.ID, specialRolesModel.SpecialRole("traffic_unit"), true)
	seedRoster(t, db, teammate.ID, op.ID, admin.ID, specialRolesModel.SpecialRole("traffic_unit"), false)

	ids, scoped, err := chatDirectoryUserIds(lead)

	require.NoError(t, err)
	require.True(t, scoped)
	require.Contains(t, ids, admin.ID, "a team lead must be able to reach Admin")
	require.Contains(t, ids, gideon.ID, "a team lead must be able to reach their own operation's Gideon")
	require.Contains(t, ids, teammate.ID, "a team lead still reaches their own team as before")
}

func TestChatDirectoryUserIds_TeamLeadReachesOtherLeadsOfTheSameOperationOnly(t *testing.T) {
	db := setupChatDirectoryTestDB(t)
	admin := seedAdmin(t, db, "admin3")
	gideon := seedDirectoryUser(t, db, "gideon3")
	lead := seedDirectoryUser(t, db, "lead3")
	peerLead := seedDirectoryUser(t, db, "peerlead3")
	peerMember := seedDirectoryUser(t, db, "peermember3")
	otherOpLead := seedDirectoryUser(t, db, "otheroplead3")

	op := seedActiveOperation(t, db, "op3", admin.ID, gideon.ID)
	otherOp := seedActiveOperation(t, db, "op3b", admin.ID, gideon.ID)
	seedRoster(t, db, lead.ID, op.ID, admin.ID, specialRolesModel.SpecialRole("traffic_unit"), true)
	seedRoster(t, db, peerLead.ID, op.ID, admin.ID, specialRolesModel.SpecialRole("crowd_control"), true)
	seedRoster(t, db, peerMember.ID, op.ID, admin.ID, specialRolesModel.SpecialRole("crowd_control"), false)
	seedRoster(t, db, otherOpLead.ID, otherOp.ID, admin.ID, specialRolesModel.SpecialRole("crowd_control"), true)

	ids, scoped, err := chatDirectoryUserIds(lead)

	require.NoError(t, err)
	require.True(t, scoped)
	require.Contains(t, ids, peerLead.ID, "a team lead can reach another team's lead on the same operation")
	require.NotContains(t, ids, peerMember.ID, "...but not that other team's ordinary members")
	require.NotContains(t, ids, otherOpLead.ID, "...and not a lead on a different operation")
}

func TestChatDirectoryUserIds_PlainTeamMemberDoesNotReachAdminOrGideon(t *testing.T) {
	db := setupChatDirectoryTestDB(t)
	admin := seedAdmin(t, db, "admin2")
	gideon := seedDirectoryUser(t, db, "gideon2")
	lead := seedDirectoryUser(t, db, "lead2")
	teammate := seedDirectoryUser(t, db, "mate2")

	op := seedActiveOperation(t, db, "op2", admin.ID, gideon.ID)
	seedRoster(t, db, lead.ID, op.ID, admin.ID, specialRolesModel.SpecialRole("traffic_unit"), true)
	seedRoster(t, db, teammate.ID, op.ID, admin.ID, specialRolesModel.SpecialRole("traffic_unit"), false)

	ids, scoped, err := chatDirectoryUserIds(teammate)

	require.NoError(t, err)
	require.True(t, scoped)
	require.NotContains(t, ids, admin.ID, "a plain team member's scope is unchanged - only leads reach up")
	require.NotContains(t, ids, gideon.ID, "a plain team member's scope is unchanged - only leads reach up")
	require.Contains(t, ids, lead.ID, "a plain team member still reaches their own team lead")
}
