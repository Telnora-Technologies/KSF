package usecase

// Letters, memos and circulars. The Secretary drafts from a template filled from the real records; a letter
// or memo is numbered and sealed only when the ADMIN approves (the Secretary answers to the Admin); a circular
// may be sealed straight away by the Secretary and becomes a notice with read receipts.

import (
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// Template is a starting letter. {{words}} are filled from the operation and from the values given.
type Template struct {
	Key      string `json:"key"`
	Name     string `json:"name"`
	Kind     string `json:"kind"`
	Subject  string `json:"subject"`
	Body     string `json:"body"`
	NeedsOp  bool   `json:"needs_operation"`
	Audience string `json:"audience,omitempty"`
}

var templates = []Template{
	{Key: "invitation", Name: "Invitation", Kind: model.KindLetter, Subject: "Invitation to {{event}}",
		Body: "Dear {{name}},\n\nThe Koinonia Special Forces is pleased to invite you to {{event}} on {{date}} at {{venue}}.\n\nPlease let us know if you will be able to attend.\n\nYours faithfully,"},
	{Key: "meeting_notice", Name: "Notice of meeting", Kind: model.KindCircular, Subject: "Notice of meeting: {{event}}", Audience: "all",
		Body: "A meeting titled {{event}} will hold on {{date}} at {{venue}}.\n\nAll those concerned are asked to attend and to be punctual."},
	{Key: "reminder", Name: "Reminder", Kind: model.KindLetter, Subject: "Reminder: {{subject}}",
		Body: "Dear {{name}},\n\nThis is a reminder about {{subject}}. We would be grateful for your reply by {{date}}.\n\nYours faithfully,"},
	{Key: "commendation", Name: "Commendation", Kind: model.KindLetter, Subject: "Commendation: {{name}}",
		Body: "Dear {{name}},\n\nOn behalf of the force, we thank you for your good service during {{operation}}. Your dedication was noticed and is appreciated.\n\nYours faithfully,", NeedsOp: true},
	{Key: "query", Name: "Query", Kind: model.KindLetter, Subject: "Query: {{subject}}",
		Body: "Dear {{name}},\n\nWe write concerning {{subject}}. You are asked to explain in writing by {{date}}.\n\nYours faithfully,"},
	{Key: "venue_change", Name: "Venue change", Kind: model.KindLetter, Subject: "Change of venue for {{operation}}",
		Body: "Dear {{name}},\n\nThe venue for {{operation}} has changed. It will now hold at {{venue}} on {{date}}, from {{start}} to {{end}}.\n\nPlease take note and act accordingly.\n\nYours faithfully,", NeedsOp: true},
	{Key: "operation_order", Name: "Operation order", Kind: model.KindMemo, Subject: "Operation order: {{operation}}",
		Body: "OPERATION: {{operation}}\nVENUE: {{venue}}\nDATE: {{date}}\nTIME: {{start}} to {{end}}\nCOMMANDER (Gideon): {{gideon}}\n\nAll personnel on this operation are to report as directed by the commander.", NeedsOp: true},
	{Key: "circular", Name: "Circular", Kind: model.KindCircular, Subject: "{{subject}}", Audience: "all",
		Body: "{{subject}}\n\nPlease take note."},
	{Key: "blank", Name: "Blank letter", Kind: model.KindLetter, Subject: "{{subject}}", Body: ""},
}

func Templates() []Template { return templates }

func templateByKey(k string) (Template, bool) {
	for _, t := range templates {
		if t.Key == k {
			return t, true
		}
	}
	return Template{}, false
}

var placeholderRe = regexp.MustCompile(`\{\{\s*(\w+)\s*\}\}`)

// opFacts reads what the records know about an operation, for filling a template.
func opFacts(db *gorm.DB, opID uint) (map[string]string, error) {
	var o opRow
	var venue string
	db.Raw(`SELECT venue FROM operations WHERE id = ?`, opID).Scan(&venue)
	db.Raw(`SELECT id, name, event_date, end_date, start_time, end_time, gideon_id FROM operations WHERE id = ?`, opID).Scan(&o)
	if o.ID == 0 {
		return nil, errors.New("that operation was not found")
	}
	date := o.EventDate
	if o.EndDate != nil && *o.EndDate != "" && *o.EndDate != o.EventDate {
		date = o.EventDate + " to " + *o.EndDate
	}
	m := map[string]string{"operation": o.Name, "venue": venue, "date": date, "start": o.StartTime, "end": o.EndTime, "gideon": personName(db, o.GideonID)}
	for k, v := range m {
		if strings.TrimSpace(v) == "" {
			delete(m, k)
		}
	}
	return m, nil
}

func fill(s string, vals map[string]string) (string, []string) {
	var missing []string
	out := placeholderRe.ReplaceAllStringFunc(s, func(m string) string {
		key := placeholderRe.FindStringSubmatch(m)[1]
		if v, ok := vals[key]; ok && strings.TrimSpace(v) != "" {
			return v
		}
		missing = append(missing, key)
		return "[" + key + "]"
	})
	return out, missing
}

type DocIn struct {
	Template    string            `json:"template"`
	Kind        string            `json:"kind"`
	Subject     string            `json:"subject"`
	To          string            `json:"to"`
	Body        string            `json:"body"`
	Audience    string            `json:"audience"`
	OperationID uint              `json:"operation_id"`
	Vars        map[string]string `json:"vars"`
	Confidence  string            `json:"confidentiality"`
}

type DocView struct {
	model.Document
	CreatorName string   `json:"creator_name"`
	Missing     []string `json:"missing,omitempty"`
	Footer      string   `json:"footer,omitempty"` // "Approved by ... " once sealed
}

func docView(db *gorm.DB, d model.Document) DocView {
	v := DocView{Document: d, CreatorName: personName(db, d.CreatedBy)}
	if d.Status == model.DocSealed {
		v.Footer = fmt.Sprintf("%s. Approved by %s on %s.", d.RefCode, personName(db, d.ApprovedBy), d.SealedAt.In(WAT).Format("2 Jan 2006"))
	}
	return v
}

// DraftDocument writes a new draft, from a template when one is named.
func DraftDocument(actor userModel.Users, in DocIn) (DocView, error) {
	if err := requireSecretary(actor); err != nil {
		return DocView{}, err
	}
	db := dbh()
	vals := map[string]string{}
	for k, v := range in.Vars {
		vals[k] = v
	}
	if in.OperationID != 0 {
		facts, err := opFacts(db, in.OperationID)
		if err != nil {
			return DocView{}, err
		}
		for k, v := range facts {
			if _, set := vals[k]; !set {
				vals[k] = v
			}
		}
	}
	if in.To != "" && vals["name"] == "" {
		vals["name"] = in.To
	}
	if in.Subject != "" && vals["subject"] == "" {
		vals["subject"] = in.Subject
	}
	d := model.Document{Kind: in.Kind, Subject: trim(in.Subject, 200), To: trim(in.To, 200), Body: strings.TrimSpace(in.Body), Audience: strings.TrimSpace(in.Audience),
		OperationID: in.OperationID, Status: model.DocDraft, CreatedBy: actor.ID, Confidential: cleanConf(in.Confidence)}
	var missing []string
	if in.Template != "" {
		t, ok := templateByKey(in.Template)
		if !ok {
			return DocView{}, errors.New("that template does not exist")
		}
		if t.NeedsOp && in.OperationID == 0 {
			return DocView{}, fmt.Errorf("the %s template needs an operation", strings.ToLower(t.Name))
		}
		d.Template, d.Kind = t.Key, t.Kind
		subj, m1 := fill(t.Subject, vals)
		body, m2 := fill(t.Body, vals)
		if in.Subject != "" && (t.Key == "circular" || t.Key == "blank") {
			subj = in.Subject
		}
		d.Subject = trim(subj, 200)
		if d.Body == "" {
			d.Body = body
		}
		missing = append(m1, m2...)
		if d.Audience == "" {
			d.Audience = t.Audience
		}
	}
	if d.Kind != model.KindLetter && d.Kind != model.KindMemo && d.Kind != model.KindCircular {
		d.Kind = model.KindLetter
	}
	if d.Subject == "" {
		return DocView{}, errors.New("the document needs a subject")
	}
	if d.Kind == model.KindCircular && d.Audience == "" {
		d.Audience = "all"
	}
	if err := db.Create(&d).Error; err != nil {
		return DocView{}, err
	}
	autoLink(db, "sec_documents", d.ID, d.Subject)
	audit(actor, "drafted "+d.Kind+": "+d.Subject)
	v := docView(db, d)
	v.Missing = uniq(missing)
	return v, nil
}

func uniq(in []string) []string {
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

// UpdateDocument edits a draft (also one the Admin sent back).
func UpdateDocument(actor userModel.Users, id uint, in DocIn) (DocView, error) {
	if err := requireSecretary(actor); err != nil {
		return DocView{}, err
	}
	db := dbh()
	var d model.Document
	if err := db.First(&d, id).Error; err != nil {
		return DocView{}, errors.New("that document was not found")
	}
	if d.Status != model.DocDraft {
		return DocView{}, errors.New("only a draft can be edited; ask for it to be returned, or draft a new one")
	}
	upd := map[string]interface{}{}
	if s := trim(in.Subject, 200); s != "" {
		upd["subject"] = s
	}
	if in.To != "" {
		upd["addressee"] = trim(in.To, 200)
	}
	if in.Body != "" {
		upd["body"] = strings.TrimSpace(in.Body)
	}
	if in.Audience != "" {
		upd["audience"] = strings.TrimSpace(in.Audience)
	}
	if in.Confidence != "" {
		upd["confidential"] = cleanConf(in.Confidence)
	}
	if len(upd) > 0 {
		db.Model(&model.Document{}).Where("id = ?", id).Updates(upd)
	}
	db.First(&d, id)
	return docView(db, d), nil
}

// SubmitDocument sends a draft for approval; the Admin and the Secretary's own circulars are sealed at once.
func SubmitDocument(actor userModel.Users, id uint) (DocView, string, error) {
	if err := requireSecretary(actor); err != nil {
		return DocView{}, "", err
	}
	db := dbh()
	var d model.Document
	if err := db.First(&d, id).Error; err != nil || d.Status != model.DocDraft {
		return DocView{}, "", errors.New("that draft was not found")
	}
	if strings.TrimSpace(d.Body) == "" {
		return DocView{}, "", errors.New("the document has no text yet")
	}
	if strings.Contains(d.Body, "[") && placeholderLeft(d.Body) {
		return DocView{}, "", errors.New("some blanks are not filled in yet (words in square brackets)")
	}
	if IsAdmin(actor) || d.Kind == model.KindCircular {
		return sealDocument(actor, d)
	}
	db.Model(&model.Document{}).Where("id = ?", id).Updates(map[string]interface{}{"status": model.DocAwaiting, "return_note": ""})
	for _, a := range adminIDs(db) {
		notify(a, "A "+d.Kind+" waits for your approval", d.Subject, "sec_document", d.ID)
	}
	db.First(&d, id)
	return docView(db, d), "Sent to the Admin for approval.", nil
}

var bracketRe = regexp.MustCompile(`\[[a-z_]+\]`)

func placeholderLeft(s string) bool { return bracketRe.MatchString(s) }

// ApproveDocument: the Admin approves, and it is numbered, sealed and sent. Admin only.
func ApproveDocument(actor userModel.Users, id uint) (DocView, string, error) {
	if err := requireAdmin(actor); err != nil {
		return DocView{}, "", err
	}
	var d model.Document
	if err := dbh().First(&d, id).Error; err != nil || d.Status != model.DocAwaiting {
		return DocView{}, "", errors.New("that document is not waiting for approval")
	}
	return sealDocument(actor, d)
}

// sealDocument numbers the document, marks it sealed and does what sending means: a circular becomes a notice
// to its audience; a letter is entered in the correspondence register.
func sealDocument(actor userModel.Users, d model.Document) (DocView, string, error) {
	db := dbh()
	kind := model.RefOutgoing
	switch d.Kind {
	case model.KindCircular:
		kind = model.RefCircular
	case model.KindMemo:
		kind = model.RefMemo
	}
	msg := ""
	err := db.Transaction(func(tx *gorm.DB) error {
		ref, err := nextRef(tx, kind)
		if err != nil {
			return err
		}
		now := time.Now()
		d.RefCode, d.Status, d.SealedAt, d.ApprovedBy = ref, model.DocSealed, &now, actor.ID
		if err := tx.Save(&d).Error; err != nil {
			return err
		}
		if d.Kind == model.KindLetter {
			// The register line carries the letter's own number.
			e := model.RegisterEntry{Direction: model.DirOut, RefCode: ref, Party: d.To, Subject: d.Subject, DateOn: dayOf(now), Status: model.RegWith,
				DocumentID: d.ID, CreatedBy: d.CreatedBy, Confidential: d.Confidential}
			if e.Party == "" {
				e.Party = "(addressee not written)"
			}
			if err := tx.Create(&e).Error; err != nil {
				return err
			}
			msg = "Approved and numbered " + ref + ". It is entered in the correspondence register."
		}
		return nil
	})
	if err != nil {
		return DocView{}, "", err
	}
	if d.Kind == model.KindCircular {
		n, err := sendNotice(db, actor, d.Subject, d.Body, d.Audience, d.ID, d.RefCode)
		if err != nil {
			return DocView{}, "", fmt.Errorf("numbered %s but could not send it: %w", d.RefCode, err)
		}
		db.Model(&model.Document{}).Where("id = ?", d.ID).Update("notice_id", n.ID)
		d.NoticeID = n.ID
		var cnt int64
		db.Model(&model.NoticeRecipient{}).Where("notice_id = ?", n.ID).Count(&cnt)
		msg = fmt.Sprintf("Sealed as %s and sent to %d people.", d.RefCode, cnt)
	}
	if d.CreatedBy != actor.ID {
		notify(d.CreatedBy, "Your "+d.Kind+" was approved", d.RefCode+": "+d.Subject, "sec_document", d.ID)
	}
	audit(actor, fmt.Sprintf("sealed %s %s", d.Kind, d.RefCode))
	return docView(db, d), msg, nil
}

// ReturnDocument: the Admin sends it back with a note.
func ReturnDocument(actor userModel.Users, id uint, note string) error {
	if err := requireAdmin(actor); err != nil {
		return err
	}
	note = trim(note, 255)
	if note == "" {
		return errors.New("say what should change")
	}
	db := dbh()
	var d model.Document
	if err := db.First(&d, id).Error; err != nil || d.Status != model.DocAwaiting {
		return errors.New("that document is not waiting for approval")
	}
	db.Model(&model.Document{}).Where("id = ?", id).Updates(map[string]interface{}{"status": model.DocDraft, "return_note": note})
	notify(d.CreatedBy, "A document was sent back", d.Subject+": "+note, "sec_document", d.ID)
	return nil
}

// WithdrawDocument keeps it in the record, marked withdrawn.
func WithdrawDocument(actor userModel.Users, id uint, reason string) error {
	if err := requireSecretary(actor); err != nil {
		return err
	}
	reason = trim(reason, 255)
	if reason == "" {
		return errors.New("give the reason it is withdrawn")
	}
	db := dbh()
	var d model.Document
	if err := db.First(&d, id).Error; err != nil || d.Status == model.DocWithdrawn {
		return errors.New("that document was not found")
	}
	db.Model(&model.Document{}).Where("id = ?", id).Updates(map[string]interface{}{"status": model.DocWithdrawn, "withdrawn": reason})
	if d.NoticeID != 0 {
		db.Model(&model.Notice{}).Where("id = ?", d.NoticeID).Update("withdrawn", reason)
	}
	audit(actor, fmt.Sprintf("withdrew %s #%d: %s", d.Kind, id, reason))
	return nil
}

// ListDocuments: the Secretary's documents. status: draft|awaiting|sealed|withdrawn|"" (all not withdrawn).
func ListDocuments(actor userModel.Users, status, kind string) ([]DocView, error) {
	if err := requireSecretary(actor); err != nil {
		return nil, err
	}
	db := dbh()
	q := db.Order("created_at DESC").Limit(200)
	if status != "" {
		q = q.Where("status = ?", status)
	} else {
		q = q.Where("status <> ?", model.DocWithdrawn)
	}
	if kind != "" {
		q = q.Where("kind = ?", kind)
	}
	var ds []model.Document
	if err := q.Find(&ds).Error; err != nil {
		return nil, err
	}
	out := make([]DocView, 0, len(ds))
	for _, d := range ds {
		if canSee(actor, d.Confidential, d.CreatedBy) {
			out = append(out, docView(db, d))
		}
	}
	return out, nil
}

func GetDocument(actor userModel.Users, id uint) (DocView, error) {
	if err := requireSecretary(actor); err != nil {
		return DocView{}, err
	}
	db := dbh()
	var d model.Document
	if err := db.First(&d, id).Error; err != nil || !canSee(actor, d.Confidential, d.CreatedBy) {
		return DocView{}, errors.New("that document was not found")
	}
	return docView(db, d), nil
}

// ---------------------------------------------------------------- notices

type NoticeView struct {
	model.Notice
	CreatorName string `json:"creator_name"`
	Read        bool   `json:"read"`
	Total       int    `json:"total,omitempty"`
	ReadCount   int    `json:"read_count,omitempty"`
}

func sendNotice(db *gorm.DB, actor userModel.Users, title, body, audience string, docID uint, ref string) (model.Notice, error) {
	ids, _, err := audienceIDs(db, audience)
	if err != nil {
		return model.Notice{}, err
	}
	n := model.Notice{Title: trim(title, 200), Body: strings.TrimSpace(body), Audience: strings.ToLower(strings.TrimSpace(audience)), RefCode: ref, DocumentID: docID, CreatedBy: actor.ID}
	if n.Audience == "" {
		n.Audience = "all"
	}
	if err := db.Create(&n).Error; err != nil {
		return n, err
	}
	for _, id := range ids {
		if id == actor.ID {
			continue
		}
		db.Create(&model.NoticeRecipient{NoticeID: n.ID, UserID: id})
		notify(id, "Notice: "+n.Title, trimBody(n.Body), "sec_notice", n.ID)
	}
	return n, nil
}

func trimBody(s string) string {
	r := []rune(s)
	if len(r) > 140 {
		return string(r[:140]) + "..."
	}
	return s
}

// SendNotice sends a notice straight away (no letter), to everyone, a role, or the people on an operation.
func SendNotice(actor userModel.Users, title, body, audience string) (NoticeView, string, error) {
	if err := requireSecretary(actor); err != nil {
		return NoticeView{}, "", err
	}
	if trim(title, 200) == "" || strings.TrimSpace(body) == "" {
		return NoticeView{}, "", errors.New("a notice needs a title and some text")
	}
	db := dbh()
	n, err := sendNotice(db, actor, title, body, audience, 0, "")
	if err != nil {
		return NoticeView{}, "", err
	}
	var cnt int64
	db.Model(&model.NoticeRecipient{}).Where("notice_id = ?", n.ID).Count(&cnt)
	audit(actor, "sent the notice: "+n.Title)
	return NoticeView{Notice: n, CreatorName: personName(db, n.CreatedBy), Total: int(cnt)}, fmt.Sprintf("Sent to %d people.", cnt), nil
}

// MyNotices: notices sent to me, newest first.
func MyNotices(actor userModel.Users) ([]NoticeView, error) {
	db := dbh()
	type row struct {
		model.Notice
		ReadAt *time.Time
	}
	var rows []row
	db.Raw(`SELECT n.*, r.read_at FROM sec_notices n JOIN sec_notice_recipients r ON r.notice_id = n.id
		WHERE r.user_id = ? AND n.withdrawn = '' ORDER BY n.created_at DESC LIMIT 60`, actor.ID).Scan(&rows)
	out := make([]NoticeView, 0, len(rows))
	for _, r := range rows {
		out = append(out, NoticeView{Notice: r.Notice, CreatorName: personName(db, r.CreatedBy), Read: r.ReadAt != nil})
	}
	return out, nil
}

// MarkNoticeRead records that I opened it.
func MarkNoticeRead(actor userModel.Users, id uint) error {
	now := time.Now()
	res := dbh().Model(&model.NoticeRecipient{}).Where("notice_id = ? AND user_id = ? AND read_at IS NULL", id, actor.ID).Update("read_at", now)
	return res.Error
}

// ListNotices: the Secretary's sent notices with how many have read each.
func ListNotices(actor userModel.Users) ([]NoticeView, error) {
	if err := requireSecretary(actor); err != nil {
		return nil, err
	}
	db := dbh()
	var ns []model.Notice
	if err := db.Order("created_at DESC").Limit(100).Find(&ns).Error; err != nil {
		return nil, err
	}
	out := make([]NoticeView, 0, len(ns))
	for _, n := range ns {
		var total, read int64
		db.Model(&model.NoticeRecipient{}).Where("notice_id = ?", n.ID).Count(&total)
		db.Model(&model.NoticeRecipient{}).Where("notice_id = ? AND read_at IS NOT NULL", n.ID).Count(&read)
		out = append(out, NoticeView{Notice: n, CreatorName: personName(db, n.CreatedBy), Total: int(total), ReadCount: int(read)})
	}
	return out, nil
}

type Readers struct {
	Notice    model.Notice `json:"notice"`
	Total     int          `json:"total"`
	Read      []string     `json:"read"`
	Unread    []string     `json:"unread"`
	UnreadIDs []uint       `json:"unread_ids"`
}

// NoticeReaders is the live "who has not read it" list.
func NoticeReaders(actor userModel.Users, id uint) (Readers, error) {
	if err := requireSecretary(actor); err != nil {
		return Readers{}, err
	}
	db := dbh()
	var n model.Notice
	if err := db.First(&n, id).Error; err != nil {
		return Readers{}, errors.New("that notice was not found")
	}
	r := Readers{Notice: n, Read: []string{}, Unread: []string{}, UnreadIDs: []uint{}}
	var rs []model.NoticeRecipient
	db.Where("notice_id = ?", id).Find(&rs)
	r.Total = len(rs)
	for _, x := range rs {
		if x.ReadAt != nil {
			r.Read = append(r.Read, personName(db, x.UserID))
		} else {
			r.Unread = append(r.Unread, personName(db, x.UserID))
			r.UnreadIDs = append(r.UnreadIDs, x.UserID)
		}
	}
	return r, nil
}

// RemindUnread reminds only the people who have not read it (once every 12 hours each).
func RemindUnread(actor userModel.Users, id uint) (int, error) {
	if err := requireSecretary(actor); err != nil {
		return 0, err
	}
	db := dbh()
	var n model.Notice
	if err := db.First(&n, id).Error; err != nil || n.Withdrawn != "" {
		return 0, errors.New("that notice was not found")
	}
	var rs []model.NoticeRecipient
	db.Where("notice_id = ? AND read_at IS NULL", id).Find(&rs)
	sent := 0
	now := time.Now()
	for _, x := range rs {
		if x.RemindedAt != nil && now.Sub(*x.RemindedAt) < 12*time.Hour {
			continue
		}
		notify(x.UserID, "Please read: "+n.Title, "You have not opened this notice yet.", "sec_notice", n.ID)
		db.Model(&model.NoticeRecipient{}).Where("id = ?", x.ID).Update("reminded_at", now)
		sent++
	}
	return sent, nil
}
