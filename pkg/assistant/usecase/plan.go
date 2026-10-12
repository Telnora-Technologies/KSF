package usecase

// Several actions from one sentence with ONE Yes.
//
// "End Ops Haven and ask Ops Michael for a routine check and send everyone a broadcast": the Assistant asks the
// missing questions for each action in turn, but does NOT carry any of them out. Each action that is ready is put
// aside (kept here, in the server's memory, for 30 minutes). When the last one is ready, one summary lists all of
// them and one Yes does them in order. Before anything is done, every answer of every step is checked again; if one
// step cannot go ahead, nothing is done. If a step fails while they run, the Assistant says exactly which were done
// and which were not run, and stops there.
//
// Only plans made entirely of actions are batched (a look-up in the middle would be answered immediately, so those
// plans keep the older one-confirm-per-action way), and a plan that creates the thing a later step needs (a new
// operation, a new user) is not batched either, because the later step could not choose something that does not exist yet.

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/ksf-service/pkg/assistant/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	"gorm.io/gorm"
)

const (
	planLife    = 30 * time.Minute
	planMaxKeep = 5
)

type planStep struct {
	FlowID  string
	Title   string
	Fields  fields
	Summary []string
}

type plan struct {
	Steps []planStep
	At    time.Time
}

var planStore = struct {
	sync.Mutex
	byUser map[uint]map[string]*plan
}{byUser: map[uint]map[string]*plan{}}

func resetPlans() {
	planStore.Lock()
	planStore.byUser = map[uint]map[string]*plan{}
	planStore.Unlock()
}

// planKeys are the answers that belong to the plan itself, not to any one action.
var planKeys = []string{"plan_id", "plan_next", "plan_mode"}

func stripPlanKeys(f fields) fields {
	out := fields{}
	for k, v := range f {
		skip := false
		for _, pk := range planKeys {
			if k == pk {
				skip = true
			}
		}
		if !skip {
			out[k] = v
		}
	}
	return out
}

// notBatched are the actions whose result a later step may need (so they cannot be planned ahead).
var notBatched = map[string]bool{"create-operation": true, "add-user": true}

// batchable says whether every part of the sentence is an action that can wait for one shared Yes.
func batchable(db *gorm.DB, actor userModel.Users, parts []string) bool {
	for _, p := range parts {
		pf := pickFlow(db, actor, p)
		if pf == nil || pf.Lookup != nil || pf.Execute == nil || notBatched[pf.ID] {
			return false
		}
	}
	return true
}

func newPlanID() string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func getPlan(actorID uint, id string) *plan {
	planStore.Lock()
	defer planStore.Unlock()
	p := planStore.byUser[actorID][id]
	if p == nil || time.Since(p.At) > planLife {
		return nil
	}
	return p
}

func dropPlan(actorID uint, id string) {
	planStore.Lock()
	defer planStore.Unlock()
	delete(planStore.byUser[actorID], id)
}

// bankStep puts a ready action aside and returns the plan's id.
func bankStep(actorID uint, fl *flowDef, f fields, summary []string) string {
	planStore.Lock()
	defer planStore.Unlock()
	m := planStore.byUser[actorID]
	if m == nil {
		m = map[string]*plan{}
		planStore.byUser[actorID] = m
	}
	for id, p := range m { // forget old plans
		if time.Since(p.At) > planLife {
			delete(m, id)
		}
	}
	pid := f["plan_id"]
	p := m[pid]
	if pid == "" || p == nil {
		if len(m) >= planMaxKeep {
			for id := range m {
				delete(m, id)
				break
			}
		}
		pid = newPlanID()
		p = &plan{}
		m[pid] = p
	}
	step := planStep{FlowID: fl.ID, Title: strings.TrimRight(fl.Title, "?."), Fields: stripPlanKeys(f), Summary: summary}
	replaced := false
	for i := range p.Steps {
		if p.Steps[i].FlowID == fl.ID {
			p.Steps[i], replaced = step, true
		}
	}
	if !replaced {
		p.Steps = append(p.Steps, step)
	}
	p.At = time.Now()
	return pid
}

// planSummary handles the moment an action has all its answers during a batched plan. It returns ok=false when the
// action is not part of a batched plan (the normal summary then applies).
func planSummary(db *gorm.DB, actor userModel.Users, fl *flowDef, f fields, resp model.Response) (model.Response, bool) {
	if f["plan_mode"] != "batch" || fl.Lookup != nil {
		return resp, false
	}
	summary := append(fl.Summary(db, f), warningLines(db, fl.ID, f)...)
	if rest := strings.TrimSpace(f["plan_next"]); rest != "" {
		// More to come: put this one aside, do nothing yet, and go on to the next action's questions.
		pid := bankStep(actor.ID, fl, f, summary)
		parts := strings.Split(rest, "^^")
		next := strings.TrimSpace(parts[0])
		nf := fields{"plan_id": pid, "plan_mode": "batch"}
		if len(parts) > 1 {
			nf["plan_next"] = encodePlan(parts[1:])
		}
		r := start(db, actor, model.Request{Answer: next, Fields: nf})
		if r.Flow == "" {
			// The next part could not be understood: show what is ready and stop.
			dropPlan(actor.ID, pid)
			r.Messages = append([]string{"I put “" + strings.TrimRight(fl.Title, "?.") + "” aside but could not understand the next part (“" + next + "”). Nothing was done. Please ask again, one thing at a time."}, r.Messages...)
			return r, true
		}
		k := 1
		if p := getPlan(actor.ID, pid); p != nil {
			k = len(p.Steps)
		}
		r.Messages = append([]string{fmt.Sprintf("Step %d is ready: %s. I will not do anything until you say Yes at the end.", k, strings.TrimRight(fl.Title, "?."))}, r.Messages...)
		return r, true
	}
	if pid := f["plan_id"]; pid != "" {
		p := getPlan(actor.ID, pid)
		if p == nil {
			resp.Done = true
			resp.Fields = fields{}
			resp.Messages = []string{"That plan is no longer here (I only keep it for 30 minutes). Please ask again."}
			resp.Menu = menu(db, actor)
			return resp, true
		}
		lines := []string{}
		all := append([]planStep{}, p.Steps...)
		// the last step is the one on screen: show its current answers
		all = append(all, planStep{FlowID: fl.ID, Title: strings.TrimRight(fl.Title, "?."), Summary: summary})
		for i, st := range all {
			lines = append(lines, fmt.Sprintf("%d. %s", i+1, st.Title))
			for _, l := range st.Summary {
				lines = append(lines, "    "+l)
			}
		}
		lines = append(lines, "One Yes does all of these, in this order. I check every answer again first; if any step cannot go ahead, nothing is done.")
		resp.Messages = []string{fmt.Sprintf("Please check all %d steps before I go ahead:", len(all))}
		resp.Summary = lines
		resp.NeedsConfirm = true
		decorate(db, fl, f, &resp)
		armConfirm(actor.ID, fl.ID, f)
		return resp, true
	}
	return resp, false
}

// recheckFields checks every answer of one action again (never trust the app). It returns the question that fails, and
// whether it is missing (otherwise it is invalid) with the reason.
func recheckFields(db *gorm.DB, fl *flowDef, f fields) (bad *fieldDef, missing bool, err error) {
	for i := range fl.Fields {
		fd := fl.Fields[i]
		if !applies(fd, f) {
			continue
		}
		v := f[fd.Key]
		// A question that must be answered cannot reach the action empty or skipped.
		if (v == "" || v == model.Skip) && !fd.Optional && !fd.Silent && fd.Default == "" {
			return &fl.Fields[i], true, fmt.Errorf("One answer is missing: %s", fd.Prompt)
		}
		if v == "" || v == model.Skip {
			continue
		}
		var cerr error
		switch fd.Kind {
		case model.KindChoice:
			found := false
			for _, o := range fd.Options(db, f) {
				if o.Value == v {
					found = true
				}
			}
			if !found {
				cerr = fmt.Errorf("that choice is not available")
			}
		case model.KindPerson:
			if _, found := personLabel(db, v); !found {
				cerr = fmt.Errorf("I could not find that person")
			}
		case model.KindYesNo:
			if v != "yes" && v != "no" {
				cerr = fmt.Errorf("please answer yes or no")
			}
		default:
			if fd.Check != nil {
				_, cerr = fd.Check(db, v, f)
			}
		}
		if cerr != nil {
			return &fl.Fields[i], false, cerr
		}
	}
	return nil, false, nil
}

// executePlan carries out a whole batched plan after its one Yes.
func executePlan(db *gorm.DB, actor userModel.Users, fl *flowDef, f fields, hash string, resp model.Response) model.Response {
	resp.Done = true
	resp.Fields = fields{}
	resp.Menu = []model.Option{{Value: "menu", Label: "Something else", Flow: ""}}
	pid := f["plan_id"]
	p := getPlan(actor.ID, pid)
	if p == nil {
		resp.Messages = []string{"That plan is no longer here (I only keep it for 30 minutes). Nothing was done. Please ask again."}
		return resp
	}
	steps := append([]planStep{}, p.Steps...)
	steps = append(steps, planStep{FlowID: fl.ID, Title: strings.TrimRight(fl.Title, "?."), Fields: stripPlanKeys(f)})

	// 1. check every step again before doing any of them
	for i, st := range steps {
		sfl := findFlow(st.FlowID)
		if sfl == nil || !allowedFor(db, actor, sfl) {
			userrepo.UpdateAuditLog(actor, "assistant_refused", "a plan step was refused: "+st.Title)
			resp.Messages = []string{fmt.Sprintf("Step %d (%s) is not something your role can do now. Nothing was done.", i+1, st.Title)}
			return resp
		}
		if _, _, err := recheckFields(db, sfl, st.Fields); err != nil {
			resp.Messages = []string{fmt.Sprintf("Step %d (%s) cannot go ahead any more: %s", i+1, st.Title, err.Error()), "Nothing was done. Please ask again."}
			return resp
		}
	}

	// 2. do them in order
	msgs := []string{}
	done := []string{}
	secret := ""
	for i, st := range steps {
		sfl := findFlow(st.FlowID)
		lines := sfl.Summary(db, st.Fields)
		res, err := sfl.Execute(db, actor, st.Fields)
		if err != nil {
			userrepo.UpdateAuditLog(actor, "assistant_failed", fmt.Sprintf("the KSF Assistant stopped a plan at step %d, %s. Asked: %s. Reason: %s", i+1, st.Title, summaryForAudit(lines), err.Error()))
			out := []string{}
			if len(done) > 0 {
				out = append(out, "I did only part of the plan.")
				for _, d := range done {
					out = append(out, "Done: "+d)
				}
			}
			out = append(out, fmt.Sprintf("Stopped at step %d (%s): %s", i+1, st.Title, err.Error()))
			var notRun []string
			for _, later := range steps[i+1:] {
				notRun = append(notRun, later.Title)
			}
			if len(notRun) > 0 {
				out = append(out, "Not run: "+strings.Join(notRun, "; ")+".")
			}
			out = append(out, "Please check the records before you try the rest, so nothing is done twice.")
			resp.Messages = out
			dropPlan(actor.ID, pid)
			return resp
		}
		userrepo.UpdateAuditLog(actor, "assistant", "used the KSF Assistant (step "+fmt.Sprint(i+1)+" of "+fmt.Sprint(len(steps))+"): "+sfl.Title+". "+summaryForAudit(lines))
		first := st.Title
		if len(res.Messages) > 0 {
			first = res.Messages[0]
		}
		done = append(done, first)
		msgs = append(msgs, fmt.Sprintf("Step %d, %s:", i+1, st.Title))
		msgs = append(msgs, res.Messages...)
		msgs = append(msgs, readBack(db, actor, sfl, st.Fields)...)
		if res.Secret != "" {
			secret = res.Secret
		}
	}
	dropPlan(actor.ID, pid)
	resp.Messages = append([]string{fmt.Sprintf("Done. All %d steps were carried out.", len(steps))}, msgs...)
	resp.Secret = secret
	rememberDone(actor.ID, hash, resp.Messages)
	return resp
}
