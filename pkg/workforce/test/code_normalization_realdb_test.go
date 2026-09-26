package test

// Proves G10b end to end against the real local MySQL database: an
// organization code typed in lowercase, or with stray whitespace, is stored
// trimmed and uppercased - so "ksf" and "KSF" can no longer end up as two
// different organizations.

import (
	"fmt"
	"testing"
	"time"

	"github.com/joho/godotenv"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/pkg/workforce/model"
	"github.com/ksf-service/pkg/workforce/usecase"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupRealDB(t *testing.T) *gorm.DB {
	t.Helper()
	if err := godotenv.Load("../../../.env"); err != nil {
		t.Skip("no .env: skipping real-database workforce tests")
	}
	defer func() {
		if r := recover(); r != nil {
			t.Skipf("database not reachable: %v", r)
		}
	}()
	database.ConnectDB()
	return database.GetDB()
}

func TestCreateOrganization_CodeNormalized(t *testing.T) {
	db := setupRealDB(t)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &model.Organization{}))

	creator := userModel.Users{
		Firstname: "G10b",
		Lastname:  "Test",
		UserName:  fmt.Sprintf("zz_g10b_code_%d", time.Now().UnixNano()),
		Password:  "not-a-real-hash",
		Contact:   "0000000000",
		Status:    userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&creator).Error)
	t.Cleanup(func() {
		// CreateOrganization writes an audit row on success, on a goroutine
		// - give it time to land before cleanup, and clear it first so the
		// user delete below doesn't hit the audits table's FK.
		time.Sleep(300 * time.Millisecond)
		db.Exec("DELETE FROM audits WHERE user_id = ?", creator.ID)
		db.Unscoped().Delete(&creator)
	})

	rawCode := fmt.Sprintf(" zzg10b%d ", time.Now().UnixNano())
	org := model.Organization{
		Name:      "G10b Test Org",
		Code:      rawCode,
		Creator:   &creator,
		CreatorId: creator.ID,
	}

	saved, err := usecase.CreateOrganization(org)
	require.NoError(t, err)
	t.Cleanup(func() {
		db.Unscoped().Delete(&model.Organization{}, saved.ID)
	})

	assert.Equal(t, "ZZG10B", saved.Code[:6], "code must be trimmed and uppercased")
	assert.NotContains(t, saved.Code, " ", "no leading/trailing whitespace should survive")

	var fromDB model.Organization
	require.NoError(t, db.First(&fromDB, saved.ID).Error)
	assert.Equal(t, saved.Code, fromDB.Code, "the normalized code must be what's actually stored")
}
