package api

import (
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/joho/godotenv"
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	req "github.com/ksf-service/utils/http"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// setupRealDBForAdminExportTest connects to the real local MySQL database
// this repo's dev server uses (the same convention every other real-database
// test in this project follows) — skipped, not failed, when no .env is
// present or the database is unreachable.
func setupRealDBForAdminExportTest(t *testing.T) *gorm.DB {
	t.Helper()
	if err := godotenv.Load("../../../.env"); err != nil {
		t.Skip("no .env: skipping real-database export test")
	}
	defer func() {
		if r := recover(); r != nil {
			t.Skipf("database not reachable: %v", r)
		}
	}()
	database.ConnectDB()
	return database.GetDB()
}

func waitForAdminExportAuditRows(t *testing.T, db *gorm.DB, action string, userId uint) []userModel.Audit {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for {
		var audits []userModel.Audit
		require.NoError(t, db.Where("action = ? AND user_id = ?", action, userId).Find(&audits).Error)
		if len(audits) > 0 || time.Now().After(deadline) {
			return audits
		}
		time.Sleep(10 * time.Millisecond)
	}
}

// TestAdminGetAllUsersForExport_RealDB_AuditAndDataParity proves, against the
// real local MySQL database (not a mock), that the new /admin/users/export
// endpoint (a) writes exactly one audit row per call with a plausible
// human-readable summary, and (b) returns exactly the same personnel data as
// the existing plain AdminGetAllUsers endpoint it wraps — the export adds an
// audit side-effect, it never changes what data comes back.
func TestAdminGetAllUsersForExport_RealDB_AuditAndDataParity(t *testing.T) {
	db := setupRealDBForAdminExportTest(t)

	var adminRole userModel.Roles
	require.NoError(t, db.Where("name = ?", userModel.ROLE_ADMIN).First(&adminRole).Error, "the real 'admin' role must already be seeded (see A22)")

	suffix := time.Now().UnixNano()
	admin := userModel.Users{
		Firstname: "ZZ", Lastname: "C19Export",
		UserName: fmt.Sprintf("zz_c19_admin_%d", suffix),
		Password: "x", Contact: "0000000000", Status: userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&admin).Error)
	require.NoError(t, db.Create(&userModel.UserRoles{UserId: admin.ID, RoleID: &adminRole.ID}).Error)
	require.NoError(t, admin.GetRoles(), "load the real user_roles row back so actor.Roles matches what AuthMiddlewareAdmin would populate")

	p1 := userModel.Users{Firstname: "ZZJohn", Lastname: "C19", UserName: fmt.Sprintf("zz_c19_p1_%d", suffix), Password: "x", Contact: "0000000001", Status: userModel.USER_STATUS_ACTIVE}
	p2 := userModel.Users{Firstname: "ZZJane", Lastname: "C19", UserName: fmt.Sprintf("zz_c19_p2_%d", suffix), Password: "x", Contact: "0000000002", Status: userModel.USER_STATUS_ACTIVE}
	require.NoError(t, db.Create(&p1).Error)
	require.NoError(t, db.Create(&p2).Error)

	t.Cleanup(func() {
		time.Sleep(300 * time.Millisecond)
		for _, id := range []uint{admin.ID, p1.ID, p2.ID} {
			db.Exec("DELETE FROM audits WHERE user_id = ?", id)
		}
		db.Exec("DELETE FROM user_roles WHERE user_id = ?", admin.ID)
		db.Unscoped().Delete(&p1)
		db.Unscoped().Delete(&p2)
		db.Unscoped().Delete(&admin)
	})

	// Baseline: the existing plain list endpoint, same actor.
	listRec := httptest.NewRecorder()
	AdminGetAllUsers(listRec, req.WithLoggedInUserForTest(httptest.NewRequest("GET", "/api/v1/admin/users", nil), admin))
	require.Equal(t, 200, listRec.Code)

	// New: the export endpoint.
	exportRec := httptest.NewRecorder()
	AdminGetAllUsersForExport(exportRec, req.WithLoggedInUserForTest(httptest.NewRequest("GET", "/api/v1/admin/users/export", nil), admin))
	require.Equal(t, 200, exportRec.Code)

	type listResponse struct {
		Success bool              `json:"success"`
		Data    []userModel.Users `json:"data"`
	}
	var listBody, exportBody listResponse
	require.NoError(t, json.Unmarshal(listRec.Body.Bytes(), &listBody))
	require.NoError(t, json.Unmarshal(exportRec.Body.Bytes(), &exportBody))

	// Data-parity proof: build id->row maps from both responses (order isn't
	// guaranteed to match between two independent calls against a real,
	// possibly-populated database) and confirm our two seeded users appear
	// identically in both.
	byIdList := map[uint]userModel.Users{}
	for _, u := range listBody.Data {
		byIdList[u.ID] = u
	}
	byIdExport := map[uint]userModel.Users{}
	for _, u := range exportBody.Data {
		byIdExport[u.ID] = u
	}
	for _, seeded := range []userModel.Users{p1, p2} {
		l, ok := byIdList[seeded.ID]
		require.True(t, ok, "seeded user %d must appear in the plain list endpoint", seeded.ID)
		e, ok := byIdExport[seeded.ID]
		require.True(t, ok, "seeded user %d must appear in the export endpoint", seeded.ID)
		assert.Equal(t, l.Firstname, e.Firstname)
		assert.Equal(t, l.Lastname, e.Lastname)
		assert.Equal(t, l.UserName, e.UserName)
	}

	// Audit proof: exactly one row for this call, plausible human-readable
	// summary, actor correctly attributed.
	audits := waitForAdminExportAuditRows(t, db, "personnel_export", admin.ID)
	require.Len(t, audits, 1, "exactly one audit row must be written per export call")
	assert.Contains(t, audits[0].Details, "exported")
	assert.Contains(t, audits[0].Details, admin.UserName)
	assert.Equal(t, admin.ID, audits[0].UserId)
}

func TestPersonnelExportAuditText(t *testing.T) {
	admin := userModel.Users{ID: 1, Firstname: "Grace", Lastname: "Mensah", UserName: "grace.m"}

	got := personnelExportAuditText(admin, 7)
	want := "Grace Mensah (grace.m) exported 7 personnel record(s)"
	if got != want {
		t.Errorf("got %q, want %q", got, want)
	}
}
