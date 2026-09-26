package api

import (
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/joho/godotenv"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/operations/model"
	userModel "github.com/ksf-service/pkg/users/model"
	req "github.com/ksf-service/utils/http"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// setupRealDBForExportTest connects to the real local MySQL database this
// repo's dev server uses (the same convention every other real-database test
// in this project follows) — skipped, not failed, when no .env is present or
// the database is unreachable.
func setupRealDBForExportTest(t *testing.T) *gorm.DB {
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

// waitForAuditRows polls the real database for audit rows matching action,
// since UpdateAuditLogAbout writes asynchronously (fire-and-forget goroutine)
// rather than before the handler returns.
func waitForAuditRows(t *testing.T, db *gorm.DB, action string, userId uint) []userModel.Audit {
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

// TestGetAllOperationsForExport_RealDB_AuditAndDataParity proves, against the
// real local MySQL database (not a mock), that the new /operations/export
// endpoint (a) writes exactly one audit row per call with a plausible
// human-readable summary, and (b) returns exactly the same operations data as
// the existing plain GetAllOperations endpoint it wraps — the export adds an
// audit side-effect, it never changes what data comes back.
func TestGetAllOperationsForExport_RealDB_AuditAndDataParity(t *testing.T) {
	db := setupRealDBForExportTest(t)

	admin := userModel.Users{
		Firstname: "ZZ", Lastname: "C19Export",
		UserName: fmt.Sprintf("zz_c19_op_%d", time.Now().UnixNano()),
		Password: "x", Contact: "0000000000", Status: userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&admin).Error)
	t.Cleanup(func() {
		time.Sleep(300 * time.Millisecond)
		db.Exec("DELETE FROM audits WHERE user_id = ?", admin.ID)
		db.Unscoped().Delete(&admin)
	})

	op1 := model.Operations{Name: fmt.Sprintf("zz_c19_op_alpha_%d", time.Now().UnixNano()), Venue: "Venue A", EventDate: time.Now().AddDate(0, 0, 10).Format("2006-01-02"), Status: model.OperationStatusActive, CreatorId: admin.ID}
	op2 := model.Operations{Name: fmt.Sprintf("zz_c19_op_bravo_%d", time.Now().UnixNano()), Venue: "Venue B", EventDate: time.Now().AddDate(0, 0, 11).Format("2006-01-02"), Status: model.OperationStatusActive, CreatorId: admin.ID}
	require.NoError(t, db.Create(&op1).Error)
	require.NoError(t, db.Create(&op2).Error)
	t.Cleanup(func() {
		db.Unscoped().Delete(&model.Operations{}, op1.ID)
		db.Unscoped().Delete(&model.Operations{}, op2.ID)
	})

	// Baseline: the existing plain list endpoint, same actor.
	listRec := httptest.NewRecorder()
	GetAllOperations(listRec, req.WithLoggedInUserForTest(httptest.NewRequest("GET", "/api/v1/operations", nil), admin))
	require.Equal(t, 200, listRec.Code)

	// New: the export endpoint.
	exportRec := httptest.NewRecorder()
	GetAllOperationsForExport(exportRec, req.WithLoggedInUserForTest(httptest.NewRequest("GET", "/api/v1/operations/export", nil), admin))
	require.Equal(t, 200, exportRec.Code)

	type listResponse struct {
		Success bool               `json:"success"`
		Data    []model.Operations `json:"data"`
	}
	var listBody, exportBody listResponse
	require.NoError(t, json.Unmarshal(listRec.Body.Bytes(), &listBody))
	require.NoError(t, json.Unmarshal(exportRec.Body.Bytes(), &exportBody))

	// Data-parity proof: build id->row maps from both responses (order isn't
	// guaranteed to match between two independent calls) and confirm our two
	// seeded operations appear identically in both.
	byIdList := map[uint]model.Operations{}
	for _, o := range listBody.Data {
		byIdList[o.ID] = o
	}
	byIdExport := map[uint]model.Operations{}
	for _, o := range exportBody.Data {
		byIdExport[o.ID] = o
	}
	for _, seeded := range []model.Operations{op1, op2} {
		l, ok := byIdList[seeded.ID]
		require.True(t, ok, "seeded operation %d must appear in the plain list endpoint", seeded.ID)
		e, ok := byIdExport[seeded.ID]
		require.True(t, ok, "seeded operation %d must appear in the export endpoint", seeded.ID)
		assert.Equal(t, l.Name, e.Name)
		assert.Equal(t, l.Venue, e.Venue)
		assert.Equal(t, l.EventDate, e.EventDate)
		assert.Equal(t, l.Status, e.Status)
	}

	// Audit proof: exactly one row for this call, plausible human-readable
	// summary, actor correctly attributed.
	audits := waitForAuditRows(t, db, "operation_export", admin.ID)
	require.Len(t, audits, 1, "exactly one audit row must be written per export call")
	assert.Contains(t, audits[0].Details, "exported")
	assert.Contains(t, audits[0].Details, admin.UserName)
	assert.Equal(t, admin.ID, audits[0].UserId)
}

func TestOperationExportAuditText(t *testing.T) {
	admin := userModel.Users{ID: 1, Firstname: "Grace", Lastname: "Mensah", UserName: "grace.m"}

	got := operationExportAuditText(admin, 5)
	want := "Grace Mensah (grace.m) exported 5 operation(s)"
	if got != want {
		t.Errorf("got %q, want %q", got, want)
	}
}
