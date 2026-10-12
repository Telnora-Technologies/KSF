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

## In progress (3 parallel slices, each in its own worktree, merged after review)
- Slice A (adm-*): edit operation, remove from roster, team lead, edit user/suspend, account roles (not Admin),
  reset check-in phone, shifts, roster look-up.
- Slice B (adm-*): incident look-ups + note/close/reassign, recall broadcast + receipts, blacklist look-up/add/
  deactivate, rule triggers list/toggle, Admin zone-status, audit trail, lost-and-found look-ups.
- Slice C (sec2-*, inv2-*): Secretariat and Inventory gaps (cancel/hold meeting, reassign/withdraw action,
  withdraw minutes/register/document, matters, library, roll-call reopen/remove/mark-all, item edit/count, requests,
  kits, Admin desk).

## Next (not started, awaiting the owner's go)
1. Proactive watching: a `findings` table (kind, subject, severity, first/last seen, status open/acknowledged/
   resolved, why), idempotent detectors on a scheduler with heartbeat, one summary notification per finding.
2. Noise control for left-area, gone-quiet, GPS anomaly, blacklist/incident-frequency alerts.
3. "What needs attention and why" + multi-step plans with one confirm; web + phone findings list; guide topics.
4. Real passes: browser + emulator on a local copy (never create accounts or type passwords on the live system).
5. Optional last: second lock inside backend functions (only if the owner wants it).
