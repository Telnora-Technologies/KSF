package usecase

// A guide for the Admin's charts, trends and forecasts.

import "github.com/ksf-service/pkg/guide/model"

func init() {
	catalog = append(catalog, guideTopic{Topic: model.Topic{
		ID: "admin-insights", Title: "How do I see charts, trends and forecasts?", Category: "Admin", Audience: []string{model.AudienceAdmin},
		Keywords: []string{"chart", "charts", "graph", "trend", "forecast", "predict", "pie chart", "bar chart", "analytics", "statistics", "compare", "why did it go up"},
		Intro:    "Charts are built from your real records. A forecast is an estimate from past numbers, always labelled as one.",
		Steps: []string{
			"Open “Insights” (Analytics Studio) from your home screen. It opens with an overview: check-ins, incidents, attendance by operation, routine checks, refused check-ins and overdue actions.",
			"Pick what to chart (check-ins, incidents, hours, routine checks and more), the period, how to split it, and the kind of chart: line, area, bar, pie, donut, ranking or table.",
			"Tick “Predict the next days” for a forecast with a range and a confidence level. Tick “Compare with the previous period” to see this period against the one before.",
			"Or just ask the Assistant: “show incidents by severity as a pie chart”, “predict check-ins for next week”, “compare check-ins this month with last month”, “top 5 operations by incidents” or “why did incidents go up”.",
			"Under each chart you get plain sentences about what stands out, unusual days are flagged, and you can switch to a table or share the data.",
		},
		Tip:   "A forecast needs at least 8 days of history. With less, the Assistant says so instead of guessing.",
		Route: "/(app)/insights", RouteLabel: "Open Insights",
	}})
}
