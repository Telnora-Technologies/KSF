package usecase

// Owner decision 2026-10-09: when a member reports an issue, M&E is alerted too (with the
// operation's Gideon, the team lead and Admin). The sender is never alerted.

import (
	"testing"

	"github.com/ksf-service/config/database"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	"github.com/ksf-service/pkg/routine_check/model"
	specialModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func seedUserWithRole(t *testing.T, db *gorm.DB, username string, role userModel.Role) userModel.Users {
	t.Helper()
	u := userModel.Users{Firstname: "T", Lastname: username, UserName: username, Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&u).Error)
	if role != "" {
		r := userModel.Roles{}
		require.NoError(t, db.Where("name = ?", string(role)).FirstOrCreate(&r, userModel.Roles{Name: role}).Error)
		require.NoError(t, db.Create(&userModel.UserRoles{UserId: u.ID, RoleID: &r.ID}).Error)
	}
	return u
}

func TestAlertIssue_MemberIssueAlertsGideonTeamLeadAdminAndME_NotSender(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1) // an in-memory sqlite database exists per connection
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{},
		&opModel.Operations{}, &specialModel.SpecialRoleAssignment{}, &notificationsModel.Notification{}, &model.RoutineCheck{},
	))
	database.SetTestDB(db)

	gideon := seedUserWithRole(t, db, "gid", userModel.ROLE_GIDEON)
	admin := seedUserWithRole(t, db, "adm", userModel.ROLE_ADMIN)
	me := seedUserWithRole(t, db, "mande", userModel.ROLE_MONITORING)
	lead := seedUserWithRole(t, db, "lead", "")
	member := seedUserWithRole(t, db, "member", "")
	other := seedUserWithRole(t, db, "bystander", "")

	op := opModel.Operations{Name: "Test Op", Status: "active", GideonId: gideon.ID}
	require.NoError(t, db.Create(&op).Error)
	require.NoError(t, db.Create(&specialModel.SpecialRoleAssignment{OperationID: op.ID, UserID: lead.ID, Role: "surveillance", IsLead: true}).Error)
	require.NoError(t, db.Create(&specialModel.SpecialRoleAssignment{OperationID: op.ID, UserID: member.ID, Role: "surveillance"}).Error)

	rec := model.RoutineCheck{UserId: member.ID, OperationId: op.ID, Status: model.StatusIssue, Notes: "gate jammed"}
	require.NoError(t, db.Create(&rec).Error)

	sent, _ := alertIssue(db, member, rec, false)
	require.True(t, sent)

	var got []notificationsModel.Notification
	require.NoError(t, db.Where("reference_type = ?", "routine_check").Find(&got).Error)
	told := map[uint]bool{}
	for _, n := range got {
		told[n.UserId] = true
	}
	require.True(t, told[gideon.ID], "the operation's Gideon is alerted")
	require.True(t, told[lead.ID], "the team lead is alerted")
	require.True(t, told[admin.ID], "Admin is alerted")
	require.True(t, told[me.ID], "M&E is alerted too")
	require.False(t, told[member.ID], "the sender is never alerted")
	require.False(t, told[other.ID], "an unrelated person is never alerted")
}





