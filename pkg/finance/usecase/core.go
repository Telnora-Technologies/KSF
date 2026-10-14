package usecase

// Finance core: who may use it, the append-only ledger, balances, month lock, receipt numbers, settings and
// Finance's own audit trail. Business rules live here and nowhere else.
//
// Who: ONLY people who hold the Finance role (the Faithful Steward, at most two). Not the Admin, not a Gideon,
// nobody else. Nobody else can ask, read or post. Every refusal is the same plain sentence.
//
// The ledger is append-only: this package has no function that updates or deletes a ledger line. A mistake is
// corrected with Reverse. Balances are always SUMS of lines.

import (
	"errors"
	"fmt"
	"math/rand"
	"strings"
	"sync"
	"time"

	mysqlDriver "github.com/go-sql-driver/mysql"
	"github.com/ksf-service/config/database"
	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// NotFinanceMessage is what everyone who is not a Finance holder (the Admin included) is told.
const NotFinanceMessage = "Only the Finance role can see this."

// ErrNotFinance is returned to anyone who does not hold the Finance role.
var ErrNotFinance = errors.New(NotFinanceMessage)

// UserError marks a refusal whose sentence is meant to be shown to the person as it is.
type UserError struct{ Msg string }

func (e UserError) Error() string { return e.Msg }

func refuse(msg string) error { return UserError{Msg: msg} }

func dbh() *gorm.DB { return database.GetDB() }

// wat is Nigerian time (UTC+1, no daylight saving).
var wat = time.FixedZone("WAT", 3600)

// now can be replaced by tests.
var now = time.Now

func today() string        { return now().In(wat).Format("2006-01-02") }
func currentMonth() string { return now().In(wat).Format("2006-01")[:7] }

// IsFinance: the person holds the Finance role.
func IsFinance(actor userModel.Users) bool {
	return userUsecase.CallerHasRole(actor, userModel.ROLE_FINANCE)
}

func requireFinance(actor userModel.Users) error {
	if !IsFinance(actor) {
		return ErrNotFinance
	}
	return nil
}

func personName(u userModel.Users) string {
	n := strings.TrimSpace(u.Firstname + " " + u.Lastname)
	if n == "" {
		n = u.UserName
	}
	return n
}

// audit writes Finance's own trail (inside the caller's transaction when tx is given). It never touches the
// shared audit log the Admin can read.
func audit(tx *gorm.DB, actor userModel.Users, action, details string) {
	if tx == nil {
		tx = dbh()
	}
	tx.Create(&model.Audit{UserID: actor.ID, UserName: personName(actor), Action: action, Details: details})
}

func trim(s string, n int) string {
	s = strings.TrimSpace(s)
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

func uptr(id uint) *uint {
	if id == 0 {
		return nil
	}
	return &id
}

// ---------------------------------------------------------------- dates and months

func parseDate(s string) (string, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return today(), nil
	}
	t, err := time.Parse("2006-01-02", s)
	if err != nil {
		return "", refuse("Write the date like 2026-10-31.")
	}
	d := t.Format("2006-01-02")
	if d > today() {
		return "", refuse("The date cannot be in the future.")
	}
	return d, nil
}

func validMonth(m string) bool {
	_, err := time.Parse("2006-01", m)
	return err == nil && len(m) == 7
}

func monthClosed(db *gorm.DB, month string) bool {
	var n int64
	db.Model(&model.MonthStatus{}).Where("month = ? AND status = ?", month, model.MonthClosed).Count(&n)
	return n > 0
}

// ---------------------------------------------------------------- settings

var settingDefaults = map[string]int64{
	"receipt_days_large":           3,       // days to bring a receipt for a large payment
	"receipt_days_small":           7,       // days for a small payment
	"receipt_large_threshold_kobo": 2000000, // a payment of this size or more is "large" (N20,000)
}

func settingValue(db *gorm.DB, key string) int64 {
	var rows []model.Setting
	db.Where("`key` = ?", key).Limit(1).Find(&rows)
	if len(rows) == 1 {
		s := rows[0]
		var v int64
		if _, err := fmt.Sscan(s.Value, &v); err == nil {
			return v
		}
	}
	return settingDefaults[key]
}

// GetSettings returns every setting with its current value.
func GetSettings(actor userModel.Users) (map[string]int64, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	out := map[string]int64{}
	for k := range settingDefaults {
		out[k] = settingValue(dbh(), k)
	}
	return out, nil
}

// SaveSettings changes some settings (only the Steward does this).
func SaveSettings(actor userModel.Users, in map[string]int64) (map[string]int64, error) {
	if err := requireFinance(actor); err != nil {
		return nil, err
	}
	for k, v := range in {
		if _, ok := settingDefaults[k]; !ok {
			return nil, refuse("I do not know the setting " + trim(k, 40) + ".")
		}
		switch k {
		case "receipt_days_large", "receipt_days_small":
			if v < 1 || v > 90 {
				return nil, refuse("Days must be between 1 and 90.")
			}
		case "receipt_large_threshold_kobo":
			if v < 0 || v > int64(MaxKobo) {
				return nil, refuse("That size is not valid.")
			}
		}
	}
	db := dbh()
	for k, v := range in {
		s := model.Setting{Key: k, Value: fmt.Sprint(v)}
		if err := db.Save(&s).Error; err != nil {
			return nil, err
		}
		audit(nil, actor, "setting", fmt.Sprintf("changed %s to %d", k, v))
	}
	return GetSettings(actor)
}

// ---------------------------------------------------------------- balances

type sumRow struct{ S int64 }

func balanceOf(db *gorm.DB, accountID uint) int64 {
	var r sumRow
	db.Model(&model.LedgerEntry{}).
		Select("COALESCE(SUM(CASE WHEN direction = 'in' THEN amount_kobo ELSE -amount_kobo END), 0) AS s").
		Where("account_id = ?", accountID).Scan(&r)
	return r.S
}

func balanceBefore(db *gorm.DB, accountID uint, month string, inclusive bool) int64 {
	var r sumRow
	op := "<"
	if inclusive {
		op = "<="
	}
	db.Model(&model.LedgerEntry{}).
		Select("COALESCE(SUM(CASE WHEN direction = 'in' THEN amount_kobo ELSE -amount_kobo END), 0) AS s").
		Where("account_id = ? AND month "+op+" ?", accountID, month).Scan(&r)
	return r.S
}

// ---------------------------------------------------------------- the one place a ledger line is written

type lineIn struct {
	AccountID            uint
	Direction            string
	Amount               Kobo
	Kind                 string
	CategoryID           *uint
	ProjectID            *uint
	OperationID          *uint
	Counterparty         string
	Method               string
	Reference            string
	Note                 string
	ReceiptNumber        string
	RestrictedCategoryID *uint
	RestrictedProjectID  *uint
	ReversesID           *uint
	GroupID              string
	OccurredOn           string
}

// insertLine appends one line inside tx. It checks the month is open, the account exists, and an outgoing line
// never takes the account below zero. This is the ONLY function that writes to fin_ledger.
func insertLine(tx *gorm.DB, actor userModel.Users, in lineIn) (model.LedgerEntry, error) {
	if in.Amount <= 0 || in.Amount > MaxKobo {
		return model.LedgerEntry{}, refuse("The amount must be more than zero.")
	}
	var acct model.Account
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&acct, in.AccountID).Error; err != nil {
		return model.LedgerEntry{}, refuse("That account was not found.")
	}
	if !acct.Active && in.Kind != model.LineReversal {
		return model.LedgerEntry{}, refuse("That account is switched off.")
	}
	month := in.OccurredOn[:7]
	if monthClosed(tx, month) {
		noteClosedAttempt(actor, in.OccurredOn)
		return model.LedgerEntry{}, refuse("That date is in a month that has been closed (" + month + "). Use a date in the open month.")
	}
	if in.Direction == model.DirOut {
		bal := balanceOf(tx, acct.ID)
		if bal-int64(in.Amount) < 0 {
			return model.LedgerEntry{}, refuse(fmt.Sprintf("That would take %s below zero. It has %s now.", acct.Name, Kobo(bal).Format()))
		}
	}
	e := model.LedgerEntry{
		AccountID: acct.ID, Direction: in.Direction, AmountKobo: int64(in.Amount), Currency: "NGN", Kind: in.Kind,
		CategoryID: in.CategoryID, ProjectID: in.ProjectID, OperationID: in.OperationID,
		Counterparty: trim(in.Counterparty, 120), Method: in.Method, Reference: trim(in.Reference, 80), Note: trim(in.Note, 255),
		ReceiptNumber: in.ReceiptNumber, RestrictedCategoryID: in.RestrictedCategoryID, RestrictedProjectID: in.RestrictedProjectID,
		ReversesID: in.ReversesID, GroupID: in.GroupID, Month: month, OccurredOn: in.OccurredOn,
		CreatedByID: actor.ID, CreatedByName: personName(actor),
	}
	if err := tx.Create(&e).Error; err != nil {
		if in.ReversesID != nil {
			return model.LedgerEntry{}, refuse("That entry has already been reversed.")
		}
		return model.LedgerEntry{}, err
	}
	return e, nil
}

// ---------------------------------------------------------------- transactions and refused back-dating

type closedAttempt struct {
	userID uint
	name   string
	date   string
}

var (
	attemptsMu      sync.Mutex
	pendingAttempts []closedAttempt
)

// noteClosedAttempt remembers that someone tried to write a line into a closed month. The refused request's
// transaction is rolled back, so the note is written to Finance's own audit trail just after it (flushAttempts).
func noteClosedAttempt(actor userModel.Users, date string) {
	attemptsMu.Lock()
	defer attemptsMu.Unlock()
	if len(pendingAttempts) < 200 {
		pendingAttempts = append(pendingAttempts, closedAttempt{userID: actor.ID, name: personName(actor), date: date})
	}
}

func flushAttempts(db *gorm.DB) {
	attemptsMu.Lock()
	list := pendingAttempts
	pendingAttempts = nil
	attemptsMu.Unlock()
	for _, a := range list {
		db.Create(&model.Audit{UserID: a.userID, UserName: a.name, Action: "closed_month_attempt",
			Details: "tried to enter a line dated " + a.date + " in a month that is closed"})
	}
}

// finTx runs fn in a transaction and then records any refused back-dating attempts in Finance's own trail.
func finTx(db *gorm.DB, fn func(tx *gorm.DB) error) error {
	var err error
	for attempt := 0; attempt < 12; attempt++ {
		err = db.Transaction(fn)
		if !isRetryableDBError(err) {
			break
		}
		// MySQL rolled the whole transaction back because two requests wanted the same rows at once
		// (a deadlock or a lock wait that ran out). Nothing was saved, so run it again after a short,
		// slightly different pause for each request.
		time.Sleep(time.Duration(5+rand.Intn(25*(attempt+1))) * time.Millisecond)
	}
	flushAttempts(db)
	return err
}

// isRetryableDBError is true for MySQL's "deadlock found" (1213) and "lock wait timeout" (1205): the whole
// transaction was rolled back and is safe to run again.
func isRetryableDBError(err error) bool {
	var me *mysqlDriver.MySQLError
	if errors.As(err, &me) {
		return me.Number == 1213 || me.Number == 1205
	}
	return false
}

// ---------------------------------------------------------------- receipt numbers

// nextReceiptNumber gives the next printable number for the year, e.g. KSF-2026-0001. It runs inside the
// caller's transaction; a clash with a simultaneous request is caught by the unique index and retried.
func nextReceiptNumber(tx *gorm.DB) (string, error) {
	year := now().In(wat).Year()
	for attempt := 0; attempt < 8; attempt++ {
		var r sumRow
		// A locking read sees the newest committed number (not an older snapshot) and makes a simultaneous
		// request wait its turn.
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Model(&model.ReceiptNumber{}).Select("COALESCE(MAX(seq), 0) AS s").Where("year = ?", year).Scan(&r).Error; err != nil {
			return "", err // a deadlock rolls the whole transaction back: finTx runs it again
		}
		seq := int(r.S) + 1
		rn := model.ReceiptNumber{Year: year, Seq: seq, Number: fmt.Sprintf("KSF-%d-%04d", year, seq)}
		sp := fmt.Sprintf("rn%d", attempt)
		tx.SavePoint(sp)
		err := tx.Create(&rn).Error
		if err == nil {
			return rn.Number, nil
		}
		if isRetryableDBError(err) {
			return "", err
		}
		tx.RollbackTo(sp)
	}
	return "", errors.New("could not number the receipt, please try again")
}
