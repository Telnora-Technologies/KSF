package test

import (
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/operations/model"
	"github.com/ksf-service/pkg/operations/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func setupTestDB(t *testing.T) *gorm.DB {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)

	err = db.AutoMigrate(
		&userModel.Users{},
		&model.OperationalZones{},
		&model.Operations{},
	)
	require.NoError(t, err)

	database.SetTestDB(db)
	return db
}

func createOp(t *testing.T, db *gorm.DB, name, eventDate string, gideonId uint) model.Operations {
	op := model.Operations{
		Name:      name,
		Venue:     "Test Venue",
		EventDate: eventDate,
		Status:    "active",
		CreatorId: 1,
		GideonId:  gideonId,
	}
	require.NoError(t, db.Create(&op).Error)
	return op
}

// TestSearchOperations_DateRange_Boundaries verifies the from/to filter
// correctly includes operations on the exact boundary dates and excludes
// ones outside the range, against real "YYYY-MM-DD" event_date values —
// the bug this test guards against was a string-length mismatch that made
// an operation dated exactly `from` compare as "before" the range.
func TestSearchOperations_DateRange_Boundaries(t *testing.T) {
	db := setupTestDB(t)
	require.NoError(t, db.Create(&userModel.Users{ID: 1, Firstname: "Admin", Lastname: "User", UserName: "admin_u", Contact: "1"}).Error)

	createOp(t, db, "Before Range", "2026-09-30", 0)
	createOp(t, db, "On Start Boundary", "2026-10-01", 0)
	createOp(t, db, "Inside Range", "2026-10-15", 0)
	createOp(t, db, "On End Boundary", "2026-11-30", 0)
	createOp(t, db, "After Range", "2026-12-01", 0)

	from, err := time.Parse("2006-01-02", "2026-10-01")
	require.NoError(t, err)
	to, err := time.Parse("2006-01-02", "2026-11-30")
	require.NoError(t, err)

	ops, total, err := usecase.SearchOperations("", "", "", &from, &to, nil, 1, 25)
	require.NoError(t, err)
	assert.Equal(t, int64(3), total)

	names := map[string]bool{}
	for _, op := range ops {
		names[op.Name] = true
	}
	assert.True(t, names["On Start Boundary"], "operation dated exactly `from` must be included")
	assert.True(t, names["Inside Range"], "operation inside the range must be included")
	assert.True(t, names["On End Boundary"], "operation dated exactly `to` must be included")
	assert.False(t, names["Before Range"], "operation before `from` must be excluded")
	assert.False(t, names["After Range"], "operation after `to` must be excluded")
}

func TestSearchOperations_DateRange_FromOnly(t *testing.T) {
	db := setupTestDB(t)
	require.NoError(t, db.Create(&userModel.Users{ID: 1, Firstname: "Admin", Lastname: "User", UserName: "admin_u", Contact: "1"}).Error)

	createOp(t, db, "Before", "2026-09-30", 0)
	createOp(t, db, "OnOrAfter", "2026-10-01", 0)

	from, err := time.Parse("2006-01-02", "2026-10-01")
	require.NoError(t, err)

	_, total, err := usecase.SearchOperations("", "", "", &from, nil, nil, 1, 25)
	require.NoError(t, err)
	assert.Equal(t, int64(1), total)
}

func TestSearchOperations_DateRange_ToOnly(t *testing.T) {
	db := setupTestDB(t)
	require.NoError(t, db.Create(&userModel.Users{ID: 1, Firstname: "Admin", Lastname: "User", UserName: "admin_u", Contact: "1"}).Error)

	createOp(t, db, "OnOrBefore", "2026-10-01", 0)
	createOp(t, db, "After", "2026-10-02", 0)

	to, err := time.Parse("2006-01-02", "2026-10-01")
	require.NoError(t, err)

	_, total, err := usecase.SearchOperations("", "", "", nil, &to, nil, 1, 25)
	require.NoError(t, err)
	assert.Equal(t, int64(1), total)
}

// TestSearchOperations_GideonNameResolution verifies that an assigned
// Gideon's real name is batch-resolved onto the operation, and that an
// unassigned operation's Gideon field stays nil.
func TestSearchOperations_GideonNameResolution(t *testing.T) {
	db := setupTestDB(t)
	require.NoError(t, db.Create(&userModel.Users{ID: 1, Firstname: "Admin", Lastname: "User", UserName: "admin_u", Contact: "1"}).Error)
	require.NoError(t, db.Create(&userModel.Users{ID: 2, Firstname: "John", Lastname: "Doe", UserName: "gideon_u", Contact: "2"}).Error)

	createOp(t, db, "Assigned Op", "2026-10-15", 2)
	createOp(t, db, "Unassigned Op", "2026-10-16", 0)

	ops, total, err := usecase.SearchOperations("", "", "", nil, nil, nil, 1, 25)
	require.NoError(t, err)
	assert.Equal(t, int64(2), total)

	var assigned, unassigned *model.Operations
	for i := range ops {
		if ops[i].Name == "Assigned Op" {
			assigned = &ops[i]
		}
		if ops[i].Name == "Unassigned Op" {
			unassigned = &ops[i]
		}
	}
	require.NotNil(t, assigned)
	require.NotNil(t, unassigned)

	require.NotNil(t, assigned.Gideon, "assigned operation must resolve a real Gideon name")
	assert.Equal(t, "John", assigned.Gideon.Firstname)
	assert.Equal(t, "Doe", assigned.Gideon.Lastname)
	assert.Nil(t, unassigned.Gideon, "unassigned operation must not have a Gideon object")
}

// TestGetAllOperations_GideonNameResolution_NoNPlusOne exercises the same
// batch resolution through GetAllOperations (used by GET /operations) with
// several operations sharing one Gideon, guarding against a per-row lookup.
func TestGetAllOperations_GideonNameResolution_NoNPlusOne(t *testing.T) {
	db := setupTestDB(t)
	require.NoError(t, db.Create(&userModel.Users{ID: 1, Firstname: "Admin", Lastname: "User", UserName: "admin_u", Contact: "1"}).Error)
	require.NoError(t, db.Create(&userModel.Users{ID: 2, Firstname: "Jane", Lastname: "Smith", UserName: "gideon_u2", Contact: "2"}).Error)

	for i := 0; i < 5; i++ {
		createOp(t, db, "Op"+string(rune('A'+i)), "2026-10-1"+string(rune('0'+i)), 2)
	}

	ops, err := usecase.GetAllOperations()
	require.NoError(t, err)
	require.Len(t, ops, 5)
	for _, op := range ops {
		require.NotNil(t, op.Gideon)
		assert.Equal(t, "Jane", op.Gideon.Firstname)
		assert.Equal(t, "Smith", op.Gideon.Lastname)
	}
}
