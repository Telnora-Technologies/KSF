package usecase

// The ACTING ROLE ("hat"): a person who holds several roles gets the Assistant of the role they are acting as,
// not of all their roles together. These tests go through the real entry point (Message) with a person wearing a
// hat, exactly as the X-Acting-Role header makes the API do, and check the owner's rules for each pair of roles.
// With no hat nothing changes (the sentence tables run without one).

import (
	"strings"
	"testing"

	"github.com/ksf-service/pkg/assistant/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
)

const hatRefused = "I cannot do that one for your role."

func flowsOf(r model.Response) []string {
	out := []string{}
	for _, m := range r.Menu {
		out = append(out, m.Flow)
	}
	return out
}

func hasFlowPrefix(r model.Response, prefix string) bool {
	for _, f := range flowsOf(r) {
		if strings.HasPrefix(f, prefix) {
			return true
		}
	}
	return false
}

func hasFlow(r model.Response, id string) bool {
	for _, f := range flowsOf(r) {
		if f == id {
			return true
		}
	}
	return false
}

// hatSay sends the first message (nothing typed) or one typed sentence, as a fresh conversation.
func hatSay(t *testing.T, who userModel.Users, text string) model.Response {
	t.Helper()
	forget(who.ID)
	resetGuards()
	r, err := Message(who, model.Request{Answer: text})
	require.NoError(t, err)
	return r
}

// onlyStoreFlowIs checks the menu holds no store (inv-) button except the one everybody has.
func onlyStoreFlowIs(t *testing.T, r model.Response) {
	t.Helper()
	for _, f := range flowsOf(r) {
		if strings.HasPrefix(f, "inv-") {
			// What was issued to me, and (for a field person) asking for equipment, are not store powers.
			require.Contains(t, []string{"inv-my-equipment", "inv-ask-equipment", "inv-my-op-holds"}, f, "nothing else of the store")
		}
	}
}

func TestHatAdminAndFinance(t *testing.T) {
	db := asstDB(t)
	both := asstUser(t, db, "Both", "Roles", "both", userModel.ROLE_ADMIN, userModel.ROLE_FINANCE)
	adminHat := both.WithActingRole(userModel.ROLE_ADMIN)
	finHat := both.WithActingRole(userModel.ROLE_FINANCE)

	// No hat: today's behaviour, both roles together.
	r := hatSay(t, both, "how much do we have")
	require.Equal(t, "fin-balance", r.Flow, "no hat: the Finance holder still reaches Finance")

	// Admin hat: money talk is refused, there is no Finance briefing and no Finance button.
	for _, s := range []string{"how much do we have", "paid musa 15k for fuel"} {
		r = hatSay(t, adminHat, s)
		require.Equal(t, "", r.Flow, s)
		require.Equal(t, []string{financeRefusal}, r.Messages, s)
		require.False(t, hasFlowPrefix(r, "fin-"), s)
	}
	r = hatSay(t, adminHat, "")
	require.NotContains(t, said(r), "Finance")
	require.False(t, hasFlowPrefix(r, "fin-"))
	require.True(t, hasFlow(r, "create-operation"), "the Admin hat keeps the Admin menu")
	r = hatSay(t, adminHat, "any problems")
	require.Equal(t, "adm-attention", r.Flow)

	// Finance hat: Finance only, no Admin briefing or buttons; Admin sentences are refused.
	r = hatSay(t, finHat, "")
	require.Contains(t, said(r), "Faithful Steward")
	require.NotContains(t, said(r), "operation")
	for _, f := range flowsOf(r) {
		require.True(t, strings.HasPrefix(f, "fin-") || f == "tutor-menu", "Finance hat shows %s", f)
	}
	r = hatSay(t, finHat, "any problems")
	require.Equal(t, "", r.Flow)
	require.Contains(t, said(r), hatRefused)
	for _, f := range flowsOf(r) {
		require.True(t, strings.HasPrefix(f, "fin-") || f == "tutor-menu", "Finance hat refusal offers %s", f)
	}
	r = hatSay(t, finHat, "how much do we have")
	require.Equal(t, "fin-balance", r.Flow)
}

func TestHatAdminAndSecretariat(t *testing.T) {
	db := asstDB(t)
	both := asstUser(t, db, "Sec", "Both", "secb", userModel.ROLE_ADMIN, userModel.ROLE_SECRETARIAT)
	adminHat := both.WithActingRole(userModel.ROLE_ADMIN)
	secHat := both.WithActingRole(userModel.ROLE_SECRETARIAT)

	require.Equal(t, "sec-plan-meeting", hatSay(t, both, "plan a meeting").Flow, "no hat: both roles together")

	r := hatSay(t, adminHat, "plan a meeting")
	require.Equal(t, "sec-refused", r.Flow, "the Admin hat gets the one-line Secretariat refusal")
	require.False(t, hasFlowPrefix(hatSay(t, adminHat, ""), "sec-plan"))

	r = hatSay(t, secHat, "plan a meeting")
	require.Equal(t, "sec-plan-meeting", r.Flow)
	r = hatSay(t, secHat, "any problems")
	require.Equal(t, "", r.Flow)
	require.Contains(t, said(r), hatRefused)
	r = hatSay(t, secHat, "")
	require.False(t, hasFlow(r, "create-operation"))
	require.False(t, hasFlow(r, "add-user"))
	require.True(t, hasFlow(r, "sec-plan-meeting"))
}

func TestHatInventoryAndSecretariat(t *testing.T) {
	db := asstDB(t)
	both := asstUser(t, db, "Inv", "Sec", "invs", userModel.ROLE_INVENTORY, userModel.ROLE_SECRETARIAT)
	invHat := both.WithActingRole(userModel.ROLE_INVENTORY)
	secHat := both.WithActingRole(userModel.ROLE_SECRETARIAT)

	require.Equal(t, "inv-issue", hatSay(t, both, "issue 5 vests to kemi").Flow, "no hat: both")
	require.Equal(t, "sec-plan-meeting", hatSay(t, both, "plan a meeting").Flow, "no hat: both")

	// Secretariat hat: no inventory flows or chips.
	r := hatSay(t, secHat, "")
	onlyStoreFlowIs(t, r)
	require.True(t, hasFlow(r, "sec-plan-meeting"))
	for _, s := range []string{"issue 5 vests to kemi", "add 50 vests", "write off 2 radios"} {
		r = hatSay(t, secHat, s)
		require.Equal(t, "", r.Flow, s)
	}

	// Inventory hat: store chips, no Secretary chips.
	r = hatSay(t, invHat, "")
	require.True(t, hasFlow(r, "inv-issue"))
	require.False(t, hasFlow(r, "sec-plan-meeting"), "no Secretary chips in the Inventory hat")
	require.False(t, hasFlow(r, "sec-minutes"))
	require.NotEqual(t, "sec-plan-meeting", hatSay(t, invHat, "plan a meeting").Flow)
}

// A Guardian who also leads the QRF team: the Inventory hat has no "You lead QRF" lines or field chips; the QRF hat
// has them but none of the store's powers.
func TestHatInventoryAndQRFLead(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	gq := asstUser(t, db, "Gq", "Lead", "gq", userModel.ROLE_INVENTORY)
	op := mkOp(t, db, admin, "Ops Rising", "active")
	require.NoError(t, db.Create(&srModel.SpecialRoleAssignment{OperationID: op.ID, UserID: gq.ID, Role: srModel.SpecialRole("quick_response"), IsLead: true}).Error)
	require.NoError(t, db.Create(&userModel.Roles{Name: userModel.ROLE_QUICK_RESPONSE}).Error) // roster roles are read from the roles table
	both := userModel.Users{ID: gq.ID, Firstname: gq.Firstname}
	require.NoError(t, both.GetRoles()) // inventory + quick_response (from the roster)
	require.True(t, both.HoldsRole(userModel.ROLE_QUICK_RESPONSE))

	r := hatSay(t, both, "")
	require.Contains(t, said(r), "You lead the QRF team", "no hat: everything together")
	require.True(t, hasFlow(r, "inv-issue"))

	invHat := both.WithActingRole(userModel.ROLE_INVENTORY)
	r = hatSay(t, invHat, "")
	require.NotContains(t, said(r), "You lead", "no lead lines in the Inventory hat")
	require.NotContains(t, said(r), "Ops Rising")
	require.True(t, hasFlow(r, "inv-issue"))
	for _, f := range []string{"team-checkins", "ask-team-routine", "message-my-people"} {
		require.False(t, hasFlow(r, f), "Inventory hat must not show %s", f)
	}
	r = hatSay(t, invHat, "who is my team lead")
	require.NotContains(t, said(r), "team lead of")

	qrfHat := both.WithActingRole(userModel.ROLE_QUICK_RESPONSE)
	r = hatSay(t, qrfHat, "")
	require.Contains(t, said(r), "You lead the QRF team")
	require.True(t, hasFlow(r, "team-checkins"))
	onlyStoreFlowIs(t, r)
	r = hatSay(t, qrfHat, "issue 5 vests to kemi")
	require.NotContains(t, r.Flow, "inv-")
}

// Gideon + M&E: each hat only its own.
func TestHatGideonAndMonitoring(t *testing.T) {
	db := asstDB(t)
	admin := asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	gm := asstUser(t, db, "Gid", "Mon", "gidmon", userModel.ROLE_GIDEON, userModel.ROLE_MONITORING)
	op := mkOp(t, db, admin, "Ops Rising", "active")
	require.NoError(t, db.Model(&op).Update("gideon_id", gm.ID).Error)

	r := hatSay(t, gm, "")
	require.Contains(t, said(r), "command", "no hat: Gideon facts are there")

	g := hatSay(t, gm.WithActingRole(userModel.ROLE_GIDEON), "")
	require.Contains(t, said(g), "Today you command Ops Rising")
	require.True(t, hasFlow(g, "ask-team-routine") || hasFlow(g, "message-my-people") || hasFlow(g, "team-checkins"), "Gideon chips: %v", flowsOf(g))

	m := hatSay(t, gm.WithActingRole(userModel.ROLE_MONITORING), "")
	require.NotContains(t, said(m), "command")
	for _, f := range []string{"ask-team-routine", "message-my-people"} {
		require.False(t, hasFlow(m, f), "M&E hat must not show Gideon chip %s", f)
	}
}

// A Yes shown under one hat can never be used under another.
func TestHatConfirmTicketIsBoundToTheHat(t *testing.T) {
	db := asstDB(t)
	both := asstUser(t, db, "Ada", "Both", "adab", userModel.ROLE_ADMIN, userModel.ROLE_INVENTORY)
	adminHat := both.WithActingRole(userModel.ROLE_ADMIN)
	invHat := both.WithActingRole(userModel.ROLE_INVENTORY)
	fields := map[string]string{"item": "Vest", "quantity": "5", "kind": "counted", "location": model.Skip}

	shown := send(t, adminHat, model.Response{Flow: "inv-add-stock", Fields: fields}, "", "", false)
	require.True(t, shown.NeedsConfirm, said(shown))
	require.Equal(t, "admin", shown.Fields["acting_role"])

	// The same Yes, replayed under the other hat: not carried out, the summary is shown again.
	r := send(t, invHat, model.Response{Flow: "inv-add-stock", Fields: shown.Fields}, "", "", true)
	require.False(t, r.Done, "a Yes shown under the Admin hat must not run under the Inventory hat")
	require.True(t, r.NeedsConfirm, "the summary is shown again for the new hat")
	require.Equal(t, "inventory", r.Fields["acting_role"])

	// And with no hat at all.
	r = send(t, both, model.Response{Flow: "inv-add-stock", Fields: shown.Fields}, "", "", true)
	require.False(t, r.Done)

	// Under the hat it was shown in, the Yes works.
	r = send(t, adminHat, model.Response{Flow: "inv-add-stock", Fields: shown.Fields}, "", "", true)
	require.True(t, r.Done, said(r))

	// With no hat at all the answers are the old ones: no acting_role key.
	plain := send(t, both, model.Response{Flow: "inv-add-stock", Fields: map[string]string{"item": "Cap", "quantity": "2", "kind": "counted", "location": model.Skip}}, "", "", false)
	_, has := plain.Fields["acting_role"]
	require.False(t, has)
	require.True(t, plain.NeedsConfirm)
	done := send(t, both, plain, "", "", true)
	require.True(t, done.Done, said(done))
}

// Places that rebuild the person from their id alone must honour the hat too.
func TestHatTravelsWithTheActorToTheOptionBuilders(t *testing.T) {
	db := asstDB(t)
	both := asstUser(t, db, "Both", "Roles", "both", userModel.ROLE_ADMIN, userModel.ROLE_FINANCE)
	f := fields{}
	withActor(f, both)
	require.True(t, hasRole(finActor(db, f), userModel.ROLE_FINANCE), "no hat: the Finance role is found")
	withActor(f, both.WithActingRole(userModel.ROLE_ADMIN))
	require.False(t, hasRole(finActor(db, f), userModel.ROLE_FINANCE), "Admin hat: the Finance role does not count")
	require.True(t, hasRole(adminActor(db, f), userModel.ROLE_ADMIN))
	require.False(t, hasRole(adminActor(db, f), userModel.ROLE_FINANCE))
	withActor(f, both.WithActingRole(userModel.ROLE_FINANCE))
	require.True(t, hasRole(finActor(db, f), userModel.ROLE_FINANCE))
	require.False(t, hasRole(adminActor(db, f), userModel.ROLE_ADMIN), "Finance hat: the Admin role does not count")
	require.Equal(t, userModel.ROLE_FINANCE, actorOf(f).ActingRole)

	// An app cannot claim a hat: the stamp is always overwritten, and removed when there is none.
	f["acting_role"] = "admin"
	withActor(f, both)
	_, has := f["acting_role"]
	require.False(t, has)
}

func hasRole(u userModel.Users, r userModel.Role) bool {
	for _, ur := range u.Roles {
		if ur.Role != nil && ur.Role.Name == r {
			return true
		}
	}
	return false
}

// Memory and banked plans belong to the person AND the hat: two devices on different hats never wipe each other's,
// and nothing remembered under one hat is used under another.
func TestMemoryAndPlansAreKeptPerHat(t *testing.T) {
	asstDB(t)
	forget(901)
	u := userModel.Users{ID: 901}
	adm := u.WithActingRole(userModel.ROLE_ADMIN)
	fl := &flowDef{ID: "x-flow", Title: "Do it"}

	remember(keyOf(u), fl, fields{"operation": "Ops A"}, false)
	remember(keyOf(adm), fl, fields{"operation": "Ops B"}, false)
	noHat, ok := recall(keyOf(u))
	require.True(t, ok)
	require.Equal(t, "Ops A", noHat.operation)
	hatMem, ok := recall(keyOf(adm))
	require.True(t, ok)
	require.Equal(t, "Ops B", hatMem.operation, "the other device's memory is untouched")

	pidA := bankStep(keyOf(u), fl, fields{}, []string{"a"})
	pidB := bankStep(keyOf(adm), fl, fields{}, []string{"b"})
	require.NotNil(t, getPlan(keyOf(u), pidA))
	require.Nil(t, getPlan(keyOf(adm), pidA), "a plan banked under one hat is not reachable under another")
	require.NotNil(t, getPlan(keyOf(adm), pidB))

	// Opening afresh under one hat clears only that hat's memory and plans.
	forgetFor(adm)
	_, ok = recall(keyOf(adm))
	require.False(t, ok)
	require.Nil(t, getPlan(keyOf(adm), pidB))
	_, ok = recall(keyOf(u))
	require.True(t, ok)
	require.NotNil(t, getPlan(keyOf(u), pidA))

	// forget(id) clears every hat.
	forget(901)
	_, ok = recall(keyOf(u))
	require.False(t, ok)
	require.Nil(t, getPlan(keyOf(u), pidA))
}
