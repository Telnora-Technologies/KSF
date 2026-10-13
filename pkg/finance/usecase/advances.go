package usecase

// Advances and their retirement.
//
// The Steward gives cash to a person as an ADVANCE: a normal ledger line (kind "advance", out of the account) plus
// a fin_advances row. Unless the person collected it in person, the person confirms receiving it in their own app
// (fingerprint or PIN, the same idea as the equipment handover). The person then RETIRES it: says what was spent
// (lines, with optional receipt photos) and how much is handed back. The Steward ACCEPTS the retirement, which
// books the spending as ordinary expenses and settles the advance.
//
// How the books balance (all inside one transaction, in this order so no balance dips below zero):
//   1. advance_return IN for (spent + unaccounted)   - the advance being settled by spending
//   2. expense OUT per spent line, plus one "Unaccounted" expense for a shortfall the Steward accepted
//   3. advance_return IN for what the person handed back (into the account the cash went to)
// Net effect on the account after the whole story: -advance + handed back = -(what was really spent).
// Category totals and budgets count only the expense lines; advance and advance_return lines are never income
// or spending.
//
// The person-facing functions (the "finance-me" routes) work on the caller's OWN advances only and return
// nothing else: no balances, no account names, no other people.

import (
	"fmt"
	"strings"
	"time"

	"github.com/ksf-service/pkg/finance/model"
	notificationsModel "github.com/ksf-service/pkg/notifications/model"
	notificationsUsecase "github.com/ksf-service/pkg/notifications/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

const unaccountedCategory = "Unaccounted"

func notFoundAdvance() error { return refuse("That advance was not found.") }

func daysBetween(from, to string) int {
	a, err1 := time.Parse("2006-01-02", from)
	b, err2 := time.Parse("2006-01-02", to)
	if err1 != nil || err2 != nil {
		return 0
	}
	return int(b.Sub(a).Hours() / 24)
}

// optionalAmount reads an amount that may be zero or left out (the amount handed back).
func optionalAmount(a Amount) (Kobo, error) {
	if a.Err == "The amount must be more than zero." {
		return 0, nil
	}
	if a.Err != "" {
		return 0, refuse(a.Err)
	}
	if !a.Set {
		return 0, nil
	}
	return a.Kobo, nil
}

type holderRow struct {
	ID                            uint
	Firstname, Lastname, UserName string
}

// financeHolders lists the active people who hold the Finance role (to notify them).
func financeHolders(db *gorm.DB) []holderRow {
	var rows []holderRow
	db.Raw(`SELECT DISTINCT u.id AS id, u.firstname AS firstname, u.lastname AS lastname, u.user_name AS user_name
		FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
		WHERE r.name = ? AND u.deleted_at IS NULL AND (u.status = 'active' OR u.status = '' OR u.status IS NULL)
		ORDER BY u.id`, string(userModel.ROLE_FINANCE)).Scan(&rows)
	return rows
}

// notifyUser sends one notification. Texts must never carry amounts, payees or balances.
func notifyUser(userID uint, title, body, refType string, refID uint) {
	if refID == 0 {
		_, _ = notificationsUsecase.CreateNotification(userID, notificationsModel.NotifOperationalUpdate, title, body, refType, nil)
		return
	}
	rid := refID
	_, _ = notificationsUsecase.CreateNotification(userID, notificationsModel.NotifOperationalUpdate, title, body, refType, &rid)
}

func notifyHolders(db *gorm.DB, title, body, refType string, refID uint) {
	for _, h := range financeHolders(db) {
		notifyUser(h.ID, title, body, refType, refID)
	}
}

// ---------------------------------------------------------------- views (Steward)

type RetLineView struct {
	model.RetirementLine
	Amount       string `json:"amount"`
	CategoryName string `json:"category_name,omitempty"`
	HasReceipt   bool   `json:"has_receipt"`
	Unaccounted  bool   `json:"unaccounted,omitempty"`
}

type RetirementView struct {
	model.Retirement
	Spent        string        `json:"spent"`
	Returned     string        `json:"returned"`
	Difference   string        `json:"difference"`
	AddsUp       bool          `json:"adds_up"`
	Problem      string        `json:"problem,omitempty"` // the plain sentence when it does not add up
	SubmittedBy  string        `json:"submitted_by_name,omitempty"`
	Lines        []RetLineView `json:"lines"`
	ReturnedName string        `json:"returned_account_name,omitempty"`
}

type AdvanceView struct {
	model.Advance
	Amount       string           `json:"amount"`
	AccountName  string           `json:"account_name"`
	CategoryName string           `json:"category_name,omitempty"`
	ProjectName  string           `json:"project_name,omitempty"`
	Overdue      bool             `json:"overdue"`
	DaysOverdue  int              `json:"days_overdue"`
	Retirements  []RetirementView `json:"retirements,omitempty"`
}

func isOverdue(a model.Advance, day string) (bool, int) {
	if (a.Status == model.AdvWaitingConfirm || a.Status == model.AdvOpen) && a.DueOn < day {
		return true, daysBetween(a.DueOn, day)
	}
	return false, 0
}

func retirementProblem(r model.Retirement) string {
	switch {
	case r.DiffKobo > 0:
		return fmt.Sprintf("It does not add up: %s of the advance is not accounted for (spent %s plus handed back %s is less than the advance).",
			Kobo(r.DiffKobo).Format(), Kobo(r.SpentKobo).Format(), Kobo(r.ReturnedKobo).Format())
	case r.DiffKobo < 0:
		return fmt.Sprintf("It does not add up: spent %s plus handed back %s is %s more than the advance.",
			Kobo(r.SpentKobo).Format(), Kobo(r.ReturnedKobo).Format(), Kobo(-r.DiffKobo).Format())
	}
	return ""
}

func retirementViews(db *gorm.DB, list []model.Retirement) []RetirementView {
	cats := map[uint]string{}
	var cl []model.Category
	db.Find(&cl)
	for _, c := range cl {
		cats[c.ID] = c.Name
	}
	out := make([]RetirementView, 0, len(list))
	for _, r := range list {
		v := RetirementView{Retirement: r, Spent: Kobo(r.SpentKobo).Format(), Returned: Kobo(r.ReturnedKobo).Format(),
			Difference: Kobo(r.DiffKobo).Format(), AddsUp: r.DiffKobo == 0, Problem: retirementProblem(r), Lines: []RetLineView{}}
		var lines []model.RetirementLine
		db.Where("retirement_id = ?", r.ID).Order("id").Find(&lines)
		for _, l := range lines {
			lv := RetLineView{RetirementLine: l, Amount: Kobo(l.AmountKobo).Format(), HasReceipt: l.ReceiptURL != "", Unaccounted: l.NoReceipt}
			if l.CategoryID != nil {
				lv.CategoryName = cats[*l.CategoryID]
			}
			v.Lines = append(v.Lines, lv)
		}
		if r.ReturnedAccountID != nil {
			var a model.Account
			if db.First(&a, *r.ReturnedAccountID).Error == nil {
				v.ReturnedName = a.Name
			}
		}
		var u userModel.Users
		if db.Select("id, firstname, lastname, user_name").First(&u, r.SubmittedByID).Error == nil {
			v.SubmittedBy = personName(u)
		}
		out = append(out, v)
	}
	return out
}

func advanceViews(db *gorm.DB, list []model.Advance, withRetirements bool) []AdvanceView {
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
	day := today()
	out := make([]AdvanceView, 0, len(list))
	for _, a := range list {
		v := AdvanceView{Advance: a, Amount: Kobo(a.AmountKobo).Format(), AccountName: accts[a.AccountID]}
		v.Overdue, v.DaysOverdue = isOverdue(a, day)
		if a.CategoryID != nil {
			v.CategoryName = cats[*a.CategoryID]
		}
		if a.ProjectID != nil {
			v.ProjectName = projs[*a.ProjectID]
		}
		if withRetirements {
			var rs []model.Retirement
			db.Where("advance_id = ?", a.ID).Order("id DESC").Find(&rs)
			v.Retirements = retirementViews(db, rs)
		}
		out = append(out, v)
	}
	return out
}

// ---------------------------------------------------------------- giving an advance

type AdvanceIn struct {
	PersonID          uint   `json:"person_id"`
	Amount            Amount `json:"amount"`
	AccountID         uint   `json:"account_id"`
	Purpose           string `json:"purpose"`
	CategoryID        uint   `json:"category_id"`
	ProjectID         uint   `json:"project_id"`
	OperationID       uint   `json:"operation_id"`
	DueOn             string `json:"due_on"`
	CollectedInPerson bool   `json:"collected_in_person"`
	Note              string `json:"note"`
	Date              string `json:"date"`
}

func activeUser(db *gorm.DB, id uint) (userModel.Users, bool) {
	var u userModel.Users
	if id == 0 || db.Where("id = ?", id).First(&u).Error != nil || !u.IsActive() {
		return u, false
	}
	return u, true
}

// GiveAdvance hands cash to a person. The money leaves the account now.
func GiveAdvance(actor userModel.Users, in AdvanceIn) (AdvanceView, error) {
	if err := requireFinance(actor); err != nil {
		return AdvanceView{}, err
	}
	amt, err := in.Amount.Check()
	if err != nil {
		return AdvanceView{}, err
	}
	purpose := trim(in.Purpose, 200)
	if n := len([]rune(purpose)); n < 3 {
		return AdvanceView{}, refuse("Say what the advance is for (at least 3 letters).")
	}
	date, err := parseDate(in.Date)
	if err != nil {
		return AdvanceView{}, err
	}
	if strings.TrimSpace(in.DueOn) == "" {
		return AdvanceView{}, refuse("Give the date the advance must be accounted for.")
	}
	due, err := parseDateAny(in.DueOn)
	if err != nil {
		return AdvanceView{}, err
	}
	if due < date {
		return AdvanceView{}, refuse("The due date cannot be before the day the advance is given.")
	}
	if daysBetween(date, due) > 366 {
		return AdvanceView{}, refuse("The due date is too far away (at most a year).")
	}
	db := dbh()
	person, okp := activeUser(db, in.PersonID)
	if !okp {
		return AdvanceView{}, refuse("That person was not found or is not active.")
	}
	if person.ID == actor.ID {
		return AdvanceView{}, refuse("You cannot give an advance to yourself.")
	}
	cat, err := checkCategory(db, in.CategoryID, model.KindExpenseCat)
	if err != nil {
		return AdvanceView{}, err
	}
	proj, err := checkProject(db, in.ProjectID)
	if err != nil {
		return AdvanceView{}, err
	}
	if in.OperationID != 0 && !operationExists(db, in.OperationID) {
		return AdvanceView{}, refuse("That operation was not found.")
	}
	var adv model.Advance
	err = finTx(db, func(tx *gorm.DB) error {
		var pid *uint
		if proj != nil {
			pid = uptr(proj.ID)
		}
		line, err := insertLine(tx, actor, lineIn{AccountID: in.AccountID, Direction: model.DirOut, Amount: amt, Kind: model.LineAdvance,
			CategoryID: uptr(cat.ID), ProjectID: pid, OperationID: uptr(in.OperationID), Counterparty: personName(person), Method: model.MethodCash,
			Reference: "advance", Note: purpose, OccurredOn: date})
		if err != nil {
			return err
		}
		adv = model.Advance{PersonID: person.ID, PersonName: personName(person), AmountKobo: int64(amt), AccountID: in.AccountID, LedgerID: line.ID,
			Purpose: purpose, CategoryID: uptr(cat.ID), ProjectID: pid, OperationID: uptr(in.OperationID), GivenOn: date, DueOn: due,
			Status: model.AdvWaitingConfirm, CollectedInPerson: in.CollectedInPerson, Note: trim(in.Note, 255), CreatedByID: actor.ID}
		if in.CollectedInPerson {
			t := now()
			adv.Status, adv.ConfirmedAt, adv.ConfirmMethod = model.AdvOpen, &t, "in_person"
		}
		if err := tx.Create(&adv).Error; err != nil {
			return err
		}
		audit(tx, actor, "advance_given", fmt.Sprintf("gave %s to %s as advance %d (%s), due %s, collected in person: %v, line %d",
			amt.Format(), personName(person), adv.ID, purpose, due, in.CollectedInPerson, line.ID))
		return nil
	})
	if err != nil {
		return AdvanceView{}, err
	}
	if !in.CollectedInPerson {
		notifyUser(person.ID, "You have an advance to confirm", "Finance has recorded an advance for you. Please open the app and confirm you received it.", "finance_advance", adv.ID)
	}
	return advanceViews(db, []model.Advance{adv}, true)[0], nil
}

// ---------------------------------------------------------------- Steward reads

type AdvanceFilter struct {
	Status   string // any status, or "active" (given and not yet settled)
	PersonID uint
	Overdue  bool
}

func ListAdvances(actor userModel.Users, f AdvanceFilter) ([]AdvanceView, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	db := dbh()
	q := db.Model(&model.Advance{})
	switch f.Status {
	case "":
	case "active":
		q = q.Where("status IN ?", []string{model.AdvWaitingConfirm, model.AdvOpen, model.AdvRetirementPending})
	case model.AdvWaitingConfirm, model.AdvOpen, model.AdvRetirementPending, model.AdvRetired, model.AdvCancelled:
		q = q.Where("status = ?", f.Status)
	default:
		return nil, refuse("The status must be active, waiting_confirm, open, retirement_pending, retired or cancelled.")
	}
	if f.PersonID != 0 {
		q = q.Where("person_id = ?", f.PersonID)
	}
	if f.Overdue {
		q = q.Where("status IN ? AND due_on < ?", []string{model.AdvWaitingConfirm, model.AdvOpen}, today())
	}
	var list []model.Advance
	q.Order("id DESC").Limit(500).Find(&list)
	return advanceViews(db, list, false), nil
}

func GetAdvance(actor userModel.Users, id uint) (AdvanceView, error) {
	if err := requireFinance(actor); err != nil {
		return AdvanceView{}, err
	}
	db := dbh()
	var a model.Advance
	if db.First(&a, id).Error != nil {
		return AdvanceView{}, notFoundAdvance()
	}
	return advanceViews(db, []model.Advance{a}, true)[0], nil
}

type Holding struct {
	PersonID      uint   `json:"person_id"`
	PersonName    string `json:"person_name"`
	Count         int    `json:"count"`
	HoldingKobo   int64  `json:"holding_kobo"`
	Holding       string `json:"holding"`
	OldestDueOn   string `json:"oldest_due_on"`
	OverdueCount  int    `json:"overdue_count"`
	WaitingToSign int    `json:"retirements_waiting"`
}

// Holdings is how much each person is holding (advances given and not yet settled).
func Holdings(actor userModel.Users) ([]Holding, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	db := dbh()
	var list []model.Advance
	db.Where("status IN ?", []string{model.AdvWaitingConfirm, model.AdvOpen, model.AdvRetirementPending}).Order("person_id, due_on").Find(&list)
	day := today()
	idx := map[uint]int{}
	out := []Holding{}
	for _, a := range list {
		i, seen := idx[a.PersonID]
		if !seen {
			i = len(out)
			idx[a.PersonID] = i
			out = append(out, Holding{PersonID: a.PersonID, PersonName: a.PersonName, OldestDueOn: a.DueOn})
		}
		h := &out[i]
		h.Count++
		h.HoldingKobo += a.AmountKobo
		if a.DueOn < h.OldestDueOn {
			h.OldestDueOn = a.DueOn
		}
		if o, _ := isOverdue(a, day); o {
			h.OverdueCount++
		}
		if a.Status == model.AdvRetirementPending {
			h.WaitingToSign++
		}
	}
	for i := range out {
		out[i].Holding = Kobo(out[i].HoldingKobo).Format()
	}
	return out, nil
}

// ---------------------------------------------------------------- retirement

type RetireLineIn struct {
	Description string `json:"description"`
	Amount      Amount `json:"amount"`
	CategoryID  uint   `json:"category_id"`
	Receipt     string `json:"receipt"` // optional base64 data URL photo
}

type RetireIn struct {
	Lines             []RetireLineIn `json:"lines"`
	ReturnedAmount    Amount         `json:"returned_amount"`
	ReturnedAccountID uint           `json:"returned_account_id"` // used only when the Steward retires for the person
	Note              string         `json:"note"`
}

const maxRetireLines = 20

// submitRetirement records the report. The advance becomes "retirement_pending" until the Steward accepts.
func submitRetirement(actor userModel.Users, adv model.Advance, in RetireIn, onBehalf bool) (model.Retirement, error) {
	db := dbh()
	if len(in.Lines) > maxRetireLines {
		return model.Retirement{}, refuse("A report can have at most 20 lines. Combine some of them.")
	}
	returned, err := optionalAmount(in.ReturnedAmount)
	if err != nil {
		return model.Retirement{}, err
	}
	type prepared struct {
		desc  string
		amt   Kobo
		cat   *uint
		photo *storedPhoto
	}
	var lines []prepared
	var spent Kobo
	for i, l := range in.Lines {
		desc := trim(l.Description, 200)
		if len([]rune(desc)) < 2 {
			return model.Retirement{}, refuse(fmt.Sprintf("Line %d: say what the money was spent on.", i+1))
		}
		a, err := l.Amount.Check()
		if err != nil {
			return model.Retirement{}, refuse(fmt.Sprintf("Line %d: %s", i+1, err.Error()))
		}
		var cid *uint
		if l.CategoryID != 0 {
			c, err := checkCategory(db, l.CategoryID, model.KindExpenseCat)
			if err != nil {
				return model.Retirement{}, refuse(fmt.Sprintf("Line %d: %s", i+1, err.Error()))
			}
			cid = uptr(c.ID)
		}
		p := prepared{desc: desc, amt: a, cat: cid}
		if strings.TrimSpace(l.Receipt) != "" {
			ph, err := storeReceiptPhoto(l.Receipt)
			if err != nil {
				return model.Retirement{}, refuse(fmt.Sprintf("Line %d: %s", i+1, err.Error()))
			}
			p.photo = &ph
		}
		spent += a
		lines = append(lines, p)
	}
	if len(lines) == 0 && returned == 0 {
		return model.Retirement{}, refuse("Say what was spent, or how much is handed back.")
	}
	var retAcct *uint
	if onBehalf && in.ReturnedAccountID != 0 {
		var a model.Account
		if db.First(&a, in.ReturnedAccountID).Error != nil || !a.Active {
			return model.Retirement{}, refuse("The account for the returned cash was not found.")
		}
		retAcct = uptr(a.ID)
	}
	r := model.Retirement{AdvanceID: adv.ID, SubmittedByID: actor.ID, OnBehalf: onBehalf, SpentKobo: int64(spent), ReturnedKobo: int64(returned),
		ReturnedAccountID: retAcct, DiffKobo: adv.AmountKobo - int64(spent) - int64(returned), Note: trim(in.Note, 255), Status: model.RetPending}
	err = finTx(db, func(tx *gorm.DB) error {
		// Only an advance that is still open can be reported on (a double tap must not make two reports).
		res := tx.Model(&model.Advance{}).Where("id = ? AND status = ?", adv.ID, model.AdvOpen).
			Updates(map[string]interface{}{"status": model.AdvRetirementPending, "send_back_note": ""})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return refuse("This advance is not waiting for a report.")
		}
		if err := tx.Create(&r).Error; err != nil {
			return err
		}
		for _, p := range lines {
			rl := model.RetirementLine{RetirementID: r.ID, Description: p.desc, AmountKobo: int64(p.amt), CategoryID: p.cat}
			if p.photo != nil {
				rl.ReceiptURL, rl.ReceiptType, rl.ReceiptSize = p.photo.URL, p.photo.ContentType, p.photo.Size
			}
			if err := tx.Create(&rl).Error; err != nil {
				return err
			}
		}
		who := "the person"
		if onBehalf {
			who = "the Steward for the person"
		}
		audit(tx, actor, "advance_retirement", fmt.Sprintf("advance %d reported by %s: spent %s, handed back %s, difference %s",
			adv.ID, who, spent.Format(), returned.Format(), Kobo(r.DiffKobo).Format()))
		return nil
	})
	return r, err
}

// RetireForPerson is the Steward writing the report for a person who does not use the app.
func RetireForPerson(actor userModel.Users, id uint, in RetireIn) (AdvanceView, error) {
	if err := requireFinance(actor); err != nil {
		return AdvanceView{}, err
	}
	db := dbh()
	var adv model.Advance
	if db.First(&adv, id).Error != nil {
		return AdvanceView{}, notFoundAdvance()
	}
	if err := checkRetirable(adv); err != nil {
		return AdvanceView{}, err
	}
	if _, err := submitRetirement(actor, adv, in, true); err != nil {
		return AdvanceView{}, err
	}
	db.First(&adv, id)
	return advanceViews(db, []model.Advance{adv}, true)[0], nil
}

func checkRetirable(adv model.Advance) error {
	switch adv.Status {
	case model.AdvOpen:
		return nil
	case model.AdvWaitingConfirm:
		return refuse("The money has not been confirmed as received yet.")
	case model.AdvRetirementPending:
		return refuse("A report for this advance is already waiting.")
	}
	return refuse("This advance is already settled.")
}

type AcceptIn struct {
	Reason            string `json:"reason"`
	ReturnedAccountID uint   `json:"returned_account_id"`
}

func unaccountedCat(tx *gorm.DB) model.Category {
	var c model.Category
	if tx.Where("name = ? AND kind = ?", unaccountedCategory, model.KindExpenseCat).First(&c).Error != nil {
		c = model.Category{Name: unaccountedCategory, Kind: model.KindExpenseCat, Active: true}
		tx.Create(&c)
	}
	return c
}

// AcceptRetirement books a waiting report. If it does not add up, a reason is required and the shortfall is
// booked as an "Unaccounted" expense; if the person reported MORE than was given it cannot be accepted.
func AcceptRetirement(actor userModel.Users, id uint, in AcceptIn) (AdvanceView, error) {
	if err := requireFinance(actor); err != nil {
		return AdvanceView{}, err
	}
	db := dbh()
	var adv model.Advance
	if db.First(&adv, id).Error != nil {
		return AdvanceView{}, notFoundAdvance()
	}
	if adv.Status != model.AdvRetirementPending {
		return AdvanceView{}, refuse("There is no report waiting for this advance.")
	}
	var ret model.Retirement
	if db.Where("advance_id = ? AND status = ?", adv.ID, model.RetPending).Order("id DESC").First(&ret).Error != nil {
		return AdvanceView{}, refuse("There is no report waiting for this advance.")
	}
	reason := strings.TrimSpace(in.Reason)
	if ret.DiffKobo < 0 {
		return AdvanceView{}, refuse(fmt.Sprintf("The report adds up to %s more than was given. Send it back to the person with a note.", Kobo(-ret.DiffKobo).Format()))
	}
	if ret.DiffKobo > 0 {
		if n := len([]rune(reason)); n < 3 || n > 200 {
			return AdvanceView{}, refuse(fmt.Sprintf("%s is not accounted for. Give a reason (3 to 200 letters) to accept it, or send it back to the person.", Kobo(ret.DiffKobo).Format()))
		}
	} else {
		reason = ""
	}
	retAcct := adv.AccountID
	if ret.ReturnedAccountID != nil {
		retAcct = *ret.ReturnedAccountID
	}
	if in.ReturnedAccountID != 0 {
		retAcct = in.ReturnedAccountID
	}
	var lines []model.RetirementLine
	db.Where("retirement_id = ?", ret.ID).Order("id").Find(&lines)
	date := today()
	var person userModel.Users
	db.Unscoped().First(&person, adv.PersonID)
	err := finTx(db, func(tx *gorm.DB) error {
		res := tx.Model(&model.Advance{}).Where("id = ? AND status = ?", adv.ID, model.AdvRetirementPending).
			Updates(map[string]interface{}{"status": model.AdvRetired, "retired_at": now()})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return refuse("There is no report waiting for this advance.")
		}
		settle := ret.SpentKobo
		if ret.DiffKobo > 0 {
			settle += ret.DiffKobo
		}
		ref := fmt.Sprintf("advance %d", adv.ID)
		if settle > 0 {
			if _, err := insertLine(tx, actor, lineIn{AccountID: adv.AccountID, Direction: model.DirIn, Amount: Kobo(settle), Kind: model.LineAdvanceReturn,
				CategoryID: adv.CategoryID, ProjectID: adv.ProjectID, OperationID: adv.OperationID, Counterparty: adv.PersonName, Method: model.MethodCash,
				Reference: ref, Note: "Advance settled by spending", OccurredOn: date}); err != nil {
				return err
			}
		}
		for _, l := range lines {
			cid := l.CategoryID
			if cid == nil {
				cid = adv.CategoryID
			}
			e, err := insertLine(tx, actor, lineIn{AccountID: adv.AccountID, Direction: model.DirOut, Amount: Kobo(l.AmountKobo), Kind: model.LineExpense,
				CategoryID: cid, ProjectID: adv.ProjectID, OperationID: adv.OperationID, Counterparty: l.Description, Method: model.MethodCash,
				Reference: ref, Note: "Spent by " + adv.PersonName + " from an advance", OccurredOn: date})
			if err != nil {
				return err
			}
			if err := tx.Model(&model.RetirementLine{}).Where("id = ?", l.ID).Update("ledger_id", e.ID).Error; err != nil {
				return err
			}
			if l.ReceiptURL != "" {
				if err := tx.Create(&model.Receipt{LedgerID: e.ID, URL: l.ReceiptURL, ContentType: l.ReceiptType, SizeBytes: l.ReceiptSize, UploadedByID: ret.SubmittedByID}).Error; err != nil {
					return err
				}
			}
		}
		if ret.DiffKobo > 0 {
			uc := unaccountedCat(tx)
			e, err := insertLine(tx, actor, lineIn{AccountID: adv.AccountID, Direction: model.DirOut, Amount: Kobo(ret.DiffKobo), Kind: model.LineExpense,
				CategoryID: uptr(uc.ID), ProjectID: adv.ProjectID, OperationID: adv.OperationID, Counterparty: "Unaccounted", Method: model.MethodOther,
				Reference: ref, Note: reason, OccurredOn: date})
			if err != nil {
				return err
			}
			if err := tx.Create(&model.RetirementLine{RetirementID: ret.ID, Description: "Unaccounted: " + reason, AmountKobo: ret.DiffKobo, CategoryID: uptr(uc.ID), LedgerID: &e.ID, NoReceipt: true}).Error; err != nil {
				return err
			}
		}
		if ret.ReturnedKobo > 0 {
			if _, err := insertLine(tx, actor, lineIn{AccountID: retAcct, Direction: model.DirIn, Amount: Kobo(ret.ReturnedKobo), Kind: model.LineAdvanceReturn,
				CategoryID: adv.CategoryID, ProjectID: adv.ProjectID, OperationID: adv.OperationID, Counterparty: adv.PersonName, Method: model.MethodCash,
				Reference: ref, Note: "Cash handed back", OccurredOn: date}); err != nil {
				return err
			}
		}
		if err := tx.Model(&model.Retirement{}).Where("id = ?", ret.ID).Updates(map[string]interface{}{"status": model.RetAccepted, "accept_reason": reason,
			"decided_by_id": actor.ID, "decided_at": now(), "returned_account_id": retAcct}).Error; err != nil {
			return err
		}
		audit(tx, actor, "advance_retired", fmt.Sprintf("accepted the report for advance %d (%s): spent %s, handed back %s, unaccounted %s%s",
			adv.ID, adv.PersonName, Kobo(ret.SpentKobo).Format(), Kobo(ret.ReturnedKobo).Format(), Kobo(maxInt64(ret.DiffKobo, 0)).Format(), ifReason(reason)))
		return nil
	})
	if err != nil {
		return AdvanceView{}, err
	}
	notifyUser(adv.PersonID, "Your advance report was accepted", "Finance accepted your report. Thank you.", "finance_advance", adv.ID)
	db.First(&adv, id)
	return advanceViews(db, []model.Advance{adv}, true)[0], nil
}

func maxInt64(a, b int64) int64 {
	if a > b {
		return a
	}
	return b
}

func ifReason(r string) string {
	if r == "" {
		return ""
	}
	return ", accepted because: " + r
}

// SendBackRetirement returns a report to the person with a note; the advance is open again.
func SendBackRetirement(actor userModel.Users, id uint, note string) (AdvanceView, error) {
	if err := requireFinance(actor); err != nil {
		return AdvanceView{}, err
	}
	note = strings.TrimSpace(note)
	if n := len([]rune(note)); n < 3 || n > 255 {
		return AdvanceView{}, refuse("Write a note for the person (3 to 255 letters).")
	}
	db := dbh()
	var adv model.Advance
	if db.First(&adv, id).Error != nil {
		return AdvanceView{}, notFoundAdvance()
	}
	err := finTx(db, func(tx *gorm.DB) error {
		res := tx.Model(&model.Advance{}).Where("id = ? AND status = ?", id, model.AdvRetirementPending).
			Updates(map[string]interface{}{"status": model.AdvOpen, "send_back_note": note})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return refuse("There is no report waiting for this advance.")
		}
		if err := tx.Model(&model.Retirement{}).Where("advance_id = ? AND status = ?", id, model.RetPending).
			Updates(map[string]interface{}{"status": model.RetSentBack, "send_back_note": note, "decided_by_id": actor.ID, "decided_at": now()}).Error; err != nil {
			return err
		}
		audit(tx, actor, "advance_sent_back", fmt.Sprintf("sent the report for advance %d (%s) back because: %s", id, adv.PersonName, note))
		return nil
	})
	if err != nil {
		return AdvanceView{}, err
	}
	notifyUser(adv.PersonID, "Finance sent your advance report back", "Finance has a question about your report. Please open it in the app.", "finance_advance", adv.ID)
	db.First(&adv, id)
	return advanceViews(db, []model.Advance{adv}, true)[0], nil
}

// ---------------------------------------------------------------- the person's own advances (finance-me)

type MyAdvance struct {
	ID                   uint       `json:"id"`
	Purpose              string     `json:"purpose"`
	AmountKobo           int64      `json:"amount_kobo"`
	Amount               string     `json:"amount"`
	GivenOn              string     `json:"given_on"`
	DueOn                string     `json:"due_on"`
	Status               string     `json:"status"`
	Overdue              bool       `json:"overdue"`
	DaysOverdue          int        `json:"days_overdue"`
	CollectedInPerson    bool       `json:"collected_in_person"`
	ConfirmedAt          *time.Time `json:"confirmed_at,omitempty"`
	CanConfirm           bool       `json:"can_confirm"`
	CanRetire            bool       `json:"can_retire"`
	ReportSent           bool       `json:"report_sent"`
	SendBackNote         string     `json:"send_back_note,omitempty"`
	ReportAddsUp         *bool      `json:"report_adds_up,omitempty"`
	ReportDifferenceKobo *int64     `json:"report_difference_kobo,omitempty"`
}

type MyCategory struct {
	ID   uint   `json:"id"`
	Name string `json:"name"`
}

type MyAdvances struct {
	Advances          []MyAdvance  `json:"advances"`
	ExpenseCategories []MyCategory `json:"expense_categories"`
}

func myAdvanceView(db *gorm.DB, a model.Advance) MyAdvance {
	v := MyAdvance{ID: a.ID, Purpose: a.Purpose, AmountKobo: a.AmountKobo, Amount: Kobo(a.AmountKobo).Format(), GivenOn: a.GivenOn, DueOn: a.DueOn,
		Status: a.Status, CollectedInPerson: a.CollectedInPerson, ConfirmedAt: a.ConfirmedAt, SendBackNote: a.SendBackNote,
		CanConfirm: a.Status == model.AdvWaitingConfirm, CanRetire: a.Status == model.AdvOpen, ReportSent: a.Status == model.AdvRetirementPending}
	v.Overdue, v.DaysOverdue = isOverdue(a, today())
	if a.Status == model.AdvRetirementPending {
		var r model.Retirement
		if db.Where("advance_id = ? AND status = ?", a.ID, model.RetPending).Order("id DESC").First(&r).Error == nil {
			up := r.DiffKobo == 0
			d := r.DiffKobo
			v.ReportAddsUp, v.ReportDifferenceKobo = &up, &d
		}
	}
	return v
}

// MyOpenAdvances lists the caller's own advances that are not settled. Any signed-in person may call it; it
// returns nothing about anyone else, no accounts and no balances.
func MyOpenAdvances(actor userModel.Users) (MyAdvances, error) {
	db := dbh()
	var list []model.Advance
	db.Where("person_id = ? AND status IN ?", actor.ID, []string{model.AdvWaitingConfirm, model.AdvOpen, model.AdvRetirementPending}).Order("due_on, id").Find(&list)
	out := MyAdvances{Advances: []MyAdvance{}, ExpenseCategories: []MyCategory{}}
	for _, a := range list {
		out.Advances = append(out.Advances, myAdvanceView(db, a))
	}
	if len(list) > 0 {
		var cats []model.Category
		db.Where("kind = ? AND active = ?", model.KindExpenseCat, true).Order("name").Find(&cats)
		for _, c := range cats {
			out.ExpenseCategories = append(out.ExpenseCategories, MyCategory{ID: c.ID, Name: c.Name})
		}
	}
	return out, nil
}

func myAdvance(db *gorm.DB, actor userModel.Users, id uint) (model.Advance, error) {
	var a model.Advance
	// Someone else's advance and a missing one give the same answer.
	if db.First(&a, id).Error != nil || a.PersonID != actor.ID || a.Status == model.AdvCancelled {
		return a, notFoundAdvance()
	}
	return a, nil
}

// ConfirmMyAdvance is the person confirming, in their own app with fingerprint or PIN, that they received the cash.
func ConfirmMyAdvance(actor userModel.Users, id uint, method string, lat, lng *float64) (string, error) {
	method = strings.ToLower(strings.TrimSpace(method))
	if method != "biometric" && method != "pin" {
		return "", refuse("Confirm with your fingerprint or your phone PIN.")
	}
	db := dbh()
	a, err := myAdvance(db, actor, id)
	if err != nil {
		return "", err
	}
	if a.Status != model.AdvWaitingConfirm {
		return "", refuse("You already confirmed this.")
	}
	t := now()
	res := db.Model(&model.Advance{}).Where("id = ? AND person_id = ? AND status = ?", id, actor.ID, model.AdvWaitingConfirm).
		Updates(map[string]interface{}{"status": model.AdvOpen, "confirmed_at": t, "confirm_method": method, "confirm_lat": lat, "confirm_lng": lng})
	if res.Error != nil {
		return "", refuse("Your confirmation could not be saved, please try again.")
	}
	if res.RowsAffected == 0 {
		return "", refuse("You already confirmed this.")
	}
	audit(nil, actor, "advance_confirmed", fmt.Sprintf("%s confirmed receiving advance %d (%s)", personName(actor), id, method))
	notifyUser(a.CreatedByID, "An advance was confirmed", "A person confirmed receiving their advance.", "finance_advance", a.ID)
	return "Thank you. Your receipt is confirmed.", nil
}

// RetireMyAdvance is the person reporting what they spent and handing back the rest.
func RetireMyAdvance(actor userModel.Users, id uint, in RetireIn) (MyAdvance, error) {
	db := dbh()
	a, err := myAdvance(db, actor, id)
	if err != nil {
		return MyAdvance{}, err
	}
	if err := checkRetirable(a); err != nil {
		return MyAdvance{}, err
	}
	if _, err := submitRetirement(actor, a, in, false); err != nil {
		return MyAdvance{}, err
	}
	notifyHolders(db, "An advance report is waiting", "A person has reported on their advance. It is waiting for you.", "finance_advance", a.ID)
	db.First(&a, id)
	return myAdvanceView(db, a), nil
}

// ---------------------------------------------------------------- reminders

// reminderMilestone turns "days late" into the reminder number: due day (0), +3 days (3), +7 days (7), then
// every week (14, 21, ...). A milestone is sent once, even if the server was off on the exact day.
func reminderMilestone(daysLate int) int {
	switch {
	case daysLate < 0:
		return -1
	case daysLate < 3:
		return 0
	case daysLate < 7:
		return 3
	case daysLate < 14:
		return 7
	}
	return 7 + 7*((daysLate-7)/7)
}

// RunAdvanceReminders reminds the person who holds an unsettled advance that is due or late. The text never
// carries an amount. Returns how many reminders were sent.
func RunAdvanceReminders() int {
	db := dbh()
	day := today()
	var list []model.Advance
	db.Where("status IN ? AND due_on <= ?", []string{model.AdvWaitingConfirm, model.AdvOpen}, day).Find(&list)
	sent := 0
	for _, a := range list {
		m := reminderMilestone(daysBetween(a.DueOn, day))
		if m < 0 {
			continue
		}
		if _, ok := activeUser(db, a.PersonID); !ok {
			continue
		}
		// claim first: the unique (advance, milestone) row makes a second round (or a second server) skip it
		if err := db.Create(&model.AdvanceReminder{AdvanceID: a.ID, Milestone: m}).Error; err != nil {
			continue
		}
		notifyUser(a.PersonID, "A reminder from Finance", "You have an advance that needs your attention. Please open it in the app.", "finance_advance", a.ID)
		sent++
	}
	return sent
}
