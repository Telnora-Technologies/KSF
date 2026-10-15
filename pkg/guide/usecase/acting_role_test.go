package usecase

import (
	"strings"
	"testing"

	opModel "github.com/ksf-service/pkg/operations/model"
	model "github.com/ksf-service/pkg/guide/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

// The Guide follows only the role the person is acting as (the "hat"): its audiences, topics and the "You are
// signed in as" line. With no hat nothing changes.

func topicSet(t *testing.T, u userModel.Users) map[string]bool {
	t.Helper()
	me, err := GetMe(u)
	require.NoError(t, err)
	out := map[string]bool{}
	for _, tp := range me.Topics {
		out[tp.ID] = true
	}
	return out
}

func TestHatGuideAdminAndFinance(t *testing.T) {
	db := guideDB(t)
	both := guideUser(t, db, "Both", "Roles", userModel.ROLE_ADMIN, userModel.ROLE_FINANCE)
	adminHat := both.WithActingRole(userModel.ROLE_ADMIN)
	finHat := both.WithActingRole(userModel.ROLE_FINANCE)

	union, _, err := Audiences(both)
	require.NoError(t, err)
	require.True(t, union["admin"] && union["finance"], "no hat: both audiences")

	a, _, err := Audiences(adminHat)
	require.NoError(t, err)
	require.True(t, a["admin"])
	require.False(t, a["finance"], "Admin hat: no Finance content")
	f, _, err := Audiences(finHat)
	require.NoError(t, err)
	require.True(t, f["finance"])
	require.False(t, f["admin"], "Finance hat: no Admin content")
	require.True(t, f["everyone"] && a["everyone"])

	all, adminTopics, finTopics := topicSet(t, both), topicSet(t, adminHat), topicSet(t, finHat)
	for id := range adminTopics {
		require.True(t, all[id])
	}
	for id := range finTopics {
		require.True(t, all[id])
	}
	for _, tp := range catalog {
		if len(tp.Audience) == 1 && tp.Audience[0] == "finance" {
			require.True(t, finTopics[tp.ID], tp.ID)
			require.False(t, adminTopics[tp.ID], "%s must not show in the Admin hat", tp.ID)
		}
		if len(tp.Audience) == 1 && tp.Audience[0] == "admin" {
			require.True(t, adminTopics[tp.ID], tp.ID)
			require.False(t, finTopics[tp.ID], "%s must not show in the Finance hat", tp.ID)
		}
	}

	// The plain-words line.
	me, err := GetMe(adminHat)
	require.NoError(t, err)
	require.Contains(t, strings.Join(me.Lines, " "), "You are signed in as Admin.")
	me, err = GetMe(finHat)
	require.NoError(t, err)
	require.Contains(t, strings.Join(me.Lines, " "), "You are signed in as Finance (the Faithful Steward).")
	require.NotContains(t, strings.Join(me.Lines, " "), "Admin")

	// A topic that is not for the hat cannot be opened by id either.
	for _, tp := range catalog {
		if len(tp.Audience) == 1 && tp.Audience[0] == "finance" {
			_, err := GetTopic(adminHat, tp.ID)
			require.Error(t, err)
			_, err = GetTopic(finHat, tp.ID)
			require.NoError(t, err)
			break
		}
	}
}

func TestHatGuideGideonAndMonitoring(t *testing.T) {
	db := guideDB(t)
	admin := guideUser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	gm := guideUser(t, db, "Gid", "Mon", userModel.ROLE_GIDEON, userModel.ROLE_MONITORING)
	guideOp(t, db, "Ops Rising", gm.ID, admin.ID)

	g, _, err := Audiences(gm.WithActingRole(userModel.ROLE_GIDEON))
	require.NoError(t, err)
	require.True(t, g["gideon"])
	require.False(t, g["monitoring_evaluation"], "Gideon hat: no M&E content")
	m, _, err := Audiences(gm.WithActingRole(userModel.ROLE_MONITORING))
	require.NoError(t, err)
	require.True(t, m["monitoring_evaluation"])
	require.False(t, m["gideon"], "M&E hat: no Gideon content, even though this person commands an operation")

	me, err := GetMe(gm.WithActingRole(userModel.ROLE_MONITORING))
	require.NoError(t, err)
	require.Empty(t, me.Operations, "M&E hat: no operation of the Gideon's counts")
	require.Contains(t, strings.Join(me.Lines, " "), "You are signed in as M&E.")
	me, err = GetMe(gm.WithActingRole(userModel.ROLE_GIDEON))
	require.NoError(t, err)
	require.Len(t, me.Operations, 1)
	require.Contains(t, strings.Join(me.Lines, " "), "Today you command Ops Rising")
}

func TestHatGuideInventoryAndQRFLead(t *testing.T) {
	db := guideDB(t)
	admin := guideUser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	gq := guideUser(t, db, "Gq", "Lead", userModel.ROLE_INVENTORY)
	op := guideOp(t, db, "Ops Rising", 0, admin.ID)
	roster(t, db, gq, op, userModel.ROLE_QUICK_RESPONSE, true, admin.ID)
	require.NoError(t, db.Create(&userModel.Roles{Name: userModel.ROLE_QUICK_RESPONSE}).Error)
	both := userModel.Users{ID: gq.ID, Firstname: gq.Firstname}
	require.NoError(t, both.GetRoles())

	_, lead, err := Audiences(both)
	require.NoError(t, err)
	require.True(t, lead, "no hat: team lead")
	aud, lead, err := Audiences(both.WithActingRole(userModel.ROLE_INVENTORY))
	require.NoError(t, err)
	require.False(t, lead, "Inventory hat: no team lead standing")
	require.False(t, aud["quick_response"] || aud["team_lead"])
	require.True(t, aud["inventory"])
	me, err := GetMe(both.WithActingRole(userModel.ROLE_INVENTORY))
	require.NoError(t, err)
	require.Empty(t, me.Operations)
	require.NotContains(t, strings.Join(me.Lines, " "), "lead")
	require.Contains(t, strings.Join(me.Lines, " "), "Inventory (the Guardian)")

	aud, lead, err = Audiences(both.WithActingRole(userModel.ROLE_QUICK_RESPONSE))
	require.NoError(t, err)
	require.True(t, lead)
	require.True(t, aud["quick_response"] && aud["team_lead"])
	require.False(t, aud["inventory"])
}

// "Coming up" lines and "send to my team lead" follow the hat, like every other place on an operation.
func TestHatGuideUpcomingLinesAndTeamLeadQuestion(t *testing.T) {
	db := guideDB(t)
	admin := guideUser(t, db, "Ada", "Admin", userModel.ROLE_ADMIN)
	p := guideUser(t, db, "Pat", "Both", userModel.ROLE_INVENTORY)
	qrfLead := guideUser(t, db, "Qlead", "One", userModel.ROLE_QUICK_RESPONSE)
	acLead := guideUser(t, db, "Alead", "Two", userModel.ROLE_ACCESS_CONTROL)
	require.NoError(t, db.Create(&userModel.Roles{Name: userModel.ROLE_QUICK_RESPONSE}).Error)

	live := guideOp(t, db, "Ops Live", 0, admin.ID)
	roster(t, db, p, live, userModel.ROLE_QUICK_RESPONSE, false, admin.ID)
	roster(t, db, qrfLead, live, userModel.ROLE_QUICK_RESPONSE, true, admin.ID)
	roster(t, db, p, live, userModel.ROLE_ACCESS_CONTROL, false, admin.ID)
	roster(t, db, acLead, live, userModel.ROLE_ACCESS_CONTROL, true, admin.ID)

	later := opModel.Operations{Name: "Ops Later", Status: "scheduled", CreatorId: admin.ID, EventDate: "2099-01-05", StartTime: "09:00"}
	require.NoError(t, db.Create(&later).Error)
	roster(t, db, p, later, userModel.ROLE_ACCESS_CONTROL, false, admin.ID)
	cmd := opModel.Operations{Name: "Ops Command", Status: "scheduled", CreatorId: admin.ID, GideonId: p.ID, EventDate: "2099-02-05", StartTime: "09:00"}
	require.NoError(t, db.Create(&cmd).Error)

	all := userModel.Users{ID: p.ID, Firstname: p.Firstname}
	require.NoError(t, all.GetRoles())
	text := func(u userModel.Users) string { return strings.Join(upcomingLines(db, u), " | ") }

	require.Contains(t, text(all), "Ops Later")
	require.Contains(t, text(all), "Ops Command")
	ac := text(all.WithActingRole(userModel.ROLE_ACCESS_CONTROL))
	require.Contains(t, ac, "Ops Later")
	require.NotContains(t, ac, "Ops Command", "the Gideon's operation does not count in a field hat")
	require.Empty(t, text(all.WithActingRole(userModel.ROLE_QUICK_RESPONSE)), "QRF has no coming-up operation")
	require.Empty(t, text(all.WithActingRole(userModel.ROLE_INVENTORY)))

	// Question to my team lead: only the lead of the team in the hat is told.
	_, n, err := SaveQuestion(all.WithActingRole(userModel.ROLE_QUICK_RESPONSE), model.AskRequest{Text: "How do I log fuel?", SendTo: "team_lead"})
	require.NoError(t, err)
	require.Equal(t, 1, n)
	var notified []uint
	require.NoError(t, db.Table("notifications").Pluck("user_id", &notified).Error)
	require.Equal(t, []uint{qrfLead.ID}, notified)
	_, n, err = SaveQuestion(all.WithActingRole(userModel.ROLE_INVENTORY), model.AskRequest{Text: "Any news on stock?", SendTo: "team_lead"})
	require.NoError(t, err)
	require.Equal(t, 0, n, "Inventory hat: no team lead")
	_, n, err = SaveQuestion(all, model.AskRequest{Text: "No hat: both leads", SendTo: "team_lead"})
	require.NoError(t, err)
	require.Equal(t, 2, n)
}
