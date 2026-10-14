package usecase

// Owner decision 2026-10-14: whoever asked for a routine check is told when the answer arrives. The note
// itself is not copied into the notification; nobody is told twice; the sender is never told.

import (
	"testing"
	"time"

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

func askerDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{},
		&opModel.Operations{}, &specialModel.SpecialRoleAssignment{}, &notificationsModel.Notification{},
		&model.RoutineCheck{}, &model.Request{}, &model.RequestTarget{},
	))
	database.SetTestDB(db)
	return db
}

func TestAnswerOpenRequests_ReturnsTheAskersOnceEach(t *testing.T) {
	db := askerDB(t)
	lead := seedUserWithRole(t, db, "lead", "")
	admin := seedUserWithRole(t, db, "adm", userModel.ROLE_ADMIN)
	member := seedUserWithRole(t, db, "member", "")
	op := opModel.Operations{Name: "Test Op", Status: "active"}
	require.NoError(t, db.Create(&op).Error)

	// two open requests from the same lead, one from the Admin, one already too old, one for somebody else
	mk := func(requester uint, age time.Duration, target uint) {
		r := model.Request{RequesterId: requester, OperationId: op.ID, Scope: "person", RequesterRole: "team_lead"}
		require.NoError(t, db.Create(&r).Error)
		require.NoError(t, db.Model(&r).Update("created_at", time.Now().Add(-age)).Error)
		require.NoError(t, db.Create(&model.RequestTarget{RequestId: r.ID, UserId: target}).Error)
	}
	mk(lead.ID, time.Hour, member.ID)
	mk(lead.ID, 2*time.Hour, member.ID)
	mk(admin.ID, time.Hour, member.ID)
	mk(admin.ID, 60*time.Hour, member.ID) // older than the 48 h window
	other := seedUserWithRole(t, db, "other", "")
	mk(admin.ID, time.Hour, other.ID)

	askers := answerOpenRequests(db, member.ID, op.ID, 1)
	require.ElementsMatch(t, []uint{lead.ID, admin.ID}, askers)
}

func TestTellAskers_NotesTheAnswerWithoutTheNoteAndNeverTwice(t *testing.T) {
	db := askerDB(t)
	lead := seedUserWithRole(t, db, "lead", "")
	gideon := seedUserWithRole(t, db, "gid", userModel.ROLE_GIDEON)
	member := seedUserWithRole(t, db, "member", "")
	op := opModel.Operations{Name: "Test Op", Status: "active", GideonId: gideon.ID}
	require.NoError(t, db.Create(&op).Error)
	rec := model.RoutineCheck{UserId: member.ID, OperationId: op.ID, Status: model.StatusIssue, Notes: "gate jammed, secret detail"}
	require.NoError(t, db.Create(&rec).Error)

	// the Gideon was already alerted about the issue, the lead was not; the sender asked too (never told)
	tellAskers(db, member, rec, []uint{lead.ID, gideon.ID, member.ID, lead.ID}, []uint{gideon.ID})

	var got []notificationsModel.Notification
	require.NoError(t, db.Where("reference_type = ?", "routine_check").Find(&got).Error)
	require.Len(t, got, 1, "only the lead is told, once")
	require.Equal(t, lead.ID, got[0].UserId)
	require.Contains(t, got[0].Body, "an issue was reported")
	require.Contains(t, got[0].Body, "Test Op")
	require.NotContains(t, got[0].Body, "secret detail", "the note is not copied into the notification")
	require.Equal(t, "Routine check answered", got[0].Title)

	// an OK answer says so
	ok := model.RoutineCheck{UserId: member.ID, OperationId: op.ID, Status: model.StatusOK}
	require.NoError(t, db.Create(&ok).Error)
	tellAskers(db, member, ok, []uint{lead.ID}, nil)
	var all []notificationsModel.Notification
	require.NoError(t, db.Where("reference_type = ?", "routine_check").Order("id").Find(&all).Error)
	require.Len(t, all, 2)
	require.Contains(t, all[1].Body, "all is OK")

	// nobody asked: nothing is sent
	tellAskers(db, member, ok, nil, nil)
	var again []notificationsModel.Notification
	require.NoError(t, db.Where("reference_type = ?", "routine_check").Find(&again).Error)
	require.Len(t, again, 2)
}