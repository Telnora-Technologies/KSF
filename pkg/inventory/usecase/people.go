package usecase

// The Hand-out desk: the Guardian works from a PERSON. A list of the people in the system with what each holds, a page
// for one person (what they hold now, what they gave back before) and one hand-out of several things in a single
// action. It all runs on the same ledger as the Items page: nothing here is stored separately, nothing is edited or
// deleted, and a hand-out is undone with the usual Undo. No phone numbers, e-mail addresses or passwords are ever
// returned, and there is no money.

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/pkg/inventory/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// ---------------------------------------------------------------- the list of people

// PersonRow is one person in the Hand-out desk list. Only these fields: no contact details.
type PersonRow struct {
	ID       uint     `json:"id"`
	Name     string   `json:"name"`
	Roles    []string `json:"roles"`
	Holding  int      `json:"holding"`         // things in their hands now (a count of everything, not of lines)
	Overdue  int      `json:"overdue"`         // how many of those are past their return date
	Waiting  int      `json:"waiting_confirm"` // how many of those they have not yet confirmed receiving
	Inactive bool     `json:"inactive,omitempty"`
}

type holdTotals struct{ holding, overdue, waiting int }

// totalsByUser adds up, per person, what the ledger says they hold now.
func totalsByUser(db *gorm.DB) (map[uint]*holdTotals, error) {
	hs, err := holdersFor(db, "", 0)
	if err != nil {
		return nil, err
	}
	out := map[uint]*holdTotals{}
	for _, h := range hs {
		if h.HolderType != model.HolderUser {
			continue
		}
		t := out[h.HolderID]
		if t == nil {
			t = &holdTotals{}
			out[h.HolderID] = t
		}
		t.holding += h.Quantity
		if h.Overdue {
			t.overdue += h.Quantity
		}
		if !h.Confirmed {
			t.waiting += h.Quantity
		}
	}
	return out, nil
}

func rolesOfUsers(db *gorm.DB, ids []uint) map[uint][]string {
	out := map[uint][]string{}
	if len(ids) == 0 {
		return out
	}
	var rows []struct {
		UserID uint
		Name   string
	}
	for start := 0; start < len(ids); start += 500 {
		end := start + 500
		if end > len(ids) {
			end = len(ids)
		}
		var part []struct {
			UserID uint
			Name   string
		}
		db.Raw(`SELECT ur.user_id AS user_id, r.name AS name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id IN ?`, ids[start:end]).Scan(&part)
		rows = append(rows, part...)
	}
	seen := map[string]bool{}
	for _, r := range rows {
		k := fmt.Sprintf("%d/%s", r.UserID, r.Name)
		if seen[k] || r.Name == "" {
			continue
		}
		seen[k] = true
		out[r.UserID] = append(out[r.UserID], r.Name)
	}
	for _, v := range out {
		sort.Strings(v)
	}
	return out
}

// maxPeopleRows keeps one answer a sensible size; a search narrows it down.
const maxPeopleRows = 600

// PeopleDesk lists the people the Guardian can hand things to: every active account (never a deleted one), plus
// anybody who still holds equipment even if their account was switched off since (marked inactive, so what they
// hold is never out of sight). `search` matches the words of their name; onlyHolding keeps those holding something.
func PeopleDesk(actor userModel.Users, search string, onlyHolding bool) ([]PersonRow, error) {
	if err := requireGuardian(actor); err != nil {
		return nil, err
	}
	db := dbh()
	totals, err := totalsByUser(db)
	if err != nil {
		return nil, err
	}
	var rows []struct {
		ID        uint
		Firstname string
		Lastname  string
		UserName  string
		Status    string
	}
	if err := db.Table("users").Select("id, firstname, lastname, user_name, status").Where("deleted_at IS NULL").Limit(20000).Scan(&rows).Error; err != nil {
		return nil, errors.New("could not load the people")
	}
	words := strings.Fields(strings.ToLower(search))
	var kept []PersonRow
	var ids []uint
	for _, r := range rows {
		active := r.Status == "" || r.Status == userModel.USER_STATUS_ACTIVE
		t := totals[r.ID]
		if !active && (t == nil || t.holding == 0) {
			continue
		}
		name := strings.TrimSpace(r.Firstname + " " + r.Lastname)
		hay := strings.ToLower(name + " " + r.UserName)
		okWords := true
		for _, w := range words {
			if !strings.Contains(hay, w) {
				okWords = false
				break
			}
		}
		if !okWords {
			continue
		}
		p := PersonRow{ID: r.ID, Name: name, Roles: []string{}, Inactive: !active}
		if t != nil {
			p.Holding, p.Overdue, p.Waiting = t.holding, t.overdue, t.waiting
		}
		if onlyHolding && p.Holding == 0 {
			continue
		}
		kept = append(kept, p)
	}
	sort.SliceStable(kept, func(i, j int) bool {
		if onlyHolding && (kept[i].Overdue > 0) != (kept[j].Overdue > 0) {
			return kept[i].Overdue > 0
		}
		return strings.ToLower(kept[i].Name) < strings.ToLower(kept[j].Name)
	})
	if len(kept) > maxPeopleRows {
		kept = kept[:maxPeopleRows]
	}
	for _, p := range kept {
		ids = append(ids, p.ID)
	}
	roles := rolesOfUsers(db, ids)
	for i := range kept {
		if rs := roles[kept[i].ID]; rs != nil {
			kept[i].Roles = rs
		}
	}
	return kept, nil
}

// ---------------------------------------------------------------- one person

// PersonHolding is one line of what a person holds now.
type PersonHolding struct {
	ItemID        uint       `json:"item_id"`
	ItemCode      string     `json:"item_code"`
	ItemName      string     `json:"item_name"`
	ItemRenamed   bool       `json:"item_renamed"`
	Kind          string     `json:"kind"` // counted or tracked
	Quantity      int        `json:"quantity"`
	OperationID   uint       `json:"operation_id,omitempty"`
	OperationName string     `json:"operation_name,omitempty"`
	Since         time.Time  `json:"since"`
	DueAt         *time.Time `json:"due_at,omitempty"`
	Overdue       bool       `json:"overdue"`
	Confirmed     bool       `json:"confirmed"`
	ConfirmedAt   *time.Time `json:"confirmed_at,omitempty"`
	// ConfirmMethod is "in_person" when the Guardian recorded that they collected it by hand; RecordedBy is who.
	ConfirmMethod string `json:"confirm_method,omitempty"`
	RecordedBy    string `json:"recorded_by,omitempty"`
}

// PersonEarlier is one thing they gave back, or that was recorded as lost.
type PersonEarlier struct {
	MoveID        uint      `json:"move_id"`
	At            time.Time `json:"at"`
	Outcome       string    `json:"outcome"` // returned or lost
	ItemCode      string    `json:"item_code"`
	ItemName      string    `json:"item_name"`
	ItemRenamed   bool      `json:"item_renamed"`
	Quantity      int       `json:"quantity"`
	Condition     string    `json:"condition,omitempty"`
	Note          string    `json:"note,omitempty"`
	OperationName string    `json:"operation_name,omitempty"`
}

// PersonView is the page of one person.
type PersonView struct {
	ID       uint            `json:"id"`
	Name     string          `json:"name"`
	Roles    []string        `json:"roles"`
	Inactive bool            `json:"inactive,omitempty"`
	Holding  []PersonHolding `json:"holding"`
	Earlier  []PersonEarlier `json:"earlier"`
	// totals, like the list shows
	HoldingCount int `json:"holding_count"`
	OverdueCount int `json:"overdue_count"`
	WaitingCount int `json:"waiting_confirm"`
}

func operationNames(db *gorm.DB, ids map[uint]bool) map[uint]string {
	out := map[uint]string{}
	if len(ids) == 0 {
		return out
	}
	list := make([]uint, 0, len(ids))
	for id := range ids {
		list = append(list, id)
	}
	var rows []struct {
		ID   uint
		Name string
	}
	db.Table("operations").Select("id, name").Where("id IN ?", list).Scan(&rows)
	for _, r := range rows {
		out[r.ID] = r.Name
	}
	return out
}

// personHoldings is what one person holds now, a line for each thing and operation: overdue first, then by name.
func personHoldings(db *gorm.DB, userID uint) ([]PersonHolding, error) {
	hs, err := holdersWhere(db, "", 0, model.HolderUser, userID)
	if err != nil {
		return nil, err
	}
	sort.SliceStable(hs, func(i, j int) bool {
		if hs[i].Overdue != hs[j].Overdue {
			return hs[i].Overdue
		}
		if !strings.EqualFold(hs[i].ItemName, hs[j].ItemName) {
			return strings.ToLower(hs[i].ItemName) < strings.ToLower(hs[j].ItemName)
		}
		return strings.ToLower(hs[i].ItemCode) < strings.ToLower(hs[j].ItemCode)
	})
	opIDs := map[uint]bool{}
	for _, h := range hs {
		if h.OperationID != 0 {
			opIDs[h.OperationID] = true
		}
	}
	ops := operationNames(db, opIDs)
	kinds := map[uint]string{}
	out := make([]PersonHolding, 0, len(hs))
	for _, h := range hs {
		if _, ok := kinds[h.ItemID]; !ok {
			var it model.Item
			db.Select("id, kind").First(&it, h.ItemID)
			kinds[h.ItemID] = it.Kind
		}
		out = append(out, PersonHolding{ItemID: h.ItemID, ItemCode: h.ItemCode, ItemName: h.ItemName, ItemRenamed: h.ItemRenamed, Kind: kinds[h.ItemID],
			Quantity: h.Quantity, OperationID: h.OperationID, OperationName: ops[h.OperationID], Since: h.Since, DueAt: h.DueAt,
			Overdue: h.Overdue, Confirmed: h.Confirmed, ConfirmedAt: h.ConfirmedAt, ConfirmMethod: h.ConfirmMethod, RecordedBy: h.RecordedBy})
	}
	return out, nil
}

// PreviewPersonHoldings is the read-only list (the Assistant shows it in its summary before the Guardian says Yes;
// the action itself re-checks the role).
func PreviewPersonHoldings(userID uint) ([]PersonHolding, error) {
	return personHoldings(dbh(), userID)
}

// PersonDesk is everything on one person's page.
func PersonDesk(actor userModel.Users, userID uint) (PersonView, error) {
	if err := requireGuardian(actor); err != nil {
		return PersonView{}, err
	}
	db := dbh()
	var u struct {
		ID        uint
		Firstname string
		Lastname  string
		Status    string
	}
	if err := db.Table("users").Select("id, firstname, lastname, status").Where("id = ? AND deleted_at IS NULL", userID).Scan(&u).Error; err != nil || u.ID == 0 {
		return PersonView{}, errors.New("that person was not found")
	}
	hold, err := personHoldings(db, userID)
	if err != nil {
		return PersonView{}, err
	}
	active := u.Status == "" || u.Status == userModel.USER_STATUS_ACTIVE
	v := PersonView{ID: u.ID, Name: strings.TrimSpace(u.Firstname + " " + u.Lastname), Roles: []string{}, Inactive: !active,
		Holding: hold, Earlier: []PersonEarlier{}}
	if rs := rolesOfUsers(db, []uint{u.ID})[u.ID]; rs != nil {
		v.Roles = rs
	}
	var moves []model.Move
	db.Where("holder_type = ? AND holder_id = ? AND kind IN ? AND undone_by IS NULL AND undo_of IS NULL", model.HolderUser, userID,
		[]string{model.MoveReturn, model.MoveLost}).Order("id DESC").Limit(40).Find(&moves)
	opIDs := map[uint]bool{}
	for _, m := range moves {
		if m.OperationID != 0 {
			opIDs[m.OperationID] = true
		}
	}
	ops := operationNames(db, opIDs)
	for _, h := range hold {
		v.HoldingCount += h.Quantity
		if h.Overdue {
			v.OverdueCount += h.Quantity
		}
		if !h.Confirmed {
			v.WaitingCount += h.Quantity
		}
	}
	items := map[uint]model.Item{}
	for _, m := range moves {
		it, ok := items[m.ItemID]
		if !ok {
			db.First(&it, m.ItemID)
			items[m.ItemID] = it
		}
		outcome := "returned"
		if m.Kind == model.MoveLost {
			outcome = "lost"
		}
		cond := ""
		if m.Condition != "" && m.Condition != model.CondGood && m.Kind == model.MoveReturn {
			cond = strings.ReplaceAll(m.Condition, "_", " ")
		}
		v.Earlier = append(v.Earlier, PersonEarlier{MoveID: m.ID, At: m.CreatedAt, Outcome: outcome, ItemCode: it.Code, ItemName: it.Name, ItemRenamed: it.Renamed,
			Quantity: m.Quantity, Condition: cond, Note: m.Note, OperationName: ops[m.OperationID]})
	}
	return v, nil
}

// ---------------------------------------------------------------- what can be handed out

// HandOutCode is one numbered single item that is in the store and in good order.
type HandOutCode struct {
	ItemID uint   `json:"item_id"`
	Code   string `json:"code"`
}

// HandOutItem is one thing the Guardian can pick in the hand-out form: a name, how many are in the store, and (for
// numbered single things like radios) which numbers can be given.
type HandOutItem struct {
	Name    string        `json:"name"`
	Kind    string        `json:"kind"`
	ItemID  uint          `json:"item_id,omitempty"` // a counted item's id
	InStore int           `json:"in_store"`
	Codes   []HandOutCode `json:"codes,omitempty"`
}

// HandOutOperation is an operation the hand-out can be for.
type HandOutOperation struct {
	ID     uint   `json:"id"`
	Name   string `json:"name"`
	Status string `json:"status"`
}

type HandOutOptionsView struct {
	Items      []HandOutItem      `json:"items"`
	Operations []HandOutOperation `json:"operations"`
}

// HandOutOptions is what the hand-out form lets the Guardian pick from.
func HandOutOptions(actor userModel.Users) (HandOutOptionsView, error) {
	if err := requireGuardian(actor); err != nil {
		return HandOutOptionsView{}, err
	}
	db := dbh()
	var items []model.Item
	db.Where("active = ?", true).Order("name, id").Find(&items)
	views := toViews(db, items)
	out := HandOutOptionsView{Items: []HandOutItem{}, Operations: []HandOutOperation{}}
	byName := map[string]int{}
	now := time.Now()
	for _, v := range views {
		key := strings.ToLower(v.Name)
		idx, ok := byName[key]
		if !ok {
			out.Items = append(out.Items, HandOutItem{Name: v.Name, Kind: v.Kind})
			idx = len(out.Items) - 1
			byName[key] = idx
		}
		hi := &out.Items[idx]
		if v.Kind == model.KindCounted {
			hi.ItemID = v.ID
			if v.OnHand > 0 {
				hi.InStore += v.OnHand
			}
			continue
		}
		if v.OnHand < 1 || v.Condition != model.CondGood || (v.ServiceEveryDays > 0 && v.LastServicedAt != nil && now.After(v.LastServicedAt.AddDate(0, 0, v.ServiceEveryDays))) {
			continue
		}
		hi.InStore++
		hi.Codes = append(hi.Codes, HandOutCode{ItemID: v.ID, Code: v.Code})
	}
	db.Table("operations").Select("id, name, status").Where("status IN ?", []string{"active", "scheduled"}).Order("id DESC").Limit(60).Scan(&out.Operations)
	return out, nil
}

// ---------------------------------------------------------------- one hand-out of several things

// HandOutLine is one thing in a hand-out: a counted name with a quantity, a numbered single item by id, or a
// numbered name with a quantity (the first ones in good order are given).
type HandOutLine struct {
	ItemID   uint   `json:"item_id"`
	Name     string `json:"name"`
	Quantity int    `json:"quantity"`
}

// HandOutRequest hands several things to one person in one action. DueAt, OperationID and Note go with every line.
type HandOutRequest struct {
	UserID      uint          `json:"user_id"`
	Lines       []HandOutLine `json:"lines"`
	DueAt       string        `json:"due_at"`
	OperationID uint          `json:"operation_id"`
	Note        string        `json:"note"`
	// InPerson: they collected it from the Guardian's hands. Recorded as received at once, on the Guardian's word:
	// no notice and no fingerprint/PIN step for the person (who may not use the app at all).
	InPerson bool `json:"in_person"`
}

const maxHandOutLines = 40

// HandOut gives all the lines to the person or none of them: one wrong line (not enough in the store, an item that
// is not there) stops the whole hand-out and nothing is written. The lines share one group, so the history shows
// them together and one Undo takes them all back. The person gets one notice asking them to confirm receiving it.
func HandOut(actor userModel.Users, req HandOutRequest) (IssueResult, error) {
	if err := requireGuardian(actor); err != nil {
		return IssueResult{}, err
	}
	if len(req.Lines) == 0 {
		return IssueResult{}, errors.New("add at least one thing to hand out")
	}
	if len(req.Lines) > maxHandOutLines {
		return IssueResult{}, fmt.Errorf("at most %d things in one hand-out", maxHandOutLines)
	}
	db := dbh()
	var who struct {
		ID     uint
		Status string
	}
	db.Table("users").Select("id, status").Where("id = ? AND deleted_at IS NULL", req.UserID).Scan(&who)
	if who.ID == 0 {
		return IssueResult{}, errors.New("that person was not found")
	}
	if who.Status != "" && who.Status != userModel.USER_STATUS_ACTIVE {
		return IssueResult{}, errors.New("that person's account is switched off, so nothing can be handed to them")
	}
	if req.OperationID != 0 {
		if err := checkHolder(db, model.HolderOperation, req.OperationID); err != nil {
			return IssueResult{}, err
		}
	}
	group := newGroup()
	var moves []model.Move
	var warns []string
	err := db.Transaction(func(tx *gorm.DB) error {
		for i, l := range req.Lines {
			ms, _, w, e := issueTx(tx, actor, IssueRequest{ItemID: l.ItemID, Name: l.Name, Quantity: l.Quantity,
				HolderType: model.HolderUser, HolderID: req.UserID, OperationID: req.OperationID, DueAt: req.DueAt, Note: req.Note, GroupID: group})
			if e != nil {
				return fmt.Errorf("Line %d: %s", i+1, e.Error())
			}
			moves = append(moves, ms...)
			warns = append(warns, w...)
		}
		if req.InPerson {
			return confirmInPerson(tx, moves)
		}
		return nil
	})
	if err != nil {
		return IssueResult{}, fmt.Errorf("Nothing was handed out. %s", err.Error())
	}
	msg := describeMoves(db, "Handed out", moves, " to "+holderName(db, model.HolderUser, req.UserID))
	if req.InPerson {
		msg += " Collected in person; the Guardian vouched for it."
	} else {
		notifyIssued(db, actor, req.UserID, moves)
	}
	audit(actor, "inventory: "+msg)
	return IssueResult{Moves: moveViews(db, moves), Warnings: dedupe(warns), Message: msg}, nil
}

func dedupe(in []string) []string {
	seen := map[string]bool{}
	out := []string{}
	for _, s := range in {
		if !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	return out
}

// ---------------------------------------------------------------- taking several things back in one go

// ReturnManyLine is one thing a person gives back: the item (by id, or a name), how many, and (when they hold the
// same thing for two operations) which operation's line.
type ReturnManyLine struct {
	ItemID      uint   `json:"item_id"`
	Name        string `json:"name"`
	Quantity    int    `json:"quantity"`
	OperationID uint   `json:"operation_id"`
}

// ReturnManyRequest takes several things back from one person. Condition and Note go with every line.
type ReturnManyRequest struct {
	UserID    uint             `json:"user_id"`
	Lines     []ReturnManyLine `json:"lines"`
	Condition string           `json:"condition"`
	Note      string           `json:"note"`
}

// ReturnMany takes all the lines back or none of them, as one action (one Undo reverses all of it).
func ReturnMany(actor userModel.Users, req ReturnManyRequest) (IssueResult, error) {
	if err := requireGuardian(actor); err != nil {
		return IssueResult{}, err
	}
	if len(req.Lines) == 0 {
		return IssueResult{}, errors.New("choose at least one thing to take back")
	}
	if len(req.Lines) > 4*maxHandOutLines {
		return IssueResult{}, errors.New("that is too many things at once")
	}
	cond := strings.ToLower(strings.TrimSpace(req.Condition))
	if cond == "" {
		cond = model.CondGood
	}
	if cond != model.CondGood && cond != model.CondNeedsService && cond != model.CondDamaged {
		return IssueResult{}, errors.New("condition must be good, needs_service or damaged")
	}
	db := dbh()
	var n int64
	db.Table("users").Where("id = ? AND deleted_at IS NULL", req.UserID).Count(&n)
	if n == 0 {
		return IssueResult{}, errors.New("that person was not found")
	}
	group := newGroup()
	var moves []model.Move
	err := db.Transaction(func(tx *gorm.DB) error {
		for i, l := range req.Lines {
			if l.Quantity < 1 {
				return fmt.Errorf("Line %d: the quantity must be at least 1", i+1)
			}
			ms, e := returnTx(tx, actor, ReturnRequest{ItemID: l.ItemID, Name: l.Name, Quantity: l.Quantity, HolderType: model.HolderUser,
				HolderID: req.UserID, Condition: cond, Note: req.Note, OperationID: l.OperationID}, cond, group)
			if e != nil {
				return fmt.Errorf("Line %d: %s", i+1, e.Error())
			}
			moves = append(moves, ms...)
		}
		return nil
	})
	if err != nil {
		return IssueResult{}, fmt.Errorf("Nothing was taken back. %s", err.Error())
	}
	msg := describeMoves(db, "Took back", moves, " from "+holderName(db, model.HolderUser, req.UserID))
	var warns []string
	if cond != model.CondGood {
		warns = append(warns, "Marked as "+strings.ReplaceAll(cond, "_", " ")+".")
	}
	audit(actor, "inventory: "+msg)
	return IssueResult{Moves: moveViews(db, moves), Warnings: warns, Message: msg}, nil
}

// confirmInPerson marks hand-overs as received at once: the Guardian vouches that the person collected them from his
// hands. It uses the same confirm state as the person's own confirmation (so they never show as waiting and never
// reach the person's pending list), with the method "in_person"; the Guardian who made the move is the confirmer.
func confirmInPerson(tx *gorm.DB, moves []model.Move) error {
	if len(moves) == 0 {
		return nil
	}
	now := time.Now()
	ids := make([]uint, 0, len(moves))
	for i := range moves {
		ids = append(ids, moves[i].ID)
		moves[i].ConfirmedAt, moves[i].ConfirmMethod = &now, "in_person"
	}
	return tx.Model(&model.Move{}).Where("id IN ?", ids).Updates(map[string]interface{}{"confirmed_at": now, "confirm_method": "in_person"}).Error
}
