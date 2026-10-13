package usecase

import (
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

// Audiences must be exactly what the Guide itself uses: the guides GetMe lists for a person are the
// catalog guides that Audiences allows.
func TestAudiencesMatchWhatGetMeUses(t *testing.T) {
	db := guideDB(t)
	admin := guideUser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	op := guideOp(t, db, "Ops", 0, admin.ID)
	officer := guideUser(t, db, "Ofi", "Officer", userModel.ROLE_TRAFFIC_UNIT)
	tlead := guideUser(t, db, "Tim", "Lead", userModel.ROLE_TRAFFIC_UNIT)
	plain := guideUser(t, db, "Pat", "Plain")
	me := guideUser(t, db, "Mia", "Eval", userModel.ROLE_MONITORING)
	roster(t, db, officer, op, userModel.ROLE_TRAFFIC_UNIT, false, admin.ID)
	roster(t, db, tlead, op, userModel.ROLE_TRAFFIC_UNIT, true, admin.ID)

	for _, u := range []userModel.Users{admin, officer, tlead, plain, me} {
		aud, isLead, err := Audiences(u)
		require.NoError(t, err)
		require.True(t, aud["everyone"])

		got, err := GetMe(u)
		require.NoError(t, err)
		want := map[string]bool{}
		for _, tp := range catalog {
			if tp.LeadOnly && !isLead {
				continue
			}
			for _, a := range tp.Audience {
				if aud[a] {
					want[tp.ID] = true
					break
				}
			}
		}
		have := map[string]bool{}
		for _, id := range topicIDs(got.Topics) {
			have[id] = true
		}
		require.Equal(t, want, have, u.Firstname)
	}

	aud, isLead, _ := Audiences(plain)
	require.Equal(t, map[string]bool{"everyone": true}, aud)
	require.False(t, isLead)
	aud, isLead, _ = Audiences(tlead)
	require.True(t, isLead)
	require.True(t, aud["team_lead"])
	require.True(t, aud["traffic_unit"])
	aud, _, _ = Audiences(admin)
	require.True(t, aud["admin"])
	require.False(t, aud["traffic_unit"])
}
