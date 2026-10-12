# What the Admin can do today (read from the code, 2026-10-12)

Source: a read-through of the Go routers/usecases, the web admin, the phone admin, the Assistant, the Guide and the schedulers. ALL_ENDPOINTS.md is partly
stale (still lists Units, /ai, lockdown, geofencing); the router files are the truth.

## 1. Accounts and roles
- Create one user, or many by CSV (first name, last name, phone; email and role optional; a new account has NO role). Temporary passwords from an import are
  erased about an hour after the import ends if nobody read them back.
- Edit or delete accounts (soft delete; username/email held back for reuse). Only Admin edits name and rank. Status: active, inactive, suspended.
- Guards: cannot suspend/deactivate/delete yourself or the last active Admin; cannot remove the last Admin role; cannot reset your own password.
- Grant permanent roles on an account: Admin, M&E, Inventory (Guardian), Secretariat, and the four Transport roles. Every other role comes only from an
  operation roster; Gideon from commanding an operation. Not even Admin can hand those out in the role editor.
- Reset a password: a temporary one is shown once, the person must choose their own, their sessions end.
- Look people up, export (audited), locations and 90-day location history, activity logs, the full audit log, user counts.
- "OtherUsers" (outsiders): create, edit, upload, list.

## 2. Operations
- Create (name, venue, date, start/end time, optional end date, optional venue pin); a future start makes it Scheduled and it starts by itself; edit.
- Start now, end now, cancel, archive, reactivate. Assign/change the Gideon (one running operation at a time per Gideon).
- DELETE an operation with everything under it (incidents, check-ins, checks, chats, shifts, roster): preview counts, type the exact name; the only thing that deletes incidents.
- Roster and team leads: add/remove people by role (surveillance, access control, traffic, crowd control, QRF, 4 transport), copy a roster, star a team lead.
- Shifts: create, batch, assign, tag, complete, delete, on-duty list. Training materials: upload and list.
- Zones: backend works, but NO screen opens zone management (gap).

## 3. Check-ins, analytics, incidents, checks
- Check-ins: see everyone's, by operation or date. Admin is exempt from secure check-in rules. Reset a person's registered phone (web only, Daily Analytics list).
- Command Analytics: periods up to 92 days, KPIs with comparison, teams and who is missing, operations, incidents, checks, insights, refused check-ins. Admin only.
- Incidents: see all, file against any operation, update status, escalate to QRF/Admin (not your own), reassign to a team queue, notes/media, close. Cannot "accept" from a queue.
  Risk patterns, exports (audited). No incident delete except the operation purge. Old incidents auto-archive after 365 days.
- Routine checks: see everyone's; ask anyone, including a Gideon. Admin cannot send one (not on an operation).

## 4. People outside the app, passes, traffic
- Blacklist (outsiders barred from the force): Admin and M&E add/edit/remove/import and link incident reports; Gideon read-only; adding/removing notifies the field roles.
- VIPs, VIP vehicles, entry badges, visitors: full control. Lost-pass requests: backend yes, NO screen (gap).
- Traffic/parking: backend full control; Admin apps show only parking status on the Live Traffic Map (no traffic screens).
- Workforce (outsiders the force manages): organizations, locations, ID slots, revoke with reason, CSV upload, onboarding wizard.
- Transport: backend treats Admin as a Transport Lead, but by owner rule (2026-09-24) the apps show Admin NO transport screens; Admin only grants the roles.

## 5. Communication
- Broadcast to everyone, a role, an operation or people (text or audio); see who read it; recall if unread; remove for everyone (audited). Emergency push.
- Notifications are personal. Chat with every user; create groups without limits; delete a chat from your own list only. See everyone online / last seen.
- Operation map for running AND finished operations; trails; nearest responders; find a person.
- Rule engine triggers (blacklist match, GPS anomaly, incident frequency, missed check-in) escalating to QRF/Gideon/Admin.
- Guide: see the questions people asked that it could not answer.

## 6. Inventory and Secretariat (new)
- Inventory: everything the Guardian can do, plus undo someone else's move (10 minutes). Not on the Admin menu in either app; reached by the Assistant (typed) and API.
- Secretariat: everything the Secretary can do, plus approve/send back letters (Admin only), open Admin-only records. On web: Secretariat in the sidebar. On phone: a dashboard row.

## 7. Web admin pages
Dashboard (total users, For you card, Guide, Assistant, tiles), Users, Roles, Bulk Import, Live Status, Audit and Logs, Operations Control, Operation Control, Operation History,
Operation Reports, Roles Overview, Assign Commander, Shift Scheduler, GPS Tracking, Regional, ID Management, Setup Wizard, Check-ins, Routine Checks, Operation Map, Central Map,
Analytics, Daily Analytics, Incident History, Alerts, Broadcast Hub, Emergency Push, Training, SOPs (placeholder), Blacklist, Verification Logs, Security (rules), VIPs, Vehicles,
VIP Report, Lost and Found, Chats, Notifications, Settings, Secretariat. Not on the web admin: Inventory, Transport, Compliance, lost-pass requests, working Manage Zones.

## 8. Phone admin
Drawer: Dashboard, Users, Operations, Tracking, Chats, Training Center, Settings, Blacklist, Guide, Assistant. Dashboard tiles mirror the web (Check-ins/Routine Checks/Operation Map sit under
Audit and Compliance on the phone). Not on the phone: reset registered phone; zones; inventory; transport; parking.

## 9. Assistant (Admin)
Actions: create operation, assign Gideon, add to roster (one or several teams), add user, reset password, start/end/cancel/archive/reactivate operation, ask for a routine check, broadcast,
zone officer, venue pin; plus every Inventory and Secretariat flow. Look-ups: briefing, who checked in, where is a person, routine issues, roster count, incidents, overdue checks, team leads,
operations, check-ins by team, person info, recent changes, what people asked, refused check-ins. The briefing lists unstaffed operations, missing check-ins, ending today, issues,
serious incidents, letters waiting, overdue actions and unanswered Guide questions.

## 10. What happens automatically that involves the Admin
Critical incidents ring every Admin; incidents with no operation go to every Admin; escalate-to-Admin; routine-check issues; left-the-venue and gone-quiet alerts; parking over capacity/full;
letters awaiting approval; actions 2+ days overdue; rule-engine escalations; Guide questions forwarded to Admin. Schedulers: shift reminders, rule engine (5 min), operation completion and
start (every minute), gone quiet, location prune, notification prune, incident archive, Secretariat chase (10 min).

## 11. Deliberate limits and known gaps
Gideon is operation-only; nothing is hard-deleted except the Admin purge; the Assistant never deletes (it offers to archive); transport screens hidden from Admin by owner rule.
Gaps: Manage Zones has no button; lost-pass requests have no screen; reset-phone is web only; compliance and member-performance have no Admin screen; phone `incidentDelete` flag has nothing behind it.

## UPDATE 2026-10-12 night: what changed for the Admin since the first version of this file
- Secretariat (Admin = everything the Secretary can do, plus): approve or send back letters (Admin only), an approval briefing before approving (who wrote it, to whom, what it says, related letters, checks), see Admin-only records, receive the escalations
  (action 2+ days late, blocked action 2+ days late with what holds it up, letter waiting for approval), receive the Monday look-back notice. Priorities (what matters most) add Admin-only items: operations with no Gideon or roster (starting within 48h), serious open incidents, equipment requests waiting.
- Secretariat features the Admin can use: meetings with clash check and meeting brief, minutes, actions with dependencies and recommended next steps, letters/circulars, notices with read receipts, register, library, matters (threads), operation file, search, patterns,
  attendance (users directory without phone/email, operation attendance from real check-ins, roll calls for operations / meetings / other gatherings).
- Assistant for the Admin is smarter: corrections mid-task ("make it 20", "change the date to Friday", "not Mia, Tom", add/remove people), go back / start again / never mind, Why? with real reasons for about 20 tasks, "I understood" chips, spoken clean-up
  (um, number words, comma/colon), several tasks in one sentence (each confirmed), voice typing (mic), everyday phrasing (what is still pending, who is behind...). The opening briefing also lists letters waiting for approval and overdue actions.
- Phone: Admin gets a Secretariat row (letters waiting), the For-you card, Attendance and the other Secretariat screens; web: Secretariat entry opens the same pages.
- Admin menu in the Assistant stays short (briefing, my desk, approve a letter, my actions + inventory low/stock); everything else works by typing.
