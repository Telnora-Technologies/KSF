package usecase

// Money in, payments, receipts, transfers, reversals and the ledger list.

import (
	"fmt"
	"strings"
	"sync/atomic"
	"time"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/misc"
	"gorm.io/gorm"
)

func parseDateAny(s string) (string, error) {
	t, err := time.Parse("2006-01-02", strings.TrimSpace(s))
	if err != nil {
		return "", refuse("Write the date like 2026-10-31.")
	}
	return t.Format("2006-01-02"), nil
}

// ---------------------------------------------------------------- views

type EntryView struct {
	model.LedgerEntry
	AccountName    string   `json:"account_name"`
	CategoryName   string   `json:"category_name,omitempty"`
	ProjectName    string   `json:"project_name,omitempty"`
	Amount         string   `json:"amount"`       // "₦15,000.50"
	AmountPlain    string   `json:"amount_plain"` // "15000.50"
	HasReceipt     bool     `json:"has_receipt"`
	ReceiptURL     string   `json:"receipt_url,omitempty"`
	ReceiptMissing bool     `json:"receipt_missing"`
	ReceiptDueOn   string   `json:"receipt_due_on,omitempty"`
	Reversed       bool     `json:"reversed"`
	ReversedByID   *uint    `json:"reversed_by_id,omitempty"`
	Warnings       []string `json:"warnings,omitempty"`
}

func receiptDueOn(db *gorm.DB, e model.LedgerEntry) string {
	days := settingValue(db, "receipt_days_small")
	if e.AmountKobo >= settingValue(db, "receipt_large_threshold_kobo") {
		days = settingValue(db, "receipt_days_large")
	}
	t, err := time.Parse("2006-01-02", e.OccurredOn)
	if err != nil {
		return ""
	}
	return t.AddDate(0, 0, int(days)).Format("2006-01-02")
}

func viewsFor(db *gorm.DB, entries []model.LedgerEntry) []EntryView {
	out := make([]EntryView, 0, len(entries))
	if len(entries) == 0 {
		return out
	}
	ids := make([]uint, 0, len(entries))
	for _, e := range entries {
		ids = append(ids, e.ID)
	}
	accts := map[uint]string{}
	var al []model.Account
	db.Find(&al)
	for _, a := range al {
		accts[a.ID] = a.Name
	}
	cats := map[uint]string{}
	var cl []model.Category
	db.Find(&cl)
	for _, c := range cl {
		cats[c.ID] = c.Name
	}
	projs := map[uint]string{}
	var pl []model.Project
	db.Find(&pl)
	for _, p := range pl {
		projs[p.ID] = p.Name
	}
	recs := map[uint]string{}
	var rl []model.Receipt
	db.Where("ledger_id IN ?", ids).Order("id").Find(&rl)
	for _, r := range rl {
		recs[r.LedgerID] = r.URL // the newest wins
	}
	revBy := map[uint]uint{}
	var rev []model.LedgerEntry
	db.Select("id, reverses_id").Where("reverses_id IN ?", ids).Find(&rev)
	for _, r := range rev {
		if r.ReversesID != nil {
			revBy[*r.ReversesID] = r.ID
		}
	}
	for _, e := range entries {
		v := EntryView{LedgerEntry: e, AccountName: accts[e.AccountID], Amount: Kobo(e.AmountKobo).Format(), AmountPlain: Kobo(e.AmountKobo).Plain()}
		if e.CategoryID != nil {
			v.CategoryName = cats[*e.CategoryID]
		}
		if e.ProjectID != nil {
			v.ProjectName = projs[*e.ProjectID]
		}
		if url, ok := recs[e.ID]; ok {
			v.HasReceipt, v.ReceiptURL = true, url
		}
		if id, ok := revBy[e.ID]; ok {
			v.Reversed = true
			rid := id
			v.ReversedByID = &rid
		}
		if e.Kind == model.LineExpense {
			if !v.HasReceipt && !v.Reversed {
				v.ReceiptMissing = true
				v.ReceiptDueOn = receiptDueOn(db, e)
			}
		}
		out = append(out, v)
	}
	return out
}

func viewOne(db *gorm.DB, e model.LedgerEntry) EntryView {
	return viewsFor(db, []model.LedgerEntry{e})[0]
}

// ---------------------------------------------------------------- receipts (photos)

// MaxReceiptPhotoBytes is the largest receipt photo (after decoding).
const MaxReceiptPhotoBytes = 8 << 20

// PhotoUploader stores a receipt picture and returns its address. A variable so tests can fake S3.
// Note: it is the same S3 helper every module uses (unguessable file names, folder finance_receipts/).
var PhotoUploader = func(data []byte, contentType string) (string, error) {
	return misc.UploadItemToS3(data, contentType, map[string]string{"path_prefix": "finance_receipts/"})
}

type storedPhoto struct {
	URL, ContentType string
	Size             int
}

// storeReceiptPhoto checks (by the real bytes: jpeg, png or webp, at most 8 MB) and uploads one base64 picture.
func storeReceiptPhoto(photo string) (storedPhoto, error) {
	photo = strings.TrimSpace(photo)
	if photo == "" {
		return storedPhoto{}, refuse("Send the photo of the receipt.")
	}
	data, _, err := misc.ParseBase64Image(photo)
	if err != nil {
		return storedPhoto{}, refuse("I could not read that photo: send it as a jpeg, png or webp picture.")
	}
	if len(data) > MaxReceiptPhotoBytes {
		return storedPhoto{}, refuse("That photo is too large: it can be at most 8 MB.")
	}
	info, ok := misc.InspectUpload(data)
	if !ok || info.Kind != misc.KindImage || (info.Mime != "image/jpeg" && info.Mime != "image/png" && info.Mime != "image/webp") {
		return storedPhoto{}, refuse("That is not a usable photo: send a jpeg, png or webp picture.")
	}
	url, err := PhotoUploader(data, info.Mime)
	if err != nil || strings.TrimSpace(url) == "" {
		return storedPhoto{}, refuse("The photo could not be saved, please try again.")
	}
	return storedPhoto{URL: url, ContentType: info.Mime, Size: len(data)}, nil
}

// ---------------------------------------------------------------- shared checks

func checkCategory(db *gorm.DB, id uint, kind string) (model.Category, error) {
	if id == 0 {
		return model.Category{}, refuse("Pick a category.")
	}
	var c model.Category
	if err := db.First(&c, id).Error; err != nil || !c.Active {
		return model.Category{}, refuse("That category was not found.")
	}
	if c.Kind != kind {
		if kind == model.KindExpenseCat {
			return model.Category{}, refuse("Pick an expense category for a payment.")
		}
		return model.Category{}, refuse("Pick an income category for money coming in.")
	}
	return c, nil
}

func checkProject(db *gorm.DB, id uint) (*model.Project, error) {
	if id == 0 {
		return nil, nil
	}
	var p model.Project
	if err := db.First(&p, id).Error; err != nil || !p.Active {
		return nil, refuse("That project was not found.")
	}
	return &p, nil
}

func checkMethod(m string) (string, error) {
	m = strings.TrimSpace(strings.ToLower(m))
	switch m {
	case "":
		return model.MethodCash, nil
	case model.MethodCash, model.MethodTransfer, model.MethodOther:
		return m, nil
	}
	return "", refuse("The method must be cash, transfer or other.")
}

// ---------------------------------------------------------------- money in

type IncomeIn struct {
	Source               string `json:"source"`
	Amount               Amount `json:"amount"`
	Date                 string `json:"date"`
	AccountID            uint   `json:"account_id"`
	CategoryID           uint   `json:"category_id"`
	Method               string `json:"method"`
	Reference            string `json:"reference"`
	Note                 string `json:"note"`
	RestrictedCategoryID uint   `json:"restricted_category_id"`
	RestrictedProjectID  uint   `json:"restricted_project_id"`
}

// RecordIncome records money coming in and gives it the next printable receipt number.
func RecordIncome(actor userModel.Users, in IncomeIn) (EntryView, error) {
	if err := requireFinance(actor); err != nil {
		return EntryView{}, err
	}
	amt, err := in.Amount.Check()
	if err != nil {
		return EntryView{}, err
	}
	source := trim(in.Source, 120)
	if len([]rune(source)) < 2 {
		return EntryView{}, refuse("Say who the money came from.")
	}
	date, err := parseDate(in.Date)
	if err != nil {
		return EntryView{}, err
	}
	method, err := checkMethod(in.Method)
	if err != nil {
		return EntryView{}, err
	}
	db := dbh()
	cat, err := checkCategory(db, in.CategoryID, model.KindIncomeCat)
	if err != nil {
		return EntryView{}, err
	}
	var rc, rp *uint
	if in.RestrictedCategoryID != 0 {
		c, err := checkCategory(db, in.RestrictedCategoryID, model.KindExpenseCat)
		if err != nil {
			return EntryView{}, err
		}
		rc = uptr(c.ID)
	}
	if in.RestrictedProjectID != 0 {
		p, err := checkProject(db, in.RestrictedProjectID)
		if err != nil {
			return EntryView{}, err
		}
		rp = uptr(p.ID)
	}
	var entry model.LedgerEntry
	err = finTx(db, func(tx *gorm.DB) error {
		number, err := nextReceiptNumber(tx)
		if err != nil {
			return err
		}
		entry, err = insertLine(tx, actor, lineIn{AccountID: in.AccountID, Direction: model.DirIn, Amount: amt, Kind: model.LineIncome,
			CategoryID: uptr(cat.ID), Counterparty: source, Method: method, Reference: in.Reference, Note: in.Note,
			ReceiptNumber: number, RestrictedCategoryID: rc, RestrictedProjectID: rp, OccurredOn: date})
		if err != nil {
			return err
		}
		audit(tx, actor, "income", fmt.Sprintf("recorded %s from %s (%s) into account %d, receipt %s", amt.Format(), source, cat.Name, in.AccountID, number))
		return nil
	})
	if err != nil {
		return EntryView{}, err
	}
	return viewOne(db, entry), nil
}

// ---------------------------------------------------------------- payments

type PaymentIn struct {
	Payee       string `json:"payee"`
	Amount      Amount `json:"amount"`
	Date        string `json:"date"`
	AccountID   uint   `json:"account_id"`
	CategoryID  uint   `json:"category_id"`
	ProjectID   uint   `json:"project_id"`
	OperationID uint   `json:"operation_id"`
	Method      string `json:"method"`
	Reference   string `json:"reference"`
	Note        string `json:"note"`
	Receipt     string `json:"receipt"` // optional base64 data URL photo
}

// RecordPayment records money going out. A payment with no receipt photo is allowed but is flagged and chased.
func RecordPayment(actor userModel.Users, in PaymentIn) (EntryView, error) {
	if err := requireFinance(actor); err != nil {
		return EntryView{}, err
	}
	amt, err := in.Amount.Check()
	if err != nil {
		return EntryView{}, err
	}
	payee := trim(in.Payee, 120)
	if len([]rune(payee)) < 2 {
		return EntryView{}, refuse("Say who was paid.")
	}
	date, err := parseDate(in.Date)
	if err != nil {
		return EntryView{}, err
	}
	method, err := checkMethod(in.Method)
	if err != nil {
		return EntryView{}, err
	}
	db := dbh()
	cat, err := checkCategory(db, in.CategoryID, model.KindExpenseCat)
	if err != nil {
		return EntryView{}, err
	}
	proj, err := checkProject(db, in.ProjectID)
	if err != nil {
		return EntryView{}, err
	}
	if in.OperationID != 0 && !operationExists(db, in.OperationID) {
		return EntryView{}, refuse("That operation was not found.")
	}
	var photo *storedPhoto
	if strings.TrimSpace(in.Receipt) != "" {
		var acct model.Account
		if err := db.First(&acct, in.AccountID).Error; err != nil {
			return EntryView{}, refuse("That account was not found.")
		}
		p, err := storeReceiptPhoto(in.Receipt)
		if err != nil {
			return EntryView{}, err
		}
		photo = &p
	}
	var entry model.LedgerEntry
	var warnings []string
	err = finTx(db, func(tx *gorm.DB) error {
		var pid *uint
		if proj != nil {
			pid = uptr(proj.ID)
		}
		var err error
		entry, err = insertLine(tx, actor, lineIn{AccountID: in.AccountID, Direction: model.DirOut, Amount: amt, Kind: model.LineExpense,
			CategoryID: uptr(cat.ID), ProjectID: pid, OperationID: uptr(in.OperationID), Counterparty: payee, Method: method,
			Reference: in.Reference, Note: in.Note, OccurredOn: date})
		if err != nil {
			return err
		}
		if photo != nil {
			if err := tx.Create(&model.Receipt{LedgerID: entry.ID, URL: photo.URL, ContentType: photo.ContentType, SizeBytes: photo.Size, UploadedByID: actor.ID}).Error; err != nil {
				return err
			}
		}
		warnings = restrictedWarnings(tx, entry)
		audit(tx, actor, "payment", fmt.Sprintf("paid %s to %s (%s) from account %d, line %d, receipt photo: %v", amt.Format(), payee, cat.Name, in.AccountID, entry.ID, photo != nil))
		return nil
	})
	if err != nil {
		return EntryView{}, err
	}
	v := viewOne(db, entry)
	v.Warnings = warnings
	return v, nil
}

// AttachReceipt adds (or replaces) the receipt photo of a payment. A replaced photo is never removed: its
// address stays in Finance's audit trail and in the receipts table.
func AttachReceipt(actor userModel.Users, entryID uint, photo string) (EntryView, error) {
	if err := requireFinance(actor); err != nil {
		return EntryView{}, err
	}
	db := dbh()
	var e model.LedgerEntry
	if err := db.First(&e, entryID).Error; err != nil || e.Kind != model.LineExpense {
		return EntryView{}, refuse("That payment was not found.")
	}
	var rev int64
	db.Model(&model.LedgerEntry{}).Where("reverses_id = ?", entryID).Count(&rev)
	if rev > 0 {
		return EntryView{}, refuse("That payment was reversed, so it needs no receipt.")
	}
	p, err := storeReceiptPhoto(photo)
	if err != nil {
		return EntryView{}, err
	}
	var old model.Receipt
	hadOld := db.Where("ledger_id = ?", entryID).Order("id DESC").First(&old).Error == nil
	err = finTx(db, func(tx *gorm.DB) error {
		if err := tx.Create(&model.Receipt{LedgerID: entryID, URL: p.URL, ContentType: p.ContentType, SizeBytes: p.Size, UploadedByID: actor.ID}).Error; err != nil {
			return err
		}
		if hadOld {
			audit(tx, actor, "receipt_replaced", fmt.Sprintf("replaced the receipt photo of line %d (the old photo is kept at %s)", entryID, old.URL))
		} else {
			audit(tx, actor, "receipt_added", fmt.Sprintf("added the receipt photo of line %d", entryID))
		}
		return nil
	})
	if err != nil {
		return EntryView{}, err
	}
	return viewOne(db, e), nil
}

// restrictedWarnings says so when a payment dips into money that was given for another purpose.
func restrictedWarnings(tx *gorm.DB, e model.LedgerEntry) []string {
	type pool struct {
		RC, RP *uint
		Total  int64
	}
	var pools []pool
	tx.Raw(`SELECT l.restricted_category_id AS rc, l.restricted_project_id AS rp, SUM(l.amount_kobo) AS total
		FROM fin_ledger l
		WHERE l.account_id = ? AND l.kind = 'income' AND (l.restricted_category_id IS NOT NULL OR l.restricted_project_id IS NOT NULL)
		AND NOT EXISTS (SELECT 1 FROM fin_ledger x WHERE x.reverses_id = l.id)
		GROUP BY l.restricted_category_id, l.restricted_project_id`, e.AccountID).Scan(&pools)
	if len(pools) == 0 {
		return nil
	}
	var foreign int64
	var names []string
	for _, p := range pools {
		matches := (p.RC != nil && e.CategoryID != nil && *p.RC == *e.CategoryID) || (p.RP != nil && e.ProjectID != nil && *p.RP == *e.ProjectID)
		if matches {
			continue
		}
		spent := spentOnTag(tx, p.RC, p.RP)
		left := p.Total - spent
		if left <= 0 {
			continue
		}
		foreign += left
		var nm string
		if p.RC != nil {
			var c model.Category
			tx.First(&c, *p.RC)
			nm = c.Name
		} else if p.RP != nil {
			var pr model.Project
			tx.First(&pr, *p.RP)
			nm = pr.Name
		}
		names = append(names, nm)
	}
	if foreign == 0 {
		return nil
	}
	free := balanceOf(tx, e.AccountID) - foreign
	if free >= 0 {
		return nil
	}
	return []string{fmt.Sprintf("This payment uses money that was given only for %s. The account has %s of that kept aside.", strings.Join(names, ", "), Kobo(foreign).Format())}
}

func spentOnTag(db *gorm.DB, rc, rp *uint) int64 {
	var r sumRow
	q := db.Table("fin_ledger l").
		Select("COALESCE(SUM(CASE WHEN l.direction = 'out' THEN l.amount_kobo ELSE -l.amount_kobo END), 0) AS s").
		Where("l.kind IN ('expense','reversal')")
	if rc != nil {
		q = q.Where("l.category_id = ?", *rc)
	} else if rp != nil {
		q = q.Where("l.project_id = ?", *rp)
	}
	q.Scan(&r)
	return r.S
}

// ---------------------------------------------------------------- transfers

type TransferIn struct {
	FromAccountID uint   `json:"from_account_id"`
	ToAccountID   uint   `json:"to_account_id"`
	Amount        Amount `json:"amount"`
	Date          string `json:"date"`
	Note          string `json:"note"`
}

type TransferResult struct {
	GroupID string    `json:"group_id"`
	Out     EntryView `json:"out"`
	In      EntryView `json:"in"`
}

func newGroupID() string {
	return fmt.Sprintf("g%d-%d", now().UnixNano(), groupCounter())
}

var groupSeq atomic.Int64

func groupCounter() int64 { return groupSeq.Add(1) }

// Transfer moves money between two accounts: two linked lines written together or not at all.
func Transfer(actor userModel.Users, in TransferIn) (TransferResult, error) {
	if err := requireFinance(actor); err != nil {
		return TransferResult{}, err
	}
	amt, err := in.Amount.Check()
	if err != nil {
		return TransferResult{}, err
	}
	if in.FromAccountID == in.ToAccountID {
		return TransferResult{}, refuse("Pick two different accounts.")
	}
	date, err := parseDate(in.Date)
	if err != nil {
		return TransferResult{}, err
	}
	db := dbh()
	gid := newGroupID()
	var outL, inL model.LedgerEntry
	err = finTx(db, func(tx *gorm.DB) error {
		var to model.Account
		if err := tx.First(&to, in.ToAccountID).Error; err != nil || !to.Active {
			return refuse("The account you are moving the money to was not found.")
		}
		var from model.Account
		if err := tx.First(&from, in.FromAccountID).Error; err != nil {
			return refuse("The account you are moving the money from was not found.")
		}
		var err error
		outL, err = insertLine(tx, actor, lineIn{AccountID: from.ID, Direction: model.DirOut, Amount: amt, Kind: model.LineTransferOut,
			Counterparty: "To " + to.Name, Note: in.Note, GroupID: gid, OccurredOn: date})
		if err != nil {
			return err
		}
		inL, err = insertLine(tx, actor, lineIn{AccountID: to.ID, Direction: model.DirIn, Amount: amt, Kind: model.LineTransferIn,
			Counterparty: "From " + from.Name, Note: in.Note, GroupID: gid, OccurredOn: date})
		if err != nil {
			return err
		}
		audit(tx, actor, "transfer", fmt.Sprintf("moved %s from %s to %s", amt.Format(), from.Name, to.Name))
		return nil
	})
	if err != nil {
		return TransferResult{}, err
	}
	return TransferResult{GroupID: gid, Out: viewOne(db, outL), In: viewOne(db, inL)}, nil
}

// ---------------------------------------------------------------- reversal

// Reverse undoes a line by adding an opposite line dated today (never by editing). A line can be reversed once;
// a reversal cannot be reversed; a reason is required. Reversing one half of a transfer reverses both.
func Reverse(actor userModel.Users, entryID uint, reason string) ([]EntryView, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	reason = strings.TrimSpace(reason)
	if n := len([]rune(reason)); n < 3 || n > 200 {
		return nil, refuse("Give a reason for the reversal (3 to 200 letters).")
	}
	db := dbh()
	var orig model.LedgerEntry
	if err := db.First(&orig, entryID).Error; err != nil {
		return nil, refuse("That entry was not found.")
	}
	if orig.Kind == model.LineReversal {
		return nil, refuse("A reversal cannot be reversed. Record the payment or income again instead.")
	}
	// An advance line can be reversed only while the advance is still unretired (the advance is then cancelled);
	// the lines that settle an advance are never reversed one by one.
	var cancelAdv *model.Advance
	switch orig.Kind {
	case model.LineAdvanceReturn:
		return nil, refuse("This entry settles an advance and cannot be reversed on its own.")
	case model.LineAdvance:
		var adv model.Advance
		if db.Where("ledger_id = ?", orig.ID).First(&adv).Error == nil {
			if adv.Status == model.AdvRetirementPending {
				return nil, refuse("This advance has a retirement waiting. Send it back first, then reverse the advance.")
			}
			if adv.Status != model.AdvWaitingConfirm && adv.Status != model.AdvOpen {
				return nil, refuse("This advance has already been retired, so it cannot be reversed.")
			}
			cancelAdv = &adv
		}
	}
	targets := []model.LedgerEntry{orig}
	if orig.GroupID != "" && (orig.Kind == model.LineTransferIn || orig.Kind == model.LineTransferOut) {
		db.Where("group_id = ? AND kind IN ?", orig.GroupID, []string{model.LineTransferIn, model.LineTransferOut}).Order("id").Find(&targets)
	}
	date := today()
	var made []model.LedgerEntry
	err := finTx(db, func(tx *gorm.DB) error {
		// Reversing an "out" line puts money back in; do those first so a reversed transfer never trips the zero check.
		ordered := targets
		var first, second []model.LedgerEntry
		for _, t := range ordered {
			if t.Direction == model.DirOut {
				first = append(first, t)
			} else {
				second = append(second, t)
			}
		}
		for _, t := range append(first, second...) {
			var already int64
			tx.Model(&model.LedgerEntry{}).Where("reverses_id = ?", t.ID).Count(&already)
			if already > 0 {
				return refuse("That entry has already been reversed.")
			}
			dir := model.DirIn
			if t.Direction == model.DirIn {
				dir = model.DirOut
			}
			id := t.ID
			e, err := insertLine(tx, actor, lineIn{AccountID: t.AccountID, Direction: dir, Amount: Kobo(t.AmountKobo), Kind: model.LineReversal,
				CategoryID: t.CategoryID, ProjectID: t.ProjectID, OperationID: t.OperationID, Counterparty: t.Counterparty, Method: t.Method,
				Reference: fmt.Sprintf("reversal of line %d", t.ID), Note: reason, GroupID: t.GroupID, ReversesID: &id, OccurredOn: date})
			if err != nil {
				return err
			}
			made = append(made, e)
		}
		if cancelAdv != nil {
			if err := tx.Model(&model.Advance{}).Where("id = ?", cancelAdv.ID).Update("status", model.AdvCancelled).Error; err != nil {
				return err
			}
		}
		audit(tx, actor, "reversal", fmt.Sprintf("reversed line %d (%s) because: %s", orig.ID, Kobo(orig.AmountKobo).Format(), reason))
		return nil
	})
	if err != nil {
		return nil, err
	}
	return viewsFor(db, made), nil
}

// ---------------------------------------------------------------- ledger list

type LedgerFilter struct {
	AccountID  uint
	CategoryID uint
	ProjectID  uint
	Month      string
	Kind       string
	Q          string
	Page       int
	Limit      int
}

type LedgerPage struct {
	Items []EntryView `json:"items"`
	Total int64       `json:"total"`
	Page  int         `json:"page"`
	Limit int         `json:"limit"`
}

func ListLedger(actor userModel.Users, f LedgerFilter) (LedgerPage, error) {
	if err := requireFinance(actor); err != nil {
		return LedgerPage{}, err
	}
	if f.Month != "" && !validMonth(f.Month) {
		return LedgerPage{}, refuse("Write the month like 2026-10.")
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
	db := dbh()
	q := db.Model(&model.LedgerEntry{})
	if f.AccountID != 0 {
		q = q.Where("account_id = ?", f.AccountID)
	}
	if f.CategoryID != 0 {
		q = q.Where("category_id = ?", f.CategoryID)
	}
	if f.ProjectID != 0 {
		q = q.Where("project_id = ?", f.ProjectID)
	}
	if f.Month != "" {
		q = q.Where("month = ?", f.Month)
	}
	if f.Kind != "" {
		q = q.Where("kind = ?", f.Kind)
	}
	if s := strings.TrimSpace(f.Q); s != "" {
		like := "%" + strings.ToLower(strings.NewReplacer("%", "", "_", "").Replace(s)) + "%"
		q = q.Where("LOWER(counterparty) LIKE ?", like)
	}
	var total int64
	q.Count(&total)
	var rows []model.LedgerEntry
	q.Order("id DESC").Offset((f.Page - 1) * f.Limit).Limit(f.Limit).Find(&rows)
	return LedgerPage{Items: viewsFor(db, rows), Total: total, Page: f.Page, Limit: f.Limit}, nil
}

// MissingReceipts lists payments still waiting for a receipt photo, oldest first.
func MissingReceipts(actor userModel.Users) ([]EntryView, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	db := dbh()
	rows := missingReceiptRows(db)
	return viewsFor(db, rows), nil
}

func missingReceiptRows(db *gorm.DB) []model.LedgerEntry {
	var rows []model.LedgerEntry
	db.Raw(`SELECT l.* FROM fin_ledger l WHERE l.kind = 'expense'
		AND NOT EXISTS (SELECT 1 FROM fin_receipts r WHERE r.ledger_id = l.id)
		AND NOT EXISTS (SELECT 1 FROM fin_ledger x WHERE x.reverses_id = l.id)
		AND NOT EXISTS (SELECT 1 FROM fin_retirement_lines rl WHERE rl.ledger_id = l.id AND rl.no_receipt = ?)
		ORDER BY l.id`, true).Scan(&rows)
	return rows
}
