package test

// Proves G10b end to end against the real local MySQL database: searching
// for someone's full name typed together ("Firstname Lastname") must find
// them, not just a search on one name field alone.

import (
	"fmt"
	"testing"
	"time"

	"github.com/joho/godotenv"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/admin/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupRealDB(t *testing.T) *gorm.DB {
	t.Helper()
	if err := godotenv.Load("../../../.env"); err != nil {
		t.Skip("no .env: skipping real-database admin tests")
	}
	defer func() {
		if r := recover(); r != nil {
			t.Skipf("database not reachable: %v", r)
		}
	}()
	database.ConnectDB()
	return database.GetDB()
}

func TestSearchUsers_FullNameTypedTogether_Matches(t *testing.T) {
	db := setupRealDB(t)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}))

	admin := userModel.Users{
		Firstname: "Admin",
		Lastname:  "Actor",
		UserName:  fmt.Sprintf("zz_g10b_admin_%d", time.Now().UnixNano()),
		Password:  "not-a-real-hash",
		Contact:   "0000000000",
		Status:    userModel.USER_STATUS_ACTIVE,
		Roles:     []userModel.UserRoles{{Role: &userModel.Roles{Name: userModel.ROLE_ADMIN}}},
	}
	require.NoError(t, db.Create(&admin).Error)
	t.Cleanup(func() {
		db.Unscoped().Delete(&admin)
	})

	target := userModel.Users{
		Firstname: fmt.Sprintf("Zzg10bJohn%d", time.Now().UnixNano()),
		Lastname:  "Smith",
		UserName:  fmt.Sprintf("zz_g10b_target_%d", time.Now().UnixNano()),
		Password:  "not-a-real-hash",
		Contact:   "0000000001",
		Status:    userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&target).Error)
	t.Cleanup(func() {
		db.Unscoped().Delete(&target)
	})

	fullName := target.Firstname + " Smith"

	results, total, err := usecase.SearchUsers(admin, 1, 25, fullName)
	require.NoError(t, err)
	require.Equal(t, int64(1), total, "typing the full name together must find exactly the one match")
	require.Len(t, results, 1)
	assert.Equal(t, target.ID, results[0].ID)

	// Single-field search must still work unchanged.
	resultsFirstOnly, totalFirstOnly, err := usecase.SearchUsers(admin, 1, 25, target.Firstname)
	require.NoError(t, err)
	assert.Equal(t, int64(1), totalFirstOnly)
	require.Len(t, resultsFirstOnly, 1)
	assert.Equal(t, target.ID, resultsFirstOnly[0].ID)
}
