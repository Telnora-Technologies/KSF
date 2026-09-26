package test

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/ksf-service/pkg/shifts/model"
	"github.com/ksf-service/pkg/shifts/usecase"
	specialRolesModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/config/database"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func setupTestDB(t *testing.T) *gorm.DB {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)

	// Auto migrate models. C6d/C6e: special_role_assignments was missing here
	// - the team-lead permission check inside CreateShift queries it, and its
	// absence made the 2 batch tests silently fail with "no such table"
	// errors, invisible until C6b let this file build under SQLite at all.
	// C2c: units.Units used to be needed too (GetUnitsHeadedByUser), removed
	// along with the rest of the retired units system.
	err = db.AutoMigrate(
		&userModel.Users{},
		&model.Shift{},
		&specialRolesModel.SpecialRoleAssignment{},
	)
	require.NoError(t, err)

	// Set global DB instance for usecase
	database.SetTestDB(db)

	return db
}

func createTestUser(t *testing.T, db *gorm.DB, id uint, name string) *userModel.Users {
	user := &userModel.Users{
		ID:        id,
		Firstname: name,
		Lastname:  "User",
		UserName:  name + "_user",
		Contact:   "1234567890",
	}
	err := db.Create(user).Error
	require.NoError(t, err)
	return user
}

func TestShiftUsecase_CreateShift(t *testing.T) {
	db := setupTestDB(t)
	creator := createTestUser(t, db, 1, "Admin")
	personnel := createTestUser(t, db, 2, "Personnel")

	startTime := time.Now().Add(1 * time.Hour)
	endTime := startTime.Add(8 * time.Hour)

	shift := model.Shift{
		CreatorId:           creator.ID,
		StartTime:           startTime,
		EndTime:             endTime,
		AssignedPersonnelId: &personnel.ID,
		SpecialDutyTag:      "Patrol",
	}

	created, err := usecase.CreateShift(shift)
	assert.NoError(t, err)
	assert.NotZero(t, created.ID)
	assert.Equal(t, "Upcoming", created.Status)
}

func TestShiftUsecase_ConflictDetection(t *testing.T) {
	db := setupTestDB(t)
	creator := createTestUser(t, db, 1, "Admin")
	personnel := createTestUser(t, db, 2, "Personnel")

	startTime := time.Now().Add(1 * time.Hour)
	endTime := startTime.Add(8 * time.Hour)

	// Create first shift
	shift1 := model.Shift{
		CreatorId:           creator.ID,
		StartTime:           startTime,
		EndTime:             endTime,
		AssignedPersonnelId: &personnel.ID,
	}
	_, err := usecase.CreateShift(shift1)
	assert.NoError(t, err)

	// Try to create overlapping shift
	shift2 := model.Shift{
		CreatorId:           creator.ID,
		StartTime:           startTime.Add(2 * time.Hour),
		EndTime:             endTime.Add(2 * time.Hour),
		AssignedPersonnelId: &personnel.ID,
	}
	_, err = usecase.CreateShift(shift2)
	assert.Error(t, err)
	assert.Contains(t, err.Error(), "already has overlapping shifts")
}

func TestShiftUsecase_BatchCreateShifts(t *testing.T) {
	db := setupTestDB(t)
	creator := createTestUser(t, db, 1, "Admin")
	// C6f: BatchCreateShifts (unlike CreateShift/ConflictDetection above,
	// which never populate shift.Creator and so skip the scope check
	// entirely) always runs validateAssigneeInScope against the actor it's
	// given. This user is named "Admin" but never actually held the Admin
	// role - an in-memory-only role, exactly matching what isAdmin() reads
	// (a Go struct field, not a DB query), is enough; no roles table needed.
	creator.Roles = []userModel.UserRoles{{Role: &userModel.Roles{Name: userModel.ROLE_ADMIN}}}
	p1 := createTestUser(t, db, 2, "P1")
	p2 := createTestUser(t, db, 3, "P2")

	startTime := time.Now().Add(1 * time.Hour)
	endTime := startTime.Add(8 * time.Hour)

	req := model.BatchShiftRequest{
		PersonnelIds:   []uint{p1.ID, p2.ID},
		StartTime:      startTime,
		EndTime:        endTime,
		SpecialDutyTag: "Training",
	}

	shifts, err := usecase.BatchCreateShifts(*creator, req)
	assert.NoError(t, err)
	assert.Len(t, shifts, 2)

	for _, s := range shifts {
		assert.Equal(t, "Training", s.SpecialDutyTag)
		assert.Equal(t, "Upcoming", s.Status)
	}
}

func TestShiftUsecase_BatchDeleteAndComplete(t *testing.T) {
	db := setupTestDB(t)
	creator := createTestUser(t, db, 1, "Admin")
	// C6f: see the identical comment in TestShiftUsecase_BatchCreateShifts -
	// BatchCompleteShifts/BatchDeleteShifts run the same scope check.
	creator.Roles = []userModel.UserRoles{{Role: &userModel.Roles{Name: userModel.ROLE_ADMIN}}}

	s1, _ := usecase.CreateShift(model.Shift{
		CreatorId: creator.ID,
		StartTime: time.Now(),
		EndTime:   time.Now().Add(1 * time.Hour),
	})
	s2, _ := usecase.CreateShift(model.Shift{
		CreatorId: creator.ID,
		StartTime: time.Now().Add(2 * time.Hour),
		EndTime:   time.Now().Add(3 * time.Hour),
	})

	ids := []uint{s1.ID, s2.ID}

	// Test BatchComplete
	err := usecase.BatchCompleteShifts(ids, *creator)
	assert.NoError(t, err)

	var completedShifts []model.Shift
	db.Where("id IN ?", ids).Find(&completedShifts)
	assert.Len(t, completedShifts, 2)
	for _, s := range completedShifts {
		assert.Equal(t, "Completed", s.Status)
	}

	// Test BatchDelete
	err = usecase.BatchDeleteShifts(ids, *creator)
	assert.NoError(t, err)

	var remainingShifts []model.Shift
	db.Where("id IN ?", ids).Find(&remainingShifts)
	assert.Len(t, remainingShifts, 0)
}
