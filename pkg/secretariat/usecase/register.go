package usecase

// The correspondence register (letters in and out), and the document library everyone can read.

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
)

type RegisterIn struct {
	Party      string `json:"party"` // who it is from (in) or to (out)
	Subject    string `json:"subject"`
	DateOn     string `json:"date_on"` // the date on the letter
	Direction  string `json:"direction"`
	Notes      string `json:"notes"`
	Photo      string `json:"photo"`
	WithUserID uint   `json:"with_user_id"`
	ReplyDue   string `json:"reply_due"`
	Confidence string `json:"confidentiality"`
}

type RegisterView struct {
	model.RegisterEntry
	WithName    string `json:"with_name,omitempty"`
	WaitingDays int    `json:"waiting_days,omitempty"`
	ReplyLate   bool   `json:"reply_late"`
}

func regView(e model.RegisterEntry) RegisterView {
	v := RegisterView{RegisterEntry: e}
	if e.WithUserID != 0 {
		v.WithName = personName(dbh(), e.WithUserID)
	}
	if e.Status == model.RegReceived || e.Status == model.RegWith {
		v.WaitingDays = daysBetween(dayOf(e.CreatedAt), today())
	}
	if e.ReplyDue != "" && e.ReplyDue < today() && e.Status != model.RegAnswered && e.Status != model.RegClosed {
		v.ReplyLate = true
	}
	return v
}

// LogIncoming enters a letter received (typed in one line, optionally with a photo) and numbers it KSF/IN/....
func LogIncoming(actor userModel.Users, in RegisterIn) (RegisterView, error) {
	if err := requireSecretary(actor); err != nil {
		return RegisterView{}, err
	}
	party, subject := trim(in.Party, 160), trim(in.Subject, 200)
	if party == "" || subject == "" {
		return RegisterView{}, errors.New("say who the letter is from and what it is about")
	}
	date := today()
	if in.DateOn != "" {
		d, ok := ParseDue(in.DateOn, time.Now())
		if !ok {
			return RegisterView{}, fmt.Errorf("I could not read the date %q", in.DateOn)
		}
		date = d
	}
	due := ""
	if in.ReplyDue != "" {
		d, ok := ParseDue(in.ReplyDue, time.Now())
		if !ok {
			return RegisterView{}, fmt.Errorf("I could not read the reply date %q", in.ReplyDue)
		}
		due = d
	}
	photoURL := ""
	if strings.TrimSpace(in.Photo) != "" {
		// checked and stored first, so a bad photo refuses the entry before a reference number is used
		u, err := storeLetterPhoto(in.Photo)
		if err != nil {
			return RegisterView{}, err
		}
		photoURL = u
	}
	db := dbh()
	ref, err := nextRef(db, model.RefIncoming)
	if err != nil {
		return RegisterView{}, err
	}
	e := model.RegisterEntry{Direction: model.DirIn, RefCode: ref, Party: party, Subject: subject, DateOn: date, Status: model.RegReceived,
		WithUserID: in.WithUserID, ReplyDue: due, Notes: trim(in.Notes, 500), CreatedBy: actor.ID, Confidential: cleanConf(in.Confidence)}
	if e.WithUserID != 0 {
		e.Status = model.RegWith
	}
	if photoURL != "" {
		e.PhotoURL = &photoURL
	}
	if err := db.Create(&e).Error; err != nil {
		return RegisterView{}, err
	}
	autoLink(db, "sec_register", e.ID, party+" "+subject)
	if e.WithUserID != 0 {
		notify(e.WithUserID, "A letter was passed to you", fmt.Sprintf("%s: %s (from %s). Please deal with it%s.", ref, subject, party, replyBy(due)), "sec_register", e.ID)
	}
	if photoURL != "" {
		audit(actor, "logged the incoming letter "+ref+" with a photo")
	} else {
		audit(actor, "logged the incoming letter "+ref)
	}
	return regView(e), nil
}

func replyBy(d string) string {
	if d == "" {
		return ""
	}
	return " by " + d
}

// ListRegister: filter by direction, status, "waiting" (not yet answered) or a search word.
func ListRegister(actor userModel.Users, direction, status string, waiting bool, search string) ([]RegisterView, error) {
	if err := requireSecretary(actor); err != nil {
		return nil, err
	}
	q := dbh().Where("withdrawn = ''").Order("created_at DESC").Limit(300)
	if direction == model.DirIn || direction == model.DirOut {
		q = q.Where("direction = ?", direction)
	}
	if status != "" {
		q = q.Where("status = ?", status)
	}
	if waiting {
		q = q.Where("status IN ?", []string{model.RegReceived, model.RegWith})
	}
	if s := strings.TrimSpace(search); s != "" {
		q = q.Where("party LIKE ? OR subject LIKE ? OR ref_code LIKE ? OR notes LIKE ?", "%"+s+"%", "%"+s+"%", "%"+s+"%", "%"+s+"%")
	}
	var es []model.RegisterEntry
	if err := q.Find(&es).Error; err != nil {
		return nil, err
	}
	out := make([]RegisterView, 0, len(es))
	for _, e := range es {
		if canSee(actor, e.Confidential, e.CreatedBy) {
			out = append(out, regView(e))
		}
	}
	return out, nil
}

// UpdateRegister: pass it to someone, mark answered or closed, set a reply date.
func UpdateRegister(actor userModel.Users, id uint, status string, withUserID uint, replyDue, notes string) (RegisterView, error) {
	if err := requireSecretary(actor); err != nil {
		return RegisterView{}, err
	}
	db := dbh()
	var e model.RegisterEntry
	if err := db.First(&e, id).Error; err != nil || e.Withdrawn != "" {
		return RegisterView{}, errors.New("that register entry was not found")
	}
	upd := map[string]interface{}{}
	switch status {
	case model.RegAnswered, model.RegClosed, model.RegReceived, model.RegWith:
		upd["status"] = status
	case "":
	default:
		return RegisterView{}, errors.New("the status must be received, with, answered or closed")
	}
	if withUserID != 0 && withUserID != e.WithUserID {
		upd["with_user_id"] = withUserID
		if _, has := upd["status"]; !has && e.Status == model.RegReceived {
			upd["status"] = model.RegWith
		}
		notify(withUserID, "A letter was passed to you", fmt.Sprintf("%s: %s (from %s).", e.RefCode, e.Subject, e.Party), "sec_register", e.ID)
	}
	if replyDue != "" {
		d, ok := ParseDue(replyDue, time.Now())
		if !ok {
			return RegisterView{}, fmt.Errorf("I could not read the date %q", replyDue)
		}
		upd["reply_due"], upd["chased_day"] = d, ""
	}
	if notes != "" {
		upd["notes"] = trim(notes, 500)
	}
	if len(upd) > 0 {
		db.Model(&model.RegisterEntry{}).Where("id = ?", id).Updates(upd)
	}
	db.First(&e, id)
	return regViewFor(actor, e), nil
}

// RemindWith nudges the person the letter is with.
func RemindWith(actor userModel.Users, id uint) error {
	if err := requireSecretary(actor); err != nil {
		return err
	}
	db := dbh()
	var e model.RegisterEntry
	if err := db.First(&e, id).Error; err != nil || e.WithUserID == 0 {
		return errors.New("that letter is not with anyone yet")
	}
	notify(e.WithUserID, "Reminder: a letter waits for you", fmt.Sprintf("%s: %s (from %s).", e.RefCode, e.Subject, e.Party), "sec_register", e.ID)
	return nil
}

func WithdrawRegister(actor userModel.Users, id uint, reason string) error {
	if err := requireSecretary(actor); err != nil {
		return err
	}
	reason = trim(reason, 255)
	if reason == "" {
		return errors.New("give the reason it is withdrawn")
	}
	res := dbh().Model(&model.RegisterEntry{}).Where("id = ? AND withdrawn = ''", id).Update("withdrawn", reason)
	if res.Error != nil || res.RowsAffected == 0 {
		return errors.New("that register entry was not found")
	}
	audit(actor, fmt.Sprintf("withdrew register entry #%d: %s", id, reason))
	return nil
}

// chaseRegister tells the Secretary (once a day) about incoming letters whose reply date has passed.
func chaseRegister(now time.Time) int {
	db := dbh()
	day := now.In(WAT).Format("2006-01-02")
	var es []model.RegisterEntry
	db.Where("direction = ? AND withdrawn = '' AND status IN ? AND reply_due <> '' AND reply_due < ? AND chased_day <> ?",
		model.DirIn, []string{model.RegReceived, model.RegWith}, day, day).Find(&es)
	for _, e := range es {
		for _, s := range secretaryIDs(db) {
			notify(s, "A reply is overdue", fmt.Sprintf("%s: %s (from %s), reply was due %s.", e.RefCode, e.Subject, e.Party, e.ReplyDue), "sec_register", e.ID)
		}
		if e.WithUserID != 0 {
			notify(e.WithUserID, "A reply is overdue", fmt.Sprintf("%s: %s (from %s).", e.RefCode, e.Subject, e.Party), "sec_register", e.ID)
		}
		db.Model(&model.RegisterEntry{}).Where("id = ?", e.ID).Update("chased_day", day)
	}
	return len(es)
}

// ---------------------------------------------------------------- library

type LibraryIn struct {
	Title    string `json:"title"`
	Category string `json:"category"`
	Body     string `json:"body"`
}

// AddLibrary adds a standing document (Secretary or Admin).
func AddLibrary(actor userModel.Users, in LibraryIn) (model.LibraryItem, error) {
	if err := requireSecretary(actor); err != nil {
		return model.LibraryItem{}, err
	}
	if trim(in.Title, 200) == "" || strings.TrimSpace(in.Body) == "" {
		return model.LibraryItem{}, errors.New("a library document needs a title and text")
	}
	it := model.LibraryItem{Title: trim(in.Title, 200), Category: trim(in.Category, 60), Body: strings.TrimSpace(in.Body), Version: 1, Active: true, AddedBy: actor.ID}
	if err := dbh().Create(&it).Error; err != nil {
		return it, err
	}
	audit(actor, "added to the library: "+it.Title)
	return it, nil
}

// ReviseLibrary keeps the old version in the history (inactive) and makes the new text the current version.
func ReviseLibrary(actor userModel.Users, id uint, in LibraryIn) (model.LibraryItem, error) {
	if err := requireSecretary(actor); err != nil {
		return model.LibraryItem{}, err
	}
	db := dbh()
	var old model.LibraryItem
	if err := db.First(&old, id).Error; err != nil || !old.Active {
		return model.LibraryItem{}, errors.New("that library document was not found")
	}
	nw := model.LibraryItem{Title: old.Title, Category: old.Category, Body: old.Body, Version: old.Version + 1, Active: true, AddedBy: actor.ID}
	if t := trim(in.Title, 200); t != "" {
		nw.Title = t
	}
	if c := trim(in.Category, 60); c != "" {
		nw.Category = c
	}
	if b := strings.TrimSpace(in.Body); b != "" {
		nw.Body = b
	}
	db.Model(&model.LibraryItem{}).Where("id = ?", id).Update("active", false)
	if err := db.Create(&nw).Error; err != nil {
		return nw, err
	}
	audit(actor, fmt.Sprintf("revised %q to version %d", nw.Title, nw.Version))
	return nw, nil
}

// ListLibrary: everyone can read the current documents.
func ListLibrary(search string) ([]model.LibraryItem, error) {
	q := dbh().Where("active = ?", true).Order("category, title").Limit(300)
	if s := strings.TrimSpace(search); s != "" {
		q = q.Where("title LIKE ? OR body LIKE ? OR category LIKE ?", "%"+s+"%", "%"+s+"%", "%"+s+"%")
	}
	var its []model.LibraryItem
	err := q.Find(&its).Error
	return its, err
}

func GetLibrary(id uint) (model.LibraryItem, error) {
	var it model.LibraryItem
	if err := dbh().Where("active = ?", true).First(&it, id).Error; err != nil {
		return it, errors.New("that library document was not found")
	}
	return it, nil
}
