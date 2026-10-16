package usecase

// The protected Finance seat (owner decision 2026-10-16). The Admin must never be able to take the seat from a
// holder, put himself (or a puppet account) in it, or sign in as a holder to use it. The rules that live in the
// account code are here; the approval process itself is in the Finance module and reaches this code only through
// the small hooks in the users model (this package never imports Finance).
//
//   R1  one person cannot hold both Admin and Finance (an account that already does keeps working, but is flagged
//       by Finance).
//   R2  the Admin cannot change who holds the seat directly. He proposes; the holders approve. The only direct
//       grant is the very first one, when nobody holds the seat yet.
//   R6  the Admin cannot suspend, switch off, delete or take the role from a person who holds the seat.

import (
	"errors"

	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
	"github.com/ksf-service/utils/exception"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// SeatProtectedMessage is the plain sentence shown when something would take away a holder's seat.
const SeatProtectedMessage = "This person holds the protected Finance seat. A seat change needs the Finance holders' approval."

// AdminFinanceSplitMessage is shown when one person would hold both Admin and Finance.
const AdminFinanceSplitMessage = "The Admin and the Finance seat cannot be held by the same person."

// SeatNeedsApprovalMessage is shown when the Admin tries to seat someone directly while the seat has holders.
const SeatNeedsApprovalMessage = "The Finance seat can only be changed with the Finance holders' approval. Send them a proposal instead."

// The three refusals are "forbidden" errors, so the delete and edit screens show them as a plain 403 sentence.
var (
	ErrSeatProtected     = forbidden(SeatProtectedMessage)
	ErrAdminFinanceSplit = forbidden(AdminFinanceSplitMessage)
	ErrSeatNeedsApproval = forbidden(SeatNeedsApprovalMessage)
)

func roleIDNamed(tx *gorm.DB, name userModel.Role) (uint, bool) {
	var r userModel.Roles
	if err := tx.Where("name = ?", name).Limit(1).Find(&r).Error; err != nil || r.ID == 0 {
		return 0, false
	}
	return r.ID, true
}

// holdsFinanceSeat says whether the person still holds the Finance seat (a Finance role row on an account that is
// not deleted).
func holdsFinanceSeat(tx *gorm.DB, userID uint) bool {
	if userID == 0 {
		return false
	}
	var n int64
	tx.Table("user_roles").
		Joins("JOIN roles ON roles.id = user_roles.role_id").
		Joins("JOIN users ON users.id = user_roles.user_id AND users.deleted_at IS NULL").
		Where("roles.name = ? AND user_roles.user_id = ?", userModel.ROLE_FINANCE, userID).Count(&n)
	return n > 0
}

// HoldsFinanceSeat is the same question for other modules.
func HoldsFinanceSeat(userID uint) bool { return holdsFinanceSeat(database.GetDB(), userID) }

// lockedActiveFinanceHolders reads (and row-locks) the active holders, the same way the two-holder limit does.
func lockedActiveFinanceHolders(tx *gorm.DB, finRoleID uint) ([]uint, error) {
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&userModel.Roles{}, finRoleID).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	var holderIDs []uint
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Table("user_roles").Where("role_id = ?", finRoleID).Pluck("user_id", &holderIDs).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	if len(holderIDs) == 0 {
		return nil, nil
	}
	var active []userModel.Users
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
		Where("id IN ? AND deleted_at IS NULL AND (status = ? OR status = '' OR status IS NULL)", holderIDs, userModel.USER_STATUS_ACTIVE).
		Find(&active).Error; err != nil {
		return nil, exception.HandleDBError(err)
	}
	ids := make([]uint, 0, len(active))
	for _, u := range active {
		ids = append(ids, u.ID)
	}
	return ids, nil
}

// seatChange is what guardSeatRoleChange found out.
type seatChange struct {
	Bootstrap bool // the very first holder is being seated directly
	Kind      string
}

// guardSeatRoleChange decides whether a change of one person's account roles may go ahead. held and requested are
// the role ids the person holds now and will hold afterwards (a new account holds none now). Call it inside the
// caller's transaction, before the cap check. It returns what to tell Finance once the transaction is over.
func guardSeatRoleChange(tx *gorm.DB, held, requested map[uint]bool) (seatChange, error) {
	var ch seatChange
	finID, ok := roleIDNamed(tx, userModel.ROLE_FINANCE)
	if !ok {
		return ch, nil
	}
	adminID, _ := roleIDNamed(tx, userModel.ROLE_ADMIN)
	hasFin, wantsFin := held[finID], requested[finID]
	hasAdmin, wantsAdmin := adminID != 0 && held[adminID], adminID != 0 && requested[adminID]
	addsFin, dropsFin, addsAdmin := wantsFin && !hasFin, hasFin && !wantsFin, wantsAdmin && !hasAdmin

	if dropsFin {
		ch.Kind = userModel.SeatEventRefusedRemove
		return ch, ErrSeatProtected
	}
	if wantsFin && wantsAdmin && (addsFin || addsAdmin) {
		ch.Kind = userModel.SeatEventRefusedBoth
		return ch, ErrAdminFinanceSplit
	}
	if addsFin {
		holders, err := lockedActiveFinanceHolders(tx, finID)
		if err != nil {
			return ch, err
		}
		if len(holders) > 0 {
			ch.Kind = userModel.SeatEventRefusedGrant
			return ch, ErrSeatNeedsApproval
		}
		ch.Bootstrap = true
	}
	return ch, nil
}

// reportSeatRefusal tells Finance about a refused attempt (after the transaction, so a rolled-back change still
// leaves its trace). actor and target may be empty.
func reportSeatRefusal(err error, kind string, actor, target userModel.Users) {
	if err == nil || kind == "" {
		return
	}
	if errors.Is(err, ErrSeatProtected) || errors.Is(err, ErrAdminFinanceSplit) || errors.Is(err, ErrSeatNeedsApproval) {
		userModel.SeatEvent(kind, actor, target, "")
	}
}

// ProposeFinanceSeat is the Admin's only way to change who holds the seat once somebody holds it: it hands a
// proposal to Finance, which asks the holders. Nothing changes until they approve.
func ProposeFinanceSeat(actor userModel.Users, targetID uint, add bool, reason string) (string, error) {
	if !CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return "", Forbidden("Only an Admin can propose a Finance seat change.")
	}
	if userModel.SeatHooks.Propose == nil {
		return "", errors.New("Finance is not set up on this server")
	}
	return userModel.SeatHooks.Propose(actor, targetID, add, reason)
}

// FinanceSeatIsEmpty says whether nobody holds the seat (the Admin may then seat the first holder directly).
func FinanceSeatIsEmpty() bool {
	db := database.GetDB()
	finID, ok := roleIDNamed(db, userModel.ROLE_FINANCE)
	if !ok {
		return true
	}
	var n int64
	db.Table("user_roles").
		Joins("JOIN users ON users.id = user_roles.user_id AND users.deleted_at IS NULL AND (users.status = ? OR users.status = '' OR users.status IS NULL)", userModel.USER_STATUS_ACTIVE).
		Where("user_roles.role_id = ?", finID).Count(&n)
	return n == 0
}
