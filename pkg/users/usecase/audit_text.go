package usecase

import (
	"fmt"
	"strings"

	userModel "github.com/ksf-service/pkg/users/model"
)

// AuditPerson names a person the way audit entries do: "Grace Mensah (grace.m)".
// Falls back to "user #ID" when the record has no name.
func AuditPerson(u userModel.Users) string {
	return u.AuditName()
}

// profileChanges lists WHAT changed on an account, by field name. It never
// includes the new values (so no photo data or contact details end up in the
// log), except the account status, which is the important one to see.
func profileChanges(before, after userModel.Users) []string {
	var changed []string
	if before.Firstname != after.Firstname {
		changed = append(changed, "first name")
	}
	if before.Lastname != after.Lastname {
		changed = append(changed, "last name")
	}
	if before.Contact != after.Contact {
		changed = append(changed, "contact")
	}
	if before.Photo != after.Photo {
		changed = append(changed, "photo")
	}
	if before.Rank != after.Rank {
		changed = append(changed, "rank")
	}
	beforeEmail, afterEmail := "", ""
	if before.Email != nil {
		beforeEmail = *before.Email
	}
	if after.Email != nil {
		afterEmail = *after.Email
	}
	if beforeEmail != afterEmail {
		changed = append(changed, "email")
	}
	if before.Status != after.Status {
		changed = append(changed, fmt.Sprintf("status (%s to %s)", before.Status, after.Status))
	}
	return changed
}

// profileUpdateText is the audit sentence for an account edit.
func profileUpdateText(actor, target userModel.Users, changed []string) string {
	what := "nothing"
	if len(changed) > 0 {
		what = strings.Join(changed, ", ")
	}
	if actor.ID == target.ID {
		return fmt.Sprintf("%s edited their own profile: %s", AuditPerson(actor), what)
	}
	return fmt.Sprintf("%s edited the profile of %s: %s", AuditPerson(actor), AuditPerson(target), what)
}

// roleNamesText turns role IDs into "admin, monitoring_evaluation" (or "no
// Admin or M&E role") for the audit sentence, using the roles already loaded.
func roleNamesText(ids []uint, all []userModel.Roles) string {
	names := []string{}
	for _, id := range ids {
		for _, r := range all {
			if r.ID == id {
				names = append(names, string(r.Name))
			}
		}
	}
	if len(names) == 0 {
		return "no Admin or M&E role"
	}
	return strings.Join(names, ", ")
}
