package test

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/users/model"
	userRepo "github.com/ksf-service/pkg/users/repository"
	"github.com/ksf-service/pkg/users/usecase"
)

// setupTestDB creates an in-memory SQLite database for testing
func setupTestDB() *gorm.DB {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	if err != nil {
		panic("failed to connect to test database")
	}

	// Auto migrate all models
	err = db.AutoMigrate(
		&model.Users{},
		&model.CurrentLocation{},
		&model.Audit{},
		&model.Roles{},
	)
	if err != nil {
		panic("failed to migrate test database")
	}

	return db
}

// createTestUser creates a test user in the database
func createTestUser(db *gorm.DB) model.Users {
	user := model.Users{
		Firstname: "John",
		Lastname:  "Doe",
		Othername: "Test",
		UserName:  "johndoe",
		Password:  "hashedpassword",
		Photo:     "photo.jpg",
		Contact:   "+1234567890",
	}
	db.Save(&user)
	return user
}

func TestCurrentLocation_ValidateUpdateLocation(t *testing.T) {
	tests := []struct {
		name      string
		location  model.CurrentLocation
		expectErr bool
	}{
		{
			name: "Valid location",
			location: model.CurrentLocation{
				Longitude: 3.3792,
				Latitude:  6.5244,
				Address:   "Test Address, Lagos, Nigeria",
			},
			expectErr: false,
		},
		{
			name: "Missing longitude",
			location: model.CurrentLocation{
				Latitude: 6.5244,
				Address:  "Test Address, Lagos, Nigeria",
			},
			expectErr: true,
		},
		{
			name: "Missing latitude",
			location: model.CurrentLocation{
				Longitude: 3.3792,
				Address:   "Test Address, Lagos, Nigeria",
			},
			expectErr: true,
		},
		{
			name: "Missing address",
			location: model.CurrentLocation{
				Longitude: 3.3792,
				Latitude:  6.5244,
			},
			expectErr: true,
		},
		{
			name:      "Empty location",
			location:  model.CurrentLocation{},
			expectErr: true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := tt.location.ValidateUpdateLocation()
			if tt.expectErr {
				assert.Error(t, err)
			} else {
				assert.NoError(t, err)
			}
		})
	}
}

func TestAddOrUpdateAddress_UseCase_Success(t *testing.T) {
	// Setup
	db := setupTestDB()
	// C6d: AddOrUpdateAddress reads the global database.GetDB() internally
	// (see pkg/users/usecase/users_usecase.go) - without registering this
	// test's own db as that global handle, it was nil, and the usecase
	// panicked on db.Begin(). Same pattern TestUserLocation_Integration
	// below already uses correctly.
	originalDB := database.GetDB()
	database.SetTestDB(db)
	defer database.SetTestDB(originalDB)

	user := createTestUser(db)

	location := model.CurrentLocation{
		Longitude: 3.3792,
		Latitude:  6.5244,
		Address:   "Test Address, Lagos, Nigeria",
	}

	// Test the use case directly
	result, err := usecase.AddOrUpdateAddress(location, user)

	// Assertions
	assert.NoError(t, err)
	assert.Equal(t, user.ID, result.ID)
	assert.NotNil(t, result.CurrentLocation)
	assert.Equal(t, location.Longitude, result.CurrentLocation.Longitude)
	assert.Equal(t, location.Latitude, result.CurrentLocation.Latitude)
	assert.Equal(t, location.Address, result.CurrentLocation.Address)

	// A routine 30-second GPS ping is NOT an audit-worthy event (E2) - no
	// audit row should be written for it, unlike a real reviewable action.
	var auditCount int64
	db.Model(&model.Audit{}).Where("user_id = ? AND action = ?", user.ID, "update_address").Count(&auditCount)
	assert.Zero(t, auditCount)
}

func TestUpdateAuditLogWithTx(t *testing.T) {
	// Setup
	db := setupTestDB()
	user := createTestUser(db)

	// Test with transaction
	tx := db.Begin()
	err := userRepo.UpdateAuditLogWithTx(tx, user, "test_action", "Test details")

	assert.NoError(t, err)

	// Commit and verify
	tx.Commit()

	var audit model.Audit
	db.Where("user_id = ? AND action = ?", user.ID, "test_action").First(&audit)
	assert.NotZero(t, audit.ID)
	assert.Equal(t, "test_action", audit.Action)
	assert.Equal(t, "Test details", audit.Details)
}

func TestUserLocation_Integration(t *testing.T) {
	// Full integration test with database operations
	db := setupTestDB()
	user := createTestUser(db)

	originalDB := database.GetDB()
	database.SetTestDB(db)
	defer database.SetTestDB(originalDB)

	// First update
	location1 := model.CurrentLocation{
		Longitude: 3.3792,
		Latitude:  6.5244,
		Address:   "First Address, Lagos, Nigeria",
	}

	updatedUser1, err := usecase.AddOrUpdateAddress(location1, user)
	assert.NoError(t, err)
	assert.NotNil(t, updatedUser1.CurrentLocation)
	assert.Equal(t, location1.Address, updatedUser1.CurrentLocation.Address)

	// Second update (should replace the first)
	location2 := model.CurrentLocation{
		Longitude: 3.4517,
		Latitude:  6.4979,
		Address:   "Second Address, Ikeja, Nigeria",
	}

	// C6e: was passing the original, stale `user` (CurrentLocationID still
	// nil) instead of updatedUser1 - AddOrUpdateAddress decides whether to
	// reuse a row by checking the user it's given, so this made every ping
	// look like a person's first-ever one and created a second row. A real
	// request never has this problem: every request re-fetches the user
	// fresh, already carrying the ID a prior ping set. Using updatedUser1
	// here matches that real flow.
	updatedUser2, err := usecase.AddOrUpdateAddress(location2, updatedUser1)
	assert.NoError(t, err)
	assert.NotNil(t, updatedUser2.CurrentLocation)
	assert.Equal(t, location2.Address, updatedUser2.CurrentLocation.Address)

	// Verify final state in database
	var finalUser model.Users
	db.Preload("CurrentLocation").First(&finalUser, user.ID)

	assert.NotNil(t, finalUser.CurrentLocation)
	assert.Equal(t, location2.Longitude, finalUser.CurrentLocation.Longitude)
	assert.Equal(t, location2.Latitude, finalUser.CurrentLocation.Latitude)
	assert.Equal(t, location2.Address, finalUser.CurrentLocation.Address)

	// E2: a location ping reuses the SAME current_locations row instead of
	// inserting a new one every time - "where you are right now" is one
	// fact, not a growing list (that's what location_histories is for).
	// Both updates should share one row, and no audit rows for either.
	assert.Equal(t, updatedUser1.CurrentLocation.ID, updatedUser2.CurrentLocation.ID)
	var locationRowCount int64
	db.Model(&model.CurrentLocation{}).Count(&locationRowCount)
	assert.Equal(t, int64(1), locationRowCount, "expected the second ping to reuse the first ping's row, not create a new one")

	var auditCount int64
	db.Model(&model.Audit{}).Where("user_id = ? AND action = ?", user.ID, "update_address").Count(&auditCount)
	assert.Zero(t, auditCount)
}

func TestCurrentLocation_Model_Creation(t *testing.T) {
	// Test that CurrentLocation model can be created and saved properly
	db := setupTestDB()

	location := model.CurrentLocation{
		Longitude: 3.3792,
		Latitude:  6.5244,
		Address:   "Test Address, Lagos, Nigeria",
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}

	result := db.Create(&location)
	assert.NoError(t, result.Error)
	assert.NotZero(t, location.ID)

	// Retrieve and verify
	var savedLocation model.CurrentLocation
	db.First(&savedLocation, location.ID)

	assert.Equal(t, location.Longitude, savedLocation.Longitude)
	assert.Equal(t, location.Latitude, savedLocation.Latitude)
	assert.Equal(t, location.Address, savedLocation.Address)
}
