package usecase

import (
	"strings"
	"testing"

	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

// Owner decision 2026-10-15: M&E gets the plain refusal for transport sentences; the Admin and transport roles do not.
func TestTransportWallForMonitoring(t *testing.T) {
	w := transportTutorWorld(t)
	for _, text := range []string{"show me the transport programs", "how many transport vehicles are on the road", "who is the dispatcher", "list the transport fleet", "any transport alerts"} {
		clearTutor(t, w)
		r := sayTo(t, w.actors["me"], text)
		require.Contains(t, said(r), transportRefusal, "[me] %q", text)
	}
	for _, who := range []string{"admin", "tlead", "tdisp", "tcoord", "tcond", "member"} {
		for _, text := range []string{"show me the transport programs", "who is the dispatcher"} {
			clearTutor(t, w)
			r := sayTo(t, w.actors[who], text)
			require.False(t, strings.Contains(said(r), transportRefusal), "[%s] %q was refused", who, text)
		}
	}
}

func holdsRoles(roles ...userModel.Role) userModel.Users {
	u := userModel.Users{ID: 1}
	for _, r := range roles {
		rr := userModel.Roles{Name: r}
		u.Roles = append(u.Roles, userModel.UserRoles{Role: &rr})
	}
	return u
}

// The wall only triggers on the plain transport words, and only for an M&E-only person.
func TestTransportWallFalsePositives(t *testing.T) {
	me := holdsRoles(userModel.ROLE_MONITORING)
	for _, text := range []string{"show transport programs", "who is the dispatcher", "ask the conductor"} {
		require.True(t, transportWallApplies(me, text), text)
	}
	for _, text := range []string{
		"which vehicles are in the store", "list the fleet", "is the bus stop on the map", "show me the buses today",
		"incident at the transport gate", "blacklist the transport driver", "the transport budget", "a transport expense",
	} {
		require.False(t, transportWallApplies(me, text), text)
	}
	// Not walled: Admin, a transport role, or M&E who also holds Finance, Inventory or Secretariat.
	for _, who := range []userModel.Users{
		holdsRoles(userModel.ROLE_ADMIN), holdsRoles(userModel.ROLE_MONITORING, userModel.ROLE_ADMIN),
		holdsRoles(userModel.ROLE_MONITORING, userModel.ROLE_TRANSPORT_LEAD),
		holdsRoles(userModel.ROLE_MONITORING, userModel.ROLE_FINANCE), holdsRoles(userModel.ROLE_MONITORING, userModel.ROLE_INVENTORY),
		holdsRoles(userModel.ROLE_MONITORING, userModel.ROLE_SECRETARIAT),
	} {
		require.False(t, transportWallApplies(who, "show transport programs"))
	}
}
