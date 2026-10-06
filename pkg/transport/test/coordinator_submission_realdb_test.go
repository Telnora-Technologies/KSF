package test

// Proves G5c end to end against the real local MySQL database: submitting
// the exact same field-data update twice in a row (a network retry) must
// only ever produce ONE saved row, not two.

import (
	"fmt"
	"testing"
	"time"

	"github.com/joho/godotenv"
	"github.com/ksf-service/config/database"
	operationsModel "github.com/ksf-service/pkg/operations/model"
	transportModel "github.com/ksf-service/pkg/transport/model"
	"github.com/ksf-service/pkg/transport/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupRealDB(t *testing.T) *gorm.DB {
	t.Helper()
	if err := godotenv.Load("../../../.env"); err != nil {
		t.Skip("no .env: skipping real-database transport tests")
	}
	defer func() {
		if r := recover(); r != nil {
			t.Skipf("database not reachable: %v", r)
		}
	}()
	database.ConnectDB()
	return database.GetDB()
}

func TestSubmitCoordinatorData_ExactRetry_DoesNotDuplicate(t *testing.T) {
	db := setupRealDB(t)
	require.NoError(t, db.AutoMigrate(
		&userModel.Users{}, &operationsModel.Operations{},
		&transportModel.TransportProgram{}, &transportModel.TransportRoute{},
		&transportModel.RouteCoordinator{}, &transportModel.RouteDataLog{},
	))

	coordinator := userModel.Users{
		Firstname: "G5c", Lastname: "Coordinator",
		UserName: fmt.Sprintf("zz_g5c_coord_%d", time.Now().UnixNano()),
		Password: "not-a-real-hash", Contact: "0000000000",
		Status: userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&coordinator).Error)

	op := operationsModel.Operations{
		Name: fmt.Sprintf("zz_g5c_op_%d", time.Now().UnixNano()), Venue: "Test Venue",
		EventDate: time.Now().AddDate(0, 0, 30).Format("2006-01-02"),
		Status:    operationsModel.OperationStatusActive, CreatorId: coordinator.ID,
	}
	require.NoError(t, db.Create(&op).Error)

	program := transportModel.TransportProgram{
		Name: "zz_g5c_program", VenueName: "Test Venue", VenueAddress: "Test Address",
		PickupWindow: "08:00-09:00", ReturnWindow: "17:00-18:00",
		ProgramDate: time.Now(), CreatorId: coordinator.ID, OperationID: &op.ID,
	}
	require.NoError(t, db.Create(&program).Error)

	route := transportModel.TransportRoute{
		Name: "zz_g5c_route", ProgramID: program.ID,
		MeetingPointAddress: "Meeting Point", PickupTimeWindow: "08:00-09:00",
		CreatorId: coordinator.ID,
	}
	require.NoError(t, db.Create(&route).Error)

	assignment := transportModel.RouteCoordinator{
		RouteID: route.ID, CoordinatorID: coordinator.ID, AssignedBy: coordinator.ID, IsActive: true,
	}
	require.NoError(t, db.Create(&assignment).Error)

	// One ordered cleanup instead of several t.Cleanup calls: a confirmed
	// count with no vehicle assigned (0 seats) always trips
	// checkAndCreateCapacityAlert, so transport_alerts rows exist too and
	// must go before their route/program parents, same as the data logs.
	t.Cleanup(func() {
		db.Exec("DELETE FROM transport_alerts WHERE route_id = ? OR program_id = ?", route.ID, program.ID)
		db.Unscoped().Where("route_id = ?", route.ID).Delete(&transportModel.RouteDataLog{})
		db.Unscoped().Delete(&assignment)
		db.Unscoped().Delete(&route)
		db.Unscoped().Delete(&program)
		db.Unscoped().Delete(&op)
		time.Sleep(300 * time.Millisecond)
		db.Exec("DELETE FROM transport_operations_logs WHERE user_id = ?", coordinator.ID)
		db.Exec("DELETE FROM audits WHERE user_id = ?", coordinator.ID)
		db.Unscoped().Delete(&coordinator)
	})

	req := transportModel.CoordinatorSubmissionRequest{
		ConfirmedLiveCount: 12,
		RouteStatus:        "active",
		Notes:              "zz_g5c same submission",
	}

	require.NoError(t, usecase.SubmitCoordinatorData(route.ID, req, coordinator))
	require.NoError(t, usecase.SubmitCoordinatorData(route.ID, req, coordinator), "an exact retry must succeed quietly, not error")

	var count int64
	require.NoError(t, db.Model(&transportModel.RouteDataLog{}).Where("route_id = ?", route.ID).Count(&count).Error)
	assert.Equal(t, int64(1), count, "an exact retry within the window must not create a second row")

	// A genuinely different submission (different count) must still go through.
	req2 := req
	req2.ConfirmedLiveCount = 15
	require.NoError(t, usecase.SubmitCoordinatorData(route.ID, req2, coordinator))
	require.NoError(t, db.Model(&transportModel.RouteDataLog{}).Where("route_id = ?", route.ID).Count(&count).Error)
	assert.Equal(t, int64(2), count, "a genuinely different submission must still be saved")
}
