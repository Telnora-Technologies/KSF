# Operation Record - contract (server, added 2026-10-14, not deployed)

One place where the **Admin** browses everything that happened on one operation, by category, with PDF and CSV export.
Admin only (`AuthMiddlewareAdmin`, checked again inside every use case): anyone else gets `403` with message `Unauthorized access`.
Read-only. The only thing written is one audit line per export: `opsrecord: exported <category> for <operation>` (no personal data).
Finance is never part of it (no category, no audit-log line about money, no Finance role label).

Every answer uses the standard envelope: `{"success": bool, "data": ..., "message": "..."}`. Errors have `success:false`, `data` absent and a plain sentence in `message`.
All paths start with `/api/v1/admin/operation-record/{op_id}`.

## Errors (status, message)

| Case | Status | message |
|---|---|---|
| Not Admin | 403 | `Unauthorized access` |
| Operation does not exist (or `op_id` is not a number) | 404 | `That operation was not found.` |
| Bad date (`from`/`to` must be `YYYY-MM-DD`) | 400 | `The start date must look like 2026-10-14 (year-month-day).` / `The end date must look like ...` |
| `to` before `from` | 400 | `The end date cannot be before the start date.` |
| `limit` not 1..200 | 400 | `The number of rows per page must be between 1 and 200.` |
| `page` < 1 / not a number | 400 | `The page number must be 1 or more.` |
| `order` not asc/desc | 400 | `The order must be asc (oldest first) or desc (newest first).` |
| `person_id` not a number | 400 | `The person must be chosen from the list.` |
| `max_points` not 2..2000 | 400 | `The number of points per person must be between 2 and 2000.` |
| Unknown category (list) | 400 | `That is not a part of the record. Choose timeline, incidents, routine_checks, attendance, activity or gps.` |
| Unknown category (export) | 400 | `That is not a part of the record. Choose all, timeline, incidents, routine_checks, attendance, activity or gps.` |
| `all` or `gps` asked as a list | 400 | `That is not a list. Choose timeline, incidents, routine_checks, attendance or activity (use /gps for where people were).` |
| Export format not csv/pdf | 400 | `The file type must be csv or pdf.` |
| Anything else | 500 | `Something went wrong while building the record. Please try again.` |

Dates are Nigerian days (WAT, UTC+1): `from=2026-10-14` starts at 00:00 WAT, `to=2026-10-14` includes the whole day (up to the next 00:00 WAT).

## GET /summary

```json
{"success":true,"message":"Operation record summary","data":{
  "operation":{"id":1,"name":"Jericho March","status":"completed","venue":"Stadium","event_date":"2026-10-14","end_date":"2026-10-14","start_time":"08:00","end_time":"18:00","gideon_name":"Gid Eon"},
  "counts":{"incidents":2,"routine_checks":2,"routine_requests":0,"attendance":3,"activity":5,"gps_people":2,"gps_points":101},
  "first_event_at":"2026-10-13T08:00:00Z","last_event_at":"2026-10-14T16:00:00Z",
  "people_total":3,
  "gps_retention_days":90,
  "notes":["Some equipment could not be read, so they are left out of the activity list."]}}
```
- `end_date` omitted when none. `gideon_name` is `""` when no Gideon. `first_event_at`/`last_event_at` are `null` for an empty operation (RFC3339 UTC; they cover incidents, routine checks, attendance and activity, not GPS points).
- `counts.attendance` counts check-in and check-out events (a person who checked in and out counts 2). `routine_checks` = answers, `routine_requests` = asks. `gps_people`/`gps_points` follow the GPS rule below.
- `people_total` = distinct people on the roster, the Gideon, and anyone named in an incident, routine check or attendance record (activity is not counted).
- Additive extras: `gps_retention_days`, `notes` (only present when a section could not be read; show them to the Admin as plain text).

## GET /{category}  (timeline | incidents | routine_checks | attendance | activity)

Query: `from`, `to`, `person_id`, `q`, `severity`, `status`, `kind`, `order=asc|desc`, `page` (default 1), `limit` (1..200, default 50).
Filters are combined with AND.
- `person_id`: the line mentions that person (the person it is about, the assignee/asker/target, or the person it was done to).
- `q`: case-insensitive "contains" over title, detail, person name and the text fields of the line.
- `severity`, `status`: case-insensitive exact match on the line's `severity` / `status`.
- `kind`: exact `kind` (case-insensitive). On the timeline it also accepts the category (`attendance`) or the part after the dot (`check_in`).
- `order`: default `desc` (newest first). Ties are broken by `id`.

```json
{"success":true,"message":"Operation record","data":{
 "items":[ { ...item... } ],
 "total":57,"page":1,"limit":50,
 "filters_used":{"from":"2026-10-14","to":"2026-10-14","person_id":7,"person_name":"Bob Okoro","q":"gate","severity":"critical","status":"Open","kind":"reported","order":"asc"}}}
```
`filters_used` only holds the filters that were given (`person_name` is added by the server when `person_id` is given). `items` is `[]` (never null) when empty.

### Common item base (every category)

```json
{"id":"incidents:12","category":"incidents","kind":"reported",
 "at":"2026-10-14T09:00:00Z","at_local":"Wed 14 Oct 2026, 10:00",
 "person":{"id":4,"name":"Adaeze Obi","role_labels":["Access Control (team lead)","Access Control"]},
 "title":"Gate trouble INC-A-1","detail":"Fight at the east gate",
 "severity":"critical","status":"Open","ref":{"type":"incident","id":12}}
```
- `id` is a **string** and unique within the operation across all categories (`incidents:12`, `routine_checks:check:5`, `routine_checks:request:2`, `attendance:9:in`, `attendance:9:out`, `activity:audit:31`...). Use `ref` for the number of the underlying record.
- `at` RFC3339 UTC; `at_local` is Nigerian time, format `Mon 2 Jan 2006, 15:04` (day not zero-padded).
- `person` is `null` when the line is about nobody. `role_labels`: what the person does on THIS operation first (roster role, with `(team lead)` when they lead), then their permanent roles. Plain words; Finance is never listed. Never any phone or email.
- `severity` / `status` are `null` when the category has none (see below).
- `ref.type` is one of: `incident`, `routine_check`, `routine_request`, `attendance`, `audit`, `broadcast`, `shift`, `rule_log`, `inventory_move`, `inventory_request`, `transport_program`, `chat`, `check_attempt`.

On the **timeline** `category` is the original category and `kind` is prefixed: `incidents.reported`, `routine_checks.check`, `routine_checks.request`, `attendance.check_in`, `attendance.check_out`, `activity.<kind>`. Category extras are also present on timeline items (where the extra is called `kind`, the timeline's own prefixed `kind` wins).

### incidents - extras
`code`, `type`, `severity` (also in the base), `status` (also in base), `location_text` ("address, region", may be ""), `reporter` (name), `assigned_to` (name or ""), `resolved_at` (RFC3339 UTC or null), `media_count` (number of photos/files).
`kind` = `reported`. `at` = when it was filed. `severity` = `minor` | `moderate` | `critical`; `status` = `Open` | `In Progress` | `Resolved` | `Closed`. `person` = the reporter. Archived incidents are included.

### routine_checks - extras
`kind` = `check` | `request`, `check_status` = `ok` | `issue` | null (null for a request), `note` (the full text), `asked_by` (name or ""), `asked_scope` (`one person` | `a team` | `everyone` | ""), `answered_at` (RFC3339 UTC or null), `request_id` (number or null).
- A **check** (`kind:"check"`) is one person's report. If it answered someone's ask, `asked_by`, `asked_scope`, `request_id` are filled and `answered_at` = its time. `status` = `ok` | `issue`. `person` = who reported.
- A **request** (`kind:"request"`) is someone asking for checks. `person` = who asked; `note` = their message; `status` = `waiting` | `partly answered` | `answered`; `detail` says "N of M answered"; `answered_at` = the latest answer. The person filter also matches anyone who was asked.

### attendance - extras
`event` = `check_in` | `check_out`, `method` = `fingerprint` | `PIN` | `no phone lock` | `not recorded`, `within_venue` (true/false, or null when the venue has no map point), `late_minutes` (number or null).
`kind` = same as `event`. `severity` and `status` are null. A check-in is "late" when it is more than 15 minutes after the operation's start time on that day (same grace as Daily Analytics); `late_minutes` is then the minutes after the start time, otherwise null (also null when the operation has no start time and for check-outs). `detail` says in words whether it was inside the venue, the address, a fake-location warning, and hours worked on a check-out.

### activity - extras
`action` (the audit action or the module's own word), `source` (module in plain words: `Operation`, `Roster`, `Incidents`, `Audit log`, `Broadcasts`, `Shifts`, `Alert rules`, `Equipment`, `Transport`, `Chat`, `Check-in`), `description` (full text, same as `detail`).
Built from: the shared audit log (only lines that name this operation, or an incident code of this operation; Finance and money lines are removed; the export lines of this very feature are hidden), broadcasts addressed to the operation, shifts planned for it, alert-rule firings tied to its incidents or its people while it ran, equipment issued/returned/requested for it, linked transport programmes, group chats made for it, and refused check-ins/check-outs.

`kind` values:
`operation_change`, `roster_added`, `roster_removed`, `team_lead_set`, `team_lead_removed`, `gideon_removed`, `incident_closed`, `incident_note`, `incident_released`, `incident_reassigned`, `audit_<action>` (any other audit line), `broadcast_sent` (severity `critical` for an emergency broadcast), `shift_scheduled`, `shift_missed`, `rule_triggered`, `equipment_issue`, `equipment_return`, `equipment_lost`, `equipment_writeoff`, `equipment_adjust`, `equipment_undo`, `equipment_requested`, `equipment_request_decided`, `transport_program_planned`, `group_chat_opened`, `check_refused`.

(A section that cannot be read is left out and named in `summary.notes`; it never fails the whole answer.)

## GET /gps?person_id=&from=&to=&max_points=500

```json
{"success":true,"message":"Operation record: where people were","data":{
 "people":[{"person":{"id":4,"name":"Adaeze Obi","role_labels":["Access Control (team lead)"]},
   "point_count":100,"first_at":"2026-10-14T08:00:00Z","last_at":"2026-10-14T09:39:00Z","distance_m":3120.4,
   "points":[{"lat":9.05,"lng":7.49,"at":"2026-10-14T08:00:00Z","accuracy_m":null}]}],
 "total_points":100,"downsampled":true,
 "note":"Only positions recorded while the person was checked in ..."}}
```
- `max_points` default 500, 2..2000, per person. Points are spread evenly and always keep the first and the last. `distance_m` (metres, haversine, 1 decimal) is computed over ALL the raw points in time order before sampling. `point_count` and `total_points` are raw counts (before sampling). `downsampled` is true when any person lost points.
- `accuracy_m` is always `null`: the server does not store accuracy for location history (additive field kept so the shape is final).
- People are sorted by name; people with no points are left out; `people` is `[]` when empty.
- **Rules followed** (existing GPS module: `location_histories`, table has user, time, lat, lng, address; no operation id; one row only when the person moved more than a set distance; deleted after **90 days** by the scheduler): a position is shown only if it was recorded **while that person was checked in on this operation** (from check-in to check-out; a check-in never closed counts until the operation's end time, at most 14 hours, never after now). Nothing else about the person's movements is revealed. Older than 90 days = no longer exists. No phone number, email or address text is returned. Admin could already read the raw history for any person; this view does not widen that.

## GET /export?category=&format=&...filters

`category` = `all` (default) | `timeline` | `incidents` | `routine_checks` | `attendance` | `activity` | `gps`; `format` = `csv` (default) | `pdf`. Accepts the same filters as the lists (`from`, `to`, `person_id`, `q`, `severity`, `status`, `kind`, `order`; default order for files is oldest first). `page`/`limit` are ignored: the file holds all matching rows.

Response headers: `Content-Type: text/csv; charset=utf-8` or `application/pdf`; `Content-Disposition: attachment; filename="Jericho-March_incidents_2026-10-15.csv"` (operation name sanitised to letters, digits, `-`, `_`; date = today in Nigerian time); `Cache-Control: no-store`.

**CSV**: UTF-8 with BOM, one header row, then one row per match, times in Nigerian time (`Wed 14 Oct 2026, 10:00`). Every cell that starts with `=` `+` `-` `@` tab or return gets a leading `'` (plain numbers are left alone). At most 50,000 rows; if cut, a final one-cell line says `This file was cut: it shows the first N of M rows. ...`. `all` + csv = the timeline (all four categories merged). `gps` + csv = one row per remembered position (never sampled): `Who, Time (Nigerian time), Latitude, Longitude, Accuracy (m)`.

**PDF**: A4, header "Koinonia Special Forces - Operation record" + operation name on every page, footer "Generated ... (Nigerian time). Prepared for the Admin." and "Page x of y". Single category: operation name/venue/date/status/Gideon, the filters used ("Filters used: none (everything is shown)." or "from 2026-10-14; severity: critical."), the category title, the count and a wrapped table (landscape for wide tables, portrait for attendance and GPS). `all`: portrait cover (details, filters, counts per part) then a section per category (incidents, routine checks, attendance, activity) and a GPS summary table (person, roles, points, first, last, distance; no map). At most 2,000 rows per category, then `Showing the first 2,000 of N - use CSV for everything.`. Characters outside Latin-1 print as `?`. The same data and the same generated-at moment give the same bytes.

## Decisions / notes for the screens
- Item `id` is a string (see above); there is no numeric `id`.
- The person filter list can come from the people in `summary` / earlier results (`person.id`, `person.name`); there is no separate people endpoint.
- `kind` filter values for the dropdowns: incidents `reported`; routine_checks `check`, `request`; attendance `check_in`, `check_out`; activity the list above; timeline `<category>.<kind>`.

2026-10-15: the Admin only RECEIVES from the Secretariat, so no Secretariat number is shown to the Admin. The "Roll calls" activity source (kinds `roll_call_taken` and `roll_call_closed`) was removed, and the Secretariat's own audit lines (action `secretariat`) are hidden. Every other source stays.
