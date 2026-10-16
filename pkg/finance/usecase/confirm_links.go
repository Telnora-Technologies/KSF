package usecase

// "Payee confirms by link". A payee (the electrician, the fuel station, a person given an advance) usually has no
// app and no account. The Steward makes a private link for an issued payment voucher or advance slip, sends it
// himself by WhatsApp, SMS or email (the app never sends it), and the payee opens it in any browser, reads what was
// paid and taps "Yes, I received it" or "This is not right". The answer is kept against the document.
//
// Privacy and safety rules (all enforced here, not in the screens):
//   - The secret in the link is 32 random bytes. Only its SHA-256 is stored. The secret is returned ONCE, when the
//     link is made; no route can show it again.
//   - One open link per document. Making a new one withdraws the old one. A link works for 14 days.
//   - Confirmed and disputed are final for that link. A dispute does not stop the Steward making a fresh link.
//   - Only issued vouchers and advance slips; never a cancelled one (a link whose document is cancelled later stops
//     working too).
//   - The public side shows only what the payee needs: the heading, the kind and number, the date, the name paid,
//     the purpose and the amount. Never the account, a balance, another document, or who the Steward is.
//   - A link that is unknown, expired, withdrawn or for a cancelled document gets one and the same answer, so a
//     secret cannot be probed.
//   - The answer is written in Finance's own trail and told to the Finance holders in the app only (it carries the
//     amount, so it is never emailed and never reaches the Admin).

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"
	"unicode"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	// DefaultConfirmBaseURL is the website the payee's link opens on unless FINANCE_CONFIRM_BASE_URL says otherwise.
	DefaultConfirmBaseURL = "https://koinoniaspecialforces.vercel.app"

	// ConfirmInvalidMessage is the one answer for every link that does not work.
	ConfirmInvalidMessage = "This link is not valid any more. Ask the Steward for a new one."
	// ConfirmAnsweredMessage is told to a payee who opens (or answers) a link that already has an answer.
	ConfirmAnsweredMessage = "You have already answered this. Thank you."

	confirmKindsMessage = "A confirm link can only be made for a payment voucher or an advance slip."
	tokenBytes          = 32
	tokenChars          = 43 // 32 bytes in base64 without padding
	maxTypedName        = 80
	maxDisputeNote      = 255
)

// ErrConfirmInvalid is the public "this link does not work" (HTTP 404 on the public route).
var ErrConfirmInvalid = errors.New(ConfirmInvalidMessage)

// ErrConfirmAnswered means the link already has an answer (HTTP 409 on the public route).
var ErrConfirmAnswered = errors.New(ConfirmAnsweredMessage)

// ---------------------------------------------------------------- the secret

func newToken() (string, error) {
	b := make([]byte, tokenBytes)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

// HashToken is the stored form of a link secret.
func HashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

// tokenLooksRight is a cheap check before touching the database.
func tokenLooksRight(t string) bool {
	if len(t) != tokenChars {
		return false
	}
	for _, r := range t {
		if !((r >= 'A' && r <= 'Z') || (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '-' || r == '_') {
			return false
		}
	}
	return true
}

// ConfirmBaseURL is the website address links are built on (no trailing slash).
func ConfirmBaseURL() string {
	b := strings.TrimRight(strings.TrimSpace(os.Getenv("FINANCE_CONFIRM_BASE_URL")), "/")
	if !strings.HasPrefix(b, "https://") && !strings.HasPrefix(b, "http://") {
		return DefaultConfirmBaseURL
	}
	return b
}

// ---------------------------------------------------------------- what the screens read

// PayeeConfirmation is the state of the latest link of a document. It never carries the secret.
type PayeeConfirmation struct {
	Status      string     `json:"status"` // none | open | confirmed | disputed | withdrawn | expired
	CreatedAt   *time.Time `json:"created_at,omitempty"`
	ExpiresAt   *time.Time `json:"expires_at,omitempty"`
	RespondedAt *time.Time `json:"responded_at"`
	TypedName   string     `json:"typed_name"`
	DisputeNote string     `json:"dispute_note,omitempty"`
}

// effectiveStatus turns an open link past its time into "expired".
func effectiveStatus(l model.ConfirmLink) string {
	if l.Status == model.ConfirmOpen && !now().Before(l.ExpiresAt) {
		return model.ConfirmExpired
	}
	return l.Status
}

func confirmationOf(l model.ConfirmLink) *PayeeConfirmation {
	c, e := l.CreatedAt, l.ExpiresAt
	return &PayeeConfirmation{Status: effectiveStatus(l), CreatedAt: &c, ExpiresAt: &e, RespondedAt: l.RespondedAt, TypedName: l.TypedName, DisputeNote: l.DisputeNote}
}

func canConfirmKind(kind string) bool { return kind == model.DocVoucher || kind == model.DocAdvance }

// latestLink is the newest link of a document (nil when there is none).
func latestLink(db *gorm.DB, kind string, id uint) *model.ConfirmLink {
	if !canConfirmKind(kind) {
		return nil
	}
	var rows []model.ConfirmLink
	db.Where("doc_kind = ? AND subject_id = ?", kind, id).Order("id DESC").Limit(1).Find(&rows)
	if len(rows) == 0 {
		return nil
	}
	return &rows[0]
}

// answeredLink is the newest link of a document that got an answer (nil when none did).
func answeredLink(db *gorm.DB, kind string, id uint) *model.ConfirmLink {
	if !canConfirmKind(kind) {
		return nil
	}
	var rows []model.ConfirmLink
	db.Where("doc_kind = ? AND subject_id = ? AND status IN ?", kind, id, []string{model.ConfirmConfirmed, model.ConfirmDisputed}).
		Order("id DESC").Limit(1).Find(&rows)
	if len(rows) == 0 {
		return nil
	}
	return &rows[0]
}

// attachConfirmation fills the confirmation fields of a document view (used by the screens and by the PDF).
func attachConfirmation(db *gorm.DB, v *DocView) {
	if l := latestLink(db, v.Kind, v.SubjectID); l != nil {
		v.PayeeConfirmation = confirmationOf(*l)
	}
	if l := answeredLink(db, v.Kind, v.SubjectID); l != nil {
		v.answered = l
	}
}

// ---------------------------------------------------------------- the Steward's side

// ConfirmLinkMade is the answer to making a link. It is the ONLY time the address (with the secret) is shown.
type ConfirmLinkMade struct {
	URL       string    `json:"url"`
	ExpiresAt time.Time `json:"expires_at"`
	Status    string    `json:"status"`
	Number    string    `json:"number"`
	PartyName string    `json:"party_name"`
	Days      int       `json:"days"`
	Replaced  bool      `json:"replaced"` // an older waiting link was taken back
}

func checkConfirmKind(kind string) (string, error) {
	k, err := CheckDocKind(kind)
	if err != nil {
		return "", err
	}
	if !canConfirmKind(k) {
		return "", refuse(confirmKindsMessage)
	}
	return k, nil
}

// MakeConfirmLink makes a fresh link for an issued voucher or advance slip. A waiting older link is withdrawn.
func MakeConfirmLink(actor userModel.Users, kind string, id uint) (ConfirmLinkMade, error) {
	if err := requireFinance(actor); err != nil {
		return ConfirmLinkMade{}, err
	}
	kind, err := checkConfirmKind(kind)
	if err != nil {
		return ConfirmLinkMade{}, err
	}
	token, err := newToken()
	if err != nil {
		return ConfirmLinkMade{}, errors.New("could not make the link, please try again")
	}
	db := dbh()
	var out ConfirmLinkMade
	err = finTx(db, func(tx *gorm.DB) error {
		f, err := loadFacts(tx, kind, id, true) // the row lock makes two simultaneous requests take turns
		if err != nil {
			return err
		}
		if f.Reversed {
			return refuse("This document was cancelled, so it cannot be confirmed.")
		}
		issues := issuesOf(tx, kind, id)
		if len(issues) == 0 {
			return refuse("Issue the document first, then make the link.")
		}
		last := issues[len(issues)-1]
		t := now().UTC().Truncate(time.Second)
		// Old open links: the ones past their time are marked expired, the rest are taken back.
		tx.Model(&model.ConfirmLink{}).Where("doc_kind = ? AND subject_id = ? AND status = ? AND expires_at <= ?", kind, id, model.ConfirmOpen, t).
			Update("status", model.ConfirmExpired)
		res := tx.Model(&model.ConfirmLink{}).Where("doc_kind = ? AND subject_id = ? AND status = ?", kind, id, model.ConfirmOpen).
			Update("status", model.ConfirmWithdrawn)
		if res.Error != nil {
			return res.Error
		}
		out.Replaced = res.RowsAffected > 0
		if out.Replaced {
			audit(tx, actor, "confirm_link_withdrawn", fmt.Sprintf("took back the waiting confirm link of %s %s because a new one was made", kind, last.Number))
		}
		l := model.ConfirmLink{DocKind: kind, SubjectID: id, IssueID: last.ID, TokenHash: HashToken(token), CreatedByID: actor.ID,
			CreatedByName: personName(actor), CreatedAt: t, ExpiresAt: t.Add(model.ConfirmDays * 24 * time.Hour), Status: model.ConfirmOpen}
		if err := tx.Create(&l).Error; err != nil {
			return err
		}
		audit(tx, actor, "confirm_link_made", fmt.Sprintf("made a confirm link for %s %s (paid to %s), works until %s", kind, last.Number, trim(f.PartyName, 60),
			l.ExpiresAt.In(wat).Format("2006-01-02")))
		out.ExpiresAt, out.Status, out.Number, out.PartyName, out.Days = l.ExpiresAt, model.ConfirmOpen, last.Number, f.PartyName, model.ConfirmDays
		return nil
	})
	if err != nil {
		return ConfirmLinkMade{}, err
	}
	out.URL = ConfirmBaseURL() + "/confirm/" + token
	return out, nil
}

// ConfirmLinkStatus says where the latest link of a document stands. It never returns the secret.
func ConfirmLinkStatus(actor userModel.Users, kind string, id uint) (PayeeConfirmation, error) {
	if err := requireFinance(actor); err != nil {
		return PayeeConfirmation{}, err
	}
	kind, err := checkConfirmKind(kind)
	if err != nil {
		return PayeeConfirmation{}, err
	}
	db := dbh()
	if _, err := loadFacts(db, kind, id, false); err != nil {
		return PayeeConfirmation{}, err
	}
	if l := latestLink(db, kind, id); l != nil {
		return *confirmationOf(*l), nil
	}
	return PayeeConfirmation{Status: model.ConfirmNone}, nil
}

// WithdrawConfirmLink takes back the waiting link of a document. The payee who opens it afterwards is told it is
// not valid any more.
func WithdrawConfirmLink(actor userModel.Users, kind string, id uint) (PayeeConfirmation, error) {
	if err := requireFinance(actor); err != nil {
		return PayeeConfirmation{}, err
	}
	kind, err := checkConfirmKind(kind)
	if err != nil {
		return PayeeConfirmation{}, err
	}
	db := dbh()
	err = finTx(db, func(tx *gorm.DB) error {
		if _, err := loadFacts(tx, kind, id, true); err != nil {
			return err
		}
		t := now().UTC()
		res := tx.Model(&model.ConfirmLink{}).Where("doc_kind = ? AND subject_id = ? AND status = ? AND expires_at > ?", kind, id, model.ConfirmOpen, t).
			Update("status", model.ConfirmWithdrawn)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return refuse("There is no waiting link to take back.")
		}
		audit(tx, actor, "confirm_link_withdrawn", fmt.Sprintf("took back the confirm link of %s #%d", kind, id))
		return nil
	})
	if err != nil {
		return PayeeConfirmation{}, err
	}
	return ConfirmLinkStatus(actor, kind, id)
}

// ---------------------------------------------------------------- the payee's side (no sign-in)

// PublicConfirmView is everything a payee may see. Nothing else about the books is ever added here.
type PublicConfirmView struct {
	Heading     string `json:"heading"`
	Kind        string `json:"kind"`
	KindTitle   string `json:"kind_title"`
	Number      string `json:"number"`
	Date        string `json:"date"`
	PartyLabel  string `json:"party_label"` // "Paid to" | "Given to"
	PaidTo      string `json:"paid_to"`
	Purpose     string `json:"purpose"`
	AmountNGN   string `json:"amount_ngn"`
	AmountWords string `json:"amount_words"`
	From        string `json:"from"`   // always "the Steward"
	Status      string `json:"status"` // open | confirmed | disputed
}

// publicLink finds a usable link by its secret, with its document. Anything wrong (unknown, withdrawn, expired,
// cancelled document) is the same ErrConfirmInvalid. A link that was answered is returned with its answer.
func publicLink(tx *gorm.DB, token string, lock bool) (model.ConfirmLink, docFacts, model.DocumentIssue, error) {
	var l model.ConfirmLink
	var f docFacts
	var is model.DocumentIssue
	if !tokenLooksRight(token) {
		return l, f, is, ErrConfirmInvalid
	}
	want := HashToken(token)
	q := tx
	if lock {
		q = tx.Clauses(clause.Locking{Strength: "UPDATE"})
	}
	var rows []model.ConfirmLink
	q.Where("token_hash = ?", want).Limit(1).Find(&rows)
	if len(rows) != 1 || subtle.ConstantTimeCompare([]byte(rows[0].TokenHash), []byte(want)) != 1 {
		return l, f, is, ErrConfirmInvalid
	}
	l = rows[0]
	switch effectiveStatus(l) {
	case model.ConfirmOpen, model.ConfirmConfirmed, model.ConfirmDisputed:
	default:
		return l, f, is, ErrConfirmInvalid
	}
	f, err := loadFacts(tx, l.DocKind, l.SubjectID, false)
	if err != nil || f.Reversed {
		return l, f, is, ErrConfirmInvalid
	}
	if tx.First(&is, l.IssueID).Error != nil {
		return l, f, is, ErrConfirmInvalid
	}
	return l, f, is, nil
}

// PublicConfirmFor is what the payee sees when they open their link.
func PublicConfirmFor(token string) (PublicConfirmView, error) {
	l, f, is, err := publicLink(dbh(), token, false)
	if err != nil {
		return PublicConfirmView{}, err
	}
	v := PublicConfirmView{Heading: departmentHeader, Kind: l.DocKind, KindTitle: "Payment voucher", Number: is.Number, Date: f.Date,
		PartyLabel: "Paid to", PaidTo: f.PartyName, Purpose: f.Purpose, AmountNGN: ngnText(f.AmountKobo), AmountWords: AmountInWords(f.AmountKobo),
		From: "the Steward", Status: l.Status}
	if l.DocKind == model.DocAdvance {
		v.KindTitle, v.PartyLabel = "Advance slip", "Given to"
	}
	v.Purpose = trim(v.Purpose, 200)
	return v, nil
}

// ConfirmAnswer is what the payee sends back.
type ConfirmAnswer struct {
	Action string `json:"action"` // confirm | dispute
	Name   string `json:"name"`
	Note   string `json:"note"`
}

// ConfirmResult is the thank-you.
type ConfirmResult struct {
	Status  string `json:"status"` // confirmed | disputed
	Message string `json:"message"`
}

// ConfirmMeta is what the server saw of the request: stored only as a hash and a coarse summary.
type ConfirmMeta struct {
	IP        string
	UserAgent string
}

// cleanText removes control and invisible characters and extra spaces.
func cleanText(s string) string {
	var b strings.Builder
	for _, r := range s {
		switch {
		case unicode.IsControl(r) && r != ' ':
			b.WriteRune(' ')
		case unicode.Is(unicode.Cf, r): // zero-width and direction marks
		default:
			b.WriteRune(r)
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

func hashIP(ip string) string {
	mac := hmac.New(sha256.New, []byte(os.Getenv("JWT_SECRET")+"|finance-confirm-ip"))
	mac.Write([]byte(strings.TrimSpace(ip)))
	return hex.EncodeToString(mac.Sum(nil))
}

// agentSummary reduces a browser's user-agent text to something like "Android / Chrome".
func agentSummary(ua string) string {
	l := strings.ToLower(ua)
	osName := "other"
	for _, p := range [][2]string{{"android", "Android"}, {"iphone", "iPhone"}, {"ipad", "iPad"}, {"windows", "Windows"}, {"mac os", "Mac"}, {"linux", "Linux"}} {
		if strings.Contains(l, p[0]) {
			osName = p[1]
			break
		}
	}
	browser := "other"
	for _, p := range [][2]string{{"edg", "Edge"}, {"opr", "Opera"}, {"samsungbrowser", "Samsung Browser"}, {"firefox", "Firefox"}, {"chrome", "Chrome"}, {"crios", "Chrome"}, {"safari", "Safari"}} {
		if strings.Contains(l, p[0]) {
			browser = p[1]
			break
		}
	}
	return trim(osName+" / "+browser, 120)
}

// RespondToConfirmLink records the payee's answer. Exactly one answer is ever recorded per link, even when two
// arrive together.
func RespondToConfirmLink(token string, in ConfirmAnswer, meta ConfirmMeta) (ConfirmResult, error) {
	action := strings.ToLower(strings.TrimSpace(in.Action))
	if action != "confirm" && action != "dispute" {
		return ConfirmResult{}, refuse("Please tap one of the two buttons.")
	}
	name := trim(cleanText(in.Name), maxTypedName)
	if action == "confirm" && len([]rune(name)) < 2 {
		return ConfirmResult{}, refuse("Please type your full name.")
	}
	if name != "" && len([]rune(name)) < 2 {
		return ConfirmResult{}, refuse("Please type your full name.")
	}
	note := cleanText(in.Note)
	if len([]rune(note)) > maxDisputeNote {
		return ConfirmResult{}, refuse("Please keep the note shorter (up to 255 letters).")
	}
	if len([]rune(cleanText(in.Name))) > maxTypedName {
		return ConfirmResult{}, refuse("Please keep your name shorter (up to 80 letters).")
	}
	db := dbh()
	var result ConfirmResult
	var told struct{ text string }
	err := finTx(db, func(tx *gorm.DB) error {
		l, f, is, err := publicLink(tx, token, true)
		if err != nil {
			return err
		}
		if l.Status != model.ConfirmOpen {
			return ErrConfirmAnswered
		}
		newStatus := model.ConfirmConfirmed
		if action == "dispute" {
			newStatus = model.ConfirmDisputed
		}
		t := now().UTC().Truncate(time.Second)
		// The guard in the WHERE is what makes it exactly one winner: only a row that is still open changes.
		res := tx.Model(&model.ConfirmLink{}).Where("id = ? AND status = ? AND expires_at > ?", l.ID, model.ConfirmOpen, t).
			Updates(map[string]interface{}{"status": newStatus, "responded_at": t, "typed_name": name, "dispute_note": trim(note, maxDisputeNote),
				"response_ip_hash": hashIP(meta.IP), "response_agent": agentSummary(meta.UserAgent)})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return ErrConfirmAnswered
		}
		who := name
		if who == "" {
			who = f.PartyName
		} else if !strings.EqualFold(who, strings.TrimSpace(f.PartyName)) && strings.TrimSpace(f.PartyName) != "" {
			who = who + " (" + trim(f.PartyName, 40) + ")"
		}
		amount := ngnText(f.AmountKobo)
		if newStatus == model.ConfirmConfirmed {
			told.text = fmt.Sprintf("%s confirmed they received %s (%s)", who, amount, is.Number)
			audit2(tx, "payee_confirmed", fmt.Sprintf("%s confirmed online that they received %s (%s %s)", name, amount, l.DocKind, is.Number))
			result = ConfirmResult{Status: newStatus, Message: "Thank you. Your answer has been recorded."}
		} else {
			told.text = fmt.Sprintf("%s disputed %s (%s)", who, amount, is.Number)
			if note != "" {
				told.text += ": " + trim(note, 120)
			}
			audit2(tx, "payee_disputed", fmt.Sprintf("%s disputed online %s (%s %s)%s", ifEmpty(name, f.PartyName), amount, l.DocKind, is.Number, noteTail(note)))
			result = ConfirmResult{Status: newStatus, Message: "Thank you. We have told the Steward that this is not right."}
		}
		return nil
	})
	if err != nil {
		return ConfirmResult{}, err
	}
	// In the app only, to the Finance holders. It carries the amount, so it is never emailed.
	for _, h := range financeHolders(db) {
		notifyUser(h.ID, "Payment confirmation", told.text, "finance_confirm", 0)
	}
	return result, nil
}

func ifEmpty(s, other string) string {
	if strings.TrimSpace(s) == "" {
		return other
	}
	return s
}

func noteTail(note string) string {
	if note == "" {
		return ""
	}
	return ": " + trim(note, 120)
}

// audit2 writes a line in Finance's own trail for an answer from outside (nobody is signed in).
func audit2(tx *gorm.DB, action, details string) {
	auditAs(tx, 0, "Payee (by link)", action, details)
}

// ---------------------------------------------------------------- look-ups (Steward and Assistant)

// ConfirmRow is one voucher or advance slip with where its confirmation stands.
type ConfirmRow struct {
	Kind        string     `json:"kind"`
	SubjectID   uint       `json:"subject_id"`
	Number      string     `json:"number"`
	PartyName   string     `json:"party_name"`
	Amount      string     `json:"amount"`
	Status      string     `json:"status"` // none | open | confirmed | disputed | withdrawn | expired
	TypedName   string     `json:"typed_name,omitempty"`
	RespondedAt *time.Time `json:"responded_at,omitempty"`
	IssuedAt    time.Time  `json:"issued_at"`
}

// ListConfirmations lists issued vouchers and advance slips (not cancelled ones) with their confirmation state,
// newest first. only filters to "waiting" (nothing confirmed yet) when true.
func ListConfirmations(actor userModel.Users, onlyNotConfirmed bool, party string, limit int) ([]ConfirmRow, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}
	db := dbh()
	type grp struct {
		DocKind   string
		SubjectID uint
		FirstID   uint
	}
	var groups []grp
	q := "SELECT doc_kind, subject_id, MIN(id) AS first_id FROM fin_document_issues WHERE doc_kind IN ('voucher','advance')"
	var args []interface{}
	if p := strings.TrimSpace(party); p != "" {
		q += " AND LOWER(party_name) LIKE ?"
		args = append(args, "%"+strings.ToLower(strings.NewReplacer("%", "", "_", "").Replace(trim(p, 60)))+"%")
	}
	q += " GROUP BY doc_kind, subject_id ORDER BY MAX(id) DESC LIMIT 1000"
	db.Raw(q, args...).Scan(&groups)
	out := []ConfirmRow{}
	for _, g := range groups {
		if len(out) >= limit {
			break
		}
		facts, err := loadFacts(db, g.DocKind, g.SubjectID, false)
		if err != nil || facts.Reversed {
			continue
		}
		var first model.DocumentIssue
		db.First(&first, g.FirstID)
		row := ConfirmRow{Kind: g.DocKind, SubjectID: g.SubjectID, Number: first.Number, PartyName: first.PartyName, Amount: Kobo(first.AmountKobo).Format(), Status: model.ConfirmNone, IssuedAt: first.IssuedAt}
		// A confirmed answer counts even if a newer link was made later.
		if a := answeredLink(db, g.DocKind, g.SubjectID); a != nil && a.Status == model.ConfirmConfirmed {
			row.Status, row.TypedName, row.RespondedAt = model.ConfirmConfirmed, a.TypedName, a.RespondedAt
		} else if l := latestLink(db, g.DocKind, g.SubjectID); l != nil {
			row.Status, row.TypedName, row.RespondedAt = effectiveStatus(*l), l.TypedName, l.RespondedAt
		}
		if onlyNotConfirmed && row.Status == model.ConfirmConfirmed {
			continue
		}
		out = append(out, row)
	}
	return out, nil
}
