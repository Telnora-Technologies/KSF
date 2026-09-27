package usecase

// E6c: real tests for RegisterUser and generateUniqueUsername (tracker row
// 13 of the original 15, the last of the original 15 rows) - the one shared
// funnel every account-creation path (Add User, CSV bulk import, first-admin
// bootstrap) goes through. Genuinely untested before this.

import (
	"fmt"
	"testing"
	"time"

	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

// --- generateUniqueUsername: pure, deterministic collision-avoidance logic.
// An in-memory database is the right tool here - no transactions, no
// concurrent-connection pattern, just a straightforward existence check.

func setupUsernameTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}))
	return db
}

func TestGenerateUniqueUsername_ReturnsTheBaseNameWhenAvailable(t *testing.T) {
	db := setupUsernameTestDB(t)
	require.Equal(t, "grace.mensah", generateUniqueUsername(db, "Grace", "Mensah"))
}

func TestGenerateUniqueUsername_AppendsANumericSuffixWhenTaken(t *testing.T) {
	db := setupUsernameTestDB(t)
	require.NoError(t, db.Create(&userModel.Users{UserName: "grace.mensah", Firstname: "G", Lastname: "M", Contact: "1"}).Error)

	require.Equal(t, "grace.mensah2", generateUniqueUsername(db, "Grace", "Mensah"))
}

func TestGenerateUniqueUsername_SkipsSuffixesThatAreAlsoTaken(t *testing.T) {
	db := setupUsernameTestDB(t)
	require.NoError(t, db.Create(&userModel.Users{UserName: "grace.mensah", Firstname: "G", Lastname: "M", Contact: "1"}).Error)
	require.NoError(t, db.Create(&userModel.Users{UserName: "grace.mensah2", Firstname: "G", Lastname: "M", Contact: "2"}).Error)

	require.Equal(t, "grace.mensah3", generateUniqueUsername(db, "Grace", "Mensah"))
}

func TestGenerateUniqueUsername_StripsNonAlphanumericCharacters(t *testing.T) {
	db := setupUsernameTestDB(t)
	// Spaces, apostrophes, and other punctuation are dropped outright (not
	// converted to the "." separator) - only the one "." joining firstname
	// and lastname survives.
	require.Equal(t, "olawaleobrien.david", generateUniqueUsername(db, "Olawale O'Brien", "David!!"))
}

// Found while writing this test, then fixed (see generateUniqueUsername's
// own updated comment): the "." separator between firstname and lastname
// always survives the character strip, so a name with no real letters or
// digits in either part used to leave a bare "." as the username instead of
// falling back to "user" - the emptiness check only ever caught a truly
// empty string, never this equally-invalid case.
func TestGenerateUniqueUsername_FallsBackToUserWhenNameHasNoValidCharacters(t *testing.T) {
	db := setupUsernameTestDB(t)
	require.Equal(t, "user", generateUniqueUsername(db, "!!!", "###"))
}

// --- RegisterUser: the real, shared account-creation funnel - against the
// real local MySQL, since it hashes a real password, writes a real
// transaction spanning two tables, and calls CheckUsernameEmailNotRecentlyDeleted
// (G8c), which needs its own real table.

func makeRegisterUserCleanup(t *testing.T, username string) {
	t.Helper()
	t.Cleanup(func() {
		db := database.GetDB()
		var u userModel.Users
		if err := db.Where("user_name = ?", username).First(&u).Error; err != nil {
			return
		}
		time.Sleep(300 * time.Millisecond)
		db.Exec("DELETE FROM audits WHERE user_id = ?", u.ID)
		db.Exec("DELETE FROM user_roles WHERE user_id = ?", u.ID)
		db.Unscoped().Delete(&u)
	})
}

func TestRegisterUser_CreatesARealHashedAccountAndGrantsTheRole(t *testing.T) {
	setupRealDBAndRedisForLogin(t)
	db := database.GetDB()
	var qrfRole userModel.Roles
	require.NoError(t, db.Where("name = ?", userModel.ROLE_QUICK_RESPONSE).First(&qrfRole).Error)

	username := fmt.Sprintf("zz_register_%d", time.Now().UnixNano())
	makeRegisterUserCleanup(t, username)

	created, err := RegisterUser(userModel.Users{
		Firstname: "ZZ", Lastname: "Register", UserName: username,
		Password: "a-real-password-123", Contact: "0000000000",
	}, []uint{qrfRole.ID})

	require.NoError(t, err)
	require.NotZero(t, created.ID)

	var reread userModel.Users
	require.NoError(t, db.First(&reread, created.ID).Error)
	require.NotEqual(t, "a-real-password-123", reread.Password, "the password must be hashed, never stored as plain text")
	require.NotEmpty(t, reread.Password)

	var roleCount int64
	require.NoError(t, db.Model(&userModel.UserRoles{}).Where("user_id = ? AND role_id = ?", created.ID, qrfRole.ID).Count(&roleCount).Error)
	require.EqualValues(t, 1, roleCount, "the requested role must actually be granted")
}

func TestRegisterUser_RefusesAWeakPasswordAndCreatesNothing(t *testing.T) {
	setupRealDBAndRedisForLogin(t)
	db := database.GetDB()
	username := fmt.Sprintf("zz_register_weak_%d", time.Now().UnixNano())
	makeRegisterUserCleanup(t, username)

	_, err := RegisterUser(userModel.Users{
		Firstname: "ZZ", Lastname: "Weak", UserName: username,
		Password: "short", Contact: "0000000000",
	}, nil)

	require.Error(t, err)
	var count int64
	require.NoError(t, db.Model(&userModel.Users{}).Where("user_name = ?", username).Count(&count).Error)
	require.Zero(t, count, "a refused registration must never create a real account")
}

func TestRegisterUser_InvalidRoleIdRollsBackTheWholeAccount(t *testing.T) {
	setupRealDBAndRedisForLogin(t)
	db := database.GetDB()
	username := fmt.Sprintf("zz_register_badrole_%d", time.Now().UnixNano())
	makeRegisterUserCleanup(t, username)
	const bogusRoleID = 999999999

	_, err := RegisterUser(userModel.Users{
		Firstname: "ZZ", Lastname: "BadRole", UserName: username,
		Password: "a-real-password-123", Contact: "0000000000",
	}, []uint{bogusRoleID})

	require.Error(t, err)
	var count int64
	require.NoError(t, db.Model(&userModel.Users{}).Where("user_name = ?", username).Count(&count).Error)
	require.Zero(t, count, "a bad role id must roll back the user row too, never leave a real, roleless account behind")
}
