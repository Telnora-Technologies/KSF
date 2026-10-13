package usecase

// Detectors about the store and the paperwork: overdue equipment, letters and actions nobody has, Admins who
// cannot be reached by push.

import (
	"fmt"
	"sort"
	"strings"
	"time"

	invModel "github.com/ksf-service/pkg/inventory/model"
	secModel "github.com/ksf-service/pkg/secretariat/model"
	"gorm.io/gorm"
)

const (
	KindEquipmentOverdue = "equipment_overdue"
	KindLettersNoOwner   = "letters_no_owner"
	KindActionsNoOwner   = "actions_no_owner"
	KindNoPushTokenAdmin = "no_push_token_admin"
)

// hoursText writes a length of whole hours the way people say it: "1 hour", "24 hours".
func hoursText(d time.Duration) string {
	h := int(d.Hours())
	if h == 1 {
		return "1 hour"
	}
	return fmt.Sprintf("%d hours", h)
}

// detectEquipmentOverdue: equipment a person (or an operation) holds past the day it was due back. Worked out like
// the Inventory's own "who holds what": the sum of the ledger per item and holder, with the due date of the last
// issue. One finding per holder, with the counts.
func detectEquipmentOverdue(db *gorm.DB, now time.Time, _ Settings) ([]Detected, error) {
	var rows []struct {
		ItemID      uint
		HolderType  string
		HolderID    uint
		OperationID uint
		N           int
	}
	if err := db.Model(&invModel.Move{}).
		Select("item_id, holder_type, holder_id, operation_id, COALESCE(SUM(holder_delta),0) AS n").
		Where("holder_type <> ''").Group("item_id, holder_type, holder_id, operation_id").
		Having("COALESCE(SUM(holder_delta),0) > 0").Scan(&rows).Error; err != nil {
		return nil, err
	}
	type grp struct {
		holderType string
		holderID   uint
		lines      int
		qty        int
		worst      time.Duration
		items      []string
		op         uint
	}
	groups := map[string]*grp{}
	order := []string{}
	itemNames := map[uint]string{}
	for _, r := range rows {
		var last invModel.Move
		err := db.Where("item_id = ? AND holder_type = ? AND holder_id = ? AND kind = ? AND undone_by IS NULL", r.ItemID, r.HolderType, r.HolderID, invModel.MoveIssue).
			Order("id DESC").Limit(1).Find(&last).Error
		if err != nil {
			return nil, err
		}
		if last.DueAt == nil || !now.After(*last.DueAt) {
			continue
		}
		key := fmt.Sprintf("%s:%d", r.HolderType, r.HolderID)
		g := groups[key]
		if g == nil {
			g = &grp{holderType: r.HolderType, holderID: r.HolderID, op: r.OperationID}
			groups[key] = g
			order = append(order, key)
		}
		name, ok := itemNames[r.ItemID]
		if !ok {
			var it invModel.Item
			db.Select("id, name").Find(&it, r.ItemID)
			name = it.Name
			itemNames[r.ItemID] = name
		}
		g.lines++
		g.qty += r.N
		g.items = append(g.items, name)
		if late := now.Sub(*last.DueAt); late > g.worst {
			g.worst = late
		}
	}
	out := []Detected{}
	for _, key := range order {
		g := groups[key]
		who := ""
		switch g.holderType {
		case invModel.HolderUser:
			who = personLabel(db, g.holderID)
		case invModel.HolderOperation:
			var n string
			db.Table("operations").Select("name").Where("id = ?", g.holderID).Scan(&n)
			who = n
		}
		if who == "" {
			who = fmt.Sprintf("%s #%d", g.holderType, g.holderID)
		}
		sort.Strings(g.items)
		shown := g.items
		if len(shown) > 4 {
			shown = append(append([]string{}, shown[:4]...), fmt.Sprintf("and %d more", len(g.items)-4))
		}
		out = append(out, Detected{
			SubjectType: g.holderType, SubjectID: g.holderID, SubjectLabel: who, Severity: "warning",
			Title:      fmt.Sprintf("%s has equipment overdue", who),
			Why:        fmt.Sprintf("%s holds %d overdue item line(s), %d piece(s) in all, that should already be back; the most overdue is %s late: %s.", who, g.lines, g.qty, human(g.worst), strings.Join(shown, ", ")),
			Suggestion: "Ask them to return it to the store, or ask the Guardian to extend the due date.",
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].SubjectLabel < out[j].SubjectLabel })
	return out, nil
}

// detectLettersNoOwner: letters received more than 24 hours ago that nobody is dealing with. One finding.
func detectLettersNoOwner(db *gorm.DB, now time.Time, cfg Settings) ([]Detected, error) {
	noOwnerAfter := cfg.Dur(KindLettersNoOwner, "hours")
	var rows []secModel.RegisterEntry
	if err := db.Where("direction = ? AND status = ? AND with_user_id = 0 AND (withdrawn = '' OR withdrawn IS NULL)", secModel.DirIn, secModel.RegReceived).
		Order("id").Find(&rows).Error; err != nil {
		return nil, err
	}
	old := []secModel.RegisterEntry{}
	for _, e := range rows {
		if now.Sub(e.CreatedAt) > noOwnerAfter {
			old = append(old, e)
		}
	}
	if len(old) == 0 {
		return []Detected{}, nil
	}
	refs := []string{}
	oldest := old[0].CreatedAt
	for i, e := range old {
		if i < 4 {
			refs = append(refs, e.RefCode)
		}
		if e.CreatedAt.Before(oldest) {
			oldest = e.CreatedAt
		}
	}
	more := ""
	if len(old) > 4 {
		more = fmt.Sprintf(" and %d more", len(old)-4)
	}
	return []Detected{{
		SubjectType: "register", SubjectLabel: "Correspondence register", Severity: "warning",
		Title:      fmt.Sprintf("%s nobody is dealing with", plural(len(old), "letter", "letters")),
		Why:        fmt.Sprintf("Letters received more than %s ago that nobody is dealing with: %d (the oldest came %s ago): %s%s.", hoursText(noOwnerAfter), len(old), human(now.Sub(oldest)), strings.Join(refs, ", "), more),
		Suggestion: "Open the register and hand each letter to the person who should deal with it.",
	}}, nil
}

// detectActionsNoOwner: open actions with nobody responsible for more than 24 hours. One finding.
func detectActionsNoOwner(db *gorm.DB, now time.Time, cfg Settings) ([]Detected, error) {
	noOwnerAfter := cfg.Dur(KindActionsNoOwner, "hours")
	var rows []secModel.Action
	if err := db.Where("status = ? AND owner_id = 0", secModel.ActionOpen).Order("id").Find(&rows).Error; err != nil {
		return nil, err
	}
	old := []secModel.Action{}
	for _, a := range rows {
		if now.Sub(a.CreatedAt) > noOwnerAfter {
			old = append(old, a)
		}
	}
	if len(old) == 0 {
		return []Detected{}, nil
	}
	oldest := old[0].CreatedAt
	for _, a := range old {
		if a.CreatedAt.Before(oldest) {
			oldest = a.CreatedAt
		}
	}
	return []Detected{{
		SubjectType: "actions", SubjectLabel: "Actions from meetings", Severity: "warning",
		Title:      fmt.Sprintf("%s with nobody responsible", plural(len(old), "action", "actions")),
		Why:        fmt.Sprintf("Actions open for more than %s with no owner: %d (the oldest for %s), for example: \"%s\".", hoursText(noOwnerAfter), len(old), human(now.Sub(oldest)), trim(old[0].Text, 80)),
		Suggestion: "Give each action to someone, or withdraw it if it is not needed.",
	}}, nil
}

// detectNoPushTokenAdmin: active Admins whose phone has never registered for notifications, so these findings
// would not reach them. One finding.
func detectNoPushTokenAdmin(db *gorm.DB, now time.Time, _ Settings) ([]Detected, error) {
	ids := adminIDs(db)
	if len(ids) == 0 {
		return []Detected{}, nil
	}
	var with []uint
	if err := db.Table("push_tokens").Distinct("user_id").Where("user_id IN ?", ids).Scan(&with).Error; err != nil {
		return nil, err
	}
	has := map[uint]bool{}
	for _, id := range with {
		has[id] = true
	}
	names := []string{}
	for _, id := range ids {
		if !has[id] {
			names = append(names, personLabel(db, id))
		}
	}
	if len(names) == 0 {
		return []Detected{}, nil
	}
	sort.Strings(names)
	shown := names
	if len(shown) > 5 {
		shown = append(append([]string{}, shown[:5]...), fmt.Sprintf("and %d more", len(names)-5))
	}
	return []Detected{{
		SubjectType: "admins", SubjectLabel: "Admins", Severity: "info",
		Title:      fmt.Sprintf("%s cannot get phone alerts", plural(len(names), "Admin", "Admins")),
		Why:        fmt.Sprintf("No phone is registered for notifications for: %s. Urgent alerts will only be seen inside the app for them.", strings.Join(shown, ", ")),
		Suggestion: "Ask them to sign in on their phone and allow notifications.",
	}}, nil
}
