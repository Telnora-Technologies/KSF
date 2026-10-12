# Admin Assistant: the "agent" upgrade (started 2026-10-12)

Owner's request: make the KSF Assistant smarter and able to do much more, like an agent. Rule-based, no paid AI,
nothing deleted, deploy only when the owner says. The owner approved this order on 2026-10-12:
**safe core first, then more abilities.** Changing the live website's own functions (the "second lock" idea) is
deliberately NOT part of this: the safety is built inside the Assistant, so the website and phone behave as before.

## Phase 1 audit (read-only, 2026-10-12) - key facts
- 100 Assistant flows before this work. Neither web nor phone Admin screens are changed by this plan.
- Many backend functions rely on the route middleware for the Admin check (all Operations writes, RegisterUser,
  roster add, Workforce, Blacklist, Access Control, Parking, rule engine, most Transport). The Assistant's
  `Who` rule is therefore the only gate for those: every new Admin flow also re-checks `CallerHasRole(ADMIN)`
  inside Execute.
- Validation that lives only in handlers (Operations.Validate, ValidatePrivilegedRoleGrant, Broadcast.Validate...)
  must be repeated by any flow that skips the handler.
- Role checks only work if the actor's roles were loaded (`GetRoles()`), as the middleware does.
- Background jobs (9 tickers in cmd/scheduler.go): no alert has a status (open/acknowledged/resolved), failures are
  only logged, no heartbeat, noisy alerts (left-area / gone-quiet flapping, GPS anomaly up to 48/day, blacklist and
  incident-frequency without dedupe). Unwatched conditions: operation without Gideon, thin roster, stale/unassigned
  high incident, overdue equipment, unowned letters/actions, refused check-in spikes, stuck operations, job health.
- Dead on both platforms (do not resurface): Manage Zones (owner decision), phone legacy department screens, phone
  VIP-vehicle screens. No UI for: shift delete/complete/edit, training edit/delete, role-head assign.
- Stay as buttons (never conversational): uploads (files, audio, photos, CSV), map pin, operation purge (exact name),
  granting the Admin role, emergency push.

## Done
### Item 1 - safe core (commit 6916158, pkg/assistant/usecase/guard.go, verify.go, engine.go)
- A Yes only counts for a summary the server itself showed (one-time ticket per summary, 15 min). A Yes with no
  ticket just shows the summary. Changing an answer after the summary needs a new summary.
- A repeated Yes (double tap / replay) says "already done" and does nothing (5 min); one person's actions run one at a
  time. A deliberate repeat goes through a fresh summary and is allowed.
- Honest failures: `partial(done, err)` lists what was done and what stopped; no more false "Nothing was changed".
- Read-back (`flowDef.Verify`): after create-operation, assign-gideon, add-roster, change-operation, add-user the
  Assistant re-reads the record and says "Checked: ..." or "something is not as expected" (also audited).
- Audit: the "assistant" line now includes the summary; `assistant_failed` and `assistant_refused` lines; sensitive
  look-ups (where-is, person-info, recent-activity, vip-on-site, what-people-asked, refused-checkins) are audited.
- A follow-up phrase re-checks the role; required answers cannot reach the action empty; answer text cut at 1000
  bytes; 60 messages/minute per person.
- Tests: pkg/assistant/usecase/guard_test.go (10), existing suite green.

### Item 2 - more abilities (merged 2026-10-12, all committed and pushed, NOT deployed)
- Slice A `adm-*` (sliceA_*.go): edit operation (name/venue/date/times/last day), remove from roster, team lead, edit user
  (phone/email/suspend/activate), account roles (never Admin), reset check-in phone, shift create/reassign/complete,
  who is on the roster. Gap: no way to clear a Gideon (needs a backend function).
- Slice B `adm-*` (sliceB_*.go): open incidents / detail / note / close / reassign (reopen answers "not possible"), recall
  broadcast + receipts, blacklist look-up / add / lift, rules list / toggle, Admin zone status, audit trail, lost and found.
  Skipped: escalate (pointless for the Admin), accept (backend refuses the Admin by design), emergency push, uploads.
- Slice C `sec2-*`, `inv2-*` (sliceC_*.go): cancel/hold meeting, reassign/withdraw action, withdraw minutes/register/document,
  update register, matters link/close, library add/revise, submit draft, roll call reopen/remove/mark-all, Admin desk;
  item edit, single count, undo any, equipment requests, kits. Note: roll-call "remove entry" really deletes the row of an
  OPEN roll call (existing backend behaviour, the screens already do it); say if it should go.
- Menu: `adm-`, `sec2-`, `inv2-` flows never appear on the short menu (reached by saying what is wanted).

### Proactive watching (pkg/findings, merged, NOT deployed; creates tables `findings` and `job_runs`)
- 13 detectors every 5 min (first run 2 min after start-up): op_no_gideon, op_thin_roster, open_checkin_old,
  incident_unassigned, incident_stale, equipment_overdue, letters_no_owner, actions_no_owner, checkin_refusals,
  routine_unanswered, op_stuck, job_stale, no_push_token_admin. One notification per Admin when a finding opens, one
  escalation after 24 h if a critical one is still unseen. Auto-resolve, reopen, ack/resolve by the Admin, ranking with a
  stated reason. Heartbeats (`job_runs`) written by 9 existing schedulers (Beat lines only). API /api/v1/findings (Admin).
  Contract for the UIs: FINDINGS_CONTRACT.md. Assistant: adm-attention ("any problems?"), adm-finding-ack,
  adm-finding-resolve, adm-run-checks (sliceD_*.go). Guide: admin-problems, admin-assistant-agent (81 topics).
- Limits: incident severities in the app are only minor/moderate/critical (so "high" never occurs); if the findings job itself
  dies no alarm can be raised (the summary screen shows it as stale); NOT run on real MySQL.
- Web + phone Problems screens: being built (helpers), phone needs APK 1.0.11 (not built).

## Next (not started, awaiting the owner's go)
1. (DONE, see above) Proactive watching.
2. Noise control for left-area, gone-quiet, GPS anomaly, blacklist/incident-frequency alerts.
3. "What needs attention and why" + multi-step plans with one confirm; web + phone findings list; guide topics.
4. Real passes: browser + emulator on a local copy (never create accounts or type passwords on the live system).
5. Optional last: second lock inside backend functions (only if the owner wants it).
