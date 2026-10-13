package usecase

// Accounts, categories and projects. None of them is ever deleted: they are switched off.

import (
	"strings"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// ---------------------------------------------------------------- accounts

type AccountView struct {
	model.Account
	BalanceKobo int64  `json:"balance_kobo"`
	Balance     string `json:"balance"`
}

func accountView(db *gorm.DB, a model.Account) AccountView {
	b := balanceOf(db, a.ID)
	return AccountView{Account: a, BalanceKobo: b, Balance: Kobo(b).Format()}
}

// ListAccounts returns the accounts with their balances (computed from the ledger).
func ListAccounts(actor userModel.Users, includeInactive bool) ([]AccountView, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	db := dbh()
	var list []model.Account
	q := db.Order("id")
	if !includeInactive {
		q = q.Where("active = ?", true)
	}
	q.Find(&list)
	out := make([]AccountView, 0, len(list))
	for _, a := range list {
		out = append(out, accountView(db, a))
	}
	return out, nil
}

type CreateAccountIn struct {
	Name           string `json:"name"`
	Type           string `json:"type"` // cash | bank | petty | fund
	OpeningBalance Amount `json:"opening_balance"`
	OpeningDate    string `json:"opening_date"`
}

func validAccountType(t string) bool {
	switch t {
	case model.AccountCash, model.AccountBank, model.AccountPetty, model.AccountFund:
		return true
	}
	return false
}

// CreateAccount makes an account. A starting balance becomes an "opening" ledger line, never a stored number.
func CreateAccount(actor userModel.Users, in CreateAccountIn) (AccountView, error) {
	if err := requireFinance(actor); err != nil {
		return AccountView{}, err
	}
	name := trim(in.Name, 80)
	if len([]rune(name)) < 2 {
		return AccountView{}, refuse("Give the account a name (at least 2 letters).")
	}
	if !validAccountType(in.Type) {
		return AccountView{}, refuse("The account type must be cash, bank, petty or fund.")
	}
	var opening Kobo
	if in.OpeningBalance.Err != "" {
		return AccountView{}, refuse(in.OpeningBalance.Err)
	}
	if in.OpeningBalance.Set {
		opening = in.OpeningBalance.Kobo
	}
	date, err := parseDate(in.OpeningDate)
	if err != nil {
		return AccountView{}, err
	}
	db := dbh()
	var n int64
	db.Model(&model.Account{}).Where("LOWER(name) = ?", strings.ToLower(name)).Count(&n)
	if n > 0 {
		return AccountView{}, refuse("There is already an account with that name.")
	}
	var acct model.Account
	err = db.Transaction(func(tx *gorm.DB) error {
		acct = model.Account{Name: name, Type: in.Type, Currency: "NGN", Active: true}
		if err := tx.Create(&acct).Error; err != nil {
			return err
		}
		if opening > 0 {
			if _, err := insertLine(tx, actor, lineIn{AccountID: acct.ID, Direction: model.DirIn, Amount: opening,
				Kind: model.LineOpening, Note: "Opening balance", OccurredOn: date}); err != nil {
				return err
			}
		}
		audit(tx, actor, "account_created", "created the account "+name+" ("+in.Type+") with opening balance "+opening.Format())
		return nil
	})
	if err != nil {
		return AccountView{}, err
	}
	return accountView(db, acct), nil
}

type UpdateAccountIn struct {
	Name   *string `json:"name"`
	Active *bool   `json:"active"`
}

// UpdateAccount renames an account or switches it off/on. An account that still holds money cannot be switched off.
func UpdateAccount(actor userModel.Users, id uint, in UpdateAccountIn) (AccountView, error) {
	if err := requireFinance(actor); err != nil {
		return AccountView{}, err
	}
	db := dbh()
	var a model.Account
	if err := db.First(&a, id).Error; err != nil {
		return AccountView{}, refuse("That account was not found.")
	}
	changes := map[string]interface{}{}
	if in.Name != nil {
		name := trim(*in.Name, 80)
		if len([]rune(name)) < 2 {
			return AccountView{}, refuse("Give the account a name (at least 2 letters).")
		}
		var n int64
		db.Model(&model.Account{}).Where("LOWER(name) = ? AND id <> ?", strings.ToLower(name), id).Count(&n)
		if n > 0 {
			return AccountView{}, refuse("There is already an account with that name.")
		}
		changes["name"] = name
	}
	if in.Active != nil && *in.Active != a.Active {
		if !*in.Active && balanceOf(db, id) != 0 {
			return AccountView{}, refuse("Move the money out of this account first. It cannot be switched off while it holds money.")
		}
		changes["active"] = *in.Active
	}
	if len(changes) > 0 {
		if err := db.Model(&model.Account{}).Where("id = ?", id).Updates(changes).Error; err != nil {
			return AccountView{}, err
		}
		audit(nil, actor, "account_changed", "changed the account "+a.Name)
	}
	db.First(&a, id)
	return accountView(db, a), nil
}

// ---------------------------------------------------------------- categories

type CategoryIn struct {
	Name   string  `json:"name"`
	Kind   string  `json:"kind"` // income | expense
	Active *bool   `json:"active"`
	Rename *string `json:"-"`
}

func ListCategories(actor userModel.Users, kind string, includeInactive bool) ([]model.Category, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	var list []model.Category
	q := dbh().Order("kind, name")
	if kind != "" {
		q = q.Where("kind = ?", kind)
	}
	if !includeInactive {
		q = q.Where("active = ?", true)
	}
	q.Find(&list)
	return list, nil
}

func CreateCategory(actor userModel.Users, in CategoryIn) (model.Category, error) {
	if err := requireFinance(actor); err != nil {
		return model.Category{}, err
	}
	name := trim(in.Name, 80)
	if len([]rune(name)) < 2 {
		return model.Category{}, refuse("Give the category a name (at least 2 letters).")
	}
	if in.Kind != model.KindIncomeCat && in.Kind != model.KindExpenseCat {
		return model.Category{}, refuse("The category kind must be income or expense.")
	}
	db := dbh()
	var n int64
	db.Model(&model.Category{}).Where("LOWER(name) = ? AND kind = ?", strings.ToLower(name), in.Kind).Count(&n)
	if n > 0 {
		return model.Category{}, refuse("There is already a category with that name.")
	}
	c := model.Category{Name: name, Kind: in.Kind, Active: true}
	if err := db.Create(&c).Error; err != nil {
		return model.Category{}, err
	}
	audit(nil, actor, "category_created", "created the "+in.Kind+" category "+name)
	return c, nil
}

// UpdateCategory renames a category and/or switches it off. (Name empty = keep.)
func UpdateCategory(actor userModel.Users, id uint, name string, active *bool) (model.Category, error) {
	if err := requireFinance(actor); err != nil {
		return model.Category{}, err
	}
	db := dbh()
	var c model.Category
	if err := db.First(&c, id).Error; err != nil {
		return model.Category{}, refuse("That category was not found.")
	}
	changes := map[string]interface{}{}
	if strings.TrimSpace(name) != "" {
		nm := trim(name, 80)
		if len([]rune(nm)) < 2 {
			return model.Category{}, refuse("Give the category a name (at least 2 letters).")
		}
		var n int64
		db.Model(&model.Category{}).Where("LOWER(name) = ? AND kind = ? AND id <> ?", strings.ToLower(nm), c.Kind, id).Count(&n)
		if n > 0 {
			return model.Category{}, refuse("There is already a category with that name.")
		}
		changes["name"] = nm
	}
	if active != nil {
		changes["active"] = *active
	}
	if len(changes) > 0 {
		db.Model(&model.Category{}).Where("id = ?", id).Updates(changes)
		audit(nil, actor, "category_changed", "changed the category "+c.Name)
	}
	db.First(&c, id)
	return c, nil
}

// ---------------------------------------------------------------- projects

type ProjectIn struct {
	Name        string `json:"name"`
	StartOn     string `json:"start_on"`
	EndOn       string `json:"end_on"`
	OperationID uint   `json:"operation_id"`
	Note        string `json:"note"`
	Active      *bool  `json:"active"`
}

func operationExists(db *gorm.DB, id uint) bool {
	var n int64
	if err := db.Table("operations").Where("id = ?", id).Count(&n).Error; err != nil {
		return false
	}
	return n > 0
}

func cleanOptionalDate(s string) (string, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return "", nil
	}
	d, err := parseDateAny(s)
	return d, err
}

func ListProjects(actor userModel.Users, includeInactive bool) ([]model.Project, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	var list []model.Project
	q := dbh().Order("name")
	if !includeInactive {
		q = q.Where("active = ?", true)
	}
	q.Find(&list)
	return list, nil
}

func CreateProject(actor userModel.Users, in ProjectIn) (model.Project, error) {
	if err := requireFinance(actor); err != nil {
		return model.Project{}, err
	}
	name := trim(in.Name, 120)
	if len([]rune(name)) < 2 {
		return model.Project{}, refuse("Give the project a name (at least 2 letters).")
	}
	start, err := cleanOptionalDate(in.StartOn)
	if err != nil {
		return model.Project{}, err
	}
	end, err := cleanOptionalDate(in.EndOn)
	if err != nil {
		return model.Project{}, err
	}
	if start != "" && end != "" && end < start {
		return model.Project{}, refuse("The end date cannot be before the start date.")
	}
	db := dbh()
	var n int64
	db.Model(&model.Project{}).Where("LOWER(name) = ?", strings.ToLower(name)).Count(&n)
	if n > 0 {
		return model.Project{}, refuse("There is already a project with that name.")
	}
	p := model.Project{Name: name, StartOn: start, EndOn: end, Note: trim(in.Note, 255), Active: true}
	if in.OperationID != 0 {
		if !operationExists(db, in.OperationID) {
			return model.Project{}, refuse("That operation was not found.")
		}
		p.OperationID = uptr(in.OperationID)
	}
	if err := db.Create(&p).Error; err != nil {
		return model.Project{}, err
	}
	audit(nil, actor, "project_created", "created the project "+name)
	return p, nil
}

func UpdateProject(actor userModel.Users, id uint, in ProjectIn) (model.Project, error) {
	if err := requireFinance(actor); err != nil {
		return model.Project{}, err
	}
	db := dbh()
	var p model.Project
	if err := db.First(&p, id).Error; err != nil {
		return model.Project{}, refuse("That project was not found.")
	}
	changes := map[string]interface{}{}
	if strings.TrimSpace(in.Name) != "" {
		nm := trim(in.Name, 120)
		if len([]rune(nm)) < 2 {
			return model.Project{}, refuse("Give the project a name (at least 2 letters).")
		}
		var n int64
		db.Model(&model.Project{}).Where("LOWER(name) = ? AND id <> ?", strings.ToLower(nm), id).Count(&n)
		if n > 0 {
			return model.Project{}, refuse("There is already a project with that name.")
		}
		changes["name"] = nm
	}
	if in.StartOn != "" {
		d, err := cleanOptionalDate(in.StartOn)
		if err != nil {
			return model.Project{}, err
		}
		changes["start_on"] = d
	}
	if in.EndOn != "" {
		d, err := cleanOptionalDate(in.EndOn)
		if err != nil {
			return model.Project{}, err
		}
		changes["end_on"] = d
	}
	if in.Note != "" {
		changes["note"] = trim(in.Note, 255)
	}
	if in.OperationID != 0 {
		if !operationExists(db, in.OperationID) {
			return model.Project{}, refuse("That operation was not found.")
		}
		changes["operation_id"] = in.OperationID
	}
	if in.Active != nil {
		changes["active"] = *in.Active
	}
	if len(changes) > 0 {
		db.Model(&model.Project{}).Where("id = ?", id).Updates(changes)
		audit(nil, actor, "project_changed", "changed the project "+p.Name)
	}
	db.First(&p, id)
	return p, nil
}
