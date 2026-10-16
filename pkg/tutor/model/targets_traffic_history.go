package model

// The one new target for the Traffic incident-history lesson. It is marked on BOTH the website (data-tour="<id>" through the
// tile's `tour` field) and the phone (tourId on the tile). Opening History only shows a list, so it is not risky. The same id
// is listed in web/src/components/tutor/extra_traffic_history.ts and frontend/src/features/tutor/extra_traffic_history.ts.
func init() {
	Targets = append(Targets,
		Target{ID: "traffic.history_tile", Label: "History (Traffic Logs)", Screen: "dashboard", Platforms: bothPlatforms, Where: "Traffic Unit home, Operations, the History tile (Traffic Logs: the read-only list of traffic reports)"},
	)
}
