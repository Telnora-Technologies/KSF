package usecase

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	userModel "github.com/ksf-service/pkg/users/model"
)

// The Transport and M&E lessons go to exactly their own roles: a transport person sees the transport lessons for their role, M&E
// sees the me-* lessons, and the Admin or a plain account sees none of them.
func TestTransportAndMELessonAudiences(t *testing.T) {
	db := tutorDB(t)
	ids := func(u userModel.Users, prefix string) map[string]bool {
		ls, err := ListLessons(u)
		require.NoError(t, err)
		out := map[string]bool{}
		for _, l := range ls {
			if strings.HasPrefix(l.ID, prefix) {
				out[l.ID] = true
			}
		}
		return out
	}

	lead := mkUser(t, db, "Tess", userModel.ROLE_TRANSPORT_LEAD)
	disp := mkUser(t, db, "Dara", userModel.ROLE_TRANSPORT_DISPATCHER)
	coord := mkUser(t, db, "Cora", userModel.ROLE_TRANSPORT_COORDINATOR)
	cond := mkUser(t, db, "Cody", userModel.ROLE_TRANSPORT_CONDUCTOR)
	me := mkUser(t, db, "Mia", userModel.ROLE_MONITORING)
	admin := mkUser(t, db, "Ada", userModel.ROLE_ADMIN)
	plain := mkUser(t, db, "Pat")

	require.Equal(t, map[string]bool{"trn-home": true, "trn-lead-program": true, "trn-lead-vehicles": true, "trn-lead-team": true,
		"trn-alerts-log": true, "trn-broadcast": true}, ids(lead, "trn-"))
	require.Equal(t, map[string]bool{"trn-home": true, "trn-alerts-log": true, "trn-broadcast": true, "trn-disp-queue": true}, ids(disp, "trn-"))
	require.Equal(t, map[string]bool{"trn-home": true, "trn-coord-mission": true}, ids(coord, "trn-"))
	require.Equal(t, map[string]bool{"trn-home": true, "trn-cond-trip": true}, ids(cond, "trn-"))
	got := ids(me, "me-")
	for _, id := range []string{"me-home", "me-my-team", "me-routine-issues", "me-incident-history", "me-reports", "me-analytics"} {
		require.True(t, got[id], "M&E should be offered %s", id)
	}

	for _, who := range []userModel.Users{admin, plain, me} {
		require.Empty(t, ids(who, "trn-"), "transport lessons must not reach this person")
	}
	for _, who := range []userModel.Users{admin, plain, lead, disp, coord, cond} {
		require.Empty(t, ids(who, "me-"), "M&E lessons must not reach this person")
	}
}
