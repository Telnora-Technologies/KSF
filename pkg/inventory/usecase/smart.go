package usecase

// The smart parts of Inventory. All rules over real data, no AI:
//   kits that size themselves to a roster, the readiness check before an operation, the collect-back chase
//   when it ends, the guided stock-take, usage forecasts and patterns, finding a thing through the person who
//   holds it, and the handover the receiver confirms with fingerprint or PIN.

import (
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/pkg/inventory/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/geo"
	"gorm.io/gorm"
)

// ---------------------------------------------------------------- kits

type KitView struct {
	model.Kit
	Lines []LineIn `json:"lines"`
}

func kitView(db *gorm.DB, k model.Kit) KitView {
	v := KitView{Kit: k, Lines: []LineIn{}}
	var ls []model.KitLine
	db.Where("kit_id = ?", k.ID).Order("id").Find(&ls)
	for _, l := range ls {
		v.Lines = append(v.Lines, LineIn{Name: l.Name, Quantity: l.Quantity})
	}
	return v
}

// SaveKit creates or replaces a kit ("Access Control kit": vest, radio, torch). Role (optional) is the team the
// kit is for.
func SaveKit(actor userModel.Users, name, role string, lines []LineIn) (KitView, error) {
	if err := requireGuardian(actor); err != nil {
		return KitView{}, err
	}
	name = trim(name, 80)
	if name == "" || len(lines) == 0 {
		return KitView{}, errors.New("a kit needs a name and at least one thing in it")
	}
	db := dbh()
	for _, l := range lines {
		if trim(l.Name, 80) == "" || l.Quantity < 1 || l.Quantity > 1000 {
			return KitView{}, errors.New("each thing in a kit needs a name and a quantity of at least 1")
		}
		if !nameKnown(db, l.Name) {
			return KitView{}, fmt.Errorf("the store has no item called %q", l.Name)
		}
	}
	var out KitView
	err := db.Transaction(func(tx *gorm.DB) error {
		var k model.Kit
		if e := tx.Where("LOWER(name) = ?", strings.ToLower(name)).First(&k).Error; errors.Is(e, gorm.ErrRecordNotFound) {
			k = model.Kit{Name: name, Role: trim(role, 40), CreatedAt: time.Now()}
			if e := tx.Create(&k).Error; e != nil {
				return e
			}
		} else if e != nil {
			return e
		} else {
			k.Role = trim(role, 40)
			tx.Save(&k)
			tx.Where("kit_id = ?", k.ID).Delete(&model.KitLine{})
		}
		for _, l := range lines {
			if e := tx.Create(&model.KitLine{KitID: k.ID, Name: trim(l.Name, 80), Quantity: l.Quantity}).Error; e != nil {
				return e
			}
		}
		out = kitView(tx, k)
		return nil
	})
	if err != nil {
		return KitView{}, errors.New("could not save the kit")
	}
	audit(actor, "inventory: saved kit "+out.Name)
	return out, nil
}

func ListKits(actor userModel.Users) ([]KitView, error) {
	if err := requireGuardian(actor); err != nil {
		return nil, err
	}
	db := dbh()
	var ks []model.Kit
	db.Order("name").Find(&ks)
	out := make([]KitView, 0, len(ks))
	for _, k := range ks {
		out = append(out, kitView(db, k))
	}
	return out, nil
}

func findKit(db *gorm.DB, name string) (model.Kit, error) {
	var k model.Kit
	if err := db.Where("LOWER(name) = ?", strings.ToLower(trim(name, 80))).First(&k).Error; err != nil {
		var ks []model.Kit
		db.Find(&ks)
		for _, c := range ks {
			if strings.Contains(strings.ToLower(c.Name), strings.ToLower(trim(name, 80))) {
				return c, nil
			}
		}
		return k, fmt.Errorf("there is no kit called %q", name)
	}
	return k, nil
}

// RosterPeople are the distinct people on an operation's roster (and its Gideon), with the team of each.
type RosterPerson struct {
	UserID uint
	Role   string
}

func rosterOf(db *gorm.DB, opID uint, roleOnly string) []RosterPerson {
	var rows []RosterPerson
	db.Raw(`SELECT s.user_id AS user_id, s.role AS role FROM special_role_assignments s
		JOIN users u ON u.id = s.user_id AND u.deleted_at IS NULL WHERE s.operation_id = ?`, opID).Scan(&rows)
	seen := map[uint]bool{}
	out := make([]RosterPerson, 0, len(rows))
	for _, r := range rows {
		if roleOnly != "" && r.Role != roleOnly {
			continue
		}
		if seen[r.UserID] {
			continue
		}
		seen[r.UserID] = true
		out = append(out, r)
	}
	return out
}

type KitPlan struct {
	Kit    string   `json:"kit"`
	People int      `json:"people"`
	Need   []LineIn `json:"need"`
	Short  []string `json:"short"`
	Names  []string `json:"names"`
}

// PlanKit works out what issuing a kit to a roster (or to named people) would take and what is short.
func PlanKit(actor userModel.Users, kitName string, opID uint, userIDs []uint) (KitPlan, error) {
	if err := requireGuardian(actor); err != nil {
		return KitPlan{}, err
	}
	return PreviewKit(kitName, opID, userIDs)
}

// PreviewKit is the read-only plan (what a kit would take and what is short). The Assistant uses it for its
// summary before the Guardian says Yes; the action itself re-checks the role.
func PreviewKit(kitName string, opID uint, userIDs []uint) (KitPlan, error) {
	db := dbh()
	k, err := findKit(db, kitName)
	if err != nil {
		return KitPlan{}, err
	}
	people := userIDs
	if len(people) == 0 {
		if opID == 0 {
			return KitPlan{}, errors.New("say which operation's roster, or which people")
		}
		for _, r := range rosterOf(db, opID, k.Role) {
			people = append(people, r.UserID)
		}
	}
	if len(people) == 0 {
		return KitPlan{}, errors.New("nobody on that roster matches the kit's team")
	}
	plan := KitPlan{Kit: k.Name, People: len(people)}
	for _, id := range people {
		plan.Names = append(plan.Names, personName(db, id))
	}
	kv := kitView(db, k)
	for _, l := range kv.Lines {
		need := l.Quantity * len(people)
		plan.Need = append(plan.Need, LineIn{Name: l.Name, Quantity: need})
		if have := availableByName(db, l.Name); have < need {
			plan.Short = append(plan.Short, fmt.Sprintf("%s: need %d, only %d available", l.Name, need, have))
		}
	}
	return plan, nil
}

// IssueKit gives the kit to each person in one action (one undo covers all of it). If anything is short,
// nothing is issued and the shortages are listed.
func IssueKit(actor userModel.Users, kitName string, opID uint, userIDs []uint, dueAt string) (IssueResult, error) {
	plan, err := PlanKit(actor, kitName, opID, userIDs)
	if err != nil {
		return IssueResult{}, err
	}
	if len(plan.Short) > 0 {
		return IssueResult{}, errors.New("not enough in the store: " + strings.Join(plan.Short, "; "))
	}
	db := dbh()
	k, _ := findKit(db, kitName)
	people := userIDs
	if len(people) == 0 {
		for _, r := range rosterOf(db, opID, k.Role) {
			people = append(people, r.UserID)
		}
	}
	kv := kitView(db, k)
	group := newGroup()
	var all []model.Move
	err = db.Transaction(func(tx *gorm.DB) error {
		for _, uid := range people {
			for _, l := range kv.Lines {
				moves, _, _, e := issueTx(tx, actor, IssueRequest{Name: l.Name, Quantity: l.Quantity, HolderType: model.HolderUser, HolderID: uid,
					OperationID: opID, DueAt: dueAt, Note: k.Name, GroupID: group})
				if e != nil {
					return e
				}
				all = append(all, moves...)
			}
		}
		return nil
	})
	if err != nil {
		return IssueResult{}, err
	}
	// each person gets one notice asking them to confirm what they received
	perUser := map[uint][]model.Move{}
	for _, m := range all {
		perUser[m.HolderID] = append(perUser[m.HolderID], m)
	}
	for uid, ms := range perUser {
		notifyIssued(db, actor, uid, ms)
	}
	msg := fmt.Sprintf("Issued the %s to %d people.", k.Name, len(people))
	audit(actor, "inventory: "+msg)
	return IssueResult{Moves: moveViews(db, all[:min(len(all), 50)]), Message: msg}, nil
}

func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}

// ---------------------------------------------------------------- readiness check

// SaveNeedRule says how much of a thing an operation needs per number of people ("1 radio per 3 people").
func SaveNeedRule(actor userModel.Users, name string, quantity, perPeople int) (model.NeedRule, error) {
	if err := requireGuardian(actor); err != nil {
		return model.NeedRule{}, err
	}
	name = trim(name, 80)
	if name == "" || quantity < 1 || perPeople < 1 {
		return model.NeedRule{}, errors.New("a rule needs a name, a quantity and how many people it covers")
	}
	db := dbh()
	if !nameKnown(db, name) {
		return model.NeedRule{}, fmt.Errorf("the store has no item called %q", name)
	}
	var r model.NeedRule
	if e := db.Where("LOWER(name) = ?", strings.ToLower(name)).First(&r).Error; errors.Is(e, gorm.ErrRecordNotFound) {
		r = model.NeedRule{Name: name, Quantity: quantity, PerPeople: perPeople}
		if e := db.Create(&r).Error; e != nil {
			return model.NeedRule{}, errors.New("could not save the rule")
		}
	} else {
		r.Quantity, r.PerPeople = quantity, perPeople
		db.Save(&r)
	}
	audit(actor, fmt.Sprintf("inventory: rule %d %s per %d people", quantity, name, perPeople))
	return r, nil
}

type ReadyLine struct {
	Name    string `json:"name"`
	Need    int    `json:"need"`
	Out     int    `json:"out"` // already issued for this operation
	ToIssue int    `json:"to_issue"`
	Have    int    `json:"have"`   // available in the store now
	Short   int    `json:"short"`  // still missing after the store
	Source  string `json:"source"` // "rule" or "history"
	Note    string `json:"note"`
}

type Readiness struct {
	OperationID   uint        `json:"operation_id"`
	OperationName string      `json:"operation_name"`
	People        int         `json:"people"`
	Lines         []ReadyLine `json:"lines"`
	ServiceDue    []string    `json:"service_due"`
	Ready         bool        `json:"ready"`
	Summary       string      `json:"summary"`
}

// outForOperation: units of a name issued for an operation and not yet back.
func outForOperation(db *gorm.DB, name string, opID uint) int {
	var ids []uint
	db.Model(&model.Item{}).Where("LOWER(name) = ?", strings.ToLower(name)).Pluck("id", &ids)
	if len(ids) == 0 {
		return 0
	}
	var n int
	db.Model(&model.Move{}).Select("COALESCE(SUM(holder_delta),0)").Where("item_id IN ? AND operation_id = ? AND holder_type <> ''", ids, opID).Scan(&n)
	return n
}

// ReadinessFor checks what an operation needs against what the store has. Needs come from the Guardian's
// rules ("1 radio per 3 people") and, for things with no rule, from what past operations of this kind actually
// used per person.
func ReadinessFor(actor userModel.Users, opID uint) (Readiness, error) {
	db := dbh()
	if !IsGuardian(actor) {
		var n int64
		db.Table("operations").Where("id = ? AND gideon_id = ?", opID, actor.ID).Count(&n)
		if n == 0 {
			return Readiness{}, errors.New("you can only check the readiness of an operation you command")
		}
	}
	var op struct {
		Name     string
		GideonID uint
	}
	db.Table("operations").Select("name, gideon_id").Where("id = ?", opID).Scan(&op)
	if op.Name == "" {
		return Readiness{}, errors.New("that operation was not found")
	}
	people := len(rosterOf(db, opID, ""))
	if op.GideonID != 0 {
		onRoster := false
		for _, r := range rosterOf(db, opID, "") {
			if r.UserID == op.GideonID {
				onRoster = true
			}
		}
		if !onRoster {
			people++
		}
	}
	res := Readiness{OperationID: opID, OperationName: op.Name, People: people, Lines: []ReadyLine{}, ServiceDue: []string{}}
	need := map[string]*ReadyLine{}
	var order []string
	var rules []model.NeedRule
	db.Order("name").Find(&rules)
	for _, r := range rules {
		n := int(math.Ceil(float64(people)/float64(r.PerPeople))) * r.Quantity
		need[strings.ToLower(r.Name)] = &ReadyLine{Name: r.Name, Need: n, Source: "rule", Note: fmt.Sprintf("%d per %d people", r.Quantity, r.PerPeople)}
		order = append(order, strings.ToLower(r.Name))
	}
	// history: per-person use in finished operations, for things without a rule
	histNeeds := historyPerPerson(db, opID)
	for name, perPerson := range histNeeds {
		key := strings.ToLower(name)
		if _, has := need[key]; has || perPerson <= 0 {
			continue
		}
		n := int(math.Ceil(perPerson * float64(people)))
		need[key] = &ReadyLine{Name: name, Need: n, Source: "history", Note: fmt.Sprintf("about %.2f per person in past operations", perPerson)}
		order = append(order, key)
	}
	sort.Strings(order)
	ready := true
	for _, key := range order {
		l := need[key]
		l.Out = outForOperation(db, l.Name, opID)
		l.ToIssue = l.Need - l.Out
		if l.ToIssue < 0 {
			l.ToIssue = 0
		}
		l.Have = availableByName(db, l.Name)
		if l.ToIssue > l.Have {
			l.Short = l.ToIssue - l.Have
			ready = false
		}
		res.Lines = append(res.Lines, *l)
	}
	var items []model.Item
	db.Where("active = ? AND kind = ?", true, model.KindTracked).Find(&items)
	for _, v := range toViews(db, items) {
		if (v.DueService || v.Condition == model.CondNeedsService) && v.OnHand > 0 {
			res.ServiceDue = append(res.ServiceDue, v.Code)
		}
	}
	res.Ready = ready
	if len(res.Lines) == 0 {
		res.Summary = fmt.Sprintf("%s has %d people. There are no equipment rules yet, so I cannot size what it needs. Add a rule like \"1 radio per 3 people\".", op.Name, people)
	} else if ready {
		res.Summary = fmt.Sprintf("%s (%d people) is ready: everything it needs is out or in the store.", op.Name, people)
	} else {
		var shorts []string
		for _, l := range res.Lines {
			if l.Short > 0 {
				shorts = append(shorts, fmt.Sprintf("%d %s", l.Short, l.Name))
			}
		}
		res.Summary = fmt.Sprintf("%s (%d people) is short of: %s.", op.Name, people, strings.Join(shorts, ", "))
	}
	return res, nil
}

// historyPerPerson: for each thing, how many were used per person in finished operations (the average over up to
// the last five operations that had a roster).
func historyPerPerson(db *gorm.DB, excludeOp uint) map[string]float64 {
	var ops []uint
	db.Table("operations").Where("status IN ? AND id <> ?", []string{"completed", "archived"}, excludeOp).Order("id DESC").Limit(8).Pluck("id", &ops)
	totals := map[string]float64{}
	counts := map[string]int{}
	for _, op := range ops {
		ppl := len(rosterOf(db, op, ""))
		if ppl == 0 {
			continue
		}
		var rows []struct {
			Name string
			N    int
		}
		db.Raw(`SELECT i.name AS name, SUM(m.quantity) AS n FROM inventory_moves m JOIN inventory_items i ON i.id = m.item_id
			WHERE m.operation_id = ? AND m.kind = ? AND m.undone_by IS NULL GROUP BY i.name`, op, model.MoveIssue).Scan(&rows)
		for _, r := range rows {
			totals[r.Name] += float64(r.N) / float64(ppl)
			counts[r.Name]++
		}
	}
	out := map[string]float64{}
	for n, t := range totals {
		out[n] = t / float64(counts[n])
	}
	return out
}

// ---------------------------------------------------------------- collect-back chase

type ChaseResult struct {
	Issued    int      `json:"issued"`
	Back      int      `json:"back"`
	Out       int      `json:"out"`
	Notified  int      `json:"notified"`
	Escalated int      `json:"escalated"`
	People    []string `json:"people"`
	Message   string   `json:"message"`
}

// CollectBack reports how much of what an operation had is back, and (when chase is true) messages each person
// still holding something, and their team lead when the item is overdue.
func CollectBack(actor userModel.Users, opID uint, chase bool) (ChaseResult, error) {
	db := dbh()
	if !IsGuardian(actor) {
		var n int64
		db.Table("operations").Where("id = ? AND gideon_id = ?", opID, actor.ID).Count(&n)
		if n == 0 || chase {
			return ChaseResult{}, errors.New("only the Guardian can chase returns")
		}
	}
	return collectBack(actor, opID, chase)
}

// PreviewCollect is the read-only progress (the Assistant shows it before the Guardian says Yes to a chase).
func PreviewCollect(opID uint) (ChaseResult, error) {
	return collectBack(userModel.Users{}, opID, false)
}

func collectBack(actor userModel.Users, opID uint, chase bool) (ChaseResult, error) {
	db := dbh()
	var name string
	db.Table("operations").Select("name").Where("id = ?", opID).Scan(&name)
	if name == "" {
		return ChaseResult{}, errors.New("that operation was not found")
	}
	res := ChaseResult{People: []string{}}
	db.Model(&model.Move{}).Select("COALESCE(SUM(quantity),0)").Where("operation_id = ? AND kind = ? AND undone_by IS NULL", opID, model.MoveIssue).Scan(&res.Issued)
	holders, _ := holdersFor(db, "", opID)
	perUser := map[uint][]string{}
	perOp := []string{}
	overdueUsers := map[uint]bool{}
	for _, h := range holders {
		res.Out += h.Quantity
		label := fmt.Sprintf("%d %s", h.Quantity, h.ItemName)
		if h.HolderType == model.HolderUser {
			perUser[h.HolderID] = append(perUser[h.HolderID], label)
			if h.Overdue {
				overdueUsers[h.HolderID] = true
			}
		} else {
			perOp = append(perOp, label)
		}
	}
	res.Back = res.Issued - res.Out
	if res.Back < 0 {
		res.Back = 0
	}
	for uid := range perUser {
		res.People = append(res.People, personName(db, uid))
	}
	sort.Strings(res.People)
	if chase {
		for uid, labels := range perUser {
			notifyUsers([]uint{uid}, "Please return equipment", fmt.Sprintf("%s has ended. Please return: %s.", name, strings.Join(labels, ", ")), "inventory_chase", opID)
			res.Notified++
			if overdueUsers[uid] {
				for _, lead := range leadsOf(db, opID, uid) {
					notifyUsers([]uint{lead}, "Equipment not returned", fmt.Sprintf("%s still has: %s (%s).", personName(db, uid), strings.Join(labels, ", "), name), "inventory_chase", opID)
					res.Escalated++
				}
			}
		}
		if len(perOp) > 0 {
			var gid uint
			db.Table("operations").Select("gideon_id").Where("id = ?", opID).Scan(&gid)
			if gid != 0 {
				notifyUsers([]uint{gid}, "Equipment still with the operation", fmt.Sprintf("%s still has: %s. Please arrange its return to the store.", name, strings.Join(perOp, ", ")), "inventory_chase", opID)
				res.Notified++
			}
		}
		audit(actor, fmt.Sprintf("inventory: chased returns for %s (%d people)", name, res.Notified))
	}
	if res.Issued == 0 {
		res.Message = fmt.Sprintf("Nothing was issued for %s.", name)
	} else if res.Out == 0 {
		res.Message = fmt.Sprintf("Everything issued for %s is back (%d items).", name, res.Issued)
	} else {
		res.Message = fmt.Sprintf("%d of %d items for %s are back; %d still out with %d people or the operation.", res.Back, res.Issued, name, res.Out, len(perUser))
	}
	return res, nil
}

// leadsOf: the team lead(s) of the person's team on the operation.
func leadsOf(db *gorm.DB, opID, userID uint) []uint {
	var ids []uint
	db.Raw(`SELECT DISTINCT l.user_id FROM special_role_assignments m
		JOIN special_role_assignments l ON l.operation_id = m.operation_id AND l.role = m.role AND l.is_lead = ?
		WHERE m.operation_id = ? AND m.user_id = ? AND l.user_id <> ?`, true, opID, userID, userID).Scan(&ids)
	return ids
}

// OperationEnded is called when an operation ends: the Guardians are told what is still out.
func OperationEnded(opID uint) {
	db := dbh()
	var name string
	db.Table("operations").Select("name").Where("id = ?", opID).Scan(&name)
	if name == "" {
		return
	}
	var out int
	db.Model(&model.Move{}).Select("COALESCE(SUM(holder_delta),0)").Where("operation_id = ? AND holder_type <> ''", opID).Scan(&out)
	if out <= 0 {
		return
	}
	notifyUsers(guardianIDs(db), "Operation ended: equipment to collect", fmt.Sprintf("%s has ended and %d items are still out. Open the Assistant and say \"collect back %s\".", name, out, name), "inventory_chase", opID)
}

// ---------------------------------------------------------------- stock-take

type CountIn struct {
	Name    string `json:"name"`
	Counted int    `json:"counted"`
}

type CountDiff struct {
	ItemID     uint   `json:"item_id"`
	Name       string `json:"name"`
	Expected   int    `json:"expected"`
	Counted    int    `json:"counted"`
	Difference int    `json:"difference"`
	Explain    string `json:"explain"`
}

// CompareCount compares what was counted on the shelf with what the ledger says is in the store, and explains
// each difference in plain words (what is out with whom, so a missing return can be recorded first).
func CompareCount(actor userModel.Users, counts []CountIn) ([]CountDiff, error) {
	if err := requireGuardian(actor); err != nil {
		return nil, err
	}
	return PreviewCount(counts)
}

// PreviewCount is the read-only comparison (the Assistant shows it before the Guardian says Yes; applying
// the count re-checks the role).
func PreviewCount(counts []CountIn) ([]CountDiff, error) {
	db := dbh()
	var out []CountDiff
	for _, c := range counts {
		var it model.Item
		if e := db.Where("LOWER(name) = ? AND kind = ? AND active = ?", strings.ToLower(trim(c.Name, 80)), model.KindCounted, true).First(&it).Error; e != nil {
			return nil, fmt.Errorf("the store has no counted item called %q (single numbered items are not counted this way)", c.Name)
		}
		if c.Counted < 0 {
			return nil, errors.New("a count cannot be negative")
		}
		exp := onHandOf(db, it.ID)
		d := CountDiff{ItemID: it.ID, Name: it.Name, Expected: exp, Counted: c.Counted, Difference: c.Counted - exp}
		hs, _ := holdersFor(db, it.Name, 0)
		var parts []string
		for _, h := range hs {
			parts = append(parts, fmt.Sprintf("%d with %s", h.Quantity, h.HolderName))
			if len(parts) == 3 {
				break
			}
		}
		switch {
		case d.Difference == 0:
			d.Explain = "matches the records."
		case d.Difference < 0 && len(parts) > 0:
			d.Explain = fmt.Sprintf("%d fewer than recorded. Out now: %s. If any of those came back without being recorded, record the return first.", -d.Difference, strings.Join(parts, ", "))
		case d.Difference < 0:
			d.Explain = fmt.Sprintf("%d fewer than recorded and nothing is out: they are missing.", -d.Difference)
		case len(parts) > 0:
			d.Explain = fmt.Sprintf("%d more than recorded. A return may not have been recorded (out now: %s), or stock arrived without being added.", d.Difference, strings.Join(parts, ", "))
		default:
			d.Explain = fmt.Sprintf("%d more than recorded: stock may have arrived without being added.", d.Difference)
		}
		out = append(out, d)
	}
	return out, nil
}

// ApplyStockTake corrects the records to the counts (each difference is a recorded correction, never an edit).
func ApplyStockTake(actor userModel.Users, counts []CountIn, location, note string) (string, error) {
	diffs, err := CompareCount(actor, counts)
	if err != nil {
		return "", err
	}
	db := dbh()
	fixed := 0
	for _, d := range diffs {
		if d.Difference == 0 {
			continue
		}
		if _, e := Adjust(actor, d.ItemID, d.Counted, "stock-take "+trim(note, 100)); e != nil {
			return "", e
		}
		fixed++
	}
	lid, _ := locationID(db, location)
	db.Create(&model.StockTake{CreatedAt: time.Now(), ActorID: actor.ID, LocationID: lid, Note: trim(note, 255), Differences: fixed})
	if fixed == 0 {
		return "The count matches the records. Nothing changed.", nil
	}
	return fmt.Sprintf("Records corrected for %d item(s) to match the count.", fixed), nil
}

// ---------------------------------------------------------------- forecast and patterns

type ForecastResult struct {
	Name         string  `json:"name"`
	OnHand       int     `json:"on_hand"`
	PerOperation float64 `json:"per_operation"`
	Operations   int     `json:"operations"`
	OpsLeft      float64 `json:"operations_left"`
	DaysLeft     int     `json:"days_left"`
	Message      string  `json:"message"`
}

// Forecast says how long a thing will last, from how fast past operations used it.
func Forecast(actor userModel.Users, name string) (ForecastResult, error) {
	if err := requireGuardian(actor); err != nil {
		return ForecastResult{}, err
	}
	db := dbh()
	var items []model.Item
	db.Where("LOWER(name) = ? AND active = ?", strings.ToLower(trim(name, 80)), true).Find(&items)
	if len(items) == 0 {
		return ForecastResult{}, fmt.Errorf("I do not have an item called %q", name)
	}
	ids := make([]uint, len(items))
	onHand := 0
	for i, it := range items {
		ids[i] = it.ID
		onHand += onHandOf(db, it.ID)
	}
	res := ForecastResult{Name: items[0].Name, OnHand: onHand}
	since := time.Now().AddDate(0, 0, -180)
	var rows []struct {
		Op uint
		N  int
	}
	db.Model(&model.Move{}).Select("operation_id AS op, SUM(quantity) AS n").
		Where("item_id IN ? AND kind = ? AND undone_by IS NULL AND operation_id > 0 AND created_at >= ?", ids, model.MoveIssue, since).Group("operation_id").Scan(&rows)
	total := 0
	for _, r := range rows {
		total += r.N
	}
	res.Operations = len(rows)
	if res.Operations == 0 {
		res.Message = fmt.Sprintf("%d %s in the store. There is no history of use yet, so I cannot forecast.", onHand, res.Name)
		return res, nil
	}
	res.PerOperation = float64(total) / float64(res.Operations)
	if res.PerOperation > 0 {
		res.OpsLeft = float64(onHand) / res.PerOperation
	}
	var recent int64
	db.Table("operations").Where("created_at >= ?", time.Now().AddDate(0, 0, -90)).Count(&recent)
	perMonth := float64(recent) / 3
	if perMonth > 0 && res.OpsLeft > 0 {
		res.DaysLeft = int(res.OpsLeft / perMonth * 30)
	}
	msg := fmt.Sprintf("%d %s in the store. Past operations used about %.0f each time (%d operations), so that is enough for about %.1f more operations", onHand, res.Name, res.PerOperation, res.Operations, res.OpsLeft)
	if res.DaysLeft > 0 {
		msg += fmt.Sprintf(" (about %d days at the recent pace)", res.DaysLeft)
	}
	res.Message = msg + "."
	if res.OpsLeft < 2 {
		res.Message += " That is low: consider getting more."
	}
	return res, nil
}

// Patterns flags what looks wrong across the records: a team that keeps returning things damaged, and a person
// who has held a lot for a long time.
func Patterns(actor userModel.Users) ([]string, error) {
	if err := requireGuardian(actor); err != nil {
		return nil, err
	}
	db := dbh()
	var out []string
	since := time.Now().AddDate(0, 0, -90)
	var rows []struct {
		Role    string
		Total   int
		Damaged int
	}
	db.Raw(`SELECT s.role AS role, COUNT(*) AS total,
			SUM(CASE WHEN m.condition IN ('damaged','needs_service') THEN 1 ELSE 0 END) AS damaged
		FROM inventory_moves m JOIN special_role_assignments s ON s.user_id = m.holder_id AND s.operation_id = m.operation_id
		WHERE m.kind = ? AND m.holder_type = ? AND m.undone_by IS NULL AND m.created_at >= ? GROUP BY s.role`, model.MoveReturn, model.HolderUser, since).Scan(&rows)
	for _, r := range rows {
		if r.Damaged >= 3 && float64(r.Damaged)/float64(r.Total) >= 0.3 {
			out = append(out, fmt.Sprintf("The %s team returned %d of %d things damaged or needing service in the last 90 days.", strings.ReplaceAll(r.Role, "_", " "), r.Damaged, r.Total))
		}
	}
	holders, _ := holdersFor(db, "", 0)
	perUser := map[uint]int{}
	oldest := map[uint]time.Time{}
	for _, h := range holders {
		if h.HolderType != model.HolderUser {
			continue
		}
		perUser[h.HolderID] += h.Quantity
		if t, ok := oldest[h.HolderID]; !ok || h.Since.Before(t) {
			oldest[h.HolderID] = h.Since
		}
	}
	for uid, n := range perUser {
		if n >= 5 && time.Since(oldest[uid]) > 14*24*time.Hour {
			out = append(out, fmt.Sprintf("%s has held %d items for over 14 days.", personName(db, uid), n))
		}
	}
	sort.Strings(out)
	if out == nil {
		out = []string{}
	}
	return out, nil
}

// ---------------------------------------------------------------- find it through the person

type WhereResult struct {
	Item    string  `json:"item"`
	Message string  `json:"message"`
	Lat     float64 `json:"latitude,omitempty"`
	Lng     float64 `json:"longitude,omitempty"`
}

// WhereIs finds a thing: in the store (and where), or with a person (and where that person was last seen,
// and whether that is at the venue), or with an operation.
func WhereIs(actor userModel.Users, name string) ([]WhereResult, error) {
	if err := requireGuardian(actor); err != nil {
		return nil, err
	}
	db := dbh()
	n := strings.ToLower(trim(name, 80))
	var items []model.Item
	db.Where("(LOWER(code) = ? OR LOWER(name) = ?) AND active = ?", n, n, true).Order("id").Find(&items)
	if len(items) == 0 {
		return nil, fmt.Errorf("I do not have an item called %q", name)
	}
	var out []WhereResult
	for _, v := range toViews(db, items) {
		if v.Kind == model.KindCounted {
			msg := fmt.Sprintf("%s: %d in the store", v.Name, v.OnHand)
			if v.LocationName != "" {
				msg += " (" + v.LocationName + ")"
			}
			hs, _ := holdersFor(db, v.Name, 0)
			if len(hs) > 0 {
				msg += fmt.Sprintf(", %d out with %d holder(s)", v.Out, len(hs))
			}
			out = append(out, WhereResult{Item: v.Name, Message: msg + "."})
			continue
		}
		if v.OnHand > 0 {
			msg := v.Code + " is in the store"
			if v.LocationName != "" {
				msg += " (" + v.LocationName + ")"
			}
			if v.Condition != model.CondGood {
				msg += ", " + strings.ReplaceAll(v.Condition, "_", " ")
			}
			out = append(out, WhereResult{Item: v.Code, Message: msg + "."})
			continue
		}
		hs, _ := holdersFor(db, v.Code, 0)
		if len(hs) == 0 {
			out = append(out, WhereResult{Item: v.Code, Message: v.Code + " is not in the store and nobody is recorded as holding it (" + strings.ReplaceAll(v.Condition, "_", " ") + ")."})
			continue
		}
		h := hs[0]
		r := WhereResult{Item: v.Code}
		if h.HolderType == model.HolderOperation {
			r.Message = fmt.Sprintf("%s is with the operation %s.", v.Code, h.HolderName)
			out = append(out, r)
			continue
		}
		msg := fmt.Sprintf("%s is with %s", v.Code, h.HolderName)
		var loc struct {
			Latitude, Longitude float64
			UpdatedAt           time.Time
		}
		db.Raw(`SELECT cl.latitude AS latitude, cl.longitude AS longitude, cl.updated_at AS updated_at FROM users u
			JOIN current_locations cl ON cl.id = u.current_location_id WHERE u.id = ?`, h.HolderID).Scan(&loc)
		if !loc.UpdatedAt.IsZero() {
			mins := int(time.Since(loc.UpdatedAt).Minutes())
			ago := fmt.Sprintf("%d minutes ago", mins)
			if mins < 1 {
				ago = "just now"
			} else if mins >= 120 {
				ago = fmt.Sprintf("%d hours ago", mins/60)
			}
			msg += ", last seen " + ago
			r.Lat, r.Lng = loc.Latitude, loc.Longitude
			if h.OperationID != 0 {
				var pin struct {
					VenueLatitude, VenueLongitude *float64
					VenueRadiusM                  *uint
				}
				db.Table("operations").Select("venue_latitude, venue_longitude, venue_radius_m").Where("id = ?", h.OperationID).Scan(&pin)
				if pin.VenueLatitude != nil && pin.VenueLongitude != nil {
					radius := 150.0
					if pin.VenueRadiusM != nil {
						radius = float64(*pin.VenueRadiusM)
					}
					d := geo.HaversineMeters(*pin.VenueLatitude, *pin.VenueLongitude, loc.Latitude, loc.Longitude)
					if d <= radius {
						msg += ", at the venue"
					} else {
						msg += fmt.Sprintf(", %d m from the venue", int(d))
					}
				}
			}
		} else {
			msg += " (no location shared)"
		}
		r.Message = msg + "."
		out = append(out, r)
	}
	return out, nil
}

// ---------------------------------------------------------------- handover the receiver confirms

type Pending struct {
	MoveID uint      `json:"move_id"`
	Text   string    `json:"text"`
	At     time.Time `json:"at"`
}

// PendingHandovers: what has been issued to this person and not yet confirmed (open to any signed-in person).
func PendingHandovers(actor userModel.Users) ([]Pending, error) {
	db := dbh()
	var moves []model.Move
	db.Where("holder_type = ? AND holder_id = ? AND kind = ? AND undone_by IS NULL", model.HolderUser, actor.ID, model.MoveIssue).
		Order("id").Find(&moves)
	// Nothing to confirm about things the person no longer holds (the Guardian already took them back or wrote them
	// off): drop the handovers whose item the person holds none of now.
	if len(moves) > 0 {
		type held struct {
			ItemID uint
			Held   int64
		}
		var rows []held
		db.Model(&model.Move{}).Select("item_id, COALESCE(SUM(holder_delta), 0) AS held").
			Where("holder_type = ? AND holder_id = ?", model.HolderUser, actor.ID).Group("item_id").Scan(&rows)
		heldBy := map[uint]int64{}
		for _, r := range rows {
			heldBy[r.ItemID] = r.Held
		}
		// newest handovers first: they are the ones the person still holds
		keep := map[uint]int{} // handover -> how many of it the person still holds
		for i := len(moves) - 1; i >= 0; i-- {
			m := moves[i]
			if heldBy[m.ItemID] > 0 {
				still := int64(m.Quantity)
				if heldBy[m.ItemID] < still { // part of it was already given back: only what is left is to be confirmed
					still = heldBy[m.ItemID]
				}
				if m.ConfirmedAt == nil {
					keep[m.ID] = int(still)
				}
				heldBy[m.ItemID] -= int64(m.Quantity)
			}
		}
		kept := moves[:0]
		for _, m := range moves {
			if left, ok := keep[m.ID]; ok {
				m.Quantity = left
				kept = append(kept, m)
			}
		}
		moves = kept
	} else {
		moves = nil
	}
	groups := map[string][]model.Move{}
	var order []string
	for _, m := range moves {
		key := m.GroupID
		if key == "" {
			key = fmt.Sprintf("m%d", m.ID)
		}
		if _, ok := groups[key]; !ok {
			order = append(order, key)
		}
		groups[key] = append(groups[key], m)
	}
	out := []Pending{}
	for _, k := range order {
		ms := groups[k]
		out = append(out, Pending{MoveID: ms[0].ID, Text: describeMoves(db, "Issued to you:", ms, ""), At: ms[0].CreatedAt})
	}
	return out, nil
}

// ConfirmHandover is the receiver confirming, in their own app, with fingerprint or PIN. It confirms every move
// of the same action. Only the person it was issued to can confirm it.
func ConfirmHandover(actor userModel.Users, moveID uint, method string, lat, lng *float64) (string, error) {
	method = strings.ToLower(strings.TrimSpace(method))
	if method != "biometric" && method != "pin" {
		return "", errors.New("confirm with your fingerprint or your phone PIN")
	}
	db := dbh()
	var m model.Move
	if err := db.First(&m, moveID).Error; err != nil || m.Kind != model.MoveIssue || m.UndoneBy != nil {
		return "", errors.New("that handover was not found")
	}
	if m.HolderType != model.HolderUser || m.HolderID != actor.ID {
		return "", errors.New("only the person it was issued to can confirm it")
	}
	if m.ConfirmedAt != nil {
		return "", errors.New("you already confirmed this")
	}
	now := time.Now()
	q := db.Model(&model.Move{}).Where("holder_type = ? AND holder_id = ? AND kind = ? AND confirmed_at IS NULL AND undone_by IS NULL", model.HolderUser, actor.ID, model.MoveIssue)
	if m.GroupID != "" {
		q = q.Where("group_id = ?", m.GroupID)
	} else {
		q = q.Where("id = ?", m.ID)
	}
	if err := q.Updates(map[string]interface{}{"confirmed_at": now, "confirm_method": method, "confirm_lat": lat, "confirm_lng": lng}).Error; err != nil {
		return "", errors.New("could not save your confirmation")
	}
	// the Guardian who issued it is told
	notifyUsers([]uint{m.ActorID}, "Handover confirmed", fmt.Sprintf("%s confirmed receiving their equipment.", personName(db, actor.ID)), "inventory_move", m.ID)
	return "Thank you. Your receipt is confirmed.", nil
}
