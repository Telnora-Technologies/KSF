package usecase

// Matters: the thread that ties together everything about one subject (meetings, decisions, actions, letters,
// notices) so its whole history can be traced from the records. A record joins a matter automatically when its
// words clearly match the matter's title; it can also be linked or unlinked by hand. Nothing is invented: the
// timeline is only what is in the records.

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

type TimelineItem struct {
	When   time.Time `json:"when"`
	Kind   string    `json:"kind"` // meeting, decision, action, letter, register, notice
	Title  string    `json:"title"`
	Detail string    `json:"detail,omitempty"`
	Ref    string    `json:"ref,omitempty"`
	ID     uint      `json:"id,omitempty"`
}

type MatterView struct {
	model.Matter
	Items     []TimelineItem `json:"items"`
	OpenCount int            `json:"open_actions"`
	Lines     []string       `json:"lines"`
}

func matterWords(m model.Matter) []string { return sigWords(m.Title + " " + m.Keywords) }

// matchMatter finds the open matter a text clearly belongs to: it must share enough significant words with the
// matter's title (two, or all of them when the title is short). 0 means none fits.
func matchMatter(db *gorm.DB, text string) uint {
	tw := sigWords(text)
	if len(tw) == 0 {
		return 0
	}
	var ms []model.Matter
	db.Where("status = ?", model.MatterOpen).Find(&ms)
	var best uint
	bestScore := 0.0
	for _, m := range ms {
		title := sigWords(m.Title)
		if len(title) == 0 {
			continue
		}
		need := 2
		if len(title) < 2 {
			need = len(title)
		}
		hit := len(overlap(title, tw))
		if hit < need {
			continue
		}
		score := float64(hit) / float64(len(title))
		if score > bestScore {
			best, bestScore = m.ID, score
		}
	}
	return best
}

// autoLink attaches a freshly created record to the matter its words clearly match.
func autoLink(db *gorm.DB, table string, id uint, text string) {
	if mid := matchMatter(db, text); mid != 0 {
		db.Table(table).Where("id = ?", id).Update("matter_id", mid)
	}
}

// CreateMatter opens a matter and gathers the recent records that already belong to it.
func CreateMatter(actor userModel.Users, title, keywords string, operationID uint) (MatterView, string, error) {
	if err := requireSecretary(actor); err != nil {
		return MatterView{}, "", err
	}
	title = trim(title, 160)
	if len(sigWords(title)) == 0 {
		return MatterView{}, "", errors.New("give the matter a name of a few words, for example “Lekki gate arrangements”")
	}
	db := dbh()
	var exists int64
	db.Model(&model.Matter{}).Where("LOWER(title) = ? AND status = ?", strings.ToLower(title), model.MatterOpen).Count(&exists)
	if exists > 0 {
		return MatterView{}, "", errors.New("there is already an open matter with that name")
	}
	m := model.Matter{Title: title, Keywords: trim(keywords, 255), Status: model.MatterOpen, OperationID: operationID, CreatedBy: actor.ID}
	if err := db.Create(&m).Error; err != nil {
		return MatterView{}, "", err
	}
	since := time.Now().AddDate(0, 0, -120)
	need := 2
	tw := sigWords(m.Title)
	if len(tw) < 2 {
		need = len(tw)
	}
	fits := func(text string) bool { return len(overlap(tw, sigWords(text))) >= need }
	n := 0
	var ms []model.Meeting
	db.Where("matter_id = 0 AND created_at > ?", since).Find(&ms)
	for _, x := range ms {
		if fits(x.Title + " " + x.Agenda) {
			db.Model(&model.Meeting{}).Where("id = ?", x.ID).Update("matter_id", m.ID)
			n++
		}
	}
	var as []model.Action
	db.Where("matter_id = 0 AND created_at > ?", since).Find(&as)
	for _, x := range as {
		if fits(x.Text) {
			db.Model(&model.Action{}).Where("id = ?", x.ID).Update("matter_id", m.ID)
			n++
		}
	}
	var ds []model.Document
	db.Where("matter_id = 0 AND created_at > ?", since).Find(&ds)
	for _, x := range ds {
		if fits(x.Subject) {
			db.Model(&model.Document{}).Where("id = ?", x.ID).Update("matter_id", m.ID)
			n++
		}
	}
	var es []model.RegisterEntry
	db.Where("matter_id = 0 AND created_at > ?", since).Find(&es)
	for _, x := range es {
		if fits(x.Subject + " " + x.Party) {
			db.Model(&model.RegisterEntry{}).Where("id = ?", x.ID).Update("matter_id", m.ID)
			n++
		}
	}
	audit(actor, "opened the matter "+m.Title)
	v, _ := matterView(db, actor, m)
	return v, fmt.Sprintf("Matter opened. %d existing record(s) already belonged to it. New records join it automatically when their words match.", n), nil
}

// LinkRecord links (or, with matterID 0, unlinks) one record. kind: meeting, action, document, register.
func LinkRecord(actor userModel.Users, matterID uint, kind string, recordID uint) error {
	if err := requireSecretary(actor); err != nil {
		return err
	}
	db := dbh()
	if matterID != 0 {
		var m model.Matter
		if err := db.First(&m, matterID).Error; err != nil {
			return errors.New("that matter was not found")
		}
	}
	table := map[string]string{"meeting": "sec_meetings", "action": "sec_actions", "document": "sec_documents", "register": "sec_register"}[kind]
	if table == "" {
		return errors.New("kind must be meeting, action, document or register")
	}
	res := db.Table(table).Where("id = ?", recordID).Update("matter_id", matterID)
	if res.Error != nil || res.RowsAffected == 0 {
		return errors.New("that record was not found")
	}
	audit(actor, fmt.Sprintf("linked %s #%d to matter #%d", kind, recordID, matterID))
	return nil
}

func CloseMatter(actor userModel.Users, id uint, note string) error {
	if err := requireSecretary(actor); err != nil {
		return err
	}
	res := dbh().Model(&model.Matter{}).Where("id = ? AND status = ?", id, model.MatterOpen).Updates(map[string]interface{}{"status": model.MatterClosed, "closed_note": trim(note, 255)})
	if res.Error != nil || res.RowsAffected == 0 {
		return errors.New("that open matter was not found")
	}
	audit(actor, fmt.Sprintf("closed matter #%d", id))
	return nil
}

func ListMatters(actor userModel.Users, status string) ([]model.Matter, error) {
	if err := requireSecretary(actor); err != nil {
		return nil, err
	}
	q := dbh().Order("updated_at DESC").Limit(100)
	if status == model.MatterClosed || status == model.MatterOpen {
		q = q.Where("status = ?", status)
	}
	var ms []model.Matter
	err := q.Find(&ms).Error
	return ms, err
}

// FindMatter picks the matter a sentence is about (open ones first). Nil when none shares a word.
func FindMatter(sentence string) *model.Matter {
	db := dbh()
	var ms []model.Matter
	db.Order("CASE WHEN status = 'open' THEN 0 ELSE 1 END, updated_at DESC").Limit(200).Find(&ms)
	q := sigWords(sentence)
	var best *model.Matter
	bestN := 0
	for i, m := range ms {
		if n := len(overlap(q, matterWords(m))); n > bestN {
			best, bestN = &ms[i], n
		}
	}
	return best
}

func GetMatter(actor userModel.Users, id uint) (MatterView, error) {
	if err := requireSecretary(actor); err != nil {
		return MatterView{}, err
	}
	db := dbh()
	var m model.Matter
	if err := db.First(&m, id).Error; err != nil {
		return MatterView{}, errors.New("that matter was not found")
	}
	return matterView(db, actor, m)
}

// matterView builds the timeline: every linked record, oldest first, only those the person may open.
func matterView(db *gorm.DB, actor userModel.Users, m model.Matter) (MatterView, error) {
	v := MatterView{Matter: m, Items: []TimelineItem{}, Lines: []string{}}
	var meets []model.Meeting
	db.Where("matter_id = ?", m.ID).Order("starts_at").Find(&meets)
	for _, x := range meets {
		state := map[string]string{model.MeetPlanned: "planned", model.MeetHeld: "held", model.MeetCancelled: "cancelled"}[x.Status]
		v.Items = append(v.Items, TimelineItem{When: x.StartsAt, Kind: "meeting", Title: "Meeting " + state + ": " + x.Title, ID: x.ID})
		var mins []model.Minute
		db.Where("meeting_id = ? AND status = ?", x.ID, model.StatusFiled).Find(&mins)
		for _, mn := range mins {
			if !canSeeMinute(db, actor, mn) {
				continue
			}
			var ds []model.Decision
			db.Where("minute_id = ?", mn.ID).Order("id").Find(&ds)
			for _, d := range ds {
				v.Items = append(v.Items, TimelineItem{When: x.StartsAt, Kind: "decision", Title: "Decided: " + d.Text, Ref: mn.RefCode, ID: mn.ID})
			}
		}
	}
	var acts []model.Action
	db.Where("matter_id = ? AND status <> ?", m.ID, model.ActionWithdrawn).Order("created_at").Find(&acts)
	for _, a := range acts {
		av := actionView(db, a)
		detail := av.OwnerName
		switch {
		case a.Status == model.ActionDone:
			detail += ", done"
		case av.Overdue:
			detail += fmt.Sprintf(", OVERDUE %d day(s)", av.DaysOverdue)
		case a.DueDate != "":
			detail += ", due " + a.DueDate
		}
		if a.Status == model.ActionOpen {
			v.OpenCount++
		}
		v.Items = append(v.Items, TimelineItem{When: a.CreatedAt, Kind: "action", Title: "Action: " + a.Text, Detail: detail, ID: a.ID})
	}
	var docs []model.Document
	db.Where("matter_id = ? AND status <> ?", m.ID, model.DocWithdrawn).Order("created_at").Find(&docs)
	for _, d := range docs {
		if !canSee(actor, d.Confidential, d.CreatedBy) {
			continue
		}
		when := d.CreatedAt
		if d.SealedAt != nil {
			when = *d.SealedAt
		}
		v.Items = append(v.Items, TimelineItem{When: when, Kind: "letter", Title: strings.Title(d.Kind) + ": " + d.Subject, Detail: d.Status, Ref: d.RefCode, ID: d.ID})
		if d.NoticeID != 0 {
			var total, read int64
			db.Model(&model.NoticeRecipient{}).Where("notice_id = ?", d.NoticeID).Count(&total)
			db.Model(&model.NoticeRecipient{}).Where("notice_id = ? AND read_at IS NOT NULL", d.NoticeID).Count(&read)
			v.Items = append(v.Items, TimelineItem{When: when, Kind: "notice", Title: fmt.Sprintf("Sent as a notice: read by %d of %d", read, total), ID: d.NoticeID})
		}
	}
	var es []model.RegisterEntry
	db.Where("matter_id = ? AND withdrawn = ''", m.ID).Order("created_at").Find(&es)
	for _, e := range es {
		if !canSee(actor, e.Confidential, e.CreatedBy) {
			continue
		}
		dir := "from"
		if e.Direction == model.DirOut {
			dir = "to"
		}
		v.Items = append(v.Items, TimelineItem{When: e.CreatedAt, Kind: "register", Title: fmt.Sprintf("Letter %s %s: %s", dir, e.Party, e.Subject), Detail: e.Status, Ref: e.RefCode, ID: e.ID})
	}
	sort.SliceStable(v.Items, func(i, j int) bool { return v.Items[i].When.Before(v.Items[j].When) })
	v.Lines = append(v.Lines, fmt.Sprintf("%s (%s): %d record(s), %d open action(s).", m.Title, m.Status, len(v.Items), v.OpenCount))
	for _, it := range v.Items {
		line := fmt.Sprintf("• %s: %s", it.When.In(WAT).Format("2 Jan"), it.Title)
		if it.Ref != "" {
			line += " (" + it.Ref + ")"
		}
		if it.Detail != "" {
			line += ", " + it.Detail
		}
		v.Lines = append(v.Lines, line)
	}
	if len(v.Items) == 0 {
		v.Lines = append(v.Lines, "Nothing is linked to it yet. New records join it when their words match its name.")
	}
	return v, nil
}

// MatterByWords is the look-up for the Assistant: the matter a sentence is about, with its timeline, as the
// person (the Secretary or Admin) may see it.
func MatterByWords(actor userModel.Users, sentence string) (MatterView, bool, error) {
	if err := requireSecretary(actor); err != nil {
		return MatterView{}, false, err
	}
	m := FindMatter(sentence)
	if m == nil {
		return MatterView{}, false, nil
	}
	v, err := matterView(dbh(), actor, *m)
	return v, true, err
}
