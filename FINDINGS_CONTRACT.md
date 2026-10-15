# Findings API contract (Admin only)

The server watches for problems by itself (every 5 minutes) and keeps a list. Base path `/api/v1/findings`, Admin token
required (a non-Admin gets 403). All responses use the standard envelope `{ "success": true, "data": ..., "message": "..." }`.

## Endpoints
- `GET /findings?status=open|acknowledged|resolved|all&kind=&limit=` - default open + acknowledged, sorted by score (highest first),
  limit default 50, max 200. `data = { "findings": [Finding...], "count": N }`
- `GET /findings/summary` -> `data = { open, acknowledged, resolved, critical, warning, info, jobs: [Job...], jobs_ok }`
  (critical/warning/info count open + acknowledged only)
- `GET /findings/{id}` -> `data = Finding`
- `POST /findings/{id}/acknowledge` body `{ "note": "" }` (optional) -> Finding with status "acknowledged"
- `POST /findings/{id}/resolve` body `{ "note": "" }` (optional) -> Finding with status "resolved". Message says: if the problem is
  still there the next check may open it again.
- `POST /findings/run` (run all checks now) -> `data = { started_at, detectors, seen, opened, reopened, updated, resolved, notified, escalated, failed_detectors: [kinds], results: [...] }`

## Finding (all snake_case)
`id, created_at, updated_at, dedupe_key, kind, subject_type, subject_id, subject_label, severity ("info"|"warning"|"critical"),
title, why, suggestion, status ("open"|"acknowledged"|"resolved"), first_seen, last_seen, opened_at, resolved_at?, occurrences,
acknowledged_by_id?, acknowledged_at?, note?, notified_at?, escalated_at?, operation_id?` plus
`score` (int), `score_reason` (e.g. "critical, open 5 h, not yet seen"), `open_hours` (int).

## Job (background job health)
`name, expected_every_seconds, last_finished_at?, last_ok, last_error?, fail_streak, runs, status ("ok"|"stale"|"failing"|"waiting"), detail?`

## Kinds (for friendly labels)
op_no_gideon "Operation without a Gideon", op_thin_roster "Operation with nobody on its roster", open_checkin_old "Check-ins never closed",
incident_unassigned "Incident nobody has taken", incident_stale "Incident not updated for hours", equipment_overdue "Equipment overdue",
checkin_refusals "Repeated refused check-ins",
routine_unanswered "Routine check not answered", op_stuck "Operation stuck", job_stale "Background job stopped",
no_push_token_admin "Admins who cannot get phone alerts".

## Notifications
When a finding opens, every active Admin gets one notification: `type = "finding"`, `reference_type = "finding"`, `reference_id = <finding id>`.
Tapping it should open the finding (web: `?page=findings&id=<id>`; phone: `/findings` with param `id`).

2026-10-15: the Admin only RECEIVES from the Secretariat, so no Secretariat number is shown to the Admin. The checks `letters_no_owner` and `actions_no_owner` were removed (11 checks now). At the next run their open and old findings and their heartbeat rows are deleted; any stored limit for them is ignored.

2026-10-15 (bug-hunt): a 12th check `operation_no_venue` "Operation without a venue" (no limits) raises a finding for every running (critical) or scheduled (warning) operation with no venue pin and resolves itself once a pin is set. `checkin_refusals` now counts outside_venue, weak_signal and mock_location (not the retired wrong_phone / not_verified rows, nor no_venue).
