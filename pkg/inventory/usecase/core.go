package usecase

// Inventory core: items, the ledger, issue, return, write-off, count and undo. Every change is a row in the
// ledger (model.Move) carrying its effect on the store (StoreDelta) and on the holder (HolderDelta); what
// is on hand and what a person holds are SUMS of those rows. Nothing is ever edited or deleted: a mistake is
// corrected by an undo row. There is no money here (the Guardian does not handle money).

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"
	"unicode"

	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/inventory/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"gorm.io/gorm"
)

// IsGuardian: the Inventory role, or the Admin (who can do everything the Guardian can).
func IsGuardian(actor userModel.Users) bool {
	return userUsecase.CallerHasRole(actor, userModel.ROLE_INVENTORY) || userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN)
}

func requireGuardian(actor userModel.Users) error {
	if !IsGuardian(actor) {
		return errors.New("only the Guardian (Inventory) or the Admin can do that")
	}
	return nil
}

func dbh() *gorm.DB { return database.GetDB() }

func audit(actor userModel.Users, text string) {
	userrepo.UpdateAuditLog(actor, "inventory", text)
}

func trim(s string, n int) string {
	s = strings.TrimSpace(s)
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

// ---------------------------------------------------------------- views

// ItemView is an item with what the ledger says about it.
type ItemView struct {
	model.Item
	LocationName string `json:"location_name,omitempty"`
	OnHand       int    `json:"on_hand"` // in the store now
	Out          int    `json:"out"`     // with people or operations now
	Low          bool   `json:"low"`     // below its minimum level
	DueService   bool   `json:"due_service"`
}

type sumRow struct {
	ItemID uint
	N      int
}

func (v *ItemView) fill(onHand, out int, now time.Time) {
	v.OnHand, v.Out = onHand, out
	v.Low = v.Kind == model.KindCounted && v.MinLevel > 0 && onHand < v.MinLevel
	v.DueService = v.ServiceEveryDays > 0 && v.LastServicedAt != nil && now.After(v.LastServicedAt.AddDate(0, 0, v.ServiceEveryDays))
}

func toViews(db *gorm.DB, items []model.Item) []ItemView {
	if len(items) == 0 {
		return []ItemView{}
	}
	ids := make([]uint, len(items))
	for i, it := range items {
		ids[i] = it.ID
	}
	var stores, outs []sumRow
	db.Model(&model.Move{}).Select("item_id AS item_id, COALESCE(SUM(store_delta),0) AS n").Where("item_id IN ?", ids).Group("item_id").Scan(&stores)
	db.Model(&model.Move{}).Select("item_id AS item_id, COALESCE(SUM(holder_delta),0) AS n").Where("item_id IN ?", ids).Group("item_id").Scan(&outs)
	st, ou := map[uint]int{}, map[uint]int{}
	for _, r := range stores {
		st[r.ItemID] = r.N
	}
	for _, r := range outs {
		ou[r.ItemID] = r.N
	}
	locs := map[uint]string{}
	var ls []model.Location
	db.Find(&ls)
	for _, l := range ls {
		locs[l.ID] = l.Name
	}
	now := time.Now()
	out := make([]ItemView, 0, len(items))
	for _, it := range items {
		v := ItemView{Item: it}
		if it.LocationID != nil {
			v.LocationName = locs[*it.LocationID]
		}
		v.fill(st[it.ID], ou[it.ID], now)
		out = append(out, v)
	}
	return out
}

func onHandOf(db *gorm.DB, itemID uint) int {
	var n int
	db.Model(&model.Move{}).Select("COALESCE(SUM(store_delta),0)").Where("item_id = ?", itemID).Scan(&n)
	return n
}

func heldBy(db *gorm.DB, itemID uint, holderType string, holderID uint) int {
	var n int
	db.Model(&model.Move{}).Select("COALESCE(SUM(holder_delta),0)").
		Where("item_id = ? AND holder_type = ? AND holder_id = ?", itemID, holderType, holderID).Scan(&n)
	return n
}

// ---------------------------------------------------------------- items

func categoryGuess(name string) string {
	n := strings.ToLower(name)
	table := []struct {
		cat   string
		words []string
	}{
		{"Communication", []string{"radio", "walkie", "phone", "headset", "megaphone", "loudhailer"}},
		{"Clothing", []string{"vest", "uniform", "jacket", "cap", "boot", "raincoat", "shirt", "belt"}},
		{"Lighting", []string{"torch", "flashlight", "lamp", "floodlight", "generator", "light"}},
		{"Crowd control", []string{"barrier", "barricade", "cone", "baton", "shield", "whistle", "rope"}},
		{"Medical", []string{"first aid", "firstaid", "stretcher", "bandage", "medical"}},
		{"Identification", []string{"badge", "lanyard", "tag", "pass", "card"}},
		{"Shelter", []string{"tent", "canopy", "chair", "table", "tarp"}},
		{"Vehicles", []string{"vehicle", "car", "bus", "motorbike", "bike"}},
	}
	for _, t := range table {
		for _, w := range t.words {
			if strings.Contains(n, w) {
				return t.cat
			}
		}
	}
	return "General"
}

// AddStockRequest adds things to the store: more of a counted item, or new single (tracked) items.
type AddStockRequest struct {
	Name             string `json:"name"`
	Quantity         int    `json:"quantity"`
	Kind             string `json:"kind"` // "counted" or "tracked"; needed only when the item is new
	Category         string `json:"category"`
	Location         string `json:"location"`
	Serial           string `json:"serial"`
	MinLevel         int    `json:"min_level"`
	Notes            string `json:"notes"`
	Tags             string `json:"tags"`
	ServiceEveryDays int    `json:"service_every_days"`
	// Purchase details (all optional, reference only: not in Finance, no ledger entry). PriceNaira is the price of ONE
	// item typed in naira ("1500" or "1500.50"); BoughtOn is YYYY-MM-DD (default today, never in the future).
	PriceNaira string `json:"price_naira"`
	Supplier   string `json:"supplier"`
	Invoice    string `json:"invoice"`
	BoughtOn   string `json:"bought_on"`
}

// AddStockResult says what happened, in plain words, and the items touched.
type AddStockResult struct {
	Items   []ItemView `json:"items"`
	Message string     `json:"message"`
	MoveIDs []uint     `json:"move_ids"`
}

func locationID(db *gorm.DB, name string) (*uint, error) {
	name = trim(name, 80)
	if name == "" {
		return nil, nil
	}
	var l model.Location
	err := db.Where("LOWER(name) = ?", strings.ToLower(name)).First(&l).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		l = model.Location{Name: name}
		if err := db.Create(&l).Error; err != nil {
			return nil, err
		}
		return &l.ID, nil
	}
	if err != nil {
		return nil, err
	}
	return &l.ID, nil
}

func nextCode(db *gorm.DB, name string) string {
	var n int64
	db.Model(&model.Item{}).Where("LOWER(name) = ? AND kind = ?", strings.ToLower(name), model.KindTracked).Count(&n)
	for i := int(n) + 1; ; i++ {
		code := fmt.Sprintf("%s %d", name, i)
		var c int64
		db.Model(&model.Item{}).Where("LOWER(code) = ?", strings.ToLower(code)).Count(&c)
		if c == 0 {
			return code
		}
	}
}

func writeMove(db *gorm.DB, m *model.Move) error {
	m.CreatedAt = time.Now()
	return db.Create(m).Error
}

// AddStock receives stock. A counted item that exists gains quantity; a tracked item name gains
// `quantity` new numbered items (Radio 15, Radio 16...); a new name needs a Kind.
func AddStock(actor userModel.Users, req AddStockRequest) (AddStockResult, error) {
	if err := requireGuardian(actor); err != nil {
		return AddStockResult{}, err
	}
	name := trim(req.Name, 80)
	if name == "" {
		return AddStockResult{}, errors.New("say what the item is called")
	}
	if req.Quantity < 1 || req.Quantity > 100000 {
		return AddStockResult{}, errors.New("the quantity must be at least 1")
	}
	pur, err := checkPurchase(req)
	if err != nil {
		return AddStockResult{}, err
	}
	db := dbh()
	var existing []model.Item
	db.Where("LOWER(name) = ? AND active = ?", strings.ToLower(name), true).Order("id").Find(&existing)
	if len(existing) == 0 && strings.ToLower(strings.TrimSpace(req.Kind)) != model.KindTracked {
		// a counted item that was retired keeps its code: it must be brought back, not added again under the same name
		var hidden int64
		db.Model(&model.Item{}).Where("active = ? AND kind = ? AND LOWER(code) = ?", false, model.KindCounted, strings.ToLower(name)).Count(&hidden)
		if hidden > 0 {
			return AddStockResult{}, fmt.Errorf("%s was retired (hidden from the store). Bring it back first, then add stock", name)
		}
	}
	kind := strings.ToLower(strings.TrimSpace(req.Kind))
	if len(existing) > 0 {
		kind = existing[0].Kind
	}
	if kind != model.KindCounted && kind != model.KindTracked {
		return AddStockResult{}, errors.New("is it counted in numbers (like vests) or followed one by one (like radios)? Choose counted or tracked")
	}
	if kind == model.KindTracked && req.Quantity > 500 {
		return AddStockResult{}, errors.New("add at most 500 single items at a time")
	}
	locID, err := locationID(db, req.Location)
	if err != nil {
		return AddStockResult{}, errors.New("could not save the storage place")
	}
	category := trim(req.Category, 60)
	if category == "" {
		if len(existing) > 0 {
			category = existing[0].Category
		} else {
			category = categoryGuess(name)
		}
	}
	var res AddStockResult
	err = db.Transaction(func(tx *gorm.DB) error {
		if kind == model.KindCounted {
			var it model.Item
			if len(existing) > 0 {
				it = existing[0]
				if locID != nil && it.LocationID == nil {
					it.LocationID = locID
					tx.Save(&it)
				}
			} else {
				it = model.Item{Code: name, Name: name, Category: category, Kind: model.KindCounted, Condition: model.CondGood,
					LocationID: locID, MinLevel: req.MinLevel, Notes: trim(req.Notes, 255), Tags: trim(req.Tags, 255), Active: true}
				if err := tx.Create(&it).Error; err != nil {
					return errors.New("could not add that item")
				}
			}
			m := model.Move{ItemID: it.ID, Kind: model.MoveReceive, Quantity: req.Quantity, StoreDelta: req.Quantity, ActorID: actor.ID, Note: trim(req.Notes, 255)}
			if err := writeMove(tx, &m); err != nil {
				return err
			}
			if err := savePurchase(tx, actor, pur, it.ID, m.ID, req.Quantity); err != nil {
				return err
			}
			res.MoveIDs = append(res.MoveIDs, m.ID)
			res.Items = append(res.Items, toViews(tx, []model.Item{it})...)
			res.Message = fmt.Sprintf("Added %d %s. Now %d in the store.", req.Quantity, it.Name, res.Items[0].OnHand)
			return nil
		}
		var made []model.Item
		for i := 0; i < req.Quantity; i++ {
			now := time.Now()
			it := model.Item{Code: nextCode(tx, name), Name: name, Category: category, Kind: model.KindTracked, Condition: model.CondGood,
				LocationID: locID, Serial: trim(req.Serial, 80), Notes: trim(req.Notes, 255), Tags: trim(req.Tags, 255),
				ServiceEveryDays: req.ServiceEveryDays, Active: true}
			if req.ServiceEveryDays > 0 {
				it.LastServicedAt = &now
			}
			if it.Name != "" && len(existing) > 0 && it.Tags == "" {
				it.Tags = existing[0].Tags
			}
			if err := tx.Create(&it).Error; err != nil {
				return errors.New("could not add that item")
			}
			m := model.Move{ItemID: it.ID, Kind: model.MoveReceive, Quantity: 1, StoreDelta: 1, ActorID: actor.ID}
			if err := writeMove(tx, &m); err != nil {
				return err
			}
			if err := savePurchase(tx, actor, pur, it.ID, m.ID, 1); err != nil {
				return err
			}
			res.MoveIDs = append(res.MoveIDs, m.ID)
			made = append(made, it)
		}
		res.Items = toViews(tx, made)
		codes := make([]string, 0, len(made))
		for _, it := range made {
			codes = append(codes, it.Code)
		}
		if len(codes) > 3 {
			res.Message = fmt.Sprintf("Added %d %s (%s ... %s).", len(codes), name, codes[0], codes[len(codes)-1])
		} else {
			res.Message = fmt.Sprintf("Added %s.", strings.Join(codes, ", "))
		}
		return nil
	})
	if err != nil {
		return AddStockResult{}, err
	}
	audit(actor, "inventory: "+res.Message)
	return res, nil
}

// UpdateItem changes the details of an item (never its stock: that is the ledger's job).
type UpdateItemRequest struct {
	Name             *string `json:"name"` // a new name (not empty, at most 80 letters, not the name of another active item)
	Category         *string `json:"category"`
	Location         *string `json:"location"`
	MinLevel         *int    `json:"min_level"`
	Notes            *string `json:"notes"`
	Tags             *string `json:"tags"`
	Serial           *string `json:"serial"`
	Condition        *string `json:"condition"`
	ServiceEveryDays *int    `json:"service_every_days"`
	Serviced         bool    `json:"serviced"` // the item was just serviced: condition good, service clock restarts
	Active           *bool   `json:"active"`
}

// maxItemNameLen is the room the items table has for a name (varchar(80)).
const maxItemNameLen = 80

func UpdateItem(actor userModel.Users, id uint, req UpdateItemRequest) (ItemView, error) {
	if err := requireGuardian(actor); err != nil {
		return ItemView{}, err
	}
	db := dbh()
	var it model.Item
	if err := db.First(&it, id).Error; err != nil {
		return ItemView{}, errors.New("that item was not found")
	}
	oldName := it.Name
	if req.Name != nil {
		newName := strings.Join(strings.Fields(*req.Name), " ")
		if newName == "" {
			return ItemView{}, errors.New("the new name cannot be empty")
		}
		if len([]rune(newName)) > maxItemNameLen {
			return ItemView{}, fmt.Errorf("the name is too long: use at most %d letters", maxItemNameLen)
		}
		var clash int64
		// A name may not be another item's name, and may not be the code of another numbered item either ("Radio 14"
		// is that radio's code). A counted item's code is just its first name and stays free once it was renamed.
		db.Model(&model.Item{}).Where("(LOWER(name) = ? OR (LOWER(code) = ? AND kind = ?)) AND active = ? AND id <> ?", strings.ToLower(newName), strings.ToLower(newName), model.KindTracked, true, it.ID).Count(&clash)
		if clash > 0 {
			return ItemView{}, fmt.Errorf("There is already an item called %s.", newName)
		}
		if newName != oldName {
			it.Renamed = true
		}
		it.Name = newName
	}
	if req.Category != nil {
		it.Category = trim(*req.Category, 60)
	}
	if req.Location != nil {
		lid, err := locationID(db, *req.Location)
		if err != nil {
			return ItemView{}, errors.New("could not save the storage place")
		}
		it.LocationID = lid
	}
	if req.MinLevel != nil && *req.MinLevel >= 0 {
		it.MinLevel = *req.MinLevel
	}
	if req.Notes != nil {
		it.Notes = trim(*req.Notes, 255)
	}
	if req.Tags != nil {
		it.Tags = trim(*req.Tags, 255)
	}
	if req.Serial != nil {
		it.Serial = trim(*req.Serial, 80)
	}
	if req.ServiceEveryDays != nil && *req.ServiceEveryDays >= 0 {
		it.ServiceEveryDays = *req.ServiceEveryDays
	}
	if req.Condition != nil {
		c := strings.ToLower(strings.TrimSpace(*req.Condition))
		if c != model.CondGood && c != model.CondNeedsService && c != model.CondDamaged {
			return ItemView{}, errors.New("condition must be good, needs_service or damaged")
		}
		it.Condition = c
	}
	if req.Serviced {
		now := time.Now()
		it.Condition, it.LastServicedAt = model.CondGood, &now
	}
	if req.Active != nil {
		if !*req.Active && (onHandOf(db, it.ID) != 0 || func() bool {
			var o int
			db.Model(&model.Move{}).Select("COALESCE(SUM(holder_delta),0)").Where("item_id = ?", it.ID).Scan(&o)
			return o != 0
		}()) {
			return ItemView{}, errors.New("an item with stock in the store or out with someone cannot be retired: write it off or take it back first")
		}
		it.Active = *req.Active
	}
	if err := db.Save(&it).Error; err != nil {
		return ItemView{}, errors.New("could not save the item")
	}
	if it.Name != oldName {
		audit(actor, fmt.Sprintf("inventory: renamed %s from \"%s\" to \"%s\"", it.Code, oldName, it.Name))
	} else {
		audit(actor, "inventory: updated "+it.Code)
	}
	return toViews(db, []model.Item{it})[0], nil
}

// ---------------------------------------------------------------- listing and search

// ListItems lists active items, optionally narrowed by a typed search (names, codes, categories, tags and
// everyday words, see Search).
func ListItems(actor userModel.Users, search string, category string) ([]ItemView, error) {
	if err := requireGuardian(actor); err != nil {
		return nil, err
	}
	db := dbh()
	var items []model.Item
	q := db.Where("active = ?", true)
	if category != "" {
		q = q.Where("LOWER(category) = ?", strings.ToLower(category))
	}
	if err := q.Order("category, name, id").Find(&items).Error; err != nil {
		return nil, errors.New("could not load the items")
	}
	if strings.TrimSpace(search) != "" {
		items = filterBySearch(items, search)
	}
	return toViews(db, items), nil
}

// ---------------------------------------------------------------- issue and return

type IssueRequest struct {
	ItemID      uint   `json:"item_id"`
	Name        string `json:"name"`
	Quantity    int    `json:"quantity"`
	HolderType  string `json:"holder_type"` // user or operation
	HolderID    uint   `json:"holder_id"`
	OperationID uint   `json:"operation_id"` // which operation it is for (optional for a person)
	DueAt       string `json:"due_at"`       // 2026-10-20 (optional)
	Note        string `json:"note"`
	GroupID     string `json:"-"`
	// InPerson: the person collected it from the Guardian's hands. It is recorded as received straight away, on
	// the Guardian's word (no fingerprint or PIN step, no notice to confirm). For people who do not use the app.
	InPerson bool `json:"in_person"`
}

type MoveView struct {
	model.Move
	ItemCode    string `json:"item_code"`
	ItemName    string `json:"item_name"`
	ItemRenamed bool   `json:"item_renamed"`
	HolderName  string `json:"holder_name,omitempty"`
	ActorName   string `json:"actor_name,omitempty"`
	CanUndo     bool   `json:"can_undo"`
}

type IssueResult struct {
	Moves    []MoveView `json:"moves"`
	Warnings []string   `json:"warnings"`
	Message  string     `json:"message"`
}

func holderName(db *gorm.DB, holderType string, id uint) string {
	switch holderType {
	case model.HolderUser:
		var u struct{ Firstname, Lastname string }
		db.Table("users").Select("firstname, lastname").Where("id = ?", id).Scan(&u)
		return strings.TrimSpace(u.Firstname + " " + u.Lastname)
	case model.HolderOperation:
		var n string
		db.Table("operations").Select("name").Where("id = ?", id).Scan(&n)
		return n
	}
	return ""
}

func checkHolder(db *gorm.DB, holderType string, id uint) error {
	switch holderType {
	case model.HolderUser:
		var n int64
		db.Table("users").Where("id = ? AND deleted_at IS NULL", id).Count(&n)
		if n == 0 {
			return errors.New("that person was not found")
		}
	case model.HolderOperation:
		var n int64
		db.Table("operations").Where("id = ? AND status IN ?", id, []string{"active", "scheduled"}).Count(&n)
		if n == 0 {
			return errors.New("that operation is not running or coming up")
		}
	default:
		return errors.New("choose a person or an operation to issue to")
	}
	return nil
}

// resolveItems turns "10 vests" / "radio 14" / "2 radios" into the items to move. For a tracked name it picks
// the first `qty` numbered items that are in the store and in good order (those needing service, damaged or
// lost are skipped, and say so).
func resolveForIssue(db *gorm.DB, itemID uint, name string, qty int) ([]model.Item, []string, error) {
	var warns []string
	if itemID != 0 {
		var it model.Item
		if err := db.Where("id = ? AND active = ?", itemID, true).First(&it).Error; err != nil {
			return nil, nil, errors.New("that item was not found")
		}
		if it.Kind == model.KindTracked && qty != 1 {
			return nil, nil, errors.New("a single numbered item is issued one at a time")
		}
		return []model.Item{it}, warns, nil
	}
	name = trim(name, 80)
	if name == "" {
		return nil, nil, errors.New("say which item")
	}
	var items []model.Item
	db.Where("LOWER(name) = ? AND active = ?", strings.ToLower(name), true).Order("id").Find(&items)
	if len(items) == 0 {
		db.Where("LOWER(code) = ? AND active = ?", strings.ToLower(name), true).Find(&items)
	}
	if len(items) == 0 {
		return nil, nil, fmt.Errorf("I do not have an item called %q", name)
	}
	if items[0].Kind == model.KindCounted || (len(items) == 1 && strings.EqualFold(items[0].Code, name)) {
		return items[:1], warns, nil
	}
	// tracked: pick qty numbered items from the store, in good order
	var picked []model.Item
	skipped := 0
	for _, it := range items {
		if it.Kind != model.KindTracked {
			continue
		}
		if onHandOf(db, it.ID) < 1 {
			continue
		}
		if it.Condition != model.CondGood {
			skipped++
			continue
		}
		if it.ServiceEveryDays > 0 && it.LastServicedAt != nil && time.Now().After(it.LastServicedAt.AddDate(0, 0, it.ServiceEveryDays)) {
			skipped++
			continue
		}
		picked = append(picked, it)
		if len(picked) == qty {
			break
		}
	}
	if len(picked) < qty {
		msg := fmt.Sprintf("only %d %s in good order in the store (you asked for %d)", len(picked), name, qty)
		if skipped > 0 {
			msg += fmt.Sprintf("; %d more need service or repair", skipped)
		}
		return nil, nil, errors.New(msg)
	}
	return picked, warns, nil
}

func parseDue(s string) (*time.Time, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil, nil
	}
	t, err := time.ParseInLocation("2006-01-02", s, time.FixedZone("WAT", 3600))
	if err != nil {
		return nil, errors.New("the return date must look like 2026-10-20")
	}
	end := t.Add(23*time.Hour + 59*time.Minute)
	return &end, nil
}

func newGroup() string { return fmt.Sprintf("g%d", time.Now().UnixNano()) }

// issueTx does one issue inside a transaction already open. It never sends notifications (the caller does).
func issueTx(tx *gorm.DB, actor userModel.Users, req IssueRequest) ([]model.Move, []model.Item, []string, error) {
	if req.Quantity < 1 || req.Quantity > 100000 {
		return nil, nil, nil, errors.New("the quantity must be at least 1")
	}
	if err := checkHolder(tx, req.HolderType, req.HolderID); err != nil {
		return nil, nil, nil, err
	}
	due, err := parseDue(req.DueAt)
	if err != nil {
		return nil, nil, nil, err
	}
	items, warns, err := resolveForIssue(tx, req.ItemID, req.Name, req.Quantity)
	if err != nil {
		return nil, nil, nil, err
	}
	var moves []model.Move
	for _, it := range items {
		q := req.Quantity
		if it.Kind == model.KindTracked {
			q = 1
		}
		if have := onHandOf(tx, it.ID); have < q {
			return nil, nil, nil, fmt.Errorf("only %d %s in the store (you asked for %d)", have, itemLabel(it), q)
		}
		if it.Kind == model.KindTracked && it.Condition != model.CondGood {
			return nil, nil, nil, fmt.Errorf("%s is %s and cannot be issued", itemLabel(it), strings.ReplaceAll(it.Condition, "_", " "))
		}
		if held := heldBy(tx, it.ID, req.HolderType, req.HolderID); held > 0 && it.Kind == model.KindCounted {
			warns = append(warns, fmt.Sprintf("%s already holds %d %s", holderName(tx, req.HolderType, req.HolderID), held, it.Name))
		}
		m := model.Move{ItemID: it.ID, Kind: model.MoveIssue, Quantity: q, StoreDelta: -q, HolderDelta: q,
			HolderType: req.HolderType, HolderID: req.HolderID, OperationID: req.OperationID, ActorID: actor.ID,
			Note: trim(req.Note, 255), DueAt: due, GroupID: req.GroupID}
		if err := writeMove(tx, &m); err != nil {
			return nil, nil, nil, err
		}
		moves = append(moves, m)
	}
	return moves, items, warns, nil
}

func moveViews(db *gorm.DB, moves []model.Move) []MoveView {
	out := make([]MoveView, 0, len(moves))
	cache := map[uint]model.Item{}
	for _, m := range moves {
		it, ok := cache[m.ItemID]
		if !ok {
			db.First(&it, m.ItemID)
			cache[m.ItemID] = it
		}
		v := MoveView{Move: m, ItemCode: it.Code, ItemName: it.Name, ItemRenamed: it.Renamed, HolderName: holderName(db, m.HolderType, m.HolderID)}
		v.CanUndo = m.UndoOf == nil && m.UndoneBy == nil && time.Since(m.CreatedAt) <= model.UndoWindowMinutes*time.Minute
		out = append(out, v)
	}
	return out
}

// itemLabel is how one item is named to people: its name first, with the code in brackets when a rename made them
// different ("walkie 3 (Radio 3)"). An item whose code just starts with its name as a WHOLE word ("Radio" for
// "Radio 3") shows the code alone. A name that is only the first letters of the code ("Radio 1" renamed from
// "Radio 14") is a different name, so both are shown: "Radio 1 (Radio 14)".
func itemLabel(it model.Item) string {
	return labelFor(it.Code, it.Name, it.Renamed)
}

// labelFor is itemLabel from the plain values. A renamed item always shows its name with the code in brackets (when
// they differ); the "code starts with the name" shortcut only applies to items nobody renamed.
func labelFor(code, name string, renamed bool) string {
	if name == "" || strings.EqualFold(name, code) || (!renamed && codeStartsWithWholeName(code, name)) {
		return code
	}
	return name + " (" + code + ")"
}

// codeStartsWithWholeName: the code begins with the name and the name ends there (the code goes on with a space or a
// symbol, not with more letters or digits of the same word).
func codeStartsWithWholeName(code, name string) bool {
	c, n := strings.ToLower(code), strings.ToLower(name)
	if !strings.HasPrefix(c, n) {
		return false
	}
	rest := []rune(c[len(n):])
	if len(rest) == 0 {
		return true
	}
	next := rest[0]
	return !(unicode.IsLetter(next) || unicode.IsDigit(next))
}

func describeMoves(db *gorm.DB, verb string, moves []model.Move, to string) string {
	counts := map[string]int{}
	var order []string
	cache := map[uint]model.Item{}
	for _, m := range moves {
		it, ok := cache[m.ItemID]
		if !ok {
			db.First(&it, m.ItemID)
			cache[m.ItemID] = it
		}
		label := it.Name
		if it.Kind == model.KindTracked {
			label = itemLabel(it)
		}
		if _, seen := counts[label]; !seen {
			order = append(order, label)
		}
		counts[label] += m.Quantity
	}
	parts := make([]string, 0, len(order))
	for _, l := range order {
		if strings.Contains(l, " ") && counts[l] == 1 && strings.IndexFunc(l, func(r rune) bool { return r >= '0' && r <= '9' }) >= 0 {
			parts = append(parts, l)
		} else {
			parts = append(parts, fmt.Sprintf("%d %s", counts[l], l))
		}
	}
	return fmt.Sprintf("%s %s%s.", verb, strings.Join(parts, ", "), to)
}

// Issue gives things from the store to a person or an operation.
func Issue(actor userModel.Users, req IssueRequest) (IssueResult, error) {
	if err := requireGuardian(actor); err != nil {
		return IssueResult{}, err
	}
	db := dbh()
	req.GroupID = newGroup()
	var moves []model.Move
	var warns []string
	err := db.Transaction(func(tx *gorm.DB) error {
		var e error
		moves, _, warns, e = issueTx(tx, actor, req)
		if e == nil && req.InPerson && req.HolderType == model.HolderUser {
			e = confirmInPerson(tx, moves)
		}
		return e
	})
	if err != nil {
		return IssueResult{}, err
	}
	inPerson := req.InPerson && req.HolderType == model.HolderUser
	// a person issued something is asked to confirm in their own app (unless they collected it in person)
	if req.HolderType == model.HolderUser && !inPerson {
		notifyIssued(db, actor, req.HolderID, moves)
	}
	to := holderName(db, req.HolderType, req.HolderID)
	msg := describeMoves(db, "Issued", moves, " to "+to)
	if inPerson {
		msg += " Collected in person; the Guardian vouched for it."
	}
	audit(actor, "inventory: "+msg)
	return IssueResult{Moves: moveViews(db, moves), Warnings: warns, Message: msg}, nil
}

func notifyIssued(db *gorm.DB, actor userModel.Users, userID uint, moves []model.Move) {
	if len(moves) == 0 {
		return
	}
	first := moves[0].ID
	body := describeMoves(db, "You were issued", moves, "") + " Open the app to confirm you received it."
	_, _ = notificationsUsecase.CreateNotification(userID, notificationsModel.NotifOperationalUpdate, "Equipment issued to you", body, "inventory_move", &first)
}

type ReturnRequest struct {
	ItemID     uint   `json:"item_id"`
	Name       string `json:"name"`
	Quantity   int    `json:"quantity"`
	HolderType string `json:"holder_type"`
	HolderID   uint   `json:"holder_id"`
	Condition  string `json:"condition"` // good (default), needs_service, damaged
	Note       string `json:"note"`
	// OperationID (optional): which operation's line is being returned or marked lost, for a person who holds the
	// same thing for two operations. Left out, it is the operation of their latest issue of that item.
	OperationID uint `json:"operation_id"`
}

// Return takes things back from the person or operation that holds them.
func Return(actor userModel.Users, req ReturnRequest) (IssueResult, error) {
	if err := requireGuardian(actor); err != nil {
		return IssueResult{}, err
	}
	if req.Quantity < 1 {
		return IssueResult{}, errors.New("the quantity must be at least 1")
	}
	cond := strings.ToLower(strings.TrimSpace(req.Condition))
	if cond == "" {
		cond = model.CondGood
	}
	if cond != model.CondGood && cond != model.CondNeedsService && cond != model.CondDamaged {
		return IssueResult{}, errors.New("condition must be good, needs_service or damaged")
	}
	if req.HolderType != model.HolderUser && req.HolderType != model.HolderOperation {
		return IssueResult{}, errors.New("say who is returning it")
	}
	db := dbh()
	var moves []model.Move
	group := newGroup()
	err := db.Transaction(func(tx *gorm.DB) error {
		var e error
		moves, e = returnTx(tx, actor, req, cond, group)
		return e
	})
	if err != nil {
		return IssueResult{}, err
	}
	msg := describeMoves(db, "Took back", moves, " from "+holderName(db, req.HolderType, req.HolderID))
	var warns []string
	if cond != model.CondGood {
		warns = append(warns, "Marked as "+strings.ReplaceAll(cond, "_", " ")+".")
	}
	audit(actor, "inventory: "+msg)
	return IssueResult{Moves: moveViews(db, moves), Warnings: warns, Message: msg}, nil
}

// returnTx does one return inside a transaction already open (Return and ReturnMany share it).
func returnTx(tx *gorm.DB, actor userModel.Users, req ReturnRequest, cond, group string) ([]model.Move, error) {
	items, err := heldItems(tx, req.ItemID, req.Name, req.HolderType, req.HolderID, req.Quantity)
	if err != nil {
		return nil, err
	}
	var moves []model.Move
	for _, it := range items {
		q := req.Quantity
		if it.Kind == model.KindTracked {
			q = 1
		}
		held := heldBy(tx, it.ID, req.HolderType, req.HolderID)
		if held < q {
			return nil, fmt.Errorf("%s holds only %d %s", holderName(tx, req.HolderType, req.HolderID), held, itemLabel(it))
		}
		op := req.OperationID
		if op == 0 {
			op = lastIssueOperation(tx, it.ID, req.HolderType, req.HolderID)
		}
		m := model.Move{ItemID: it.ID, Kind: model.MoveReturn, Quantity: q, StoreDelta: q, HolderDelta: -q,
			HolderType: req.HolderType, HolderID: req.HolderID, OperationID: op,
			ActorID: actor.ID, Condition: cond, Note: trim(req.Note, 255), GroupID: group}
		if err := writeMove(tx, &m); err != nil {
			return nil, err
		}
		if it.Kind == model.KindTracked && cond != model.CondGood {
			tx.Model(&model.Item{}).Where("id = ?", it.ID).Update("condition", cond)
		}
		moves = append(moves, m)
	}
	return moves, nil
}

// lastIssueOperation is the operation the holder's latest issue of this item was for (so a return is tied to
// the same operation, which the patterns and the collect-back count rely on).
func lastIssueOperation(db *gorm.DB, itemID uint, holderType string, holderID uint) uint {
	var op uint
	db.Model(&model.Move{}).Select("operation_id").
		Where("item_id = ? AND holder_type = ? AND holder_id = ? AND kind = ? AND undone_by IS NULL", itemID, holderType, holderID, model.MoveIssue).
		Order("id DESC").Limit(1).Scan(&op)
	return op
}

// heldItems finds the items a holder has out that match "vest" or "radio 14" (a tracked name returns the
// numbered ones they hold, up to qty).
func heldItems(db *gorm.DB, itemID uint, name, holderType string, holderID uint, qty int) ([]model.Item, error) {
	if itemID != 0 {
		var it model.Item
		if err := db.First(&it, itemID).Error; err != nil {
			return nil, errors.New("that item was not found")
		}
		return []model.Item{it}, nil
	}
	name = trim(name, 80)
	if name == "" {
		return nil, errors.New("say which item")
	}
	var candidates []model.Item
	db.Where("LOWER(name) = ? OR LOWER(code) = ?", strings.ToLower(name), strings.ToLower(name)).Order("id").Find(&candidates)
	if len(candidates) == 0 {
		return nil, fmt.Errorf("I do not have an item called %q", name)
	}
	var out []model.Item
	for _, it := range candidates {
		if heldBy(db, it.ID, holderType, holderID) > 0 {
			out = append(out, it)
		}
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("%s does not hold any %s", holderName(db, holderType, holderID), name)
	}
	if out[0].Kind == model.KindCounted {
		return out[:1], nil
	}
	if len(out) > qty {
		out = out[:qty]
	}
	return out, nil
}

// MarkLost records that something a holder had was lost: it leaves the holder and never returns.
func MarkLost(actor userModel.Users, req ReturnRequest) (IssueResult, error) {
	if err := requireGuardian(actor); err != nil {
		return IssueResult{}, err
	}
	if req.Quantity < 1 {
		return IssueResult{}, errors.New("the quantity must be at least 1")
	}
	db := dbh()
	var moves []model.Move
	err := db.Transaction(func(tx *gorm.DB) error {
		items, err := heldItems(tx, req.ItemID, req.Name, req.HolderType, req.HolderID, req.Quantity)
		if err != nil {
			return err
		}
		for _, it := range items {
			q := req.Quantity
			if it.Kind == model.KindTracked {
				q = 1
			}
			if heldBy(tx, it.ID, req.HolderType, req.HolderID) < q {
				return fmt.Errorf("%s holds fewer than %d %s", holderName(tx, req.HolderType, req.HolderID), q, itemLabel(it))
			}
			// tied to the operation it was issued for, so the holder's line for that operation goes down too
			op := req.OperationID
			if op == 0 {
				op = lastIssueOperation(tx, it.ID, req.HolderType, req.HolderID)
			}
			m := model.Move{ItemID: it.ID, Kind: model.MoveLost, Quantity: q, HolderDelta: -q, HolderType: req.HolderType,
				HolderID: req.HolderID, OperationID: op, ActorID: actor.ID, Condition: model.CondLost, Note: trim(req.Note, 255)}
			if err := writeMove(tx, &m); err != nil {
				return err
			}
			if it.Kind == model.KindTracked {
				tx.Model(&model.Item{}).Where("id = ?", it.ID).Update("condition", model.CondLost)
			}
			moves = append(moves, m)
		}
		return nil
	})
	if err != nil {
		return IssueResult{}, err
	}
	msg := describeMoves(db, "Recorded as lost:", moves, " (was with "+holderName(db, req.HolderType, req.HolderID)+")")
	audit(actor, "inventory: "+msg)
	return IssueResult{Moves: moveViews(db, moves), Message: msg}, nil
}

// WriteOff removes things from the store (worn out, destroyed).
func WriteOff(actor userModel.Users, itemID uint, name string, qty int, note string) (IssueResult, error) {
	if err := requireGuardian(actor); err != nil {
		return IssueResult{}, err
	}
	if qty < 1 {
		return IssueResult{}, errors.New("the quantity must be at least 1")
	}
	db := dbh()
	var moves []model.Move
	err := db.Transaction(func(tx *gorm.DB) error {
		var it model.Item
		if itemID != 0 {
			if e := tx.First(&it, itemID).Error; e != nil {
				return errors.New("that item was not found")
			}
		} else {
			var cands []model.Item
			tx.Where("LOWER(name) = ? OR LOWER(code) = ?", strings.ToLower(trim(name, 80)), strings.ToLower(trim(name, 80))).Order("id").Find(&cands)
			if len(cands) == 0 {
				return fmt.Errorf("I do not have an item called %q", name)
			}
			it = cands[0]
			if it.Kind == model.KindTracked && len(cands) > 1 {
				return errors.New("write off one numbered item at a time, for example Radio 14")
			}
		}
		q := qty
		if it.Kind == model.KindTracked {
			q = 1
		}
		if have := onHandOf(tx, it.ID); have < q {
			return fmt.Errorf("only %d %s in the store", have, itemLabel(it))
		}
		m := model.Move{ItemID: it.ID, Kind: model.MoveWriteOff, Quantity: q, StoreDelta: -q, ActorID: actor.ID, Note: trim(note, 255)}
		if err := writeMove(tx, &m); err != nil {
			return err
		}
		if it.Kind == model.KindTracked {
			tx.Model(&model.Item{}).Where("id = ?", it.ID).Update("active", false)
		}
		moves = append(moves, m)
		return nil
	})
	if err != nil {
		return IssueResult{}, err
	}
	msg := describeMoves(db, "Wrote off", moves, "")
	audit(actor, "inventory: "+msg)
	return IssueResult{Moves: moveViews(db, moves), Message: msg}, nil
}

// Adjust sets the store count to what was counted (stock-take), recording the difference.
func Adjust(actor userModel.Users, itemID uint, counted int, note string) (*model.Move, error) {
	if err := requireGuardian(actor); err != nil {
		return nil, err
	}
	if counted < 0 {
		return nil, errors.New("a count cannot be negative")
	}
	db := dbh()
	var it model.Item
	if err := db.First(&it, itemID).Error; err != nil {
		return nil, errors.New("that item was not found")
	}
	delta := counted - onHandOf(db, it.ID)
	if delta == 0 {
		return nil, nil
	}
	m := model.Move{ItemID: it.ID, Kind: model.MoveAdjust, Quantity: delta, StoreDelta: delta, ActorID: actor.ID, Note: trim(note, 255)}
	if err := writeMove(db, &m); err != nil {
		return nil, err
	}
	audit(actor, fmt.Sprintf("inventory: count of %s corrected by %+d", it.Code, delta))
	return &m, nil
}

// Undo reverses a move made in the last 10 minutes (by the same person, or the Admin). The original stays;
// a new undo row with the opposite effect is added.
func Undo(actor userModel.Users, moveID uint) (IssueResult, error) {
	if err := requireGuardian(actor); err != nil {
		return IssueResult{}, err
	}
	db := dbh()
	var orig model.Move
	if err := db.First(&orig, moveID).Error; err != nil {
		return IssueResult{}, errors.New("that action was not found")
	}
	if orig.UndoOf != nil || orig.Kind == model.MoveUndo {
		return IssueResult{}, errors.New("an undo cannot be undone")
	}
	if orig.UndoneBy != nil {
		return IssueResult{}, errors.New("that action was already undone")
	}
	if orig.Kind == model.MoveAdjust && (strings.HasPrefix(orig.Note, model.RetiredNotePrefix) || strings.HasPrefix(orig.Note, model.RestoredNotePrefix)) {
		return IssueResult{}, errors.New("hiding or bringing back an item cannot be undone this way: use Bring back (or Retire) instead")
	}
	if time.Since(orig.CreatedAt) > model.UndoWindowMinutes*time.Minute {
		return IssueResult{}, fmt.Errorf("it can only be undone in the first %d minutes", model.UndoWindowMinutes)
	}
	if orig.ActorID != actor.ID && !userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return IssueResult{}, errors.New("only the person who did it (or the Admin) can undo it")
	}
	var undo model.Move
	err := db.Transaction(func(tx *gorm.DB) error {
		// everything done in the same action (a kit, a whole roster) is undone together
		var group []model.Move
		if orig.GroupID != "" {
			tx.Where("group_id = ? AND undone_by IS NULL AND undo_of IS NULL", orig.GroupID).Find(&group)
		} else {
			group = []model.Move{orig}
		}
		for _, g := range group {
			if onHandOf(tx, g.ItemID)-g.StoreDelta < 0 {
				return errors.New("it cannot be undone because the stock has already moved on")
			}
			if g.HolderType != "" && heldBy(tx, g.ItemID, g.HolderType, g.HolderID)-g.HolderDelta < 0 {
				return errors.New("it cannot be undone because the holder has already returned some of it")
			}
			u := model.Move{ItemID: g.ItemID, Kind: model.MoveUndo, Quantity: g.Quantity, StoreDelta: -g.StoreDelta, HolderDelta: -g.HolderDelta,
				HolderType: g.HolderType, HolderID: g.HolderID, OperationID: g.OperationID, ActorID: actor.ID, UndoOf: &g.ID, Note: "undo"}
			if err := writeMove(tx, &u); err != nil {
				return err
			}
			if err := tx.Model(&model.Move{}).Where("id = ?", g.ID).Update("undone_by", u.ID).Error; err != nil {
				return err
			}
			if g.ID == orig.ID {
				undo = u
			}
		}
		return nil
	})
	if err != nil {
		return IssueResult{}, err
	}
	audit(actor, fmt.Sprintf("inventory: undid action #%d", orig.ID))
	return IssueResult{Moves: moveViews(db, []model.Move{undo}), Message: "Done. That action was undone."}, nil
}

// UndoLast reverses the most recent action this person made, if it is still inside the undo window.
func UndoLast(actor userModel.Users) (IssueResult, error) {
	if err := requireGuardian(actor); err != nil {
		return IssueResult{}, err
	}
	var m model.Move
	err := dbh().Where("actor_id = ? AND undo_of IS NULL AND undone_by IS NULL AND kind <> ? AND created_at >= ?",
		actor.ID, model.MoveUndo, time.Now().Add(-model.UndoWindowMinutes*time.Minute)).Order("id DESC").First(&m).Error
	if err != nil {
		return IssueResult{}, fmt.Errorf("there is nothing of yours from the last %d minutes to undo", model.UndoWindowMinutes)
	}
	return Undo(actor, m.ID)
}

// HeldByUser is what a person has out right now (any signed-in person may ask about themselves).
func HeldByUser(userID uint) ([]Holder, error) {
	hs, err := holdersFor(dbh(), "", 0)
	if err != nil {
		return nil, err
	}
	out := []Holder{}
	for _, h := range hs {
		if h.HolderType == model.HolderUser && h.HolderID == userID {
			out = append(out, h)
		}
	}
	return out, nil
}

// ---------------------------------------------------------------- history, holders, low and overdue

// History is the ledger of one item, newest first.
func History(actor userModel.Users, itemID uint, limit int) ([]MoveView, error) {
	if err := requireGuardian(actor); err != nil {
		return nil, err
	}
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	db := dbh()
	var moves []model.Move
	db.Where("item_id = ?", itemID).Order("id DESC").Limit(limit).Find(&moves)
	views := moveViews(db, moves)
	for i := range views {
		views[i].ActorName = personName(db, views[i].ActorID)
	}
	return views, nil
}

func personName(db *gorm.DB, id uint) string { return holderName(db, model.HolderUser, id) }

// Holder is who has how much of an item.
type Holder struct {
	ItemID      uint       `json:"item_id"`
	ItemCode    string     `json:"item_code"`
	ItemName    string     `json:"item_name"`
	ItemRenamed bool       `json:"item_renamed"`
	HolderType  string     `json:"holder_type"`
	HolderID    uint       `json:"holder_id"`
	HolderName  string     `json:"holder_name"`
	Quantity    int        `json:"quantity"`
	OperationID uint       `json:"operation_id,omitempty"`
	Since       time.Time  `json:"since"`
	DueAt       *time.Time `json:"due_at,omitempty"`
	Overdue     bool       `json:"overdue"`
	Confirmed   bool       `json:"confirmed"`
	ConfirmedAt *time.Time `json:"confirmed_at,omitempty"`
	// ConfirmMethod is "in_person" when the Guardian recorded that the person collected it from his hands.
	ConfirmMethod string `json:"confirm_method,omitempty"`
	RecordedBy    string `json:"recorded_by,omitempty"` // the Guardian who recorded the hand-over
}

// Holders lists who has things out (everything, or one item/name, or one operation).
func Holders(actor userModel.Users, name string, operationID uint) ([]Holder, error) {
	if err := requireGuardian(actor); err != nil {
		return nil, err
	}
	return holdersFor(dbh(), name, operationID)
}

func holdersFor(db *gorm.DB, name string, operationID uint) ([]Holder, error) {
	return holdersWhere(db, name, operationID, "", 0)
}

// holdersWhere is holdersFor narrowed to one holder (a person or an operation) when holderType is given.
func holdersWhere(db *gorm.DB, name string, operationID uint, holderType string, holderID uint) ([]Holder, error) {
	type agg struct {
		ItemID      uint
		HolderType  string
		HolderID    uint
		OperationID uint
		N           int
	}
	q := db.Model(&model.Move{}).Select("item_id, holder_type, holder_id, operation_id, COALESCE(SUM(holder_delta),0) AS n").
		Where("holder_type <> ''").Group("item_id, holder_type, holder_id, operation_id").Having("COALESCE(SUM(holder_delta),0) > 0")
	if operationID != 0 {
		q = q.Where("operation_id = ?", operationID)
	}
	if holderType != "" {
		q = q.Where("holder_type = ? AND holder_id = ?", holderType, holderID)
	}
	if n := strings.TrimSpace(name); n != "" {
		var ids []uint
		db.Model(&model.Item{}).Where("LOWER(name) = ? OR LOWER(code) = ?", strings.ToLower(n), strings.ToLower(n)).Pluck("id", &ids)
		if len(ids) == 0 {
			return []Holder{}, nil
		}
		q = q.Where("item_id IN ?", ids)
	}
	var rows []agg
	if err := q.Scan(&rows).Error; err != nil {
		return nil, errors.New("could not load who holds what")
	}
	out := make([]Holder, 0, len(rows))
	items := map[uint]model.Item{}
	now := time.Now()
	for _, r := range rows {
		it, ok := items[r.ItemID]
		if !ok {
			db.First(&it, r.ItemID)
			items[r.ItemID] = it
		}
		h := Holder{ItemID: r.ItemID, ItemCode: it.Code, ItemName: it.Name, ItemRenamed: it.Renamed, HolderType: r.HolderType, HolderID: r.HolderID,
			HolderName: holderName(db, r.HolderType, r.HolderID), Quantity: r.N, OperationID: r.OperationID}
		var last model.Move
		db.Where("item_id = ? AND holder_type = ? AND holder_id = ? AND kind = ? AND undone_by IS NULL", r.ItemID, r.HolderType, r.HolderID, model.MoveIssue).Order("id DESC").First(&last)
		h.Since, h.DueAt, h.Confirmed, h.ConfirmedAt = last.CreatedAt, last.DueAt, last.ConfirmedAt != nil, last.ConfirmedAt
		h.ConfirmMethod = last.ConfirmMethod
		if last.ID != 0 {
			h.RecordedBy = personName(db, last.ActorID)
		}
		h.Overdue = last.DueAt != nil && now.After(*last.DueAt)
		out = append(out, h)
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Overdue != out[j].Overdue {
			return out[i].Overdue
		}
		return out[i].Since.Before(out[j].Since)
	})
	return out, nil
}

// LowItem is something running low or due for attention.
type LowItem struct {
	ItemID uint   `json:"item_id"`
	Name   string `json:"name"`
	OnHand int    `json:"on_hand"`
	Min    int    `json:"min"`
	Reason string `json:"reason"`
}

// Attention is the morning view: what is low, what is overdue, what needs service.
type Attention struct {
	Low      []LowItem `json:"low"`
	Overdue  []Holder  `json:"overdue"`
	Service  []LowItem `json:"service"`
	Requests int       `json:"requests_waiting"`
	Damaged  []LowItem `json:"damaged"`
}

func AttentionNow(actor userModel.Users) (Attention, error) {
	if err := requireGuardian(actor); err != nil {
		return Attention{}, err
	}
	db := dbh()
	a := Attention{Low: []LowItem{}, Overdue: []Holder{}, Service: []LowItem{}, Damaged: []LowItem{}}
	var items []model.Item
	db.Where("active = ?", true).Find(&items)
	for _, v := range toViews(db, items) {
		switch {
		case v.Low:
			a.Low = append(a.Low, LowItem{v.ID, v.Name, v.OnHand, v.MinLevel, fmt.Sprintf("%d left (minimum %d)", v.OnHand, v.MinLevel)})
		}
		if v.DueService || (v.Condition == model.CondNeedsService) {
			a.Service = append(a.Service, LowItem{v.ID, v.Code, v.OnHand, 0, "due for service"})
		}
		if v.Condition == model.CondDamaged {
			a.Damaged = append(a.Damaged, LowItem{v.ID, v.Code, v.OnHand, 0, "damaged"})
		}
	}
	holders, _ := holdersFor(db, "", 0)
	for _, h := range holders {
		if h.Overdue {
			a.Overdue = append(a.Overdue, h)
		}
	}
	var n int64
	db.Model(&model.Request{}).Where("status = ?", model.ReqRequested).Count(&n)
	a.Requests = int(n)
	return a, nil
}
