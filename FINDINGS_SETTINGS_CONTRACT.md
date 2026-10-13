# Findings settings and morning summary contract (Admin only)

Extends FINDINGS_CONTRACT.md. Base path `/api/v1/findings`, Admin token required (a non-Admin gets 403). Every answer uses the
standard envelope `{ "success": true, "data": ..., "message": "..." }`. Errors are `success:false`, `data:null`, `message` = a plain
sentence you can show as it is; status 400 (403 for non-Admin).

Route order matters on the server: `/findings/checks`, `/findings/morning` and `/findings/digest` are registered before `/findings/{id}`.

## 1. Check settings

A check can be turned off and its limits changed. Nothing changes until the Admin changes something (defaults below are what the
checks always did). A change applies from the next round (within 5 minutes; `POST /findings/run` applies it at once).

A turned-off check is not run: its open or acknowledged findings close by themselves (status `resolved`, note `this check was turned off`)
and it opens nothing new. Turning it back on lets it open normally again (a returning finding counts as a new occurrence).

All limits are whole numbers.

### GET /findings/checks
`data = { "checks": [CheckState x 13], "count": 13 }`

CheckState:
```json
{
  "kind": "incident_unassigned",
  "title": "Incident nobody has taken",
  "description": "Watches serious incidents that are still open with nobody assigned.",
  "params": [
    { "key": "minutes_warning",  "label": "Warn when nobody has taken it after this many minutes", "unit": "minutes", "default": 15, "min": 1, "max": 1440 },
    { "key": "minutes_critical", "label": "Raise it as urgent after this many minutes",            "unit": "minutes", "default": 60, "min": 1, "max": 2880 }
  ],
  "enabled": true,
  "values": { "minutes_warning": 15, "minutes_critical": 60 },
  "customised": false,
  "open_count": 2
}
```
- `params` is the list of limits that can be changed (`[]` for checks that only switch on/off). `unit` is `minutes`, `hours` or `count`.
- `values` = the limit in use for every param (default filled in). `customised` = the check is off or a limit differs from the default.
- `open_count` = open + acknowledged findings of this kind right now.

### PUT /findings/checks/{kind}
Body (both optional, at least one needed): `{ "enabled": false, "params": { "minutes_warning": 20 } }`
`data` = the new CheckState. Message: "Saved. The change applies from the next check ...".
Refusals (400), examples of `message`:
- `I do not know a problem check called "xyz"`
- `The check "Incident not updated for hours" has no setting called "minutes". Its settings are: hours.`
- `The check "Equipment overdue" has no limits that can be changed. You can only turn it on or off.`
- `"Warn when ... hours" must be between 1 and 168 (hours), not 0.`
- `"..." must be a whole number.`
- `The urgent limit cannot be lower than the warning limit: "Raise it as urgent ..." (30) is lower than "Warn when ..." (90).`
  (checked against what is stored too: setting only the warning above the stored urgent value is refused)
- `Nothing to change: say whether to turn the check on or off, or give a new limit.`

### POST /findings/checks/{kind}/reset
No body. Puts the check back to its standard limits and switches it on. `data` = CheckState.

### Defaults table
| kind | title | param key | unit | default | min | max |
|---|---|---|---|---|---|---|
| op_no_gideon | Operation without a Gideon | hours_ahead | hours | 24 | 1 | 168 |
| op_thin_roster | Operation with nobody on its roster | hours_ahead | hours | 24 | 1 | 168 |
| open_checkin_old | Check-ins never closed | hours | hours | 24 | 1 | 168 |
| incident_unassigned | Incident nobody has taken (serious or moderate; minor never watched) | minutes_warning | minutes | 15 | 1 | 1440 |
| | | minutes_critical (>= minutes_warning) | minutes | 60 | 1 | 2880 |
| | | moderate_factor | times | 2 | 1 | 20 |
| incident_stale | Incident not updated for hours | hours | hours | 6 | 1 | 168 |
| | | moderate_factor | times | 2 | 1 | 20 |
| equipment_overdue | Equipment overdue | (none) | | | | |
| letters_no_owner | Letters nobody holds | hours | hours | 24 | 1 | 168 |
| actions_no_owner | Actions nobody owns | hours | hours | 24 | 1 | 168 |
| checkin_refusals | Repeated refused check-ins | warn_count | count | 3 | 1 | 50 |
| | | critical_count (>= warn_count) | count | 6 | 1 | 100 |
| routine_unanswered | Routine check not answered | hours | hours | 6 | 1 | 168 |
| op_stuck | Operation stuck | hours_after_end | hours | 12 | 1 | 72 |
| | | minutes_late_start | minutes | 30 | 5 | 720 |
| job_stale | Background job stopped | multiplier | count | 3 | 2 | 20 |
| no_push_token_admin | Admins who cannot get phone alerts | (none) | | | | |

Storage (table `finding_settings`, key/value text): `check.<kind>.enabled` = "0" (only stored when off), `check.<kind>.<param>` = number
(only stored when different from the default), `digest.enabled` = "1"/"0", `digest.hour` = "7".

## 2. Morning summary

### GET /findings/morning
Read-only, worked out when asked (never mutates). `data`:
```json
{
  "date": "2026-10-13",
  "greeting_time_of_day": "morning",
  "problems": {
    "total": 3, "critical": 1, "warning": 2, "info": 0,
    "top": [ { "id": 12, "kind": "incident_unassigned", "severity": "critical", "status": "open",
               "title": "Incident INC-7 has nobody assigned", "why": "...", "suggestion": "...",
               "score": 112, "score_reason": "critical, open 2 h, not yet seen", "open_hours": 2 } ]
  },
  "starting_today": [
    { "id": 5, "name": "Dawn March", "venue": "Hall", "start_time": "10:00", "status": "scheduled",
      "gideon": "", "roster_count": 0, "needs": "no Gideon yet and nobody on the roster yet" }
  ],
  "overdue": {
    "equipment_holders": 1, "secretariat_actions": 1, "letters_waiting": 1, "routine_unanswered": 0,
    "lines": [ "1 person or operation holds equipment that should already be back.", "1 action is past its due date.", "1 letter is still waiting for a reply after the reply date." ]
  },
  "yesterday": { "incidents": 1, "critical_incidents": 1, "check_ins": 12, "refused_check_ins": 1 },
  "lines": [ "Good morning.", "3 problems are open: 1 critical, 2 warning.", "Most important: Incident INC-7 has nobody assigned.",
             "1 operation is on today: Dawn March at 10:00.", "Dawn March has no Gideon yet and nobody on the roster yet.",
             "Yesterday: 1 incident (1 critical), 12 check-ins, 1 refused check-in." ]
}
```
(`top` items carry every Finding field of FINDINGS_CONTRACT.md plus score, score_reason, open_hours; shortened above.)
- `problems` counts open + acknowledged findings; `top` is up to 3, most important first (`[]` when none).
- `starting_today` = operations whose event date is today (Nigerian time) with status `scheduled` or `active`, plus operations that started
  earlier and are still running; ordered by `start_time`. `needs` is "" when nothing is missing; `gideon` is "" when there is none.
- `overdue`: `equipment_holders` = people or operations holding equipment past its due date; `secretariat_actions` = open actions past their
  due date; `letters_waiting` = incoming letters past their reply date and not answered/closed; `routine_unanswered` = routine-check requests
  on running operations unanswered longer than the configured hours. `lines` is `[]` when nothing is overdue.
- `yesterday` = Nigerian yesterday (check-ins = accepted ones; refused = recorded refused attempts).
- `lines` = the whole summary as 2 to 10 short sentences, starting with "Good morning." ("Good afternoon." / "Good evening." later in the
  day). When nothing needs the Admin it contains "Nothing needs you today."
- Missing tables count as zero; the call does not error because a module has no data.

### Daily notification
Every day once the Nigerian hour is >= `digest.hour` (default 7), each active Admin gets ONE notification:
`type = "morning_summary"`, `reference_type = "morning_summary"`, no `reference_id`, `title = "Good morning: <short headline>"`
(e.g. "Good morning: 3 problems (1 critical), 1 operation needs attention" or "Good morning: nothing needs you today"),
`body` = the `lines` joined (max 500 characters). Tapping it should open the morning summary / Findings page. Sent at most once per day
(table `finding_digest_log`, the day row is inserted first), never twice by two servers or after a restart. Nothing is sent when the summary
is switched off or when it is earlier than the hour.

### GET /findings/digest
`data = { "enabled": true, "hour": 7, "sent_today": false }` (`hour` is Nigerian time, 4 to 12; `sent_today` = today's summary went out).

### PUT /findings/digest
Body (both optional, at least one): `{ "enabled": false, "hour": 8 }`. `data` = the new digest state. 400 for an hour outside 4-12:
`The morning summary hour must be between 4 and 12 (Nigerian time), not 3.`

## 3. Go functions for the Assistant (package `pkg/findings/usecase`, all re-check Admin; the actor needs roles loaded)
`CheckCatalog() []CheckInfo`, `ListChecks(actor) ([]CheckState, error)`, `SetCheck(actor, kind, enabled *bool, params map[string]float64) (CheckState, error)`,
`ResetCheck(actor, kind) (CheckState, error)`, `Morning(actor) (MorningSummary, error)`, `GetDigest(actor) (DigestState, error)`,
`SetDigest(actor, enabled *bool, hour *int) (DigestState, error)`. Errors are plain sentences; a non-Admin gets exactly `only the Admin can do that`.
Every change is audited (action "findings"), e.g. `changed the problem check "Incident nobody has taken": Warn when ... 15 min -> 20 min`.

## 4. Scheduler
The existing findings tick (every 5 minutes, first run 2 minutes after start-up) runs the morning-summary step right after the checks,
inside `safego`. The heartbeat is unchanged.


### Moderate incidents (incident_unassigned, incident_stale)
Serious (critical, or the older "high") incidents use the limits as before. A MODERATE incident is judged against the same
limits multiplied by `moderate_factor` (1 = same limits) and its finding is never above `warning`. Minor incidents are never watched.
