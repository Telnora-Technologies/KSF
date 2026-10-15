package usecase

import (
	"strings"
	"testing"

	"github.com/ksf-service/pkg/tutor/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

// The Tutor follows only the role the person is acting as (the "hat"). With no hat nothing changes.

func lessonIDs(t *testing.T, u userModel.Users) map[string]bool {
	t.Helper()
	ls, err := ListLessons(u)
	require.NoError(t, err)
	out := map[string]bool{}
	for _, l := range ls {
		out[l.ID] = true
	}
	return out
}

func countPrefix(ids map[string]bool, prefix string) int {
	n := 0
	for id := range ids {
		if strings.HasPrefix(id, prefix) {
			n++
		}
	}
	return n
}

func TestHatTutorMonitoringAndTransportLead(t *testing.T) {
	db := tutorDB(t)
	both := mkUser(t, db, "Tess", userModel.ROLE_MONITORING, userModel.ROLE_TRANSPORT_LEAD)

	all := lessonIDs(t, both)
	require.Greater(t, countPrefix(all, "me-"), 0, "no hat: M&E lessons")
	require.Greater(t, countPrefix(all, "trn-"), 0, "no hat: Transport lessons")

	me := lessonIDs(t, both.WithActingRole(userModel.ROLE_MONITORING))
	require.Greater(t, countPrefix(me, "me-"), 0)
	require.Zero(t, countPrefix(me, "trn-"), "M&E hat: no Transport lessons")

	trn := lessonIDs(t, both.WithActingRole(userModel.ROLE_TRANSPORT_LEAD))
	require.Greater(t, countPrefix(trn, "trn-"), 0)
	require.Zero(t, countPrefix(trn, "me-"), "Transport hat: no M&E lessons")
	require.True(t, trn["trn-lead-program"])

	// The lesson list is not the only door: opening or starting a lesson of the other hat is refused.
	_, err := GetLesson(both.WithActingRole(userModel.ROLE_MONITORING), "trn-lead-program")
	require.ErrorIs(t, err, ErrNotFound)
	_, err = Start(both.WithActingRole(userModel.ROLE_TRANSPORT_LEAD), "me-home")
	require.ErrorIs(t, err, ErrNotFound)
	_, err = GetLesson(both, "trn-lead-program")
	require.NoError(t, err, "no hat: both")
}

func TestHatTutorFinanceLessonsNeedTheRoleAndTheHat(t *testing.T) {
	db := tutorDB(t)
	both := mkUser(t, db, "Both", userModel.ROLE_ADMIN, userModel.ROLE_FINANCE)
	adminOnly := mkUser(t, db, "Ada", userModel.ROLE_ADMIN)

	hasFinance := func(ids map[string]bool) bool {
		for _, l := range model.Lessons {
			if model.IsFinanceLesson(l) && ids[l.ID] {
				return true
			}
		}
		return false
	}
	require.True(t, hasFinance(lessonIDs(t, both)), "no hat: the holder sees Finance lessons")
	require.False(t, hasFinance(lessonIDs(t, both.WithActingRole(userModel.ROLE_ADMIN))), "Admin hat: none")
	require.True(t, hasFinance(lessonIDs(t, both.WithActingRole(userModel.ROLE_FINANCE))))
	require.False(t, hasFinance(lessonIDs(t, adminOnly)))
	// A hat must not give the role: the plain Admin acting as Finance gets none (and the API refuses the hat anyway).
	require.False(t, hasFinance(lessonIDs(t, adminOnly.WithActingRole(userModel.ROLE_FINANCE))))

	// Admin-hat lessons are not in the Finance hat.
	adminLessons := lessonIDs(t, both.WithActingRole(userModel.ROLE_ADMIN))
	finLessons := lessonIDs(t, both.WithActingRole(userModel.ROLE_FINANCE))
	var adminOnlyLesson string
	for _, l := range model.Lessons {
		if len(l.Audience) == 1 && l.Audience[0] == "admin" {
			adminOnlyLesson = l.ID
			break
		}
	}
	require.NotEmpty(t, adminOnlyLesson)
	require.True(t, adminLessons[adminOnlyLesson])
	require.False(t, finLessons[adminOnlyLesson])
}

func TestHatTutorGideonAndMonitoring(t *testing.T) {
	db := tutorDB(t)
	admin := mkUser(t, db, "Ada", userModel.ROLE_ADMIN)
	gm := mkUser(t, db, "Gid", userModel.ROLE_GIDEON, userModel.ROLE_MONITORING)
	op := mkOp(t, db, admin.ID)
	require.NoError(t, db.Model(&op).Update("gideon_id", gm.ID).Error)

	g := lessonIDs(t, gm.WithActingRole(userModel.ROLE_GIDEON))
	m := lessonIDs(t, gm.WithActingRole(userModel.ROLE_MONITORING))
	require.Zero(t, countPrefix(g, "me-"), "Gideon hat: no M&E lessons")
	require.Greater(t, countPrefix(m, "me-"), 0)
	for _, l := range model.Lessons {
		if len(l.Audience) == 1 && l.Audience[0] == "gideon" {
			require.True(t, g[l.ID], l.ID)
			require.False(t, m[l.ID], "%s must not show in the M&E hat", l.ID)
		}
	}
}
