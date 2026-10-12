package usecase

import (
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	invModel "github.com/ksf-service/pkg/inventory/model"
	opModel "github.com/ksf-service/pkg/operations/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

type invW struct {
	db                          *gorm.DB
	admin, g, mia, gideon, lead userModel.Users
	op                          opModel.Operations
}

func newInvAsstWorld(t *testing.T) invW {
	db := asstDB(t)
	w := invW{db: db}
	w.admin = asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	w.g = asstUser(t, db, "Grace", "Guardian", "grace", userModel.ROLE_INVENTORY)
	w.mia = asstUser(t, db, "Mia", "Obi", "mia.obi")
	w.gideon = asstUser(t, db, "Gid", "Eon", "gid", userModel.ROLE_GIDEON)
	w.lead = asstUser(t, db, "Leo", "Lead", "leo", userModel.ROLE_ACCESS_CONTROL)
	today := time.Now().Format("2006-01-02")
	w.op = opModel.Operations{Name: "Ops Rising", Venue: "v", EventDate: today, StartTime: "00:00", EndTime: "23:59", CreatorId: w.admin.ID, Status: "active", GideonId: w.gideon.ID}
	require.NoError(t, db.Create(&w.op).Error)
	require.NoError(t, db.Create(&srModel.SpecialRoleAssignment{UserID: w.mia.ID, OperationID: w.op.ID, Role: "access_control", AssignedByID: w.admin.ID}).Error)
	require.NoError(t, db.Create(&srModel.SpecialRoleAssignment{UserID: w.lead.ID, OperationID: w.op.ID, Role: "access_control", AssignedByID: w.admin.ID, IsLead: true}).Error)
	return w
}

// say sends one typed message and returns the reply; yes confirms.
func say(t *testing.T, who userModel.Users, text string) model.Response {
	t.Helper()
	r, err := Message(who, model.Request{Answer: text})
	require.NoError(t, err)
	return r
}

func yes(t *testing.T, who userModel.Users, r model.Response) model.Response {
	t.Helper()
	require.True(t, r.NeedsConfirm, said(r))
	return send(t, who, r, "", "", true)
}

func stock(t *testing.T, w invW, name string) int {
	var n int
	w.db.Raw(`SELECT COALESCE(SUM(m.store_delta),0) FROM inventory_moves m JOIN inventory_items i ON i.id = m.item_id WHERE LOWER(i.name) = ?`, strings.ToLower(name)).Scan(&n)
	return n
}

func TestGuardianAddsStockAndIssuesInOneSentence(t *testing.T) {
	w := newInvAsstWorld(t)
	// a brand-new thing: asks only whether it is counted or numbered
	r := say(t, w.g, "add 50 vests")
	require.Equal(t, "inv-add-stock", r.Flow, said(r))
	require.Contains(t, said(r), "50 Vest (new in the store)")
	require.NotNil(t, r.Ask)
	require.Equal(t, "kind", r.Ask.Field)
	r = send(t, w.g, r, "", "counted", false)
	require.Equal(t, "location", r.Ask.Field)
	r = send(t, w.g, r, "", model.Skip, false)
	r = yes(t, w.g, r)
	require.Contains(t, said(r), "Added 50 Vest")
	require.Equal(t, 50, stock(t, w, "Vest"))

	// issue by sentence: the item, the number and the person are all in it, so only the return date is asked
	r = say(t, w.g, "issue 10 vests to Mia Obi")
	require.Equal(t, "inv-issue", r.Flow, said(r))
	require.Contains(t, said(r), "Item: 10 Vest")
	require.Equal(t, "due", r.Ask.Field, "everything else was understood from the sentence")
	r = send(t, w.g, r, "", model.Skip, false)
	require.Contains(t, strings.Join(r.Summary, " "), "Issue 10 Vest to Mia Obi")
	r = yes(t, w.g, r)
	require.Contains(t, said(r), "Issued 10 Vest to Mia Obi")
	require.Equal(t, 40, stock(t, w, "Vest"))

	// a typo and a plural are forgiven; more than the store has is refused with the number
	r = say(t, w.g, "give out 45 vesst to Mia Obi")
	r = send(t, w.g, r, "", model.Skip, false)
	require.Contains(t, strings.Join(r.Summary, " "), "Warning: only 40 Vest in the store")
	r = send(t, w.g, r, "", "", true)
	require.Contains(t, said(r), "could not do that")
	require.Equal(t, 40, stock(t, w, "Vest"))

	// undo the last action in one tap
	r = say(t, w.g, "undo that")
	require.Equal(t, "inv-undo", r.Flow)
	_ = r
}

func TestUndoFlowReversesTheLastAction(t *testing.T) {
	w := newInvAsstWorld(t)
	r := say(t, w.g, "add 20 vests")
	r = send(t, w.g, r, "", "counted", false)
	r = send(t, w.g, r, "", model.Skip, false)
	yes(t, w.g, r)
	r = say(t, w.g, "issue 5 vests to Mia Obi")
	r = send(t, w.g, r, "", model.Skip, false)
	yes(t, w.g, r)
	require.Equal(t, 15, stock(t, w, "Vest"))
	r = say(t, w.g, "undo")
	r = yes(t, w.g, r)
	require.Contains(t, said(r), "undone")
	require.Equal(t, 20, stock(t, w, "Vest"))
}

func TestStoreQuestionsAreNotTakenForPeopleQuestions(t *testing.T) {
	w := newInvAsstWorld(t)
	r := say(t, w.g, "add 3 radios")
	r = send(t, w.g, r, "", "tracked", false)
	r = send(t, w.g, r, "", model.Skip, false)
	yes(t, w.g, r)
	r = say(t, w.g, "issue radio 1 to Mia Obi")
	require.Equal(t, "inv-issue", r.Flow)
	require.Contains(t, said(r), "Item: Radio 1")
	r = send(t, w.g, r, "", model.Skip, false)
	yes(t, w.g, r)

	r = say(t, w.g, "where is radio 1")
	require.Equal(t, "inv-where", r.Flow, "not the person look-up")
	require.Contains(t, said(r), "Radio 1 is with Mia Obi")
	r = say(t, w.g, "who has radio 1")
	require.Equal(t, "inv-who-has", r.Flow)
	require.Contains(t, said(r), "Mia Obi")
	r = say(t, w.g, "how many radios are left")
	require.Equal(t, "inv-stock", r.Flow, "not how many people")
	require.Contains(t, said(r), "2 in the store, 1 out")
	r = say(t, w.g, "do we have something to light the venue")
	require.Equal(t, "inv-stock", r.Flow)
}

func TestMorningViewShowsWhatNeedsAttention(t *testing.T) {
	w := newInvAsstWorld(t)
	r := say(t, w.g, "add 10 vests")
	r = send(t, w.g, r, "", "counted", false)
	r = send(t, w.g, r, "", model.Skip, false)
	yes(t, w.g, r)
	var vest invModel.Item
	require.NoError(t, w.db.Where("code = ?", "Vest").First(&vest).Error)
	require.NoError(t, w.db.Model(&vest).Update("min_level", 15).Error)
	// the Gideon asks for equipment
	r = say(t, w.gideon, "i need vests")
	require.Equal(t, "inv-ask-equipment", r.Flow, said(r))
	r = send(t, w.gideon, r, "", idText(w.op.ID), false)
	r = send(t, w.gideon, r, "vest 4", "", false)
	r = send(t, w.gideon, r, "", model.Skip, false)
	r = yes(t, w.gideon, r)
	require.Contains(t, said(r), "sent to the Guardian")

	open := say(t, w.g, "")
	text := said(open)
	require.Contains(t, text, "1 equipment request(s) are waiting for you")
	require.Contains(t, text, "Running low: Vest")
	require.Equal(t, "inv-decide", open.Menu[0].Flow, "the fix button for the request comes first")

	// the Guardian decides it by choosing and approving
	r = say(t, w.g, "approve request")
	require.Equal(t, "request", r.Ask.Field)
	r = send(t, w.g, r, "", r.Ask.Options[0].Value, false)
	r = send(t, w.g, r, "", "approve", false)
	r = send(t, w.g, r, "", model.Skip, false)
	r = yes(t, w.g, r)
	require.Contains(t, said(r), "Issued to the operation: 4 Vest")
	require.Equal(t, 6, stock(t, w, "Vest"))
}

func TestOthersCannotUseTheGuardiansFlows(t *testing.T) {
	w := newInvAsstWorld(t)
	_, err := Message(w.mia, model.Request{Flow: "inv-issue"})
	require.Error(t, err)
	r := say(t, w.mia, "issue 5 vests to Mia Obi")
	require.Contains(t, said(r), "cannot do that one for your role")
	_, err = Message(w.lead, model.Request{Flow: "inv-decide"})
	require.Error(t, err)
	// a team member can see what was issued to them
	r = say(t, w.mia, "what equipment was issued to me")
	require.Equal(t, "inv-my-equipment", r.Flow)
	require.Contains(t, said(r), "No equipment is issued to you")
	// the Admin can do everything the Guardian can
	r = say(t, w.admin, "add 5 cones")
	require.Equal(t, "inv-add-stock", r.Flow)
}

func TestStockTakeThroughTheAssistant(t *testing.T) {
	w := newInvAsstWorld(t)
	r := say(t, w.g, "add 20 cones")
	r = send(t, w.g, r, "", "counted", false)
	r = send(t, w.g, r, "", model.Skip, false)
	yes(t, w.g, r)
	r = say(t, w.g, "stock take")
	require.Equal(t, "inv-stocktake", r.Flow)
	r = send(t, w.g, r, "cone 17", "", false)
	r = send(t, w.g, r, "", model.Skip, false)
	require.Contains(t, strings.Join(r.Summary, " "), "counted 17, records say 20")
	r = yes(t, w.g, r)
	require.Contains(t, said(r), "corrected for 1 item")
	require.Equal(t, 17, stock(t, w, "Cone"))
}
