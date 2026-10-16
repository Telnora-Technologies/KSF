package usecase

// Slice A, people: change a user's phone, email or status; grant or take away one permanent role; reset
// a person's registered check-in phone.

import (
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/ksf-service/pkg/assistant/model"
	attendanceModel "github.com/ksf-service/pkg/attendance/model"
	attendanceUsecase "github.com/ksf-service/pkg/attendance/usecase"
	userModel "github.com/ksf-service/pkg/users/model"
	userrepo "github.com/ksf-service/pkg/users/repository"
	userUsecase "github.com/ksf-service/pkg/users/usecase"
	"gorm.io/gorm"
)

// admUser reads any account (active or not) by id.
func admUser(db *gorm.DB, id string) (userModel.Users, bool) {
	n, ok := num(id)
	if !ok {
		return userModel.Users{}, false
	}
	var u userModel.Users
	if err := db.First(&u, n).Error; err != nil {
		return userModel.Users{}, false
	}
	return u, true
}

func admUserName(db *gorm.DB, id string) string {
	if u, ok := admUser(db, id); ok {
		if n := strings.TrimSpace(u.Firstname + " " + u.Lastname); n != "" {
			return fmt.Sprintf("%s (%s)", n, u.UserName)
		}
		return u.UserName
	}
	return "that person"
}

func admHasRole(db *gorm.DB, userID uint, role userModel.Role) bool {
	var n int64
	db.Table("user_roles").Joins("JOIN roles ON roles.id = user_roles.role_id").
		Where("user_roles.user_id = ? AND roles.name = ?", userID, string(role)).Count(&n)
	return n > 0
}

// ---------------------------------------------------------------- change a user's phone, email or status

// admTargetUser is the account the edit is about: the searched person, or the picked suspended account.
func admTargetUser(f fields) string {
	if f["edit_action"] == "activate" {
		return f["account"]
	}
	return f["person"]
}

var admPhoneRe = regexp.MustCompile(`^\+?[0-9][0-9 ()\-]{5,24}$`)

func admEditUserWarnings(db *gorm.DB, f fields) []string {
	u, ok := admUser(db, admTargetUser(f))
	if !ok {
		return nil
	}
	name := admUserName(db, admTargetUser(f))
	var out []string
	switch f["edit_action"] {
	case "suspend":
		if u.Status == userModel.USER_STATUS_SUSPENDED || u.Status == userModel.USER_STATUS_INACTIVE {
			out = append(out, name+" is already "+u.Status+", so nothing will change.")
		}
		if actorOf(f).ID == u.ID {
			out = append(out, "That is your own account. You cannot suspend yourself, so this will be refused.")
		}
		if admHasRole(db, u.ID, userModel.ROLE_ADMIN) {
			out = append(out, name+" is an Admin. If they are the last active Admin this will be refused.")
		}
		var n int64
		db.Table("special_role_assignments s").Joins("JOIN operations o ON o.id = s.operation_id").
			Where("s.user_id = ? AND o.status IN ?", u.ID, []string{"active", "scheduled"}).Count(&n)
		if n > 0 {
			out = append(out, fmt.Sprintf("%s is on the roster of %d running or scheduled operation(s). They stay on the roster but cannot work until you activate them again.", name, n))
		}
	case "activate":
		if u.IsActive() {
			out = append(out, name+" is already active, so nothing will change.")
		}
	case "phone":
		if u.Contact == "" {
			out = append(out, name+" has no phone number saved yet.")
		}
	}
	return out
}

func init() {
	choiceSynonyms["edit_action"] = map[string][]string{
		"phone":    {"phone", "phone number", "number", "contact"},
		"email":    {"email", "mail"},
		"suspend":  {"suspend", "block", "lock", "disable", "deactivate"},
		"activate": {"unsuspend", "activate", "reactivate", "unblock", "unlock", "enable", "restore"},
	}
	admRegister("adm-edit-user", admEditUserWarnings)
	flows = append(flows, flowDef{
		ID: "adm-edit-user", Title: "Change a user's phone, email or suspend them",
		Keywords: []string{"edit user", "edit a user", "update user", "update a user", "change phone number", "change phone", "update phone", "update phone number", "change contact", "change email", "update email", "change users phone", "change users email", "suspend user", "suspend a user", "suspend account", "suspend someone", "unsuspend", "unsuspend user", "activate user", "reactivate user", "reactivate account", "activate account", "block user", "deactivate user"},
		Fields: []fieldDef{
			{Key: "edit_action", Kind: model.KindChoice, Prompt: "What do you want to do?", Options: fixedOptions(
				model.Option{Value: "phone", Label: "Change their phone number"},
				model.Option{Value: "email", Label: "Change their email"},
				model.Option{Value: "suspend", Label: "Suspend the account"},
				model.Option{Value: "activate", Label: "Activate a suspended account"}),
				Why: "Only contact details and the active or suspended status are changed here. Names and ranks are never touched by the Assistant."},
			{Key: "person", Kind: model.KindPerson, Prompt: "Whose account? Type a name to search.", When: func(f fields) bool { return f["edit_action"] != "activate" }},
			{Key: "account", Kind: model.KindChoice, Prompt: "Which suspended account?", When: func(f fields) bool { return f["edit_action"] == "activate" },
				Options: func(db *gorm.DB, f fields) []model.Option {
					var raw []struct {
						ID        uint
						Firstname string
						Lastname  string
						UserName  string
						Status    string
					}
					db.Table("users").Select("id, firstname, lastname, user_name, status").
						Where("deleted_at IS NULL AND status IN ?", []string{userModel.USER_STATUS_SUSPENDED, userModel.USER_STATUS_INACTIVE}).
						Order("firstname ASC").Limit(30).Scan(&raw)
					out := make([]model.Option, 0, len(raw))
					for _, r := range raw {
						out = append(out, model.Option{Value: idText(r.ID), Label: personRow{ID: r.ID, Firstname: r.Firstname, Lastname: r.Lastname, UserName: r.UserName}.label() + " - " + r.Status})
					}
					return out
				}},
			{Key: "new_phone", Kind: model.KindText, Prompt: "What is the new phone number?", When: admWhatEdit("phone"),
				Check: func(db *gorm.DB, v string, f fields) (string, error) {
					v = strings.TrimSpace(v)
					if !admPhoneRe.MatchString(v) {
						return "", errors.New("That does not look like a phone number. Use digits, and a + at the start if it has a country code.")
					}
					return v, nil
				}},
			{Key: "new_email", Kind: model.KindText, Prompt: "What is the new email address?", When: admWhatEdit("email"),
				Check: func(db *gorm.DB, v string, f fields) (string, error) {
					v = strings.TrimSpace(v)
					if v == "" {
						return "", errors.New("Please type the email address.")
					}
					if err := userModel.CheckEmail(v); err != nil {
						return "", err
					}
					if len(v) > 191 {
						return "", errors.New("That email is too long.")
					}
					return v, nil
				}},
			{Key: "reason", Kind: model.KindText, Prompt: "Why are you suspending them? (optional, kept in the record)", Optional: true, SkipLabel: "No reason", When: admWhatEdit("suspend"),
				Check: checkName(200, "reason")},
		},
		Summary: func(db *gorm.DB, f fields) []string {
			name := admUserName(db, admTargetUser(f))
			switch f["edit_action"] {
			case "phone":
				old := "none"
				if u, ok := admUser(db, f["person"]); ok && u.Contact != "" {
					old = u.Contact
				}
				return []string{"Change the phone number of " + name + " from " + old + " to " + f["new_phone"] + ".", "Nothing else about the account changes."}
			case "email":
				old := "none"
				if u, ok := admUser(db, f["person"]); ok && u.Email != nil && *u.Email != "" {
					old = *u.Email
				}
				return []string{"Change the email of " + name + " from " + old + " to " + f["new_email"] + ".", "Nothing else about the account changes."}
			case "suspend":
				lines := []string{"Suspend the account of " + name + ".",
					"This signs them out everywhere straight away. They cannot sign in until you activate the account again.",
					"Their records and roster entries are kept; nothing is deleted."}
				if r := f["reason"]; r != "" && r != model.Skip {
					lines = append(lines, "Reason: "+r)
				}
				return lines
			}
			return []string{"Activate the account of " + name + ".", "They can sign in again with their existing password."}
		},
		Explain: func(db *gorm.DB, f fields) []string {
			return []string{"This uses the same function as the Edit User screen, so the same rules apply, including the one that stops the last active Admin or your own account being switched off.",
				"Suspending ends every session of that person at once; nothing is deleted and you can activate the account again."}
		},
		Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			if err := admOnly(actor); err != nil {
				return result{}, err
			}
			uid, ok := num(admTargetUser(f))
			if !ok {
				return result{}, errors.New("I could not find that person")
			}
			u, ok := admUser(db, admTargetUser(f))
			if !ok {
				return result{}, errors.New("I could not find that person")
			}
			name := admUserName(db, admTargetUser(f))
			req := userModel.UserRequest{}
			switch f["edit_action"] {
			case "phone":
				req.Contact = f["new_phone"]
			case "email":
				req.Email = f["new_email"]
			case "suspend":
				if !u.IsActive() {
					return result{}, fmt.Errorf("%s is already %s", name, u.Status)
				}
				req.Status = userModel.USER_STATUS_SUSPENDED
			case "activate":
				if u.IsActive() {
					return result{}, fmt.Errorf("%s is already active", name)
				}
				req.Status = userModel.USER_STATUS_ACTIVE
			default:
				return result{}, errors.New("I do not know that action")
			}
			if err := req.ValidateUpdateUser(); err != nil {
				return result{}, err
			}
			if _, err := userUsecase.UpdateUser(uid, req, actor); err != nil {
				return result{}, err
			}
			var msg string
			switch f["edit_action"] {
			case "phone":
				msg = "Done. The phone number of " + name + " is now " + f["new_phone"] + "."
			case "email":
				msg = "Done. The email of " + name + " is now " + f["new_email"] + "."
			case "suspend":
				msg = "Done. " + name + " is suspended and has been signed out everywhere."
			default:
				msg = "Done. " + name + " is active again."
			}
			return result{Messages: []string{msg}}, nil
		},
		Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
			u, ok := admUser(db, admTargetUser(f))
			if !ok {
				return []string{"Problem: I cannot find that account any more."}
			}
			name := admUserName(db, admTargetUser(f))
			switch f["edit_action"] {
			case "phone":
				if u.Contact != f["new_phone"] {
					return []string{"Problem: the saved phone number of " + name + " is " + u.Contact + "."}
				}
				return []string{name + " now has the phone number " + u.Contact + "."}
			case "email":
				if u.Email == nil || *u.Email != f["new_email"] {
					return []string{"Problem: the saved email of " + name + " is not the new one."}
				}
				return []string{name + " now has the email " + *u.Email + "."}
			case "suspend":
				if u.IsActive() {
					return []string{"Problem: " + name + " still shows as active."}
				}
				return []string{name + " shows as " + u.Status + "."}
			}
			if !u.IsActive() {
				return []string{"Problem: " + name + " still shows as " + u.Status + "."}
			}
			return []string{name + " shows as active."}
		},
	})
}

func admWhatEdit(action string) func(f fields) bool {
	return func(f fields) bool { return f["edit_action"] == action }
}

// ---------------------------------------------------------------- grant or take away one permanent role

// admRoleInfo: the permanent roles the Assistant may give (never Admin) and what each lets a person do.
var admRoleInfo = []struct {
	Role  userModel.Role
	Label string
	Does  string
}{
	{userModel.ROLE_MONITORING, "M&E (monitoring)", "see the M&E team and every running operation's teams, read-only, to monitor and evaluate."},
	{userModel.ROLE_INVENTORY, "Inventory (the Guardian)", "run the store: stock, kits, locations and the requests for equipment."},
	{userModel.ROLE_FINANCE, "Finance (the Faithful Steward)", "keep the department's money. Only two people can hold this role."},
	{userModel.ROLE_SECRETARIAT, "Secretariat (the Secretary)", "run the force's paperwork: meetings, notices, letters, minutes and tracking actions."},
	{userModel.ROLE_TRANSPORT_LEAD, "Transport Lead", "lead transport programs they are on: vehicles, routes and the transport team."},
	{userModel.ROLE_TRANSPORT_DISPATCHER, "Transport Dispatcher", "send vehicles out and track trips on the transport programs they are on."},
	{userModel.ROLE_TRANSPORT_COORDINATOR, "Transport Coordinator", "coordinate people and pick-ups on the transport programs they are on."},
	{userModel.ROLE_TRANSPORT_CONDUCTOR, "Transport Conductor", "work on the vehicles: boarding and trip records on the transport programs they are on."},
}

func admRoleLine(role string) (label, does string, ok bool) {
	for _, r := range admRoleInfo {
		if string(r.Role) == role {
			return r.Label, r.Does, true
		}
	}
	return "", "", false
}

// admHeldManaged lists the managed permanent roles (Admin included) the person holds right now.
func admHeldManaged(db *gorm.DB, userID uint) []userModel.Roles {
	var roles []userModel.Roles
	db.Table("roles").Joins("JOIN user_roles ON user_roles.role_id = roles.id").
		Where("user_roles.user_id = ? AND roles.name IN ?", userID, userModel.AccountGrantableRoles()).Find(&roles)
	return roles
}

func admRoleOptions(db *gorm.DB, f fields) []model.Option {
	all := make([]model.Option, 0, len(admRoleInfo))
	for _, r := range admRoleInfo {
		all = append(all, model.Option{Value: string(r.Role), Label: r.Label})
	}
	if f["role_action"] != "revoke" {
		return all
	}
	uid, ok := num(f["person"])
	if !ok {
		return all
	}
	held := map[string]bool{}
	for _, r := range admHeldManaged(db, uid) {
		held[string(r.Name)] = true
	}
	var mine []model.Option
	for _, o := range all {
		if held[o.Value] {
			mine = append(mine, o)
		}
	}
	if len(mine) == 0 {
		return all
	}
	return mine
}

func admRolesWarnings(db *gorm.DB, f fields) []string {
	uid, _ := num(f["person"])
	label, _, ok := admRoleLine(f["role"])
	if !ok || uid == 0 {
		return nil
	}
	name := personName(db, f["person"])
	held := false
	for _, r := range admHeldManaged(db, uid) {
		if string(r.Name) == f["role"] {
			held = true
		}
	}
	var out []string
	if f["role_action"] == "revoke" && !held {
		out = append(out, name+" does not hold the "+label+" role, so there is nothing to take away.")
	}
	if f["role_action"] != "revoke" && held {
		out = append(out, name+" already holds the "+label+" role, so nothing will change.")
	}
	if actorOf(f).ID == uid && f["role_action"] == "revoke" {
		out = append(out, "That is your own account.")
	}
	return out
}

func init() {
	choiceSynonyms["role_action"] = map[string][]string{
		"grant":  {"give", "grant", "add", "make", "assign", "appoint"},
		"revoke": {"take away", "remove", "revoke", "withdraw", "strip", "take off"},
	}
	for k, v := range map[string][]string{"monitoring_evaluation": {"m e", "monitoring", "monitoring and evaluation", "evaluation"}, "inventory": {"inventory", "guardian", "store"}, "secretariat": {"secretariat", "secretary"}} {
		choiceSynonyms["role"][k] = v
	}
	admRegister("adm-user-roles", admRolesWarnings)
	flows = append(flows, flowDef{
		ID: "adm-user-roles", Title: "Give or take away a permanent role (M&E, Inventory, Secretariat, Transport)",
		Keywords: []string{"give role", "grant role", "give a role", "grant a role", "take away role", "take away a role", "remove role", "revoke role", "withdraw role", "permanent role", "account role", "account roles", "change roles", "change role", "give the secretariat role", "give the inventory role", "give the transport role"},
		Fields: []fieldDef{
			{Key: "role_action", Kind: model.KindChoice, Prompt: "Give a role or take one away?", Options: fixedOptions(
				model.Option{Value: "grant", Label: "Give a role"},
				model.Option{Value: "revoke", Label: "Take a role away"}),
				Why: "These are standing roles on the account. The Admin role itself can only be changed on the Roles screen, never here."},
			{Key: "person", Kind: model.KindPerson, Prompt: "Whose account? Type a name to search."},
			{Key: "role", Kind: model.KindChoice, Prompt: "Which role?", Options: admRoleOptions,
				Why: "Only these roles are standing account roles. Field teams (traffic, access control and so on) come from an operation's roster instead."},
		},
		Summary: func(db *gorm.DB, f fields) []string {
			name := personName(db, f["person"])
			label, does, _ := admRoleLine(f["role"])
			if f["role"] == string(userModel.ROLE_FINANCE) {
				return admFinanceSeatSummary(f, name)
			}
			if f["role_action"] == "revoke" {
				return []string{"Take the " + label + " role away from " + name + ".", "They can no longer " + does,
					"Their other roles stay as they are. They are told their role has changed."}
			}
			return []string{"Give the " + label + " role to " + name + ".", "With it they can " + does,
				"Their other roles stay as they are. They are told their role has changed."}
		},
		Explain: func(db *gorm.DB, f fields) []string {
			return []string{"I keep every role the person already has and add or remove only this one, then use the same function as the Roles screen.",
				"The Admin role is never changed here, and only the account-level roles above can be given this way."}
		},
		Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			if err := admOnly(actor); err != nil {
				return result{}, err
			}
			uid, ok := num(f["person"])
			if !ok {
				return result{}, errors.New("I could not find that person")
			}
			label, _, known := admRoleLine(f["role"])
			if !known || userModel.Role(f["role"]) == userModel.ROLE_ADMIN || !userModel.IsAccountGrantableRole(userModel.Role(f["role"])) {
				return result{}, errors.New("that role cannot be given or taken away here")
			}
			name := personName(db, f["person"])
			var target userModel.Roles
			if err := db.Where("name = ?", f["role"]).First(&target).Error; err != nil {
				return result{}, fmt.Errorf("the %s role is not set up in the system yet", label)
			}
			if target.Name == userModel.ROLE_FINANCE {
				return admFinanceSeat(db, actor, f, uid, name)
			}
			held := admHeldManaged(db, uid)
			ids := make([]uint, 0, len(held)+1)
			has, wasAdmin := false, false
			for _, r := range held {
				if r.Name == userModel.ROLE_ADMIN {
					wasAdmin = true
				}
				if r.ID == target.ID {
					has = true
					if f["role_action"] == "revoke" {
						continue
					}
				}
				ids = append(ids, r.ID)
			}
			if f["role_action"] == "revoke" {
				if !has {
					return result{}, fmt.Errorf("%s does not hold the %s role", name, label)
				}
			} else {
				if has {
					return result{}, fmt.Errorf("%s already holds the %s role", name, label)
				}
				if err := userrepo.RequireActiveAccount(uid); err != nil {
					return result{}, err
				}
				ids = append(ids, target.ID)
			}
			if err := userUsecase.ValidatePrivilegedRoleGrant(actor, ids); err != nil {
				return result{}, err
			}
			f["was_admin"] = strconv.FormatBool(wasAdmin)
			if err := userUsecase.UpdateUserRole(uid, ids, actor); err != nil {
				return result{}, err
			}
			if f["role_action"] == "revoke" {
				return result{Messages: []string{"Done. " + name + " no longer has the " + label + " role."}}, nil
			}
			return result{Messages: []string{"Done. " + name + " now has the " + label + " role."}}, nil
		},
		Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
			uid, _ := num(f["person"])
			label, _, _ := admRoleLine(f["role"])
			if f["seat_proposed"] == "1" {
				return []string{"The request is waiting for the Finance holders. Nothing has changed yet."}
			}
			name := personName(db, f["person"])
			holds, isAdmin := false, false
			for _, r := range admHeldManaged(db, uid) {
				if string(r.Name) == f["role"] {
					holds = true
				}
				if r.Name == userModel.ROLE_ADMIN {
					isAdmin = true
				}
			}
			if was := f["was_admin"]; was != "" && was != strconv.FormatBool(isAdmin) {
				return []string{"Problem: the Admin status of " + name + " changed and should not have."}
			}
			if f["role_action"] == "revoke" {
				if holds {
					return []string{"Problem: " + name + " still holds the " + label + " role."}
				}
				return []string{name + " does not hold the " + label + " role any more."}
			}
			if !holds {
				return []string{"Problem: " + name + " does not show the " + label + " role."}
			}
			return []string{name + " holds the " + label + " role."}
		},
	})
}

// ---------------------------------------------------------------- reset a person's check-in phone

func admRegisteredPhones(db *gorm.DB, userID uint) int64 {
	if !db.Migrator().HasTable(&attendanceModel.UserDevice{}) {
		return 0
	}
	var n int64
	db.Model(&attendanceModel.UserDevice{}).Where("user_id = ?", userID).Count(&n)
	return n
}

func init() {
	admRegister("adm-reset-checkin-phone", func(db *gorm.DB, f fields) []string {
		uid, ok := num(f["person"])
		if !ok {
			return nil
		}
		if admRegisteredPhones(db, uid) == 0 {
			return []string{personName(db, f["person"]) + " has no check-in phone registered, so there is nothing to reset."}
		}
		return nil
	})
	flows = append(flows, flowDef{
		ID: "adm-reset-checkin-phone", Title: "Reset a person's registered check-in phone",
		Keywords: []string{"reset phone", "reset their phone", "reset check in phone", "reset the check in phone", "reset device", "reset checkin phone", "new phone", "lost phone", "lost their phone", "register new phone", "changed phone", "check in phone", "checkin phone", "device reset"},
		Fields: []fieldDef{
			{Key: "person", Kind: model.KindPerson, Prompt: "Whose check-in phone? Type a name to search.",
				Why: "Check-in only works from the one phone a person registered. After a lost or new phone the old registration must be cleared."},
		},
		Summary: func(db *gorm.DB, f fields) []string {
			return []string{"Clear the registered check-in phone of " + personName(db, f["person"]) + ".",
				"Their next check-in registers a new phone: the one they use then. Ask them to do that check-in themselves, on the phone they will keep.",
				"Until they do, the old phone no longer works for check-in."}
		},
		Explain: func(db *gorm.DB, f fields) []string {
			return []string{"Each person has one registered phone (or computer) for check-in. Clearing it lets their next check-in register their new phone.", "It is the same action as Reset phone on the person's page and in the Check-ins turned away list and is written to the audit log."}
		},
		Execute: func(db *gorm.DB, actor userModel.Users, f fields) (result, error) {
			if err := admOnly(actor); err != nil {
				return result{}, err
			}
			uid, ok := num(f["person"])
			if !ok {
				return result{}, errors.New("I could not find that person")
			}
			if err := attendanceUsecase.ResetDevice(actor, uid); err != nil {
				return result{}, err
			}
			return result{Messages: []string{"Done. The check-in phone of " + personName(db, f["person"]) + " was cleared. Their next check-in registers the phone they use then."}}, nil
		},
		Verify: func(db *gorm.DB, actor userModel.Users, f fields) []string {
			uid, _ := num(f["person"])
			if n := admRegisteredPhones(db, uid); n != 0 {
				return []string{"Problem: " + personName(db, f["person"]) + " still has a registered check-in phone."}
			}
			return []string{personName(db, f["person"]) + " has no registered check-in phone now."}
		},
	})
}
