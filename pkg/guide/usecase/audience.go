package usecase

import (
	"github.com/ksf-service/config/database"
	userModel "github.com/ksf-service/pkg/users/model"
)

// Audiences returns the audiences a person belongs to (the same map the Guide uses to decide which
// guides they see) and whether they lead a team on a running operation. Other modules, such as the
// tutor, call it so they show a person the same role-specific content as the Guide does.
func Audiences(actor userModel.Users) (map[string]bool, bool, error) {
	c, err := loadContext(database.GetDB(), actor)
	if err != nil {
		return nil, false, err
	}
	return c.audience, c.isLead, nil
}
