package usecase

// Official documents: the receipt for money received, the payment voucher for money paid out and the advance
// slip for cash handed to a person.
//
// A document is never stored. It is always regenerated from the ledger line (or the advance), which can never
// change. What is stored is each ISSUE (fin_document_issues): who issued it and when. The first issue of a
// document is the ORIGINAL; every later issue is a DUPLICATE and prints "DUPLICATE - copy N", where N is the
// position of that issue (the original is copy 1, so the first duplicate says copy 2). A document whose ledger
// line (or advance) was reversed prints CANCELLED with the reason and date; it can still be issued, but never as
// a clean original.
//
// Numbers: receipts keep the number the income got when it was recorded (KSF-2026-0001). Vouchers (PV-2026-0001)
// and advance slips (AS-2026-0001) get theirs lazily, inside the transaction that records their first issue, so a
// number is never given twice and a failed issue leaves no gap.
//
// Who: Finance holders only, except that the person who holds an advance may take THEIR OWN advance slip
// (MyAdvanceSlip). Everything is audited in Finance's own trail (never the shared audit log).

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const departmentHeader = "Koinonia Special Forces - a department of Koinonia Global"

// DocKindMessage is the sentence for a kind that is not one of the three.
const DocKindMessage = "The document kind must be receipt, voucher or advance."

// CheckDocKind returns the kind (lower-cased) or the plain refusal.
func CheckDocKind(kind string) (string, error) {
	k := strings.ToLower(strings.TrimSpace(kind))
	switch k {
	case model.DocReceipt, model.DocVoucher, model.DocAdvance:
		return k, nil
	}
	return "", refuse(DocKindMessage)
}

func docTitle(kind string) string {
	switch kind {
	case model.DocReceipt:
		return "RECEIPT"
	case model.DocVoucher:
		return "PAYMENT VOUCHER"
	}
	return "ADVANCE SLIP"
}

func docPrefix(kind string) string {
	if kind == model.DocVoucher {
		return "PV"
	}
	return "AS"
}

func docNotFound(kind string) error {
	switch kind {
	case model.DocReceipt:
		return refuse("That receipt was not found.")
	case model.DocVoucher:
		return refuse("That payment was not found.")
	}
	return notFoundAdvance()
}

// ---------------------------------------------------------------- the facts a document is made from

type docFacts struct {
	Kind         string
	SubjectID    uint
	PartyName    string
	PartyRole    string
	AmountKobo   int64
	Date         string
	AccountName  string
	CategoryName string
	ProjectName  string
	Purpose      string
	Note         string
	Method       string
	Reference    string
	DueOn        string
	GivenByName  string // the holder who recorded the advance
	LedgerNumber string // receipts: the number the income already has
	Reversed     bool
	RevReason    string
	RevDate      string
}

func nameOf(db *gorm.DB, table string, id *uint) string {
	if id == nil {
		return ""
	}
	var n struct{ Name string }
	db.Table(table).Select("name").Where("id = ?", *id).Scan(&n)
	return n.Name
}

func reversalOf(db *gorm.DB, ledgerID uint, f *docFacts) {
	var revs []model.LedgerEntry
	if db.Where("reverses_id = ?", ledgerID).Limit(1).Find(&revs).Error == nil && len(revs) == 1 {
		f.Reversed, f.RevReason, f.RevDate = true, revs[0].Note, revs[0].OccurredOn
	}
}

// loadFacts reads the ledger line or the advance behind a document. lock takes a row lock (inside a transaction).
func loadFacts(db *gorm.DB, kind string, id uint, lock bool) (docFacts, error) {
	q := db
	if lock {
		q = db.Clauses(clause.Locking{Strength: "UPDATE"})
	}
	f := docFacts{Kind: kind, SubjectID: id}
	switch kind {
	case model.DocReceipt, model.DocVoucher:
		want := model.LineIncome
		if kind == model.DocVoucher {
			want = model.LineExpense
		}
		var e model.LedgerEntry
		if id == 0 || q.First(&e, id).Error != nil || e.Kind != want {
			return f, docNotFound(kind)
		}
		f.PartyName, f.AmountKobo, f.Date = e.Counterparty, e.AmountKobo, e.OccurredOn
		f.AccountName = nameOf(db, "fin_accounts", &e.AccountID)
		f.CategoryName = nameOf(db, "fin_categories", e.CategoryID)
		f.ProjectName = nameOf(db, "fin_projects", e.ProjectID)
		f.Purpose, f.Method, f.Reference, f.LedgerNumber = e.Note, e.Method, e.Reference, e.ReceiptNumber
		f.GivenByName = e.CreatedByName
		reversalOf(db, e.ID, &f)
	case model.DocAdvance:
		var a model.Advance
		if id == 0 || q.First(&a, id).Error != nil {
			return f, docNotFound(kind)
		}
		f.PartyName, f.AmountKobo, f.Date = a.PersonName, a.AmountKobo, a.GivenOn
		f.AccountName = nameOf(db, "fin_accounts", &a.AccountID)
		f.CategoryName = nameOf(db, "fin_categories", a.CategoryID)
		f.ProjectName = nameOf(db, "fin_projects", a.ProjectID)
		f.Purpose, f.Note, f.DueOn, f.Method = a.Purpose, a.Note, a.DueOn, model.MethodCash
		f.Reference = "advance"
		var by userModel.Users
		if db.First(&by, a.CreatedByID).Error == nil {
			f.GivenByName = personName(by)
		}
		var line model.LedgerEntry
		if db.First(&line, a.LedgerID).Error == nil {
			reversalOf(db, line.ID, &f)
		}
		if a.Status == model.AdvCancelled {
			f.Reversed = true
		}
	}
	return f, nil
}

func issuesOf(db *gorm.DB, kind string, id uint) []model.DocumentIssue {
	var list []model.DocumentIssue
	db.Where("doc_kind = ? AND subject_id = ?", kind, id).Order("copy_no").Find(&list)
	return list
}

// ---------------------------------------------------------------- the JSON the screens read

type DocReversed struct {
	Reason string `json:"reason"`
	Date   string `json:"date"`
}

// DocView is the preview of a document and the answer to an issue. It carries everything the PDF shows.
type DocView struct {
	Kind             string       `json:"kind"`
	SubjectID        uint         `json:"subject_id"`
	Title            string       `json:"title"`
	Number           *string      `json:"number"`
	Status           string       `json:"status"`  // original | duplicate | cancelled
	CopyNo           int          `json:"copy_no"` // this issue's position (preview: the position the next issue would have)
	CopiesIssued     int          `json:"copies_issued"`
	IssueID          uint         `json:"issue_id,omitempty"`
	IssuedAt         *time.Time   `json:"issued_at,omitempty"`
	AmountKobo       int64        `json:"amount_kobo"`
	Amount           string       `json:"amount"`     // "₦15,000"
	AmountNGN        string       `json:"amount_ngn"` // "NGN 15,000.00" (what the PDF prints)
	AmountWords      string       `json:"amount_words"`
	Date             string       `json:"date"`
	PartyName        string       `json:"party_name"`
	PartyRole        string       `json:"party_role,omitempty"`
	AccountName      string       `json:"account_name"`
	CategoryName     string       `json:"category_name,omitempty"`
	Purpose          string       `json:"purpose,omitempty"`
	Note             string       `json:"note,omitempty"`
	Method           string       `json:"method,omitempty"`
	Reference        string       `json:"reference,omitempty"`
	ProjectName      string       `json:"project_name,omitempty"`
	DueOn            string       `json:"due_on,omitempty"`
	StewardName      string       `json:"steward_name"`
	IssuedByNames    []string     `json:"issued_by_names"`
	DepartmentHeader string       `json:"department_header"`
	Reversed         *DocReversed `json:"reversed"`
	SignatureLines   []string     `json:"signature_lines"`
	FileName         string       `json:"file_name"`
	PDFURL           string       `json:"pdf_url,omitempty"`
}

// ngnText writes "NGN 15,000.00" (always two decimals; the core PDF fonts have no naira sign).
func ngnText(k int64) string {
	neg := ""
	if k < 0 {
		neg, k = "-", -k
	}
	s := fmt.Sprintf("%d", k/100)
	var b strings.Builder
	for i, r := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteByte(',')
		}
		b.WriteRune(r)
	}
	return fmt.Sprintf("NGN %s%s.%02d", neg, b.String(), k%100)
}

func statusFor(reversed bool, copyNo int) string {
	switch {
	case reversed:
		return model.DocCancelled
	case copyNo <= 1:
		return model.DocOriginal
	}
	return model.DocDuplicate
}

func signatureLines(f docFacts, stewardName string) []string {
	steward := stewardName
	if steward == "" {
		steward = "______________________"
	}
	switch f.Kind {
	case model.DocReceipt:
		return []string{"Received by (the Steward): " + steward}
	case model.DocVoucher:
		return []string{"Paid by (the Steward): " + steward, "Received by (payee): ______________________ Date: ____________"}
	}
	return []string{"Given by (the Steward): " + steward, "Received by " + f.PartyName + ": ______________________ Date: ____________",
		"To be accounted for by " + f.DueOn}
}

func fileNameFor(number string, copyNo int, kind string, subject uint) string {
	base := number
	if base == "" {
		base = fmt.Sprintf("%s-%d", docTitleSlug(kind), subject)
	}
	if copyNo > 1 {
		base += fmt.Sprintf("-copy%d", copyNo)
	}
	var b strings.Builder
	for _, r := range base {
		if (r >= 'A' && r <= 'Z') || (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '-' || r == '_' {
			b.WriteRune(r)
		}
	}
	return b.String() + ".pdf"
}

func docTitleSlug(kind string) string { return strings.ToLower(kind) }

// buildView makes the JSON for a subject. issue nil means a preview (nothing is recorded).
func buildView(f docFacts, issues []model.DocumentIssue, issue *model.DocumentIssue, actor userModel.Users) DocView {
	v := DocView{Kind: f.Kind, SubjectID: f.SubjectID, Title: docTitle(f.Kind), CopiesIssued: len(issues),
		AmountKobo: f.AmountKobo, Amount: Kobo(f.AmountKobo).Format(), AmountNGN: ngnText(f.AmountKobo), AmountWords: AmountInWords(f.AmountKobo),
		Date: f.Date, PartyName: f.PartyName, PartyRole: f.PartyRole, AccountName: f.AccountName, CategoryName: f.CategoryName,
		Purpose: f.Purpose, Note: f.Note, Method: f.Method, Reference: f.Reference, ProjectName: f.ProjectName, DueOn: f.DueOn,
		DepartmentHeader: departmentHeader, IssuedByNames: []string{}}
	seen := map[string]bool{}
	for _, is := range issues {
		if is.IssuedByName != "" && !seen[is.IssuedByName] {
			seen[is.IssuedByName] = true
			v.IssuedByNames = append(v.IssuedByNames, is.IssuedByName)
		}
	}
	number := f.LedgerNumber
	if number == "" && len(issues) > 0 {
		number = issues[0].Number
	}
	if issue != nil {
		v.CopyNo, v.IssueID, v.StewardName = issue.CopyNo, issue.ID, issue.IssuedByName
		t := issue.IssuedAt
		v.IssuedAt = &t
		if issue.Number != "" {
			number = issue.Number
		}
	} else {
		v.CopyNo, v.StewardName = len(issues)+1, personName(actor)
	}
	if number != "" {
		n := number
		v.Number = &n
	}
	v.Status = statusFor(f.Reversed, v.CopyNo)
	if f.Reversed {
		v.Reversed = &DocReversed{Reason: f.RevReason, Date: f.RevDate}
	}
	v.SignatureLines = signatureLines(f, v.StewardName)
	v.FileName = fileNameFor(number, v.CopyNo, f.Kind, f.SubjectID)
	return v
}

// ---------------------------------------------------------------- numbers

// nextDocNumber gives the next voucher or slip number of the year inside the caller's transaction. A clash with a
// simultaneous request is caught by the unique index and retried; a rolled-back issue gives its number back.
func nextDocNumber(tx *gorm.DB, kind string) (string, error) {
	year := now().In(wat).Year()
	for attempt := 0; attempt < 8; attempt++ {
		var r sumRow
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Model(&model.DocumentNumber{}).Select("COALESCE(MAX(seq), 0) AS s").
			Where("kind = ? AND year = ?", kind, year).Scan(&r).Error; err != nil {
			return "", err // a deadlock rolls the whole transaction back: finTx runs it again
		}
		seq := int(r.S) + 1
		dn := model.DocumentNumber{Kind: kind, Year: year, Seq: seq, Number: fmt.Sprintf("%s-%d-%04d", docPrefix(kind), year, seq)}
		sp := fmt.Sprintf("dn%d", attempt)
		tx.SavePoint(sp)
		err := tx.Create(&dn).Error
		if err == nil {
			return dn.Number, nil
		}
		if isRetryableDBError(err) {
			return "", err
		}
		tx.RollbackTo(sp)
	}
	return "", errors.New("could not number the document, please try again")
}

// ---------------------------------------------------------------- preview, issue, pdf

// PreviewDocument shows what the next issue would be. It changes nothing: no number, no issue row, no audit line.
func PreviewDocument(actor userModel.Users, kind string, id uint) (DocView, error) {
	if err := requireFinance(actor); err != nil {
		return DocView{}, err
	}
	kind, err := CheckDocKind(kind)
	if err != nil {
		return DocView{}, err
	}
	db := dbh()
	f, err := loadFacts(db, kind, id, false)
	if err != nil {
		return DocView{}, err
	}
	return buildView(f, issuesOf(db, kind, id), nil, actor), nil
}

// recordIssue writes one issue (and the number, the first time) in its own transaction. issuedNote is kept on the row.
func recordIssue(actor userModel.Users, kind string, id uint, note string, own bool) (DocView, model.DocumentIssue, error) {
	db := dbh()
	var view DocView
	var row model.DocumentIssue
	var err error
	for attempt := 0; attempt < 6; attempt++ {
		err = finTx(db, func(tx *gorm.DB) error {
			f, err := loadFacts(tx, kind, id, true)
			if err != nil {
				return err
			}
			if own && f.Reversed {
				return docNotFound(kind)
			}
			issues := issuesOf(tx, kind, id)
			copyNo := len(issues) + 1
			number := f.LedgerNumber
			if number == "" && len(issues) > 0 {
				number = issues[0].Number
			}
			if number == "" {
				if kind == model.DocReceipt {
					return refuse("That receipt has no number.")
				}
				number, err = nextDocNumber(tx, kind)
				if err != nil {
					return err
				}
			}
			row = model.DocumentIssue{DocKind: kind, SubjectID: id, CopyNo: copyNo, Number: number, Status: statusFor(f.Reversed, copyNo),
				PartyName: trim(f.PartyName, 120), AmountKobo: f.AmountKobo, IssuedByID: actor.ID, IssuedByName: personName(actor),
				IssuedAt: now().UTC().Truncate(time.Second), Note: trim(note, 255)}
			if err := tx.Create(&row).Error; err != nil {
				return err
			}
			audit(tx, actor, "document_issued", fmt.Sprintf("issued %s %s as %s (copy %d)", kind, number, row.Status, copyNo))
			view = buildView(f, append(issues, row), &row, actor)
			return nil
		})
		var ue UserError
		if err == nil || errors.As(err, &ue) {
			break
		}
	}
	return view, row, err
}

// IssueDocument records that the document was given out and returns it with the address of its PDF.
func IssueDocument(actor userModel.Users, kind string, id uint, note string) (DocView, error) {
	if err := requireFinance(actor); err != nil {
		return DocView{}, err
	}
	kind, err := CheckDocKind(kind)
	if err != nil {
		return DocView{}, err
	}
	v, _, err := recordIssue(actor, kind, id, note, false)
	if err != nil {
		return DocView{}, err
	}
	v.PDFURL = fmt.Sprintf("/api/v1/finance/documents/%s/%d/pdf?issue_id=%d", kind, id, v.IssueID)
	return v, nil
}

// DocumentPDF regenerates the PDF of one recorded issue. An issue that belongs to another document is refused.
func DocumentPDF(actor userModel.Users, kind string, id uint, issueID uint) ([]byte, string, error) {
	if err := requireFinance(actor); err != nil {
		return nil, "", err
	}
	kind, err := CheckDocKind(kind)
	if err != nil {
		return nil, "", err
	}
	if issueID == 0 {
		return nil, "", refuse("Say which issued copy to open (issue_id).")
	}
	db := dbh()
	var is model.DocumentIssue
	if db.First(&is, issueID).Error != nil {
		return nil, "", refuse("That issued copy was not found.")
	}
	if is.DocKind != kind || is.SubjectID != id {
		return nil, "", refuse("That issued copy belongs to a different document.")
	}
	f, err := loadFacts(db, kind, id, false)
	if err != nil {
		return nil, "", err
	}
	v := buildView(f, issuesOf(db, kind, id), &is, actor)
	return renderPDFOrError(v, is.IssuedAt, false)
}

func renderPDFOrError(v DocView, at time.Time, forRecipient bool) ([]byte, string, error) {
	b, err := renderDocumentPDF(v, at, forRecipient)
	if err != nil {
		return nil, "", errors.New("could not make the PDF: " + err.Error())
	}
	return b, v.FileName, nil
}

// MyAdvanceSlip is the person's OWN advance slip. Any signed-in person may call it, for an advance that was given
// to them; anyone else's (or a missing or cancelled one) is "not found". It counts as an issue in the Steward's log
// and shows nothing beyond the slip itself (no account name).
func MyAdvanceSlip(actor userModel.Users, id uint) ([]byte, string, error) {
	db := dbh()
	if _, err := myAdvance(db, actor, id); err != nil {
		return nil, "", err
	}
	v, row, err := recordIssue(actor, model.DocAdvance, id, "downloaded by the person it was given to", true)
	if err != nil {
		return nil, "", err
	}
	// The signature line names the holder who gave the advance, not the recipient who is downloading it.
	var a model.Advance
	if db.First(&a, id).Error == nil {
		var by userModel.Users
		if db.First(&by, a.CreatedByID).Error == nil {
			v.StewardName = personName(by)
			f, _ := loadFacts(db, model.DocAdvance, id, false)
			v.SignatureLines = signatureLines(f, v.StewardName)
		}
	}
	return renderPDFOrError(v, row.IssuedAt, true)
}

// ---------------------------------------------------------------- the list

type DocumentFilter struct {
	Kind  string
	Q     string
	From  string
	To    string
	Page  int
	Limit int
}

type DocumentRow struct {
	Kind          string    `json:"kind"`
	SubjectID     uint      `json:"subject_id"`
	Number        string    `json:"number"`
	PartyName     string    `json:"party_name"`
	AmountKobo    int64     `json:"amount_kobo"`
	Amount        string    `json:"amount"`
	Copies        int       `json:"copies"`
	IssuedAt      time.Time `json:"issued_at"` // the first issue (the original)
	LastIssuedAt  time.Time `json:"last_issued_at"`
	LastIssueID   uint      `json:"last_issue_id"`
	FirstIssueID  uint      `json:"first_issue_id"`
	Cancelled     bool      `json:"cancelled"`
	LastPDFURL    string    `json:"last_pdf_url"`
	FirstIssuedBy string    `json:"first_issued_by"`
}

type DocumentPage struct {
	Items []DocumentRow `json:"items"`
	Total int64         `json:"total"`
	Page  int           `json:"page"`
	Limit int           `json:"limit"`
}

// watDayBounds turns a WAT day into the UTC instants it starts and ends at.
func watDayBounds(day string) (time.Time, error) {
	t, err := time.ParseInLocation("2006-01-02", strings.TrimSpace(day), wat)
	if err != nil {
		return time.Time{}, refuse("Write the date like 2026-10-31.")
	}
	return t.UTC(), nil
}

func ListDocuments(actor userModel.Users, f DocumentFilter) (DocumentPage, error) {
	if err := requireFinance(actor); err != nil {
		return DocumentPage{}, err
	}
	if strings.TrimSpace(f.Kind) != "" {
		k, err := CheckDocKind(f.Kind)
		if err != nil {
			return DocumentPage{}, err
		}
		f.Kind = k
	}
	if f.Page < 1 {
		f.Page = 1
	}
	if f.Limit < 1 {
		f.Limit = 50
	}
	if f.Limit > 200 {
		f.Limit = 200
	}
	where := []string{"1 = 1"}
	var args []interface{}
	if f.Kind != "" {
		where = append(where, "doc_kind = ?")
		args = append(args, f.Kind)
	}
	if s := strings.TrimSpace(f.Q); s != "" {
		like := "%" + strings.ToLower(strings.NewReplacer("%", "", "_", "").Replace(trim(s, 60))) + "%"
		where = append(where, "(LOWER(number) LIKE ? OR LOWER(party_name) LIKE ?)")
		args = append(args, like, like)
	}
	if strings.TrimSpace(f.From) != "" {
		from, err := watDayBounds(f.From)
		if err != nil {
			return DocumentPage{}, err
		}
		where = append(where, "issued_at >= ?")
		args = append(args, from)
	}
	if strings.TrimSpace(f.To) != "" {
		to, err := watDayBounds(f.To)
		if err != nil {
			return DocumentPage{}, err
		}
		where = append(where, "issued_at < ?")
		args = append(args, to.Add(24*time.Hour))
	}
	cond := strings.Join(where, " AND ")
	db := dbh()
	var total sumRow
	db.Raw("SELECT COUNT(*) AS s FROM (SELECT 1 FROM fin_document_issues WHERE "+cond+" GROUP BY doc_kind, subject_id) t", args...).Scan(&total)
	type grp struct {
		DocKind   string
		SubjectID uint
		Copies    int
		FirstID   uint
		LastID    uint
	}
	var groups []grp
	qargs := append(append([]interface{}{}, args...), f.Limit, (f.Page-1)*f.Limit)
	db.Raw("SELECT doc_kind, subject_id, COUNT(*) AS copies, MIN(id) AS first_id, MAX(id) AS last_id FROM fin_document_issues WHERE "+cond+
		" GROUP BY doc_kind, subject_id ORDER BY MAX(id) DESC LIMIT ? OFFSET ?", qargs...).Scan(&groups)
	out := DocumentPage{Items: []DocumentRow{}, Total: total.S, Page: f.Page, Limit: f.Limit}
	for _, g := range groups {
		var first, last model.DocumentIssue
		db.First(&first, g.FirstID)
		db.First(&last, g.LastID)
		facts, err := loadFacts(db, g.DocKind, g.SubjectID, false)
		cancelled := err == nil && facts.Reversed
		out.Items = append(out.Items, DocumentRow{Kind: g.DocKind, SubjectID: g.SubjectID, Number: first.Number, PartyName: first.PartyName,
			AmountKobo: first.AmountKobo, Amount: Kobo(first.AmountKobo).Format(), Copies: g.Copies, IssuedAt: first.IssuedAt, LastIssuedAt: last.IssuedAt,
			LastIssueID: last.ID, FirstIssueID: first.ID, Cancelled: cancelled, FirstIssuedBy: first.IssuedByName,
			LastPDFURL: fmt.Sprintf("/api/v1/finance/documents/%s/%d/pdf?issue_id=%d", g.DocKind, g.SubjectID, last.ID)})
	}
	return out, nil
}

// ---------------------------------------------------------------- look-ups for the Assistant

// DocumentCopies says how many times the document with this number has been issued (0 when never issued).
type DocumentCopies struct {
	Kind      string `json:"kind"`
	SubjectID uint   `json:"subject_id"`
	Number    string `json:"number"`
	Copies    int    `json:"copies"`
	PartyName string `json:"party_name"`
	Cancelled bool   `json:"cancelled"`
}

// FindDocumentByNumber finds a receipt, voucher or advance slip by its printed number ("KSF-2026-0004",
// "PV-2026-0001", "AS-2026-0002"). ok is false when there is no such number.
func FindDocumentByNumber(actor userModel.Users, number string) (DocumentCopies, bool, error) {
	if err := requireFinance(actor); err != nil {
		return DocumentCopies{}, false, err
	}
	number = strings.ToUpper(strings.TrimSpace(number))
	db := dbh()
	var out DocumentCopies
	var is model.DocumentIssue
	if db.Where("number = ?", number).Order("id").First(&is).Error == nil {
		out = DocumentCopies{Kind: is.DocKind, SubjectID: is.SubjectID, Number: is.Number, PartyName: is.PartyName}
	} else {
		var e model.LedgerEntry
		if strings.HasPrefix(number, "KSF-") && db.Where("receipt_number = ? AND kind = ?", number, model.LineIncome).First(&e).Error == nil {
			out = DocumentCopies{Kind: model.DocReceipt, SubjectID: e.ID, Number: e.ReceiptNumber, PartyName: e.Counterparty}
		} else {
			return DocumentCopies{}, false, nil
		}
	}
	var n int64
	db.Model(&model.DocumentIssue{}).Where("doc_kind = ? AND subject_id = ?", out.Kind, out.SubjectID).Count(&n)
	out.Copies = int(n)
	if f, err := loadFacts(db, out.Kind, out.SubjectID, false); err == nil {
		out.Cancelled = f.Reversed
	}
	return out, true, nil
}
