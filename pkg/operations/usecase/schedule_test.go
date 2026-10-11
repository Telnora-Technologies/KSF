package usecase

import (
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/timeutil"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func scheduleTestDB(t *testing.T) (*gorm.DB, userModel.Users) {
	t.Helper()
	db := purgeTestDB(t) // in-memory database with the operations tables
	require.NoError(t, db.Exec(`CREATE TABLE notifications (id integer primary key, user_id integer, type text, title text, message text, entity_type text, entity_id integer, is_read integer, created_at datetime, updated_at datetime)`).Error)
	admin := userModel.Users{Firstname: "Ada", Lastname: "Admin", UserName: "ada", Contact: "1", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&admin).Error)
	database.SetTestDB(db)
	return db, admin
}

func watDay(offsetDays int) string {
	return time.Now().In(timeutil.WAT).AddDate(0, 0, offsetDays).Format("2006-01-02")
}

func TestCreateOperationIsScheduledWhenItsStartIsInTheFuture(t *testing.T) {
	_, admin := scheduleTestDB(t)

	future, err := CreateOperations(model.Operations{Name: "Later", Venue: "v", EventDate: watDay(2), StartTime: "09:00", EndTime: "17:00", CreatorId: admin.ID})
	require.NoError(t, err)
	require.Equal(t, model.OperationStatusScheduled, future.Status)

	// A start that already passed (earlier today) starts right away.
	earlier := time.Now().In(timeutil.WAT).Add(-2 * time.Hour)
	if earlier.Format("2006-01-02") == watDay(0) { // skip the check just after midnight
		now, err := CreateOperations(model.Operations{Name: "Now", Venue: "v", EventDate: watDay(0), StartTime: earlier.Format("15:04"), EndTime: "23:59", CreatorId: admin.ID})
		require.NoError(t, err)
		require.Equal(t, model.OperationStatusActive, now.Status)
	}
}

func TestStartIsReadInNigerianTime(t *testing.T) {
	start, ok := operationStartMoment(model.Operations{EventDate: "2030-06-01", StartTime: "09:00"})
	require.True(t, ok)
	require.Equal(t, "2030-06-01 08:00", start.UTC().Format("2006-01-02 15:04"), "09:00 in Nigeria is 08:00 UTC")
}

func TestScheduledOperationStartsByItselfAndOnlyOnce(t *testing.T) {
	db, admin := scheduleTestDB(t)
	// Due: its start was an hour ago.
	due := model.Operations{Name: "Due", Venue: "v", EventDate: watDay(0), StartTime: time.Now().In(timeutil.WAT).Add(-time.Hour).Format("15:04"), EndTime: "23:59", CreatorId: admin.ID, Status: model.OperationStatusScheduled}
	notYet := model.Operations{Name: "Not yet", Venue: "v", EventDate: watDay(3), StartTime: "09:00", EndTime: "17:00", CreatorId: admin.ID, Status: model.OperationStatusScheduled}
	require.NoError(t, db.Create(&due).Error)
	require.NoError(t, db.Create(&notYet).Error)
	if time.Now().In(timeutil.WAT).Format("2006-01-02") != watDay(0) || time.Now().In(timeutil.WAT).Hour() < 1 {
		t.Skip("too close to midnight for the 'an hour ago' fixture")
	}

	started, err := ActivateDueOperations()
	require.NoError(t, err)
	require.Len(t, started, 1)
	require.Equal(t, "Due", started[0].Name)

	var gotDue, gotLater model.Operations
	require.NoError(t, db.First(&gotDue, due.ID).Error)
	require.Equal(t, model.OperationStatusActive, gotDue.Status)
	require.NoError(t, db.First(&gotLater, notYet.ID).Error)
	require.Equal(t, model.OperationStatusScheduled, gotLater.Status)

	again, err := ActivateDueOperations()
	require.NoError(t, err)
	require.Empty(t, again, "a second run starts nothing and tells nobody twice")
}

func TestStartNowOnlyForScheduledOperations(t *testing.T) {
	db, admin := scheduleTestDB(t)
	op := model.Operations{Name: "Soon", Venue: "v", EventDate: watDay(4), StartTime: "09:00", EndTime: "17:00", CreatorId: admin.ID, Status: model.OperationStatusScheduled}
	running := model.Operations{Name: "Running", Venue: "v", EventDate: watDay(0), StartTime: "00:00", EndTime: "23:59", CreatorId: admin.ID, Status: model.OperationStatusActive}
	require.NoError(t, db.Create(&op).Error)
	require.NoError(t, db.Create(&running).Error)

	_, err := StartOperationNow(running.ID, admin)
	require.Error(t, err)

	started, err := StartOperationNow(op.ID, admin)
	require.NoError(t, err)
	require.Equal(t, model.OperationStatusActive, started.Status)
	_, err = StartOperationNow(op.ID, admin)
	require.Error(t, err, "already started")
}

func TestReminderGoesOutOnceAnHourBeforeTheStart(t *testing.T) {
	db, admin := scheduleTestDB(t)
	soon := time.Now().In(timeutil.WAT).Add(30 * time.Minute)
	far := time.Now().In(timeutil.WAT).Add(5 * time.Hour)
	a := model.Operations{Name: "In 30", Venue: "v", EventDate: soon.Format("2006-01-02"), StartTime: soon.Format("15:04"), EndTime: "23:59", CreatorId: admin.ID, Status: model.OperationStatusScheduled}
	b := model.Operations{Name: "In 5h", Venue: "v", EventDate: far.Format("2006-01-02"), StartTime: far.Format("15:04"), EndTime: "23:59", CreatorId: admin.ID, Status: model.OperationStatusScheduled}
	require.NoError(t, db.Create(&a).Error)
	require.NoError(t, db.Create(&b).Error)

	n, err := RemindUpcomingOperations()
	require.NoError(t, err)
	require.Equal(t, 1, n)
	n, err = RemindUpcomingOperations()
	require.NoError(t, err)
	require.Zero(t, n, "only once")
}

func TestGideonOfTwoOverlappingScheduledOperationsIsRefused(t *testing.T) {
	a := model.Operations{ID: 1, EventDate: "2030-06-01"}
	b := model.Operations{ID: 2, EventDate: "2030-06-01"}
	require.True(t, operationDaysOverlap(a, b))
	end := "2030-06-03"
	multi := model.Operations{ID: 3, EventDate: "2030-05-31", EndDate: &end}
	require.True(t, operationDaysOverlap(a, multi))
	later := model.Operations{ID: 4, EventDate: "2030-06-10"}
	require.False(t, operationDaysOverlap(a, later))

	// A scheduled operation is a valid thing to name a Gideon for; an ended one is not.
	require.NoError(t, validateGideonAssignment(model.Operations{Status: model.OperationStatusScheduled}, nil))
	require.Error(t, validateGideonAssignment(model.Operations{Status: model.OperationStatusCompleted}, nil))
}

func TestReactivatedFutureOperationGoesBackToScheduled(t *testing.T) {
	db, admin := scheduleTestDB(t)
	op := model.Operations{Name: "Cancelled later", Venue: "v", EventDate: watDay(5), StartTime: "09:00", EndTime: "17:00", CreatorId: admin.ID, Status: model.OperationStatusCancelled}
	require.NoError(t, db.Create(&op).Error)
	back, err := ReactivateOperation(op.ID, admin)
	require.NoError(t, err)
	require.Equal(t, model.OperationStatusScheduled, back.Status)
}
