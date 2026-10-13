package model

// Tutor targets for the Admin lessons (operations, roster, users, broadcast, audit and live status).
// The same ids are listed in web/src/components/tutor/extra_admin.ts and frontend/src/features/tutor/extra_admin.ts.

func init() {
	Targets = append(Targets,
		Target{ID: "operations.new_button", Label: "New Operation", Screen: "operations", Platforms: bothPlatforms, Risky: true, Where: "Manage Ops screen, Core Command, the New Operation tile (opens the form that creates an operation)"},
		Target{ID: "operations.roster_row", Label: "Roster", Screen: "operations", Platforms: bothPlatforms, Where: "Manage Ops screen, Resource Management, the Roster row (Pick an operation, view its roster)"},
		Target{ID: "users.search", Label: "Search users", Screen: "users", Platforms: bothPlatforms, Where: "User Management screen, the Search users box"},
		Target{ID: "users.add_button", Label: "Add User", Screen: "users", Platforms: bothPlatforms, Risky: true, Where: "User Management screen, Administrative Actions, the Add User tile (opens the form that creates an account)"},
		Target{ID: "users.audit_tile", Label: "Audit", Screen: "users", Platforms: bothPlatforms, Where: "User Management screen, Administrative Actions, the Audit tile (View logs)"},
		Target{ID: "users.live_status", Label: "Live Status", Screen: "users", Platforms: bothPlatforms, Where: "User Management screen, Administrative Actions, the Live Status tile (Who is online now)"},
		Target{ID: "broadcast.send_to", Label: "Send to", Screen: "broadcast", Platforms: bothPlatforms, Where: "Broadcast screen, the Send to row (Everyone, A Role, An Operation, People)"},
		Target{ID: "admin.broadcast_send", Label: "Send Broadcast", Screen: "broadcast", Platforms: bothPlatforms, Risky: true, Where: "Broadcast screen, the Send Broadcast button (sends a notification to everyone picked)"},
	)
}
