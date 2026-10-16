package usecase

// "Make Kemi the finance steward" / "take the Finance role from Kemi" in the Admin's Assistant. The Finance seat is
// PROTECTED (owner decision 2026-10-16): the Admin cannot change who holds it. Once somebody holds the seat the
// Assistant sends a PROPOSAL to the holders (nothing changes until they approve) and says so plainly; it never
// tries to get round the rule. Only the very first holder, when nobody holds the seat, is seated directly.

import (
	"errors"

	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"gorm.io/gorm"
)

func admFinanceSeatSummary(f fields, name string) []string {
	if f["role_action"] == "revoke" {
		return []string{"Ask the Finance holders to take the Finance seat from " + name + ".",
			"The seat is protected: nothing changes until the other holder approves with their seat code. The request runs out after 7 days.",
			"I cannot take the seat away myself."}
	}
	if userUsecase.FinanceSeatIsEmpty() {
		return []string{"Seat " + name + " as the first Finance holder.",
			"Nobody holds the seat now, so this is done at once. The owner is told by email and " + name + " must choose a seat code before Finance opens.",
			"One person cannot be both Admin and Finance."}
	}
	return []string{"Ask the Finance holders to give the Finance seat to " + name + ".",
		"The seat is protected: nothing changes until every holder approves with their seat code. The request runs out after 7 days.",
		"One person cannot be both Admin and Finance. I cannot give the seat myself."}
}

func admFinanceSeat(db *gorm.DB, actor userModel.Users, f fields, uid uint, name string) (result, error) {
	revoke := f["role_action"] == "revoke"
	if !revoke {
		if err := userrepo.RequireActiveAccount(uid); err != nil {
			return result{}, err
		}
		if userUsecase.FinanceSeatIsEmpty() {
			var fin userModel.Roles
			if err := db.Where("name = ?", userModel.ROLE_FINANCE).First(&fin).Error; err != nil {
				return result{}, errors.New("the Finance role is not set up in the system yet")
			}
			ids := []uint{fin.ID}
			for _, r := range admHeldManaged(db, uid) {
				ids = append(ids, r.ID)
			}
			if err := userUsecase.UpdateUserRole(uid, ids, actor); err != nil {
				return result{}, err
			}
			return result{Messages: []string{"Done. " + name + " is the first Finance holder. They must choose their seat code before Finance opens."}}, nil
		}
	}
	msg, err := userUsecase.ProposeFinanceSeat(actor, uid, !revoke, "Sent by the Admin through the Assistant")
	if err != nil {
		return result{}, err
	}
	f["seat_proposed"] = "1"
	return result{Messages: []string{msg, "I have not changed anything yet. The seat stays as it is until the holders decide."}}, nil
}
