# Admin Insights: charts, trends and forecasts (contract, 2026-10-12)

Admin only. Rule-based statistics (no AI): sums, averages, linear trend, weekday pattern, simple forecasts with a range. Every forecast is labelled
as an estimate. All numbers come from the real tables; nothing is invented. Times are Nigerian time.

2026-10-15: the Admin only RECEIVES from the Secretariat, so no Secretariat number is shown to the Admin. The metrics `actions` (Secretariat actions created), `overdue_actions`, `letters` (letters sealed) and `rollcalls` (roll-call attendance) were removed. They are not in `GET /metrics`, a chart request for them is refused, and the overview has 5 charts (check-ins, incidents, attendance rate, routine checks, refused check-ins). The Assistant answers a request for them with "I do not have that measure" and offers the real ones.

## Endpoints (Admin only, `/api/v1/insights`)
- `GET  /metrics`  -> `[{ id, title, description, groups: string[], chart_types: string[], supports_forecast: boolean, default_type: string }]`
- `POST /chart`    -> body = Query below, answer = Chart below (envelope `{success, data, message}` like every other endpoint)
- `GET  /overview?period=30d` -> `{ charts: Chart[] }` (the default dashboard, built in parallel and cached about 90 seconds)

## Query
```
{ metric: string, period: "7d"|"30d"|"90d"|"this_month"|"last_month"|"custom", from?: "YYYY-MM-DD", to?: "YYYY-MM-DD",
  bucket?: "auto"|"day"|"week"|"month", group_by?: ""|"operation"|"severity"|"status"|"type"|"team"|"reason"|"kind"|"owner",
  type?: "auto"|"line"|"area"|"bar"|"hbar"|"pie"|"donut"|"table", operation_id?: number, top_n?: number,
  forecast?: boolean, compare?: boolean }
```

## Chart
```
{ id: string, title: string, subtitle?: string,
  type: "line"|"area"|"bar"|"hbar"|"pie"|"donut"|"stat"|"table",
  unit?: string,                      // "check-ins", "%", "minutes", "hours", ""
  stacked?: boolean,                  // bar/area series are stacked
  series: [{ name: string, points: [{ label: string, value: number, note?: string }] }],
  columns?: string[], rows?: string[][],          // for type "table"
  stats?: [{ label: string, value: string, hint?: string, tone?: "good"|"bad"|"neutral" }],
  insights: string[],                 // plain sentences generated from the numbers
  forecast?: { method: string, horizon: number, confidence: "low"|"medium"|"high", note: string,
               points: [{ label: string, value: number, low: number, high: number }] },
  anomalies?: [{ label: string, value: number, reason: string }],
  generated_at: string (RFC3339), cached: boolean }
```
Labels of a time series are `YYYY-MM-DD` for day/week buckets (week = the Monday) and `YYYY-MM` for months. A pie/donut has ONE series whose points are the slices.
A comparison (`compare: true`) is a bar chart with two series, "This period" and "Previous period", sharing labels.

## Assistant
The Assistant's response (`POST /api/v1/assistant/message`) gains an optional `charts?: Chart[]` next to `messages`. Show each chart under the bot message that carries it.
Follow-up buttons come back as ordinary `menu` options (they re-run the same flow with other settings).
