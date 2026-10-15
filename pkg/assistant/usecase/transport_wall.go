package usecase

// Transport is the transport team's business (owner decision, 2026-10-15). M&E has no access to anything transport,
// so an M&E person (with no Admin or transport role of their own) who asks the Assistant about transport gets ONE
// plain refusal. The Admin and the four transport roles are not affected. Lessons ("teach me ...") are left to the
// tutor, which already tells the person kindly that a lesson is not one of theirs.

import (
	"regexp"

	userModel "github.com/ksf-service/pkg/users/model"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"gorm.io/gorm"
)

const transportRefusal = "Transport is for the transport team."

var (
	// Only the plain transport words trigger the wall. "vehicle", "bus" and "fleet" are left out on purpose: an
	// Access Control vehicle log, an inventory vehicle or a bus stop in an incident are not transport business.
	transportWallWords = regexp.MustCompile(`\btrans?p?ort\w*\b|\bdispatchers?\b|\bconductors?\b`)
	// Words that say the sentence is about something else (a lesson, or another desk's work).
	transportWallNot = regexp.MustCompile(`\b(teach|lesson|lessons|tutor|learn|walk me through|show me how|blacklist|blacklisted|incidents?|budgets?|expenses?)\b`)
)

// transportWallApplies says whether an M&E-only person's sentence gets the transport refusal. A person who also holds
// Finance, Inventory or Secretariat is not walled off by it: those desks have their own work with similar words.
func transportWallApplies(actor userModel.Users, norm string) bool {
	if !monitoringOnly(actor) {
		return false
	}
	for _, r := range []userModel.Role{userModel.ROLE_FINANCE, userModel.ROLE_INVENTORY, userModel.ROLE_SECRETARIAT} {
		if userUsecase.CallerHasRole(actor, r) {
			return false
		}
	}
	return transportWallWords.MatchString(norm) && !transportWallNot.MatchString(norm)
}

// monitoringOnly: M&E and nothing else that opens transport (not Admin, no transport role).
func monitoringOnly(actor userModel.Users) bool {
	if !userUsecase.CallerHasRole(actor, userModel.ROLE_MONITORING) || userUsecase.CallerHasRole(actor, userModel.ROLE_ADMIN) {
		return false
	}
	for _, r := range userModel.TransportRoles {
		if userUsecase.CallerHasRole(actor, r) {
			return false
		}
	}
	return true
}

func monitoringOnlyWho(_ *gorm.DB, a userModel.Users) bool { return monitoringOnly(a) }

func init() {
	flows = append(flows, flowDef{
		ID: "me-transport-refused", Title: "Transport", Who: monitoringOnlyWho,
		Lookup: func(db *gorm.DB, a userModel.Users, f fields) (result, error) {
			return result{Messages: []string{transportRefusal}}, nil
		},
	})
}
