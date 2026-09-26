package test

// Proves A7c end to end against the real local MySQL database: a bad photo
// upload must come back as a real error, and must NOT leave a half-created
// record behind. Before the fix, CreateVipMember saved the record first and
// uploaded the photo afterward in a background goroutine that only ever
// logged a failure - the caller always got "registered" back even when the
// photo never made it to S3. Now the upload happens before the save, so a
// bad photo refuses the whole registration instead of silently losing the
// photo.

import (
	"fmt"
	"testing"
	"time"

	"github.com/joho/godotenv"
	acModel "github.com/ksf-service/pkg/access_control/model"
	"github.com/ksf-service/pkg/access_control/usecase"
	userModel "github.com/ksf-service/pkg/users/model"

	"github.com/ksf-service/config/database"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupRealDB(t *testing.T) *gorm.DB {
	t.Helper()
	if err := godotenv.Load("../../../.env"); err != nil {
		t.Skip("no .env: skipping real-database access_control tests")
	}
	defer func() {
		if r := recover(); r != nil {
			t.Skipf("database not reachable: %v", r)
		}
	}()
	database.ConnectDB()
	return database.GetDB()
}

func TestCreateVipMember_BadPhoto_RefusesAndCreatesNothing(t *testing.T) {
	db := setupRealDB(t)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &acModel.VipMember{}))

	creator := userModel.Users{
		Firstname: "A7c",
		Lastname:  "Test",
		UserName:  fmt.Sprintf("zz_a7c_%d", time.Now().UnixNano()),
		Password:  "not-a-real-hash",
		Photo:     "",
		Contact:   "0000000000",
		Status:    userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&creator).Error)
	t.Cleanup(func() {
		db.Exec("DELETE FROM audits WHERE user_id = ?", creator.ID)
		db.Unscoped().Delete(&creator)
	})

	name := fmt.Sprintf("zz_a7c_vip_%d", time.Now().UnixNano())
	req := acModel.VipMemberRequest{
		FirstName: name,
		LastName:  "Member",
		// Well-formed "data:" prefix but not valid base64 - ParseBase64Image
		// must reject it, and it must never reach S3 or the database.
		Photo: "data:image/png;base64,not-valid-base64!!!",
	}

	_, err := usecase.CreateVipMember(req, creator)
	require.Error(t, err, "a bad photo must refuse the whole registration, not silently drop the photo")

	var count int64
	require.NoError(t, db.Model(&acModel.VipMember{}).Where("first_name = ?", name).Count(&count).Error)
	assert.Equal(t, int64(0), count, "no VIP member row must be created when the photo upload fails")
}

func TestCreateVipMember_NoPhoto_StillWorks(t *testing.T) {
	db := setupRealDB(t)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &acModel.VipMember{}))

	creator := userModel.Users{
		Firstname: "A7c",
		Lastname:  "Test",
		UserName:  fmt.Sprintf("zz_a7c_%d", time.Now().UnixNano()),
		Password:  "not-a-real-hash",
		Photo:     "",
		Contact:   "0000000000",
		Status:    userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&creator).Error)
	t.Cleanup(func() {
		// CreateVipMember writes an audit row on success (see
		// userrepo.UpdateAuditLog), on a goroutine - give it time to land
		// before cleanup, and clear it first so the user delete below
		// doesn't hit the audits table's FK.
		time.Sleep(300 * time.Millisecond)
		db.Exec("DELETE FROM audits WHERE user_id = ?", creator.ID)
		db.Unscoped().Delete(&creator)
	})

	name := fmt.Sprintf("zz_a7c_vip_ok_%d", time.Now().UnixNano())
	req := acModel.VipMemberRequest{
		FirstName: name,
		LastName:  "Member",
	}

	member, err := usecase.CreateVipMember(req, creator)
	require.NoError(t, err, "registering a VIP with no photo at all must still work")
	t.Cleanup(func() {
		db.Unscoped().Delete(&acModel.VipMember{}, member.ID)
	})
	assert.NotZero(t, member.ID)
}
