package usecase

// Actions: who must do what by when. They chase themselves: a nudge the day before and on the day, a chase each
// day once overdue, and after two days overdue the SECRETARY is told as well (2026-10-14: the Admin is no
// longer told; nothing is escalated to a Gideon or a team lead).

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

type ActionView struct {
	model.Action
	OwnerName    string `json:"owner_name"`
	MeetingTitle string `json:"meeting_title,omitempty"`
	Overdue      bool   `json:"overdue"`
	DaysOverdue  int    `json:"days_overdue,omitempty"`
	MinuteRef    string `json:"minute_ref,omitempty"`
	// Blocked: it cannot start until another open action is done (BlockerText says which, and whose it is).
	Blocked     bool   `json:"blocked"`
	BlockerText string `json:"blocker_text,omitempty"`
	// NextStep is the recommended next permitted step, worked out from the records.
	NextStep string `json:"next_step,omitempty"`
}

// blockerOf returns the open action this one waits for, if any.
func blockerOf(db *gorm.DB, a model.Action) (model.Action, bool) {
	if a.BlockedByID == 0 {
		return model.Action{}, false
	}
	var b model.Action
	if err := db.First(&b, a.BlockedByID).Error; err != nil || b.Status != model.ActionOpen {
		return model.Action{}, false
	}
	return b, true
}

// nextStep says what to do about an open action, from its situation.
func nextStep(db *gorm.DB, a model.Action, v ActionView) string {
	if a.Status != model.ActionOpen {
		return ""
	}
	if b, ok := blockerOf(db, a); ok {
		who := personName(db, b.OwnerID)
		if b.OwnerID == 0 {
			who = "nobody yet"
		}
		return fmt.Sprintf("It is waiting for “%s” (%s). Chase that first.", b.Text, who)
	}
	switch {
	case a.OwnerID == 0:
		return "Give it an owner."
	case v.Overdue && a.Reschedules >= 2:
		return fmt.Sprintf("The date has moved %d times. Ask %s whether it can really be done, or give it to someone else.", a.Reschedules, v.OwnerName)
	case v.Overdue:
		return fmt.Sprintf("Ask %s what is holding it up.", v.OwnerName)
	case a.DueDate != "" && daysBetween(today(), a.DueDate) <= 1:
		return fmt.Sprintf("Due very soon: check with %s.", v.OwnerName)
	}
	return ""
}

func daysBetween(fromDay, toDay string) int {
	a, e1 := time.ParseInLocation("2006-01-02", fromDay, WAT)
	b, e2 := time.ParseInLocation("2006-01-02", toDay, WAT)
	if e1 != nil || e2 != nil {
		return 0
	}
	return int(b.Sub(a).Hours() / 24)
}

func actionView(db *gorm.DB, a model.Action) ActionView {
	v := ActionView{Action: a}
	switch {
	case a.OwnerID != 0:
		v.OwnerName = personName(db, a.OwnerID)
	case a.OwnerText != "":
		v.OwnerName = a.OwnerText
	default:
		v.OwnerName = "nobody yet"
	}
	if a.MeetingID != 0 {
		var m model.Meeting
		if db.Select("id, title").First(&m, a.MeetingID).Error == nil {
			v.MeetingTitle = m.Title
		}
	}
	if a.MinuteID != 0 {
		var m model.Minute
		if db.Select("id, ref_code").First(&m, a.MinuteID).Error == nil {
			v.MinuteRef = m.RefCode
		}
	}
	if a.Status == model.ActionOpen && a.DueDate != "" && a.DueDate < today() {
		v.Overdue = true
		v.DaysOverdue = daysBetween(a.DueDate, today())
	}
	if b, ok := blockerOf(db, a); ok {
		v.Blocked = true
		owner := personName(db, b.OwnerID)
		if owner == "" {
			owner = "nobody yet"
		}
		v.BlockerText = fmt.Sprintf("%s (%s)", b.Text, owner)
	}
	v.NextStep = nextStep(db, a, v)
	return v
}

// SetDependency says that an action cannot start until another open action is done (blockedBy 0 clears it).
// Cycles are refused. Secretary or Admin.
func SetDependency(actor userModel.Users, actionID, blockedBy uint) (ActionView, error) {
	if err := requireSecretary(actor); err != nil {
		return ActionView{}, err
	}
	db := dbh()
	var a model.Action
	if err := db.First(&a, actionID).Error; err != nil || a.Status != model.ActionOpen {
		return ActionView{}, errors.New("that open action was not found")
	}
	if blockedBy != 0 {
		if blockedBy == actionID {
			return ActionView{}, errors.New("an action cannot wait for itself")
		}
		var b model.Action
		if err := db.First(&b, blockedBy).Error; err != nil || b.Status != model.ActionOpen {
			return ActionView{}, errors.New("the action it waits for must be open")
		}
		// walk the chain: if it leads back to this action, that is a circle
		for cur, steps := b, 0; cur.BlockedByID != 0 && steps < 50; steps++ {
			if cur.BlockedByID == actionID {
				return ActionView{}, errors.New("that would make a circle: the other action already waits for this one")
			}
			var next model.Action
			if db.First(&next, cur.BlockedByID).Error != nil {
				break
			}
			cur = next
		}
	}
	db.Model(&model.Action{}).Where("id = ?", actionID).Updates(map[string]interface{}{"blocked_by_id": blockedBy, "chased_day": "", "nudged_day": ""})
	db.First(&a, actionID)
	audit(actor, fmt.Sprintf("set action #%d to wait for #%d", actionID, blockedBy))
	return actionView(db, a), nil
}

// UnblockWhenDone tells the owners waiting on an action that it is now done, and clears their dependency.
func unblockWaiting(db *gorm.DB, done model.Action) {
	var waiting []model.Action
	db.Where("blocked_by_id = ? AND status = ?", done.ID, model.ActionOpen).Find(&waiting)
	for _, w := range waiting {
		db.Model(&model.Action{}).Where("id = ?", w.ID).Updates(map[string]interface{}{"blocked_by_id": 0, "chased_day": "", "nudged_day": ""})
		if w.OwnerID != 0 {
			notify(w.OwnerID, "You can start now", fmt.Sprintf("“%s” is finished, so you can start: %s.", done.Text, w.Text), "sec_action", w.ID)
		}
	}
}

type ActionFilter struct {
	Status    string // open (default), done, all
	OwnerID   uint
	MeetingID uint
	Overdue   bool
	NoOwner   bool
}

// ListActions is the Secretary's tracker.
func ListActions(actor userModel.Users, f ActionFilter) ([]ActionView, error) {
	if err := requireSecretary(actor); err != nil {
		return nil, err
	}
	db := dbh()
	q := db.Model(&model.Action{})
	switch f.Status {
	case "done":
		q = q.Where("status = ?", model.ActionDone)
	case "all":
		q = q.Where("status <> ?", model.ActionWithdrawn)
	default:
		q = q.Where("status = ?", model.ActionOpen)
	}
	if f.OwnerID != 0 {
		q = q.Where("owner_id = ?", f.OwnerID)
	}
	if f.MeetingID != 0 {
		q = q.Where("meeting_id = ?", f.MeetingID)
	}
	if f.NoOwner {
		q = q.Where("owner_id = 0")
	}
	if f.Overdue {
		q = q.Where("due_date <> '' AND due_date < ?", today())
	}
	var as []model.Action
	if err := q.Order("CASE WHEN due_date = '' THEN 1 ELSE 0 END, due_date ASC, id ASC").Limit(300).Find(&as).Error; err != nil {
		return nil, err
	}
	out := make([]ActionView, 0, len(as))
	for _, a := range as {
		out = append(out, actionView(db, a))
	}
	return out, nil
}

// MyActions: the actions given to me (open first). Everyone can see their own.
func MyActions(actor userModel.Users) ([]ActionView, error) {
	db := dbh()
	var as []model.Action
	if err := db.Where("owner_id = ? AND status <> ?", actor.ID, model.ActionWithdrawn).
		Order("CASE WHEN status = 'open' THEN 0 ELSE 1 END, CASE WHEN due_date = '' THEN 1 ELSE 0 END, due_date ASC").Limit(100).Find(&as).Error; err != nil {
		return nil, err
	}
	out := make([]ActionView, 0, len(as))
	for _, a := range as {
		out = append(out, actionView(db, a))
	}
	return out, nil
}

type ActionIn struct {
	Text        string `json:"text"`
	OwnerID     uint   `json:"owner_id"`
	OwnerName   string `json:"owner_name"` // typed name, matched to an account when OwnerID is 0
	Due         string `json:"due"`        // YYYY-MM-DD or words (friday, tomorrow, 20 oct)
	MeetingID   uint   `json:"meeting_id"`
	OperationID uint   `json:"operation_id"`
}

// AddAction creates one action (not from minutes) and tells the owner.
func AddAction(actor userModel.Users, in ActionIn) (ActionView, error) {
	if err := requireSecretary(actor); err != nil {
		return ActionView{}, err
	}
	text := trim(in.Text, 500)
	if text == "" {
		return ActionView{}, errors.New("say what has to be done")
	}
	db := dbh()
	a := model.Action{Text: text, Status: model.ActionOpen, CreatedBy: actor.ID, MeetingID: in.MeetingID, OperationID: in.OperationID}
	if in.OwnerID != 0 {
		var n int64
		db.Model(&userModel.Users{}).Where("id = ? AND status = ?", in.OwnerID, userModel.USER_STATUS_ACTIVE).Count(&n)
		if n == 0 {
			return ActionView{}, errors.New("that person has no active account")
		}
		a.OwnerID = in.OwnerID
	} else if strings.TrimSpace(in.OwnerName) != "" {
		if p, ok := resolveOne(in.OwnerName); ok {
			a.OwnerID = p.ID
		} else {
			return ActionView{}, fmt.Errorf("I could not tell who %q is; pick the person from the list", in.OwnerName)
		}
	}
	if in.Due != "" {
		d, ok := ParseDue(in.Due, time.Now())
		if !ok {
			return ActionView{}, fmt.Errorf("I could not read the date %q", in.Due)
		}
		if d < today() {
			return ActionView{}, errors.New("that date has already passed")
		}
		a.DueDate = d
	}
	if err := db.Create(&a).Error; err != nil {
		return ActionView{}, err
	}
	if a.MeetingID != 0 {
		var mt model.Meeting
		if db.Select("id, matter_id").First(&mt, a.MeetingID).Error == nil && mt.MatterID != 0 {
			db.Model(&model.Action{}).Where("id = ?", a.ID).Update("matter_id", mt.MatterID)
		}
	} else {
		autoLink(db, "sec_actions", a.ID, a.Text)
	}
	if a.OwnerID != 0 {
		notify(a.OwnerID, "New action for you", fmt.Sprintf("%s (%s).", a.Text, formatDue(a.DueDate)), "sec_action", a.ID)
	}
	audit(actor, "created the action: "+a.Text)
	return actionView(db, a), nil
}

// MarkDone: the owner or a Secretary marks it done, with an optional note. (The Admin has no part in this.)
func MarkDone(actor userModel.Users, id uint, note string) (ActionView, error) {
	db := dbh()
	var a model.Action
	if err := db.First(&a, id).Error; err != nil {
		return ActionView{}, errors.New("that action was not found")
	}
	if a.OwnerID != actor.ID && !IsSecretary(actor) {
		return ActionView{}, errors.New("that action belongs to someone else")
	}
	if a.Status != model.ActionOpen {
		return ActionView{}, errors.New("that action is not open")
	}
	now := time.Now()
	db.Model(&model.Action{}).Where("id = ?", id).Updates(map[string]interface{}{"status": model.ActionDone, "done_at": now, "done_note": trim(note, 255)})
	unblockWaiting(db, a)
	if a.OwnerID == actor.ID {
		for _, s := range secretaryIDs(db) {
			if s != actor.ID {
				notify(s, "Action done", fmt.Sprintf("%s finished: %s", personName(db, actor.ID), a.Text), "sec_action", a.ID)
			}
		}
	}
	db.First(&a, id)
	return actionView(db, a), nil
}

// Reassign changes the owner and/or the date (Secretary or Admin) and tells the new owner.
func Reassign(actor userModel.Users, id uint, ownerID uint, due string) (ActionView, error) {
	if err := requireSecretary(actor); err != nil {
		return ActionView{}, err
	}
	db := dbh()
	var a model.Action
	if err := db.First(&a, id).Error; err != nil || a.Status != model.ActionOpen {
		return ActionView{}, errors.New("that open action was not found")
	}
	upd := map[string]interface{}{}
	if ownerID != 0 && ownerID != a.OwnerID {
		var n int64
		db.Model(&userModel.Users{}).Where("id = ? AND status = ?", ownerID, userModel.USER_STATUS_ACTIVE).Count(&n)
		if n == 0 {
			return ActionView{}, errors.New("that person has no active account")
		}
		upd["owner_id"], upd["owner_text"], upd["nudged_day"], upd["chased_day"], upd["admin_told"] = ownerID, "", "", "", false
	}
	if due != "" {
		d, ok := ParseDue(due, time.Now())
		if !ok {
			return ActionView{}, fmt.Errorf("I could not read the date %q", due)
		}
		upd["due_date"], upd["nudged_day"], upd["chased_day"], upd["admin_told"] = d, "", "", false
		if a.DueDate != "" && d != a.DueDate {
			upd["reschedules"] = gorm.Expr("reschedules + 1")
		}
	}
	if len(upd) == 0 {
		return ActionView{}, errors.New("give a new owner or a new date")
	}
	db.Model(&model.Action{}).Where("id = ?", id).Updates(upd)
	db.First(&a, id)
	if v, ok := upd["owner_id"]; ok {
		notify(v.(uint), "Action given to you", fmt.Sprintf("%s (%s).", a.Text, formatDue(a.DueDate)), "sec_action", a.ID)
	} else if a.OwnerID != 0 {
		notify(a.OwnerID, "Action date changed", fmt.Sprintf("%s is now %s.", a.Text, formatDue(a.DueDate)), "sec_action", a.ID)
	}
	return actionView(db, a), nil
}

func WithdrawAction(actor userModel.Users, id uint, reason string) error {
	if err := requireSecretary(actor); err != nil {
		return err
	}
	reason = trim(reason, 255)
	if reason == "" {
		return errors.New("give the reason it is withdrawn")
	}
	db := dbh()
	var prev model.Action
	db.First(&prev, id)
	res := db.Model(&model.Action{}).Where("id = ? AND status = ?", id, model.ActionOpen).Updates(map[string]interface{}{"status": model.ActionWithdrawn, "withdrawn": reason})
	if res.Error != nil || res.RowsAffected == 0 {
		return errors.New("that open action was not found")
	}
	unblockWaiting(db, prev)
	audit(actor, fmt.Sprintf("withdrew action #%d: %s", id, reason))
	return nil
}

// ChaseResult counts what a chase round did (used by tests and the log).
type ChaseResult struct {
	Nudged, Chased, AdminTold, NoOwner int
}

// RunChase is the chase round. Called every ten minutes by the scheduler; each step happens once per day, and
// only between 7 am and 7 pm Nigerian time.
func RunChase() ChaseResult { return RunChaseAt(time.Now()) }

func RunChaseAt(now time.Time) ChaseResult {
	var res ChaseResult
	n := now.In(WAT)
	if h := n.Hour(); h < 7 || h >= 19 {
		return res
	}
	day := n.Format("2006-01-02")
	tomorrow := n.AddDate(0, 0, 1).Format("2006-01-02")
	db := dbh()
	var open []model.Action
	db.Where("status = ? AND due_date <> ''", model.ActionOpen).Find(&open)
	for _, a := range open {
		// An action that waits for another is not chased itself: the one holding it up is.
		if b, blocked := blockerOf(db, a); blocked {
			late := 0
			if a.DueDate != "" && a.DueDate < day {
				late = daysBetween(a.DueDate, day)
			}
			if (late > 0 || a.DueDate == day || a.DueDate == tomorrow) && a.ChasedDay != day && b.OwnerID != 0 {
				notify(b.OwnerID, "Someone is waiting for you", fmt.Sprintf("%s cannot start “%s” until you finish “%s”.", personName(db, a.OwnerID), a.Text, b.Text), "sec_action", b.ID)
				db.Model(&model.Action{}).Where("id = ?", a.ID).Update("chased_day", day)
				res.Chased++
			}
			if late >= 2 && !a.AdminTold {
				for _, id := range secretaryIDs(db) {
					notify(id, "A blocked action is badly overdue", fmt.Sprintf("“%s” (%s) is %d days overdue because it waits for “%s” (%s).", a.Text, personName(db, a.OwnerID), late, b.Text, personName(db, b.OwnerID)), "sec_action", a.ID)
				}
				if len(secretaryIDs(db)) > 0 { // only mark it told when somebody was told; otherwise try again next time
					db.Model(&model.Action{}).Where("id = ?", a.ID).Update("admin_told", true)
					res.AdminTold++
				}
			}
			continue
		}
		switch {
		case a.DueDate == day || a.DueDate == tomorrow:
			if a.OwnerID != 0 && a.NudgedDay != day {
				when := "tomorrow"
				if a.DueDate == day {
					when = "today"
				}
				notify(a.OwnerID, "Action due "+when, a.Text, "sec_action", a.ID)
				db.Model(&model.Action{}).Where("id = ?", a.ID).Update("nudged_day", day)
				res.Nudged++
			}
		case a.DueDate < day:
			late := daysBetween(a.DueDate, day)
			if a.OwnerID != 0 && a.ChasedDay != day {
				notify(a.OwnerID, "Action overdue", fmt.Sprintf("%s was due %s (%d day(s) ago). Open the app and tap Done, or tell the Secretary what is holding it.", a.Text, formatDue(a.DueDate), late), "sec_action", a.ID)
				db.Model(&model.Action{}).Where("id = ?", a.ID).Update("chased_day", day)
				res.Chased++
			}
			if late >= 2 && !a.AdminTold {
				who := a.OwnerText
				if a.OwnerID != 0 {
					who = personName(db, a.OwnerID)
				}
				for _, id := range secretaryIDs(db) {
					notify(id, "Action badly overdue", fmt.Sprintf("%s: %s, %d days overdue.", strings.TrimSpace(who), a.Text, late), "sec_action", a.ID)
				}
				if len(secretaryIDs(db)) > 0 { // only mark it told when somebody was told; otherwise try again next time
					db.Model(&model.Action{}).Where("id = ?", a.ID).Update("admin_told", true)
					res.AdminTold++
				}
			}
		}
	}
	var orphans []model.Action
	db.Where("status = ? AND owner_id = 0 AND created_at < ?", model.ActionOpen, now.Add(-24*time.Hour)).Find(&orphans)
	res.NoOwner = len(orphans)
	return res
}
