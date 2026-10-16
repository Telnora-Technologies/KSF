package usecase

// The protected Finance seat, part 4: leaving the seat, and the safety nets.
//
// Four ways a seat becomes empty, none of them in the Admin's hands:
//   (a) STEP DOWN: a holder hands over their own seat (seat code needed). It is empty at once.
//   (b) REMOVE THE OTHER HOLDER: with two holders, one can remove the other (left, unreachable, deceased) with their
//       seat code and a reason. Immediate; both are told; the owner is emailed.
//   (c) BREAK-GLASS: when no holder can act, the owner runs scripts/finance_vacate_seat.sql on the database. The
//       next background round tells the holders and emails the owner (ScanBreakGlass). VacateSeat does the same
//       steps in Go (used by the tests; the SQL file is the real tool).
//   (d) A seat change the holders approved (seat_proposals.go).
// After a seat is empty the Admin may disable or delete the departed person's account as usual, and a new holder
// is seated by the same rules (the very first holder directly, the next ones by approval).

import (
	"fmt"
	"strings"

	"github.com/ksf-service/pkg/finance/model"
	userModel "github.com/ksf-service/pkg/users/model"
	"gorm.io/gorm"
)

// StepDown: "Hand over my seat".
func StepDown(actor userModel.Users, code string) (SeatResult, error) {
	if err := requireFinance(actor); err != nil {
		return SeatResult{}, err
	}
	if err := verifySeatCode(actor, code); err != nil {
		return SeatResult{}, err
	}
	db := dbh()
	var before []holderRow
	err := finTx(db, func(tx *gorm.DB) error {
		holders, err := lockedHolders(tx)
		if err != nil {
			return err
		}
		before = holders
		if !isHolderIn(holders, actor.ID) {
			return refuse("You do not hold the Finance seat.")
		}
		if err := removeSeat(tx, actor.ID); err != nil {
			return err
		}
		audit(tx, actor, "seat_step_down", personName(actor)+" handed over their Finance seat.")
		voidStale(tx)
		return nil
	})
	if err != nil {
		return SeatResult{}, err
	}
	announce(db, before, alertSpec{Subject: "a holder handed over their seat", Text: personName(actor) + " handed over their Finance seat."})
	msg := "Your seat is handed over. You no longer have Finance."
	if len(before) == 1 {
		msg += " The seat is now empty. The Admin can seat a new holder."
	}
	return SeatResult{Message: msg, Done: true}, nil
}

// RemoveOtherHolder: one holder removes the other (seat code and a reason needed).
func RemoveOtherHolder(actor userModel.Users, targetID uint, code, reason string) (SeatResult, error) {
	if err := requireFinance(actor); err != nil {
		return SeatResult{}, err
	}
	reason = trim(reason, 255)
	if n := len([]rune(reason)); n < 3 {
		return SeatResult{}, refuse("Write a short reason (at least 3 letters). It is kept on record.")
	}
	if targetID == actor.ID {
		return SeatResult{}, refuse("To leave the seat yourself, use Hand over my seat.")
	}
	if err := verifySeatCode(actor, code); err != nil {
		return SeatResult{}, err
	}
	db := dbh()
	var before []holderRow
	var tname string
	err := finTx(db, func(tx *gorm.DB) error {
		holders, err := lockedHolders(tx)
		if err != nil {
			return err
		}
		before = holders
		if !isHolderIn(holders, actor.ID) {
			return refuse("You do not hold the Finance seat.")
		}
		var target *holderRow
		for i := range holders {
			if holders[i].ID == targetID {
				target = &holders[i]
			}
		}
		if target == nil {
			return refuse("That person does not hold the Finance seat.")
		}
		tname = target.name()
		if err := removeSeat(tx, targetID); err != nil {
			return err
		}
		audit(tx, actor, "seat_removed_other", fmt.Sprintf("%s removed %s from the Finance seat. Reason: %s", personName(actor), tname, reason))
		voidStale(tx)
		return nil
	})
	if err != nil {
		return SeatResult{}, err
	}
	announce(db, before, alertSpec{Subject: "a holder removed the other holder", Also: []uint{targetID},
		Text: fmt.Sprintf("%s removed %s from the Finance seat. Reason: %s", personName(actor), tname, reason)})
	return SeatResult{Message: tname + " no longer holds the Finance seat.", Done: true}, nil
}

// VacateSeat is the break-glass in Go: the same steps scripts/finance_vacate_seat.sql takes. It removes the Finance
// role from the person, clears their seat code and Finance phone, ends proposals about them and writes a
// break_glass line in the trail. It needs no seat code (that is the point: nobody could give one).
func VacateSeat(userID uint, reason string) error {
	db := dbh()
	return finTx(db, func(tx *gorm.DB) error {

		if err := removeSeat(tx, userID); err != nil {
			return err
		}
		if err := tx.Model(&model.SeatProposal{}).Where("target_id = ? AND status = ?", userID, model.ProposalPending).
			Updates(map[string]interface{}{"status": model.ProposalVoid, "decided_at": now(), "note": "The owner vacated the seat."}).Error; err != nil {
			return err
		}
		// Same shape as the SQL script: the audit line carries the departed holder's id, the reason is the details.
		tx.Create(&model.Audit{UserID: userID, UserName: "Owner (server)", Action: "break_glass", Details: trim(reason, 200)})
		voidStale(tx)
		return nil
	})
}

// ScanBreakGlass finds break-glass lines written by the owner's SQL script and tells the holders and the owner
// (once per line). It is part of the background round.
func ScanBreakGlass() int {
	db := dbh()
	var rows []model.Audit
	db.Where("action = ?", "break_glass").Order("id").Limit(50).Find(&rows)
	n := 0
	for _, a := range rows {
		claim := model.JobRun{Job: fmt.Sprintf("bg%d", a.ID), Day: today(), At: now()}
		var seen int64
		db.Model(&model.JobRun{}).Where("job = ?", claim.Job).Count(&seen)
		if seen > 0 {
			continue
		}
		if err := db.Create(&claim).Error; err != nil {
			continue
		}
		who := "a holder"
		if u, ok := userByID(db, a.UserID); ok {
			who = personName(u)
		}
		announce(db, financeHolders(db), alertSpec{Subject: "break-glass was used on the Finance seat",
			Text: fmt.Sprintf("The owner emptied the Finance seat of %s from the server. Reason: %s", who, strings.TrimSpace(a.Details))})
		n++
	}
	return n
}
