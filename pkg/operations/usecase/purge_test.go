package usecase

import (
	"testing"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func purgeTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Roles{}, &userModel.UserRoles{}, &userModel.Audit{}, &model.OperationalZones{}, &model.Operations{}))
	for _, ddl := range []string{
		`CREATE TABLE incidents (id integer primary key, operation_id integer, incident_location_id integer)`,
		`CREATE TABLE incident_locations (id integer primary key)`,
		`CREATE TABLE attendances (id integer primary key, operation_id integer)`,
		`CREATE TABLE routine_check_requests (id integer primary key, operation_id integer)`,
		`CREATE TABLE routine_check_request_targets (id integer primary key, request_id integer)`,
		`CREATE TABLE routine_checks (id integer primary key, operation_id integer)`,
		`CREATE TABLE broadcast_targets (id integer primary key, operation_id integer)`,
		`CREATE TABLE chat_conversations (id integer primary key, operation_id integer)`,
		`CREATE TABLE chat_messages (id integer primary key, conversation_id integer)`,
		`CREATE TABLE chat_conversation_members (id integer primary key, conversation_id integer)`,
		`CREATE TABLE shifts (id integer primary key, operation_id integer)`,
		`CREATE TABLE special_role_assignments (id integer primary key, operation_id integer, user_id integer)`,
		`CREATE TABLE transport_programs (id integer primary key, operation_id integer)`,
	} {
		require.NoError(t, db.Exec(ddl).Error)
	}
	database.SetTestDB(db)
	return db
}

func rowCount(t *testing.T, db *gorm.DB, table string) int64 {
	t.Helper()
	var n int64
	require.NoError(t, db.Table(table).Count(&n).Error)
	return n
}

// Two operations, each with records everywhere; deleting one must take all of ITS records and
// leave every one of the other's untouched.
func TestPurgeOperationDeletesEverythingUnderItAndNothingElse(t *testing.T) {
	db := purgeTestDB(t)
	admin := userModel.Users{Firstname: "Ada", Lastname: "Admin", UserName: "ada", Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&admin).Error)
	target := model.Operations{Name: "Ops Target", Venue: "v", EventDate: "2030-01-01", CreatorId: admin.ID, Status: "ended"}
	other := model.Operations{Name: "Ops Other", Venue: "v", EventDate: "2030-01-01", CreatorId: admin.ID, Status: "active"}
	require.NoError(t, db.Create(&target).Error)
	require.NoError(t, db.Create(&other).Error)

	seed := func(op uint, locID int, reqID, convID int) {
		require.NoError(t, db.Exec(`INSERT INTO incident_locations (id) VALUES (?)`, locID).Error)
		require.NoError(t, db.Exec(`INSERT INTO incidents (operation_id, incident_location_id) VALUES (?, ?), (?, NULL)`, op, locID, op).Error)
		require.NoError(t, db.Exec(`INSERT INTO attendances (operation_id) VALUES (?), (?), (?)`, op, op, op).Error)
		require.NoError(t, db.Exec(`INSERT INTO routine_check_requests (id, operation_id) VALUES (?, ?)`, reqID, op).Error)
		require.NoError(t, db.Exec(`INSERT INTO routine_check_request_targets (request_id) VALUES (?), (?)`, reqID, reqID).Error)
		require.NoError(t, db.Exec(`INSERT INTO routine_checks (operation_id) VALUES (?)`, op).Error)
		require.NoError(t, db.Exec(`INSERT INTO broadcast_targets (operation_id) VALUES (?)`, op).Error)
		require.NoError(t, db.Exec(`INSERT INTO chat_conversations (id, operation_id) VALUES (?, ?)`, convID, op).Error)
		require.NoError(t, db.Exec(`INSERT INTO chat_messages (conversation_id) VALUES (?), (?)`, convID, convID).Error)
		require.NoError(t, db.Exec(`INSERT INTO chat_conversation_members (conversation_id) VALUES (?)`, convID).Error)
		require.NoError(t, db.Exec(`INSERT INTO shifts (operation_id) VALUES (?)`, op).Error)
		require.NoError(t, db.Exec(`INSERT INTO special_role_assignments (operation_id) VALUES (?), (?)`, op, op).Error)
		require.NoError(t, db.Exec(`INSERT INTO transport_programs (operation_id) VALUES (?)`, op).Error)
	}
	seed(target.ID, 1, 10, 20)
	seed(other.ID, 2, 11, 21)

	// Preview counts exactly and changes nothing.
	prev, err := PurgePreview(target.ID, admin)
	require.NoError(t, err)
	require.Equal(t, "Ops Target", prev.OperationName)
	got := map[string]int64{}
	for _, c := range prev.Counts {
		got[c.Label] = c.Count
	}
	require.EqualValues(t, 2, got["Incident reports"])
	require.EqualValues(t, 3, got["Check-ins and check-outs"])
	require.EqualValues(t, 2, got["Roster (people and team leads)"])
	require.EqualValues(t, 1, prev.Detached)
	require.EqualValues(t, 2, rowCount(t, db, "operations"))

	// Wrong name: nothing is deleted.
	_, err = PurgeOperation(target.ID, "ops target typo", admin)
	require.Error(t, err)
	require.Contains(t, err.Error(), "does not match")
	require.EqualValues(t, 2, rowCount(t, db, "operations"))
	require.EqualValues(t, 6, rowCount(t, db, "attendances"))

	// Right name: all of its records go.
	sum, err := PurgeOperation(target.ID, "  Ops Target ", admin)
	require.NoError(t, err)
	require.Greater(t, sum.Total, int64(10))
	require.EqualValues(t, 1, sum.Detached)

	var left int64
	require.NoError(t, db.Model(&model.Operations{}).Where("id = ?", target.ID).Count(&left).Error)
	require.Zero(t, left)
	require.NoError(t, db.Unscoped().Model(&model.Operations{}).Where("id = ?", target.ID).Count(&left).Error)
	require.Zero(t, left, "gone for good, not just hidden")

	// Only the other operation's rows remain.
	require.EqualValues(t, 2, rowCount(t, db, "incidents"))
	require.EqualValues(t, 3, rowCount(t, db, "attendances"))
	require.EqualValues(t, 1, rowCount(t, db, "incident_locations"))
	require.EqualValues(t, 1, rowCount(t, db, "routine_check_requests"))
	require.EqualValues(t, 2, rowCount(t, db, "routine_check_request_targets"))
	require.EqualValues(t, 1, rowCount(t, db, "routine_checks"))
	require.EqualValues(t, 1, rowCount(t, db, "broadcast_targets"))
	require.EqualValues(t, 1, rowCount(t, db, "chat_conversations"))
	require.EqualValues(t, 2, rowCount(t, db, "chat_messages"))
	require.EqualValues(t, 1, rowCount(t, db, "chat_conversation_members"))
	require.EqualValues(t, 1, rowCount(t, db, "shifts"))
	require.EqualValues(t, 2, rowCount(t, db, "special_role_assignments"))

	// Transport programs are kept, just no longer linked.
	var linked int64
	require.NoError(t, db.Table("transport_programs").Where("operation_id = ?", target.ID).Count(&linked).Error)
	require.Zero(t, linked)
	require.EqualValues(t, 2, rowCount(t, db, "transport_programs"))

	// Deleting something that no longer exists is a clean error, not a crash.
	_, err = PurgeOperation(target.ID, "Ops Target", admin)
	require.Error(t, err)
}
