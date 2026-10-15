package usecase

import (
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func holding(names ...userModel.Role) userModel.Users {
	u := userModel.Users{}
	for _, n := range names {
		u.Roles = append(u.Roles, userModel.UserRoles{Role: &userModel.Roles{Name: n}})
	}
	return u
}

// Owner decision 2026-10-15: M&E sees no transport; only Admin sees every program.
func TestMonitoringEvaluationSeesNoTransport(t *testing.T) {
	me := holding(userModel.ROLE_MONITORING)
	assert.False(t, seesAllPrograms(me))
	assert.True(t, seesAllPrograms(holding(userModel.ROLE_ADMIN)))
	assert.True(t, IsMonitoringOnly(me))
	assert.False(t, IsMonitoringOnly(holding(userModel.ROLE_MONITORING, userModel.ROLE_ADMIN)))
	assert.False(t, IsMonitoringOnly(holding(userModel.ROLE_MONITORING, userModel.ROLE_TRANSPORT_LEAD)))
	assert.False(t, IsMonitoringOnly(holding(userModel.ROLE_TRANSPORT_DISPATCHER)))

	ok, err := CanAccessProgram(me, 1)
	require.NoError(t, err)
	assert.False(t, ok)

	ids, all, err := visibleProgramIDs(me)
	require.NoError(t, err)
	assert.False(t, all)
	assert.Empty(t, ids)
}
