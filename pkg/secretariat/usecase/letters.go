package usecase

// "Letters for me" (owner decision 2026-10-15): every role, the Admin included, has a list of the letters, memos and
// circulars the Secretary sent to them. A letter or memo reaches people through sec_document_recipients (rows are
// written when the Secretary sends it); a circular reaches people as a notice, and the list joins those in so a
// person sees ONE combined list. Only what was addressed to the caller is ever shown: never someone else's, never a
// draft or a withdrawn document. Confidentiality needs no extra rule here because a confidential letter can only be
// addressed to named people, and only those people have a row.

import (
	"errors"
	"sort"
	"strings"
	"time"

	"github.com/ksf-service/pkg/secretariat/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// NotFoundLetter is the plain answer when a letter is not addressed to the caller (or does not exist).
const NotFoundLetter = "That letter was not found."

var ErrLetterNotFound = errors.New(NotFoundLetter)

// checkAudience validates who a document is addressed to. An empty audience on a letter or memo means "nobody in KSF"
// (it is only printed and registered). A confidential letter may only go to named people.
func checkAudience(db *gorm.DB, audience, conf string) error {
	audience = strings.TrimSpace(strings.ToLower(audience))
	if audience == "" {
		return nil
	}
	if _, _, err := audienceIDs(db, audience); err != nil {
		return err
	}
	if cleanConf(conf) != model.ConfNormal && !strings.HasPrefix(audience, "user:") {
		return errors.New("a confidential letter can only be sent to named people")
	}
	return nil
}

// AudienceSummary tells the Secretary how many people a choice reaches (herself excluded) and names the first two,
// so the screen can say "Send this letter now to Mia Obi and 3 others?".
type AudienceSummary struct {
	Count int      `json:"count"`
	Label string   `json:"label"`
	Names []string `json:"names"`
}

func AudiencePreview(actor userModel.Users, audience string) (AudienceSummary, error) {
	if err := requireSecretary(actor); err != nil {
		return AudienceSummary{}, err
	}
	db := dbh()
	ids, label, err := audienceIDs(db, audience)
	if err != nil {
		return AudienceSummary{}, err
	}
	out := AudienceSummary{Label: label, Names: []string{}}
	for _, id := range ids {
		if id == actor.ID {
			continue
		}
		out.Count++
		if len(out.Names) < 2 {
			out.Names = append(out.Names, personName(db, id))
		}
	}
	return out, nil
}

// LetterItem is one row of "Letters for me".
type LetterItem struct {
	ID       uint      `json:"id"` // the document's id
	Kind     string    `json:"kind"`
	RefCode  string    `json:"ref_code"`
	Subject  string    `json:"subject"`
	From     string    `json:"from"`
	SealedAt time.Time `json:"sealed_at"`
	Read     bool      `json:"read"`
	Preview  string    `json:"preview"`
}

// LetterDetail is one letter opened in full.
type LetterDetail struct {
	LetterItem
	To          string        `json:"to,omitempty"` // the addressee as printed on the letter
	Body        string        `json:"body"`
	Attachments []interface{} `json:"attachments"` // sealed letters carry no files yet; the field is kept for later
}

type letterRow struct {
	ID        uint
	Kind      string
	RefCode   string
	Subject   string
	Addressee string
	Body      string
	CreatedBy uint
	SealedAt  *time.Time
	CreatedAt time.Time
	ReadAt    *time.Time
}

func (r letterRow) at() time.Time {
	if r.SealedAt != nil {
		return *r.SealedAt
	}
	return r.CreatedAt
}

func (r letterRow) item(db *gorm.DB) LetterItem {
	return LetterItem{ID: r.ID, Kind: r.Kind, RefCode: r.RefCode, Subject: r.Subject, From: personName(db, r.CreatedBy),
		SealedAt: r.at(), Read: r.ReadAt != nil, Preview: preview(r.Body)}
}

func preview(s string) string {
	s = strings.Join(strings.Fields(s), " ")
	r := []rune(s)
	if len(r) > 140 {
		return string(r[:140])
	}
	return s
}

const letterCols = `d.id AS id, d.kind AS kind, d.ref_code AS ref_code, d.subject AS subject, d.addressee AS addressee, d.body AS body,
	d.created_by AS created_by, d.sealed_at AS sealed_at, d.created_at AS created_at`

// myLetterRows: every sealed letter, memo and circular addressed to this person (letters and memos by their own
// recipient row, circulars by the notice they became), newest first.
func myLetterRows(db *gorm.DB, userID uint) []letterRow {
	var rows, circ []letterRow
	db.Raw(`SELECT `+letterCols+`, r.read_at AS read_at FROM sec_documents d
		JOIN sec_document_recipients r ON r.document_id = d.id
		WHERE r.user_id = ? AND d.status = ?`, userID, model.DocSealed).Scan(&rows)
	db.Raw(`SELECT `+letterCols+`, nr.read_at AS read_at FROM sec_documents d
		JOIN sec_notices n ON n.document_id = d.id
		JOIN sec_notice_recipients nr ON nr.notice_id = n.id
		WHERE nr.user_id = ? AND d.status = ? AND n.withdrawn = ''`, userID, model.DocSealed).Scan(&circ)
	seen := map[uint]bool{}
	out := make([]letterRow, 0, len(rows)+len(circ))
	for _, r := range append(rows, circ...) {
		if !seen[r.ID] {
			seen[r.ID] = true
			out = append(out, r)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if !out[i].at().Equal(out[j].at()) {
			return out[i].at().After(out[j].at())
		}
		return out[i].ID > out[j].ID
	})
	return out
}

// MyLetters is the combined list, newest first. unreadOnly keeps the ones not opened yet.
func MyLetters(actor userModel.Users, unreadOnly bool, page, limit int) ([]LetterItem, int, error) {
	if limit <= 0 || limit > 100 {
		limit = 30
	}
	if page <= 0 {
		page = 1
	}
	db := dbh()
	all := myLetterRows(db, actor.ID)
	items := make([]LetterItem, 0, len(all))
	for _, r := range all {
		if unreadOnly && r.ReadAt != nil {
			continue
		}
		items = append(items, r.item(db))
	}
	total := len(items)
	start := (page - 1) * limit
	if start >= total {
		return []LetterItem{}, total, nil
	}
	end := start + limit
	if end > total {
		end = total
	}
	return items[start:end], total, nil
}

// UnreadLetters is the number that goes on the "For you" card.
func UnreadLetters(userID uint) int {
	n := 0
	for _, r := range myLetterRows(dbh(), userID) {
		if r.ReadAt == nil {
			n++
		}
	}
	return n
}

// GetMyLetter opens one letter addressed to the caller and marks it read.
func GetMyLetter(actor userModel.Users, id uint) (LetterDetail, error) {
	db := dbh()
	for _, r := range myLetterRows(db, actor.ID) {
		if r.ID != id {
			continue
		}
		markLetterRead(db, actor.ID, id)
		it := r.item(db)
		it.Read = true
		return LetterDetail{LetterItem: it, To: r.Addressee, Body: r.Body, Attachments: []interface{}{}}, nil
	}
	return LetterDetail{}, ErrLetterNotFound
}

// MarkLetterRead marks one letter read without opening it.
func MarkLetterRead(actor userModel.Users, id uint) error {
	db := dbh()
	for _, r := range myLetterRows(db, actor.ID) {
		if r.ID == id {
			markLetterRead(db, actor.ID, id)
			return nil
		}
	}
	return ErrLetterNotFound
}

// markLetterRead sets the read time on whichever row carries it (the letter's recipient row, or the circular's notice).
func markLetterRead(db *gorm.DB, userID, docID uint) {
	now := time.Now()
	db.Model(&model.DocumentRecipient{}).Where("document_id = ? AND user_id = ? AND read_at IS NULL", docID, userID).Update("read_at", now)
	var noticeIDs []uint
	db.Model(&model.Notice{}).Where("document_id = ?", docID).Pluck("id", &noticeIDs)
	if len(noticeIDs) > 0 {
		db.Model(&model.NoticeRecipient{}).Where("notice_id IN ? AND user_id = ? AND read_at IS NULL", noticeIDs, userID).Update("read_at", now)
	}
}

// LettersLine is for the Assistant: how many letters are unread and the subjects of the newest three.
func LettersLine(userID uint) (unread int, subjects []string) {
	rows := myLetterRows(dbh(), userID)
	for i, r := range rows {
		if r.ReadAt == nil {
			unread++
		}
		if i < 3 {
			subjects = append(subjects, r.Subject)
		}
	}
	return
}
