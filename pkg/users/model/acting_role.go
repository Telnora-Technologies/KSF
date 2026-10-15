package model

import (
	"strings"

	"github.com/ksf-service/config/database"
)

// ActingRoleHeader is the request header the phone and the website send on every call: the role the person is
// ACTING AS right now (the "hat" picked in the role selector), spelled exactly like the role names in the roles
// table (admin, finance, secretariat, inventory, monitoring_evaluation, transport_lead, gideon, quick_response ...).
//
// Only the Assistant, the Guide and the Tutor follow it (see utils/http ActingRoleMiddleware). A missing header
// means "no hat": everything works exactly as before, on the union of all the person's roles.
const ActingRoleHeader = "X-Acting-Role"

// ActingRoleStaleMessage is the plain refusal sent (403) when the hat names a role the person does not hold any more
// (for instance a roster role or an operation they commanded that has ended). The apps look for this EXACT text and
// reload the person's roles, so do not reword it.
const ActingRoleStaleMessage = "Your role changed. Please choose your role again."

// FieldRoles are the operational (roster) field roles. In one of these hats, and in the Gideon hat, the person's
// place on a running operation (team lead, Gideon) counts; in every other hat it does not.
var FieldRoles = []Role{
	ROLE_ACCESS_CONTROL,
	ROLE_SURVEILLANCE,
	ROLE_CROWD_CONTROL,
	ROLE_QUICK_RESPONSE,
	ROLE_TRAFFIC_UNIT,
}

// IsFieldRole says whether the role is one of the operational field roles.
func IsFieldRole(name Role) bool {
	for _, r := range FieldRoles {
		if r == name {
			return true
		}
	}
	return false
}

// ParseActingRole turns the header text into a role name: trimmed, lower case, spaces and dashes as underscores.
func ParseActingRole(raw string) Role {
	s := strings.ToLower(strings.TrimSpace(raw))
	s = strings.NewReplacer(" ", "_", "-", "_").Replace(s)
	return Role(s)
}

// HasHat says whether the person is acting as one role (the header was sent and accepted).
func (u Users) HasHat() bool { return u.ActingRole != "" }

// HoldsRole says whether the role is one of the roles the person holds, counting roles held through a running
// operation's roster. It looks at the roles as loaded, so call it before narrowing to a hat.
func (u Users) HoldsRole(name Role) bool {
	for _, ur := range u.Roles {
		if ur.Role != nil && ur.Role.Name == name {
			return true
		}
	}
	return false
}

// IsGideonOfAnOperation: the person commands a RUNNING operation (a Gideon even when the role row is missing).
// A coming-up (scheduled) operation does not count: every place that reads the Gideon hat (the Assistant, the
// Guide, attendance, the greeting) only looks at running operations, so they all have to agree.
func (u Users) IsGideonOfAnOperation() bool {
	if u.ID == 0 {
		return false
	}
	var n int64
	database.GetDB().Table("operations").
		Where("gideon_id = ? AND status IN ?", u.ID, []string{"active"}).Count(&n)
	return n > 0
}

// NarrowToActingRole puts the hat on: the person keeps ONLY the acting role (the roles are filtered here and again
// every time GetRoles reloads them). A Gideon whose role row is missing but who commands an operation keeps a
// Gideon role in memory.
func (u *Users) NarrowToActingRole(role Role) {
	held := u.HoldsRole(role)
	u.ActingRole = role
	u.narrowRoles()
	if !held && role == ROLE_GIDEON && !u.HoldsRole(ROLE_GIDEON) {
		g := Roles{Name: ROLE_GIDEON}
		u.Roles = append(u.Roles, UserRoles{UserId: u.ID, Role: &g})
	}
}

// WithActingRole returns a copy of the person wearing the hat.
func (u Users) WithActingRole(role Role) Users {
	u.NarrowToActingRole(role)
	return u
}

func (u *Users) narrowRoles() {
	if u.ActingRole == "" {
		return
	}
	keep := make([]UserRoles, 0, 1)
	for _, ur := range u.Roles {
		if ur.Role != nil && ur.Role.Name == u.ActingRole {
			keep = append(keep, ur)
		}
	}
	// The Gideon hat of a person whose role row is missing but who commands a running operation: the in-memory
	// Gideon role has to survive every reload of the roles (GetRoles narrows again each time).
	if len(keep) == 0 && u.ActingRole == ROLE_GIDEON && u.IsGideonOfAnOperation() {
		g := Roles{Name: ROLE_GIDEON}
		keep = append(keep, UserRoles{UserId: u.ID, Role: &g})
	}
	u.Roles = keep
}

// GideonApplies: the person's command of an operation counts (no hat, or the Gideon hat).
func (u Users) GideonApplies() bool { return u.ActingRole == "" || u.ActingRole == ROLE_GIDEON }

// RosterAppliesToRole: the person's roster row (and team lead standing) in this field role counts. With no hat
// every row counts; with a hat only the rows of that same field role do.
func (u Users) RosterAppliesToRole(role string) bool {
	return u.ActingRole == "" || string(u.ActingRole) == role
}

// RosterApplies: the hat is a place where an operation roster or command can count at all (no hat, a field role,
// or Gideon). In Finance, Inventory, Secretariat, Admin, M&E and Transport hats it does not.
func (u Users) RosterApplies() bool {
	return u.ActingRole == "" || u.ActingRole == ROLE_GIDEON || IsFieldRole(u.ActingRole)
}
