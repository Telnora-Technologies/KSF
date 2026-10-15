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
- 11 detectors every 5 min (was 13; letters_no_owner and actions_no_owner removed 2026-10-15) (first run 2 min after start-up): op_no_gideon, op_thin_roster, open_checkin_old,
  incident_unassigned, incident_stale, equipment_overdue, checkin_refusals,
  routine_unanswered, op_stuck, job_stale, no_push_token_admin. One notification per Admin when a finding opens, one
  escalation after 24 h if a critical one is still unseen. Auto-resolve, reopen, ack/resolve by the Admin, ranking with a
  stated reason. Heartbeats (`job_runs`) written by 9 existing schedulers (Beat lines only). API /api/v1/findings (Admin).
  Contract for the UIs: FINDINGS_CONTRACT.md. Assistant: adm-attention ("any problems?"), adm-finding-ack,
  adm-finding-resolve, adm-run-checks (sliceD_*.go). Guide: admin-problems, admin-assistant-agent (81 topics).
- Limits: incident severities in the app are only minor/moderate/critical (so "high" never occurs); if the findings job itself
  dies no alarm can be raised (the summary screen shows it as stale); NOT run on real MySQL.
- Web + phone Problems screens: being built (helpers), phone needs APK 1.0.11 (not built).


### Later on 2026-10-12/13 (committed and pushed, NOT deployed)
- Several actions from one sentence with ONE Yes (plan.go): each ready action is put aside (server memory, 30 min), one combined
  summary, every step re-checked first, honest report if one fails. Only all-action plans; plans that create what a later step
  needs (create-operation, add-user) and plans with a look-up keep the old confirm-each way. New splitter verbs (archive, cancel, ...).
- Remove a Gideon: backend `RemoveGideon` (pkg/operations/usecase/gideon_remove.go, Admin only, notifies, takes back the powers) +
  Assistant flow adm-remove-gideon.
- Noise control on the live alerts (migration adds attendances.left_alerted_at, attendances.quiet_alerted_at, trigger_logs.subject_ref):
  left-the-area cooldown 20 min, gone-quiet cooldown 30 min and only check-ins of the last 24 h, GPS anomaly never reports the same pair
  twice + 6 h cooldown, blacklist-match and incident-frequency silent for 60 min per subject. Who is notified is unchanged.
- Problems screens: web (pages/admin/Problems.tsx, ProblemsCard) and phone (ProblemsScreen, route guard `findings` added). Phone needs APK 1.0.11.
- REAL PASS 2026-10-13 on the local MySQL (test Admin created and deleted afterwards): tables and new columns migrate; 13 detectors run
  clean; second run opens nothing and notifies nobody (idempotent); acknowledge, resolve, reopen (occurrences 2) work; heartbeats flow;
  18 look-up sentences answer correctly; forged Yes and double Yes behave; the web Problems page loads real data and "I have seen it" works.
  Found and fixed: internal detector heartbeats cluttered the job list; a reopened problem kept the old closing note.
- Not verified: real phone (APK), push delivery of a finding, screenshots by eye (pane only captured a corner), Redis-based gone-quiet.


### Sentence test and routing layer (2026-10-13, committed and pushed, NOT deployed)
- About 1,250 everyday sentences (Admin 430, Secretary and Store keeper 310, field roles 513, harness 6) in `sentences_*_test.go`,
  run by `go test ./pkg/assistant/usecase -run TestSentences -v`. They check which task each sentence starts (first reply only, nothing
  is ever carried out). First run: 292 misroutes (about 23 percent), no permission leaks, no crashes. Now: 0 misroutes in all four tables.
- New first stage `routing.go` + `routing_0_howto.go`, `routing_admin.go`, `routing_field.go`, `routing_office.go`: tidies Nigerian English
  and typos (spoken()), notices a person / an operation / a store item in the sentence, applies ordered rules, then the older routers
  carry on as before. A rule with no flows (stopRule) sends how-to questions to the Guide. `deleteGuard`: "delete ..." (except an
  operation, offered as archive, or a broadcast, offered as recall) gets a plain "I never delete" answer.
- Dangerous opposites that were fixed: recall broadcast vs send, blacklist add vs lift, shift complete vs create, lost phone vs lost
  equipment, who has not sent a routine check vs ask for one, receive back vs add stock.
- Adding a new flow: add sentences to the tables; a rule that does not fire for a person's role is skipped automatically (allowedFor).
- Also fixed in the item matcher: torches/torch, radios/radio (es plurals).


### Problem-check settings and the morning summary (2026-10-13, committed and pushed, NOT deployed)
- Backend (pkg/findings): table `finding_settings` (key/value; only non-default values stored) and `finding_digest_log` (one row per day, claim-first
  so the morning notification is sent once). Every check has a plain catalog entry with limits (min/max/unit) and can be turned off (its open
  problems then resolve by themselves, note "this check was turned off") or reset. Same defaults as before, so nothing changes until the Admin
  changes something. Admin-only API: GET /findings/checks, PUT /findings/checks/{kind}, POST /findings/checks/{kind}/reset, GET /findings/morning,
  GET/PUT /findings/digest. Contract: FINDINGS_SETTINGS_CONTRACT.md.
- Morning summary (`Morning`): problems (top 3 with the reason for the order), operations on today (with "no Gideon yet" etc.), overdue items
  (equipment, routine checks; the Secretariat's actions and letters were removed on 2026-10-15), yesterday's numbers. Daily notification to every active Admin: default ON at 07:00
  Nigerian time (hour 4-12, switchable), type `morning_summary`.
- Assistant: adm-morning, adm-checks-list, adm-check-set, adm-digest-set (+ one extra line in the Admin opening greeting), routing_0_checks.go,
  sentences_checks_test.go (108 sentences), Guide topic admin-checks-settings (82 topics).
- Web + phone: Problems page/screen got a "Today" section and a "Settings" tab ("What I watch for") with the 11 checks and the daily summary card.
- REAL PASS on local MySQL + browser 2026-10-13: tables migrate (the column named `key` works), limits save/refuse plainly, turning a check off
  closes its problems, reset works, morning text correct, the website page shows real data and saving a limit through the page works, Assistant
  flows work (summary, Yes, read-back). NOT tested: the actual morning notification (sends only after 04:00 WAT, test was at ~02:00; check it the
  first morning after deploy), phone screens, push delivery.


### Interactive tutor (2026-10-13, committed and pushed, NOT deployed; phone needs APK 1.0.11)
- The Assistant also teaches: "teach me", "teach me how to ...", then the app highlights the REAL button on the REAL screen, shows a short step,
  waits for the person, then a short kind quiz. No pretend mode, no paid AI. 34 lessons for every role: see TUTOR_LESSONS.md. Contract: TUTOR_CONTRACT.md.
- Server: pkg/tutor (catalog in Go, progress per person in `tutor_progress` + `tutor_profile`, Admin summary, first-day offer, quiz, 11 routes under
  /api/v1/tutor). Steps: tap (harmless taps only), screen, look, understand (explain-only for anything that sends or changes something;
  an automatic check refuses a lesson that asks anyone to press a risky target).
- Assistant: tutor-menu, tutor-start, tutor-go (next/back/repeat/skip/hint/stop/quiz answers, by words or voice, only while a lesson runs),
  tutor-progress, tutor-admin-progress ("who has finished the check-in lesson"), tutor-dismiss, first-day line in the opening greeting.
- Web: overlay (spotlight ring on the real element that never blocks the real tap, bottom card, quiz, finish), Learn section in the Guide, ~110 real
  elements marked with data-tour. Phone: same overlay, TourTarget wrappers, Learn section in the Guide (no new screen).
- Tests: pkg/tutor (validation, role filtering, flow, API), a Go test that FAILS if a lesson points at a website element with no marker, 6 tutor
  sentence tables (about 800 sentences). Whole project tests green.
- REAL PASS 2026-10-13 on local MySQL + browser: lessons start by sentence, resume where they stopped, tapping the real tab/tile both works and advances
  the lesson, a risky button cannot be pressed during its step (server never called), quiz wording is kind, finish card, Admin progress, role filtering
  (member 8 lessons, Secretary 9, Admin 19), "Take me there" on both the Admin and Secretary layouts. Found and fixed: a lesson step order.
- NOT tested: the phone overlay (spotlight positions, tap detection) and all phone markers: needs APK + emulator; real people using it.

## Next (not started, awaiting the owner's go)
1. (DONE, see above) Proactive watching.
2. Noise control for left-area, gone-quiet, GPS anomaly, blacklist/incident-frequency alerts.
3. "What needs attention and why" + multi-step plans with one confirm; web + phone findings list; guide topics.
4. Real passes: browser + emulator on a local copy (never create accounts or type passwords on the live system).
5. Optional last: second lock inside backend functions (only if the owner wants it).

## 2026-10-15 note
- The Admin only RECEIVES from the Secretariat: every Secretariat-derived number was removed from what the Admin sees (the two Secretariat problem checks, the morning summary counts, four Insights measures, the briefing line about overdue meeting actions, roll calls and the Secretariat audit lines in the Operation record). The Secretary keeps her own equivalents.
