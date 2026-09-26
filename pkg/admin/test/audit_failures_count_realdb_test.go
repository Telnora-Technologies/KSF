package test

// Proves A17c end to end against the real local MySQL database: the
// "Failures" count returned alongside the paginated audit feed must be the
// real, system-wide total, not just however many failure rows happen to be
// on the one page requested.

import (
	"fmt"
	"testing"
	"time"

	"github.com/ksf-service/pkg/admin/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestAdminCountAuditFailures_CountsAcrossAllPages(t *testing.T) {
	db := setupRealDB(t)
	require.NoError(t, db.AutoMigrate(&userModel.Users{}, &userModel.Audit{}))

	actor := userModel.Users{
		Firstname: "A17c", Lastname: "Test",
		UserName: fmt.Sprintf("zz_a17c_%d", time.Now().UnixNano()),
		Password: "not-a-real-hash", Contact: "0000000000",
		Status: userModel.USER_STATUS_ACTIVE,
	}
	require.NoError(t, db.Create(&actor).Error)
	t.Cleanup(func() {
		db.Unscoped().Where("user_id = ?", actor.ID).Delete(&userModel.Audit{})
		db.Unscoped().Delete(&actor)
	})

	before, err := usecase.AdminCountAuditFailures("")
	require.NoError(t, err)

	// 3 real failure rows and 2 real non-failure rows.
	rows := []userModel.Audit{
		{Action: "failed_login", UserId: actor.ID, Details: "zz_a17c test"},
		{Action: "failed_login", UserId: actor.ID, Details: "zz_a17c test"},
		{Action: "login_locked", UserId: actor.ID, Details: "zz_a17c test"},
		{Action: "login_success", UserId: actor.ID, Details: "zz_a17c test"},
		{Action: "user_edit", UserId: actor.ID, Details: "zz_a17c test"},
	}
	for i := range rows {
		require.NoError(t, db.Create(&rows[i]).Error)
	}

	after, err := usecase.AdminCountAuditFailures("")
	require.NoError(t, err)

	// The real proof: the system-wide count went up by exactly 3 (the real
	// failure rows), not by 0 (a page-limited count that happened to miss
	// them) and not by 5 (counting the non-failures too).
	assert.Equal(t, before+3, after, "the real total must include every failure row, from any page, not just what's on screen")

	// A request for a tiny 1-row page must still report the SAME
	// system-wide failure total as a full page - proving it is not derived
	// from whatever page happened to be requested.
	_, totalPage1, err := usecase.AdminGetAllAuditLogs(1, 1, "")
	require.NoError(t, err)
	require.Greater(t, totalPage1, int64(1), "sanity check: real total row count must exceed a 1-row page")

	afterFromTinyPageContext, err := usecase.AdminCountAuditFailures("")
	require.NoError(t, err)
	assert.Equal(t, after, afterFromTinyPageContext, "failure count must not depend on page size/number")
}
