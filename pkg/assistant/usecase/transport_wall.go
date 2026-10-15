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
	transportWallWords = regexp.MustCompile(`\btrans?p?ort\w*\b|\bdispatchers?\b|\bconductors?\b|\bfleet\b|\bvehicles?\b|\bbus\b|\bbuses\b`)
	transportWallNot   = regexp.MustCompile(`\b(teach|lesson|lessons|tutor|learn|walk me through|show me how)\b`)
)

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
