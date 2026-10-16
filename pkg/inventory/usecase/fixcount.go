package usecase

// Fix count, retire and bring back (2026-10-16).
//
//   - SetCount: the Guardian (or Admin) types the real number in the store for a COUNTED item and says why. It is one
//     MoveAdjust row (store_delta = new - old), so it shows in the history and can be undone for 10 minutes like any
//     other move. A single tracked piece (a radio with a code) is either in the store or not: it is fixed by taking it
//     back, marking it lost or writing it off, not by a number.
//   - RetireItem: this system never deletes. "Retire" hides an item from the lists and pickers (active = false); its
//     history, moves and audit lines stay forever, and RestoreItem brings it back. Stock still in the store is taken
//     off the books by one MoveAdjust row (note "Retired: ...") so reports do not count hidden things; bringing it back
//     writes the same number back. Nothing is retired while anyone still holds some of it, or while it is waiting in a
//     request.

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"
	"unicode"

	"github.com/ksf-service/pkg/inventory/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// MaxCount is the biggest store count that can be typed.
const MaxCount = 1000000

// SetCountResult says what happened in plain words.
type SetCountResult struct {
	Message string    `json:"message"`
	Old     int       `json:"old"`
	New     int       `json:"new"`
	MoveID  uint      `json:"move_id,omitempty"` // 0 when the count was already right (nothing to undo)
	Item    *ItemView `json:"item,omitempty"`
}

// lowerFirst turns "Counted again" into "counted again" for use inside a sentence ("USB cable" stays as it is).
func lowerFirst(s string) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) == 0 {
		return ""
	}
	if len(r) > 1 && unicode.IsUpper(r[1]) {
		return string(r)
	}
	r[0] = unicode.ToLower(r[0])
	return string(r)
}

func cleanReason(reason string) (string, error) {
	reason = strings.Join(strings.Fields(reason), " ")
	if len([]rune(reason)) < 3 {
		return "", errors.New("please say why, in a few words (at least 3 letters)")
	}
	return reason, nil
}

// SetCount changes the number in the store of a counted item to the real number, and writes down why.
func SetCount(actor userModel.Users, itemID uint, count int, reason string) (SetCountResult, error) {
	if err := requireGuardian(actor); err != nil {
		return SetCountResult{}, err
	}
	if count < 0 {
		return SetCountResult{}, errors.New("a count cannot be below 0")
	}
	if count > MaxCount {
		return SetCountResult{}, fmt.Errorf("a count cannot be above %d", MaxCount)
	}
	reason, err := cleanReason(reason)
	if err != nil {
		return SetCountResult{}, err
	}
	reason = trim(reason, 240)
	db := dbh()
	var res SetCountResult
	err = db.Transaction(func(tx *gorm.DB) error {
		var it model.Item
		if e := tx.First(&it, itemID).Error; e != nil {
			return errors.New("that item was not found")
		}
		if !it.Active {
			return fmt.Errorf("%s is retired. Bring it back first", itemLabel(it))
		}
		if it.Kind == model.KindTracked {
			return fmt.Errorf("%s is one single piece with its own code, so it is either in the store or not. To change that, take it back, mark it lost, or write it off", itemLabel(it))
		}
		old := onHandOf(tx, it.ID)
		res.Old, res.New = old, count
		if old == count {
			res.Message = fmt.Sprintf("The store already shows %d %s. Nothing was changed.", old, it.Name)
			return nil
		}
		delta := count - old
		m := model.Move{ItemID: it.ID, Kind: model.MoveAdjust, Quantity: delta, StoreDelta: delta, ActorID: actor.ID, Note: reason}
		if e := writeMove(tx, &m); e != nil {
			return e
		}
		res.MoveID = m.ID
		res.Message = fmt.Sprintf("%s count changed from %d to %d. Reason: %s.", it.Name, old, count, strings.TrimRight(lowerFirst(reason), ".!"))
		res.Item = &toViews(tx, []model.Item{it})[0]
		return nil
	})
	if err != nil {
		return SetCountResult{}, err
	}
	if res.MoveID != 0 {
		audit(actor, "inventory: "+res.Message)
	}
	return res, nil
}

// ---------------------------------------------------------------- retire and bring back

// RetireCheckResult is what stands in the way of retiring an item, or what the person should know first.
type RetireCheckResult struct {
	ItemID  uint   `json:"item_id"`
	Label   string `json:"label"`
	InStore int    `json:"in_store"`
	// Blocked is a plain sentence when the item cannot be retired now ("Kemi has 2 Vest...").
	Blocked string `json:"blocked,omitempty"`
	// Confirm is the second question, asked when the store still has some: "This hides 40 Vest ... Retire it?".
	Confirm string `json:"confirm,omitempty"`
}

// ConfirmStockError is returned when the store still has stock and the person has not said yes to hiding it.
type ConfirmStockError struct{ Msg string }

func (e *ConfirmStockError) Error() string { return e.Msg }

func retireHolderBlock(db *gorm.DB, it model.Item) string {
	hs, _ := holdersFor(db, "", 0)
	var parts []string
	for _, h := range hs {
		if h.ItemID != it.ID {
			continue
		}
		who := h.HolderName
		if who == "" {
			who = "someone"
		}
		parts = append(parts, fmt.Sprintf("%s has %d", who, h.Quantity))
	}
	if len(parts) == 0 {
		return ""
	}
	shown := parts
	more := ""
	if len(parts) > 3 {
		shown, more = parts[:3], fmt.Sprintf(" and %d more", len(parts)-3)
	}
	return fmt.Sprintf("%s is still out: %s%s. Take it back (or mark it lost) first.", itemLabel(it), strings.Join(shown, ", "), more)
}

// retirePendingBlock: a request that is still waiting for a decision asks for this item by name.
func retirePendingBlock(db *gorm.DB, it model.Item) string {
	// A numbered piece is only asked for by its name ("Radio"): it is in the way only when it is the last one left.
	if it.Kind == model.KindTracked {
		var others int64
		db.Model(&model.Item{}).Where("LOWER(name) = ? AND active = ? AND id <> ?", strings.ToLower(it.Name), true, it.ID).Count(&others)
		if others > 0 {
			return ""
		}
	}
	var ids []uint
	db.Table("inventory_request_lines AS l").Joins("JOIN inventory_requests r ON r.id = l.request_id").
		Where("LOWER(l.name) = ? AND r.status = ?", strings.ToLower(it.Name), model.ReqRequested).Order("r.id").Pluck("r.id", &ids)
	if len(ids) == 0 {
		return ""
	}
	return fmt.Sprintf("%s is in equipment request #%d, which is still waiting for a decision. Decide that request first.", itemLabel(it), ids[0])
}

func retireCheck(db *gorm.DB, it model.Item) RetireCheckResult {
	r := RetireCheckResult{ItemID: it.ID, Label: itemLabel(it), InStore: onHandOf(db, it.ID)}
	if !it.Active {
		r.Blocked = r.Label + " is already retired."
		return r
	}
	if b := retireHolderBlock(db, it); b != "" {
		r.Blocked = strings.TrimSpace(b)
		return r
	}
	if b := retirePendingBlock(db, it); b != "" {
		r.Blocked = b
		return r
	}
	if r.InStore > 0 {
		if it.Kind == model.KindTracked {
			r.Confirm = fmt.Sprintf("This hides %s from the store (it stays in the history). Retire it?", r.Label)
		} else {
			r.Confirm = fmt.Sprintf("This hides %d %s from the store (they stay in the history). Retire it?", r.InStore, it.Name)
		}
	}
	return r
}

// RetireCheck tells what would stop the retire, or what must be confirmed. Nothing is changed.
func RetireCheck(actor userModel.Users, itemID uint) (RetireCheckResult, error) {
	if err := requireGuardian(actor); err != nil {
		return RetireCheckResult{}, err
	}
	return RetireInfo(dbh(), itemID)
}

// RetireInfo is RetireCheck for callers that already know the person may ask (the Assistant checks the role itself).
func RetireInfo(db *gorm.DB, itemID uint) (RetireCheckResult, error) {
	var it model.Item
	if err := db.First(&it, itemID).Error; err != nil {
		return RetireCheckResult{}, errors.New("that item was not found")
	}
	return retireCheck(db, it), nil
}

// RetireResult says what happened.
type RetireResult struct {
	Message string `json:"message"`
	Hidden  int    `json:"hidden"` // how many were in the store when it was hidden
}

// RetireItem hides an item from the lists. confirmStock must be true when the store still has some of it.
func RetireItem(actor userModel.Users, itemID uint, reason string, confirmStock bool) (RetireResult, error) {
	if err := requireGuardian(actor); err != nil {
		return RetireResult{}, err
	}
	reason, err := cleanReason(reason)
	if err != nil {
		return RetireResult{}, err
	}
	reason = trim(reason, 230)
	db := dbh()
	var res RetireResult
	err = db.Transaction(func(tx *gorm.DB) error {
		var it model.Item
		if e := tx.First(&it, itemID).Error; e != nil {
			return errors.New("that item was not found")
		}
		c := retireCheck(tx, it)
		if c.Blocked != "" {
			return errors.New(c.Blocked)
		}
		if c.Confirm != "" && !confirmStock {
			return &ConfirmStockError{Msg: c.Confirm}
		}
		m := model.Move{ItemID: it.ID, Kind: model.MoveAdjust, Quantity: -c.InStore, StoreDelta: -c.InStore, ActorID: actor.ID, Note: model.RetiredNotePrefix + reason}
		if e := writeMove(tx, &m); e != nil {
			return e
		}
		if e := tx.Model(&model.Item{}).Where("id = ?", it.ID).Update("active", false).Error; e != nil {
			return errors.New("could not retire that item")
		}
		res.Hidden = c.InStore
		res.Message = fmt.Sprintf("%s is retired. It is off the lists; the history stays. You can bring it back.", c.Label)
		return nil
	})
	if err != nil {
		return RetireResult{}, err
	}
	audit(actor, fmt.Sprintf("inventory: retired item %d (%s), reason: %s", itemID, res.Message, reason))
	return res, nil
}

// lastRetire finds the retire row of an item that has not been brought back yet.
func lastRetire(db *gorm.DB, itemID uint) (*model.Move, bool) {
	var rm model.Move
	if db.Where("item_id = ? AND kind = ? AND note LIKE ?", itemID, model.MoveAdjust, model.RetiredNotePrefix+"%").Order("id DESC").First(&rm).Error != nil {
		return nil, false
	}
	var back int64
	db.Model(&model.Move{}).Where("item_id = ? AND kind = ? AND id > ? AND note LIKE ?", itemID, model.MoveAdjust, rm.ID, model.RestoredNotePrefix+"%").Count(&back)
	if back > 0 {
		return &rm, false
	}
	return &rm, true
}

// RestoreItem brings a retired item back on the lists, with the stock it had when it was hidden.
func RestoreItem(actor userModel.Users, itemID uint) (RetireResult, error) {
	if err := requireGuardian(actor); err != nil {
		return RetireResult{}, err
	}
	db := dbh()
	var res RetireResult
	err := db.Transaction(func(tx *gorm.DB) error {
		var it model.Item
		if e := tx.First(&it, itemID).Error; e != nil {
			return errors.New("that item was not found")
		}
		if it.Active {
			return fmt.Errorf("%s is not retired", itemLabel(it))
		}
		rm, retired := lastRetire(tx, it.ID)
		if !retired {
			if it.Kind == model.KindTracked {
				return fmt.Errorf("%s was written off, not retired, so it cannot be brought back. Add it again as new stock", itemLabel(it))
			}
			rm = nil // an older hidden counted item with nothing in the store
		}
		var clash int64
		tx.Model(&model.Item{}).Where("(LOWER(name) = ? OR (LOWER(code) = ? AND kind = ?)) AND active = ? AND id <> ?",
			strings.ToLower(it.Name), strings.ToLower(it.Name), model.KindTracked, true, it.ID).Count(&clash)
		if clash > 0 && it.Kind == model.KindCounted {
			return fmt.Errorf("there is already an item called %s on the lists", it.Name)
		}
		back := 0
		if rm != nil {
			back = -rm.StoreDelta
		}
		m := model.Move{ItemID: it.ID, Kind: model.MoveAdjust, Quantity: back, StoreDelta: back, ActorID: actor.ID, Note: model.RestoredNotePrefix + "back on the lists"}
		if e := writeMove(tx, &m); e != nil {
			return e
		}
		if e := tx.Model(&model.Item{}).Where("id = ?", it.ID).Update("active", true).Error; e != nil {
			return errors.New("could not bring that item back")
		}
		res.Hidden = back
		if back > 0 && it.Kind == model.KindCounted {
			res.Message = fmt.Sprintf("%s is back on the lists, with %d in the store.", itemLabel(it), back)
		} else {
			res.Message = fmt.Sprintf("%s is back on the lists.", itemLabel(it))
		}
		return nil
	})
	if err != nil {
		return RetireResult{}, err
	}
	audit(actor, "inventory: "+res.Message)
	return res, nil
}

// RetiredView is a hidden item with when and why.
type RetiredView struct {
	model.Item
	Hidden    int       `json:"hidden"` // how many were in the store when it was retired
	Reason    string    `json:"reason"`
	RetiredAt time.Time `json:"retired_at"`
	RetiredBy string    `json:"retired_by"`
}

// ListRetired lists the items that were retired and not brought back, newest first.
func ListRetired(actor userModel.Users) ([]RetiredView, error) {
	if err := requireGuardian(actor); err != nil {
		return nil, err
	}
	db := dbh()
	var items []model.Item
	db.Where("active = ?", false).Find(&items)
	out := []RetiredView{}
	for _, it := range items {
		rm, retired := lastRetire(db, it.ID)
		if !retired {
			continue
		}
		out = append(out, RetiredView{Item: it, Hidden: -rm.StoreDelta, Reason: strings.TrimPrefix(rm.Note, model.RetiredNotePrefix),
			RetiredAt: rm.CreatedAt, RetiredBy: personName(db, rm.ActorID)})
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].RetiredAt.After(out[j].RetiredAt) })
	return out, nil
}
