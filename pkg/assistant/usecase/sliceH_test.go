package usecase

import (
	"github.com/ksf-service/pkg/assistant/model"
	"strings"
	"testing"

	invModel "github.com/ksf-service/pkg/inventory/model"
	"github.com/stretchr/testify/require"
)

func TestRenameAnItemBySentenceEndToEnd(t *testing.T) {
	w := newInvAsstWorld(t)
	vest := scStoreItem(t, w, "Vest", "Vest", invModel.KindCounted, 50)
	scStoreItem(t, w, "Torch", "Torch", invModel.KindCounted, 5)
	r := say(t, w.g, "rename the vests to high visibility vests")
	require.Equal(t, "inv2-edit-item", r.Flow, said(r))
	require.True(t, r.NeedsConfirm, said(r))
	sum := strings.Join(r.Summary, " ")
	require.Contains(t, sum, "from “Vest” to “high visibility vests”")
	r = send(t, w.g, r, "", "", true)
	require.Contains(t, said(r), "Checked: The name of Vest is now “high visibility vests”")
	var cur invModel.Item
	w.db.First(&cur, vest.ID)
	require.Equal(t, "high visibility vests", cur.Name)
	require.Equal(t, "Vest", cur.Code)
	require.Equal(t, 50, scOnHand(w.db, vest.ID))

	// a name that another item already has is refused in plain words, before Yes
	r = say(t, w.g, "rename the torches to high visibility vests")
	require.Contains(t, said(r), "There is already an item called high visibility vests")
	w.db.First(&cur, vest.ID)
	require.Equal(t, "high visibility vests", cur.Name)

	// the Admin can too; others cannot
	r = say(t, w.admin, "call the torches head torches")
	require.Equal(t, "inv2-edit-item", r.Flow, said(r))
	r = say(t, w.mia, "rename the torches to head torches")
	require.NotEqual(t, "inv2-edit-item", r.Flow)
}

func TestWatchModerateIncidentsBySentenceAsksWhichCheck(t *testing.T) {
	_, admin := settingsDB(t)
	r := send(t, admin, model.Response{}, "watch moderate incidents after 4 times the limit", "", false)
	require.Equal(t, "adm-check-set", r.Flow, said(r))
	require.Equal(t, "moderate_factor", r.Fields["param"])
	require.Equal(t, "limit", r.Fields["what"])
	require.NotNil(t, r.Ask)
	require.Equal(t, "check", r.Ask.Field)
	r = send(t, admin, r, "incident_unassigned", "", false)
	require.True(t, r.NeedsConfirm, said(r))
	require.Contains(t, strings.Join(r.Summary, " "), "from 2 times to 4 times")
	r = send(t, admin, r, "", "", true)
	require.Contains(t, said(r), "Done.")
	require.Equal(t, float64(4), checkNow(t, admin, "incident_unassigned").Values["moderate_factor"])
}

func TestSendMeATestMorningSummaryByTheAssistant(t *testing.T) {
	db, admin := settingsDB(t)
	summary, final := sayAndConfirm(t, admin, "send me the morning summary now")
	require.Equal(t, "adm-digest-test", summary.Flow, said(summary))
	require.Contains(t, strings.Join(summary.Summary, " "), "only you")
	require.Contains(t, said(final), "Done. I sent you a test of the morning summary")
	var n int64
	db.Table("notifications").Where("user_id = ? AND type = ?", admin.ID, "morning_summary").Count(&n)
	require.EqualValues(t, 1, n)
	// asking again at once is refused in plain words
	_, again := sayAndConfirm(t, admin, "send me the morning summary now")
	require.Contains(t, said(again), "wait a minute before asking again")
}
