package model

// HoldsRoleNow says whether the person holds the role for THIS request: the roles as loaded, and, when a hat is on,
// only the hat's role (the same rule as userUsecase.CallerHasRole, kept here so low packages can use it).
func (u Users) HoldsRoleNow(name Role) bool {
	if u.ActingRole != "" && name != u.ActingRole {
		return false
	}
	return u.HoldsRole(name)
}

// IsMonitoringOnly says whether the person is M&E with no Admin role and no Transport role to fall back on. Owner
// decision: such an account gets no transport data anywhere (transport screens, alerts, reports, teams).
func (u Users) IsMonitoringOnly() bool {
	if !u.HoldsRoleNow(ROLE_MONITORING) || u.HoldsRoleNow(ROLE_ADMIN) {
		return false
	}
	for _, r := range TransportRoles {
		if u.HoldsRoleNow(r) {
			return false
		}
	}
	return true
}

// IsTransportRoleName says whether a role name (a roster role, a role-table name) is one of the Transport roles.
func IsTransportRoleName(name string) bool {
	for _, r := range TransportRoles {
		if string(r) == name {
			return true
		}
	}
	return len(name) >= 10 && name[:10] == "transport_"
}
