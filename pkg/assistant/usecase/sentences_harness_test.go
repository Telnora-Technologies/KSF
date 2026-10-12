package usecase

// THE SENTENCE TEST. Real people do not use the Assistant's menu words: they say "who hasn't finished their work", "get
// me a vest for Mia", "the radios are not back". This test feeds a long list of everyday sentences, per role, to the
// Assistant and checks which task each one reaches. Only the FIRST reply is looked at (which flow starts), so no action is
// ever carried out.
//
// A table row says: who says it, what they say, which flow it should reach.
//   - Want "sec-open-actions"            : exactly that flow
//   - Want "a|b"                         : any of those flows is acceptable
//   - Want ""                            : no task should start (menu, the Guide, "I did not understand")
//   - Todo: "why"                        : known misroute, listed in the report but does not fail the test
//
// Run just this test and see the report:  go test ./pkg/assistant/usecase -run TestSentences -v
// The report lists, for every miss, what was said, what was expected and what actually started.

import (
	"fmt"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	incidentModel "github.com/ksf-service/pkg/incident/model"
	invUsecase "github.com/ksf-service/pkg/inventory/usecase"
	opModel "github.com/ksf-service/pkg/operations/model"
	srModel "github.com/ksf-service/pkg/special_roles/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// sentenceCase is one row of a sentence table.
type sentenceCase struct {
	Role string // admin, secretary, guardian, gideon, lead, member, me (M&E)
	Text string
	Want string
	Todo string
}

// sc builds a row: sc("admin", "who is behind", "sec-who-behind"). td builds a known-misroute row with the reason.
func sc(role, text, want string) sentenceCase { return sentenceCase{Role: role, Text: text, Want: want} }
func td(role, text, want, why string) sentenceCase {
	return sentenceCase{Role: role, Text: text, Want: want, Todo: why}
}

// sentenceWorld is the little organisation the sentences are said in. Names a sentence may use:
//
//	people:      Kemi One (kemi), Tobi Two (tobi), Sarah Lead (sarah, access control team lead), Mia Obi (mia), Tom Ade (tom),
//	             Gid Eon (the Gideon of Ops Rising), Sade Secretary, Grace Guardian, Ada Admin, Leo Lead
//	operations:  "Ops Rising" (running now, venue Lekki Hall), "Harvest Night" (scheduled), "Old Mission" (ended)
//	store:       Vest (60), Radio (20, numbered tracked items), Torch (30)
type sentenceWorld struct {
	db     *gorm.DB
	actors map[string]userModel.Users
}

func newSentenceWorld(t *testing.T) sentenceWorld {
	t.Helper()
	db := asstDB(t)
	w := sentenceWorld{db: db, actors: map[string]userModel.Users{}}
	w.actors["admin"] = asstUser(t, db, "Ada", "Admin", "ada", userModel.ROLE_ADMIN)
	w.actors["secretary"] = asstUser(t, db, "Sade", "Secretary", "sade", userModel.ROLE_SECRETARIAT)
	w.actors["guardian"] = asstUser(t, db, "Grace", "Guardian", "grace", userModel.ROLE_INVENTORY)
	w.actors["gideon"] = asstUser(t, db, "Gid", "Eon", "gid", userModel.ROLE_GIDEON)
	w.actors["lead"] = asstUser(t, db, "Sarah", "Lead", "sarah", userModel.ROLE_ACCESS_CONTROL)
	w.actors["member"] = asstUser(t, db, "Kemi", "One", "kemi", userModel.ROLE_ACCESS_CONTROL)
	w.actors["me"] = asstUser(t, db, "Mona", "Eval", "mona", userModel.ROLE_MONITORING)
	tobi := asstUser(t, db, "Tobi", "Two", "tobi", userModel.ROLE_TRAFFIC_UNIT)
	mia := asstUser(t, db, "Mia", "Obi", "mia")
	asstUser(t, db, "Tom", "Ade", "tom")
	asstUser(t, db, "Leo", "Lead", "leo", userModel.ROLE_ACCESS_CONTROL)
	w.actors["traffic"] = tobi

	today := time.Now().In(time.FixedZone("WAT", 3600)).Format("2006-01-02")
	gid := w.actors["gideon"]
	rising := opModel.Operations{Name: "Ops Rising", Venue: "Lekki Hall", EventDate: today, StartTime: "00:00", EndTime: "23:59", CreatorId: w.actors["admin"].ID, Status: "active", GideonId: gid.ID}
	harvest := opModel.Operations{Name: "Harvest Night", Venue: "v", EventDate: "2030-02-02", StartTime: "09:00", EndTime: "17:00", CreatorId: w.actors["admin"].ID, Status: opModel.OperationStatusScheduled}
	old := opModel.Operations{Name: "Old Mission", Venue: "v", EventDate: "2020-01-01", StartTime: "09:00", EndTime: "17:00", CreatorId: w.actors["admin"].ID, Status: opModel.OperationStatusCompleted}
	for _, op := range []*opModel.Operations{&rising, &harvest, &old} {
		require.NoError(t, db.Create(op).Error)
	}
	for _, a := range []srModel.SpecialRoleAssignment{
		{UserID: w.actors["lead"].ID, OperationID: rising.ID, Role: "access_control", IsLead: true, AssignedByID: w.actors["admin"].ID},
		{UserID: w.actors["member"].ID, OperationID: rising.ID, Role: "access_control", AssignedByID: w.actors["admin"].ID},
		{UserID: tobi.ID, OperationID: rising.ID, Role: "traffic_unit", AssignedByID: w.actors["admin"].ID},
		{UserID: mia.ID, OperationID: rising.ID, Role: "surveillance", AssignedByID: w.actors["admin"].ID},
	} {
		require.NoError(t, db.Create(&a).Error)
	}
	oid := rising.ID
	require.NoError(t, db.Create(&incidentModel.Incident{IncidentCode: "SENT-1", Title: "Gate jam", Type: "access", Severity: "critical", Status: "Open", CreatorId: w.actors["member"].ID, OperationId: &oid}).Error)
	g := w.actors["guardian"]
	for _, s := range []invUsecase.AddStockRequest{
		{Name: "Vest", Quantity: 60, Kind: "counted"},
		{Name: "Torch", Quantity: 30, Kind: "counted"},
		{Name: "Radio", Quantity: 20, Kind: "counted"},
	} {
		_, err := invUsecase.AddStock(g, s)
		require.NoError(t, err)
	}
	return w
}

// runSentences feeds every row to the Assistant and returns the report lines for the misses.
func runSentences(t *testing.T, w sentenceWorld, cases []sentenceCase) (misses []string, todo []string, fixed []string) {
	t.Helper()
	for _, c := range cases {
		actor, ok := w.actors[c.Role]
		require.True(t, ok, "unknown role %q in the sentence table", c.Role)
		// every sentence starts a fresh conversation, and the per-person speed limit must not trip
		forget(actor.ID)
		resetGuards()
		resetPlans()
		got := ""
		r, err := Message(actor, model.Request{Answer: c.Text})
		if err != nil {
			got = "ERROR: " + err.Error()
		} else {
			got = r.Flow
		}
		okMatch := false
		if c.Want == "" {
			okMatch = got == ""
		} else {
			for _, alt := range strings.Split(c.Want, "|") {
				if got == strings.TrimSpace(alt) {
					okMatch = true
				}
			}
		}
		if okMatch {
			if c.Todo != "" {
				fixed = append(fixed, "FIXED|"+c.Role+"|"+c.Text)
			}
			continue
		}
		line := fmt.Sprintf("[%s] %q  wanted %q  got %q", c.Role, c.Text, c.Want, got)
		if c.Todo != "" {
			todo = append(todo, line+"  (todo: "+c.Todo+")")
		} else {
			misses = append(misses, line)
		}
	}
	sort.Strings(misses)
	return misses, todo, fixed
}

// checkSentences runs a table and fails on every miss that is not marked Todo.
func checkSentences(t *testing.T, cases []sentenceCase) {
	t.Helper()
	w := newSentenceWorld(t)
	misses, todo, fixed := runSentences(t, w, cases)
	if len(fixed) > 0 {
		t.Logf("%d known misroutes now pass; flip them with flip_sentence_todos.py:\n  %s", len(fixed), strings.Join(fixed, "\n  "))
	}
	if len(todo) > 0 {
		t.Logf("%d known misroutes (marked todo):\n  %s", len(todo), strings.Join(todo, "\n  "))
	}
	t.Logf("%d sentences, %d misses, %d todo", len(cases), len(misses), len(todo))
	if len(misses) > 0 {
		t.Errorf("%d sentence(s) reached the wrong task:\n  %s", len(misses), strings.Join(misses, "\n  "))
	}
}

// A first handful, to prove the harness works.
func TestSentencesHarnessBasics(t *testing.T) {
	checkSentences(t, []sentenceCase{
		sc("admin", "who hasn't finished their work", "sec-who-behind|sec-open-actions"),
		sc("admin", "any problems?", "adm-attention"),
		sc("admin", "create an operation", "create-operation"),
		sc("guardian", "where is radio 14", "inv-where"),
		sc("member", "who is my team lead", "my-team"),
		sc("member", "tell me a joke", ""),
	})
}
