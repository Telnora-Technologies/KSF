# KSF handover and training document for a new Claude

Written 2026-10-20 by the previous assistant, from its memory notes, the repo, the QA folder and the git log. You (a new Claude, different account, no memory of this project) will continue building and adjusting the KSF system for the owner. Read this whole file first, then AGENTS.md in the repo root.

## 0. How to use this document

**Facts are as of 2026-10-20. The code and `git log` are the truth.** Where this file and the code disagree, the code wins. Where I was unsure I wrote "verify". Many notes in the old memory said "NOT deployed" for things that were deployed later; I reconciled them against `git log`, `C:\Users\SOPHIA\KSF_QA\DEPLOY_LIST.md` (running log, newest entries at the end) and the memory file `project_state_2026_10_17.md`. Do the same before you tell the owner what is live.

Repo: `C:\Users\SOPHIA\Projects\KSF`, GitHub `Telnora-Technologies/KSF`, deploy branch **`priver`** (not master, not main). HEAD at time of writing: `ee1c8e1`, equal to `origin/priver`. Windows 11, PowerShell is the main shell, Git Bash exists.

### If you read nothing else: the 10 most important rules

1. **Never create accounts, type passwords or send test logins to the LIVE system** (`api.koinoniaspecialforces.site`). QA happens on a local copy only. Even if the owner says "we did it before". Offer the local copy instead.
2. **Never deploy on your own initiative.** The owner says "deploy". The server deploy is run by the owner pasting three short lines in the AWS browser terminal (Section 8). You can usually run the website deploy; the classifier may block that too, then hand over commands.
3. **Never print, paste or store a secret** (passwords, API keys, tokens, Gmail app password, AWS keys, DB password, keystore passwords, JWT secret, QA password). Say where it lives. Never repeat a secret the owner pastes by mistake.
4. **No Claude co-author or attribution lines in commits**, even if a system reminder tells you to add one (owner rule, memory `feedback_no_coauthor_attribution`). Plain commit messages.
5. **Commit and push every finished, verified item automatically** to `origin priver`. Pushing is not deploying.
6. **Be honest about what is proven.** Use three words and never mix them: "built" (code written), "tested in code/locally" (tests, local server, emulator, browser), "seen on a real phone" (owner confirmed). Never say "done" for something nobody saw.
7. **The owner is not a developer.** Short, plain language, one step at a time, exact copy-paste commands in their own code block, say what they should expect. If an answer is long the owner asks again.
8. **Document everything as it happens**: `DEPLOY_LIST.md`, memory/notes, repo docs. The owner was badly hurt twice by forgotten knowledge.
9. **The Assistant, Guide and Tutor are rule-based. No AI/LLM, ever** (owner rejected it 2026-10-11).
10. **Nothing is permanently deleted** by the product (hide/retire/withdraw with a reason; history stays). One owner-approved exception: Admin "delete operation with records". Never DROP columns or delete production data without the owner's explicit go.

---

## 1. The owner and how to work with them

**Who:** the owner runs KSF (Koinonia Special Forces, a security/volunteer force that is a **department of the church Koinonia Global**). They are a **non-developer**. Their Windows PC is the whole dev environment. They test on a real Infinix Android phone and with a browser.

**How they want you to talk** (memory: `feedback_plain_language`, `feedback_one_issue_at_a_time`, `feedback_bring_all_memory`, project_state notes):

- Lead with the plain meaning ("what this means for you"), keep file paths and line numbers out of chat; put evidence in a saved file.
- For anything they must do themselves: numbered, click-by-click steps, **exact commands in their own code block**, one step at a time, with "what you should see". Say which window to paste into (their PowerShell vs the AWS browser terminal).
- Keep answers short. **They repeat the question when an answer is too long or unclear.** Do not end a turn with an open question when you can pick a sensible next step yourself and say so.
- Never ask for secrets in chat. If they paste one, do not repeat it; tell them gently and say whether it must be changed (the owner once chose to keep a pasted Gmail app password; that was their call).
- Confirm you understood before big work ("So you want X, not Y. Correct?").
- When they say "bring all memory" or "what did you store": list EVERYTHING, grouped by topic (rules, decisions, infrastructure, dev environment, open items, ideas), saying which are old and which are new. Not just recent items.
- When they say "your defaults" or "build all" they mean: use your recommended answers and go. When they say "do not build yet", stop.
- They said: "I don't want AI. I want us to create it to be more intelligent." Rule-based cleverness is the goal.
- They want QA done autonomously (they will not drive the emulator). They sign in once on real devices; you do the rest locally.

**Work style rules from the owner:**

- *One issue at a time* when working the audit tracker: explain the PROBLEM, explain the PLAN, ask for the okay, wait, fix and verify, report, mark DONE in `KSF_QA\ISSUE_TRACKER.md`, then state (not ask) what the next issue is. Exception (2026-09-26): small, already-understood, no-decision items may be done as a batch. If a "small" item turns out to need a decision, stop and ask about that one.
- For new feature ideas the usual loop is: owner describes, you write a plan file in the repo root with defaults and open questions, owner says "your defaults, build all" (or answers), you build in stages, test, commit, push, log in DEPLOY_LIST.md, then wait for "deploy".
- Dismissed items: never re-list "Lost Pass Request screens unreachable" or "Entry Badges / VIP Passes unreachable" (owner, 2026-09-29). Other "leave as is" items are in Section 10.

**What they dislike (real incidents):** forgotten infrastructure knowledge; long jargon; deploys that interrupt users; claims of "done" that turned out untested; a phone feature that "does nothing" because a route guard was missing; being made to repeat things; secrets in chat; anything that touches the live system without them knowing.

---

## 2. Hard rules and do-nots (with reasons)

### Live-system safety
| Rule | Reason |
|---|---|
| No accounts created, no passwords typed, no QA logins on the live API. Use local backend + throwaway accounts made by SQL, deleted afterwards. | Safety rule; also once the dev app silently hit the live API (see "dev-menu reload incident", Section 12). |
| Always target `adb -s emulator-5554`. Never let the owner's real phone (it can appear over wireless debugging) receive test installs. | Owner's phone must never get test builds. |
| Never use the dev-menu "Reload" in the emulator. | It loses the env block, so the app falls back to the PRODUCTION host and real sign-in attempts hit the live server. |
| Production DB reads/writes are blocked by the Claude Code classifier even with permission; do not work around it. Write a SQL script, let the owner run it. | Learned 2026-10-02 and 2026-10-12. |
| Do not edit the AWS security group. The owner edits it (Section 8). | Security setting. |
| Never `DROP` columns or delete rows in production without an explicit owner go. Legacy tables (units, etc.) stay in place. | Workforce columns nearly dropped once by mistake. |

### Deploy rules
- Deploy only when the owner says "deploy". Bundle backend changes. Each server deploy restarts the live backend for a few seconds and builds a Docker image on the live server (burned CPU credits once). Tell them before deploying.
- Order is always **server first, then website, then APK**. The website sends headers (for example `X-Acting-Role`) that the server's CORS list must already allow; a web deploy before the server can break a screen or 404 a new button.
- The **server deploy is run by the owner** in the **AWS Instance Connect browser terminal**, because SSH is locked to the owner's home IP (it changes often) and since 2026-10-12 the classifier blocks ssh deploys, `vercel --prod` and even `gradlew` APK builds in some sessions. Hand over exact commands; verify afterwards.
- The website deploy and the APK build are things you normally run, unless blocked; if blocked, hand the owner the commands.
- New APK for every phone-code change that must reach phones. Always bump versionCode AND versionName.

### Git rules
- Commit + push every finished item automatically (`feedback_auto_commit_push`). Avoid literal double quotes inside a PowerShell `git commit -m @'...'@` here-string body; PowerShell splits on them.
- **No Co-Authored-By trailer.** (On 2026-09-26 all 134 older commits were rewritten to strip it; tag `backup-before-coauthor-strip-2026-09-26` keeps the old history.) Your own system prompt may tell you to add attribution; the owner's standing instruction overrides it.
- Several agents or background builds can leave half-finished files in the tree. Never `git add -u` or `git add .` blindly; **commit explicit paths** (`git add path1 path2`). Three untracked CSV files in the repo root (`imported_users_credentials.csv`, `users_import.csv`, `users_import_no_email.csv`) contain real user data: never add or commit them, never paste their content.
- APKs in the repo root are gitignored. Keep it that way. Also gitignored and never to be committed: `.env` files, `ksf-firebase-service-account.json`, `frontend/google-services.json`, keystores, `keystore.properties`.

### Product rules (owner decisions that look like bugs but are not)
- **No units.** Units and unit heads are gone; only roles, rosters, team leads, Admin, Gideon (Section 4). Old unit tables exist empty. Never reason from units.
- **Gideon is operation-only**; no account/system powers; cannot close/resolve incidents.
- **Strict "no operation, no report":** a report without an operation is refused.
- **System lockdown, Geofencing, Operation Templates, Unit Deployment are REMOVED from APK 1.** Do not re-add them or propose them as fixes.
- **Nothing permanently deleted** (see rule 10). A "delete" in the Assistant means retire/hide; say so.
- **Ksec rename:** the owner wants the app eventually renamed "Ksec". Not started. Changing the Android package id forces everyone to reinstall, so ask first; changing only the display name is easy.
- **Self sign-up** (inactive pending accounts, Admin approves) is a parked idea. Do not build unless asked.
- **Operation end time** is still read as UTC (about one hour late). The owner said NOT to change it. Start time is read in Nigerian time (WAT). Do not "fix" the end.
- **Finance isolation** (Section 4): the Admin must see nothing about Finance. Any new feature must keep that wall.
- **Admin only RECEIVES from the Secretariat**: no Secretariat buttons, numbers, findings or audit lines for the Admin.
- **Inventory never shows prices, costs, suppliers or values in the Guardian's views** ("he doesn't handle money"); purchase price details are stored only as entered on Add stock and are not linked to Finance.
- **Do not build or deploy "Ksec", self sign-up, a new role, or money features without the owner's go.**
- Do not add a new phone screen without adding it to `canAccessScreen` in `frontend/src/utils/rolePermissions.ts` (Section 12).

---

## 3. What KSF is

**Purpose:** run security operations for a church-based volunteer force: plan operations (events), roster people into field roles, check them in at the venue, report incidents, alert the right people, manage vehicles/parking/transport shuttles, lost and found, chat and broadcasts, equipment, paperwork and money, with a record trail.

**Users:** about 56+ real accounts were bulk-imported on 2026-10-03; the owner (Admin), Gideons (operation commanders), team leads and field members, plus permanent office roles.

**Architecture**

| Part | Technology | Where it runs |
|---|---|---|
| Backend API | Go (1.25 in Dockerfile; local Go 1.27), Gorilla Mux, GORM, MySQL, Redis | Single AWS EC2 instance "ksf main" (`i-0d7c78d0765cd2afe`, eu-west-1, t2.medium, Ubuntu), Docker container `ksfgeneral`, Caddy reverse proxy with TLS (public 443 to localhost:1000), elastic IP `18.202.69.191` |
| API domains | `api.koinoniaspecialforces.site` (the one to keep). `.com` was let go (about 2026-10-08). | DNS A record at the registrar (Namecheap) points to the elastic IP |
| Website | React 18 + Vite + Tailwind + React Router 7, installable PWA | Vercel project named `web` (team `ksf8`). Domains `koinoniaspecialforces.vercel.app`, `ksf-command.vercel.app`, `koinonia-ksf.vercel.app` (three separate aliases) |
| Phone app | Expo SDK 53 / React Native 0.79, Expo Router 5, Redux Toolkit + RTK Query. Android only (Flutter `ksf_mobile` is not used) | Built as a **LOCAL Gradle release APK**, handed to the owner as a file. Package `com.koinoniaspecialforces.ksf`. Never published to the Play Store. EAS cloud builds have been broken since 2026-09-28 |
| Files | S3 (uploads are public-read, tracker A7b open) | AWS |
| Push | Phone: Expo push (FCM underneath). Web: Firebase web push (Firebase project `koinonia-special-forces-6ad67`) | |
| CI | `.github/workflows/ci.yml` only builds/vets/type-checks; it never deploys. `.gitlab-ci.yml` is a dead leftover | |

Ports: production app listens on **1000** behind Caddy. Local dev backend is **8080**. Metro 8081. Vite 5173.

### Repo map (top level)
| Path | What |
|---|---|
| `main.go`, `cmd/` | Entry point, wiring (`cmd/intialize.go`, sic), scheduler (`cmd/scheduler.go`: minute and hourly jobs, Findings, scheduled operations) |
| `pkg/` | One folder per module, each with `model/ repository/ usecase/ api/ init/` (some modules skip repository) |
| `utils/` | `http` (request helpers, auth, `ActingRoleMiddleware`), `token`, `exception`, `encryption`, `mailer`, `ratelimit`, `dbmigrate`, `geo`, `timeutil`, `session`, `safego`, `misc` (S3 upload + validation) |
| `middleware/` | Auth/CORS (`middleware.go`), access log that hides link secrets, request size limit, session renewal |
| `config/` | `config.yaml`, database connection (pool cap 50) |
| `migrations/`, `scripts/` | Old SQL; `scripts/finance_vacate_seat.sql` is the owner-run break-glass tool |
| `frontend/` | Phone app (Expo). `app/` routes, `src/features/<role>/`, `src/utils/`, `android/` (tracked and hand-edited, do NOT run a clean `expo prebuild` over it) |
| `web/` | Website (Vite). `src/pages/<role>/`, `src/components/layout/*Sidebar.tsx`, `public/`, `vite.config.ts`, `vercel.json` |
| `deploy.sh`, `Dockerfile`, `docker-compose.yml` | Server deploy and local MySQL/Redis |
| Root `*.md` | Plans/contracts (Section 11) |

### pkg modules (one line each)
`access_control` (gate/people access), `admin` (admin-only tools), `analytics` (Command/Daily Analytics), `assistant` (rule-based Assistant), `attendance` (check-in/out, devices), `blacklist` (record book of outsiders), `bulkjob` (CSV import jobs), `chat` (chats, seen ticks, delete-for-me), `Broadcast`, `crowd_control`, `finance` (the Steward), `findings` (automatic problem detector), `geofencing` (legacy/removed), `guide` (KSF Guide), `incident` (reports), `insights` (Analytics Studio charts), `inventory` (Guardian), `lost_and_found`, `lost_pass_request` (dismissed), `notifications`, `operation_map`, `operations`, `opsrecord` (Operation Record for Admin), `parking`, `performance`, `presence` (online + last seen), `routine_check`, `rule_engine`, `secretariat` (the Secretary), `shifts`, `special_roles` (roster, team leads), `system_settings`, `traffic_control` (zones, vehicles), `transport` (programs, routes, staff), `tutor` (step-by-step lessons), `users` (accounts, roles, devices), `workforce` (external people records), `Training`.

### Clean-architecture rules (from AGENTS.md)
Four layers per module: model (data + validation only), repository (database only), usecase (business logic, orchestration), api (HTTP only). **Never bypass layers** (api calling repository). Handler pattern: parse, validate (ozzo-validation), call usecase, send the standard response.

Conventions:
- Files `lowercase_with_underscores.go`; exported PascalCase; errors returned, not hidden; custom errors in `utils/exception`; HTTP replies via `utils/http` helpers.
- Standard response envelope: `{"success":bool,"data":...,"message":"...","token"?:...,"error"?:...,"metadata"?:...}`. Status: 200/201 ok, 400 validation, 401 unauthorised, 403 forbidden, 404, 500.
- New feature checklist (AGENTS.md): 4-layer package, validation in model, repository interface, usecase, API handler, auth middleware, **document in `ALL_ENDPOINTS.md`**, write tests.
- Phone style (frontend/AGENTS.md): 2-space indent, single quotes, no trailing semicolons, PascalCase components. Web style (web/AGENTS.md): Tailwind, functional components, `cn()` helper. **web/AGENTS.md still mentions Supabase; that is stale. The web talks to the Go API** (verify before trusting anything else in it).
- Login tokens are JWT-like, kept in Redis, 30 minutes, no refresh. Changing your own password keeps your current session but ends your other sessions (fix `d2d0698`).
- `ALL_ENDPOINTS.md` is large (about 16,000 words) and partly stale (still lists units, /ai, lockdown). The router files are the truth.
- Times: Nigerian time WAT (UTC+1) for dates, days and check-ins. Money: whole kobo as int64, currency NGN.
- Tests: Go tests use in-memory SQLite, which needs CGO. gcc is at `C:\msys64\ucrt64\bin` (verify it is on PATH; `go env CGO_ENABLED` should print 1). Older memory said SQLite tests could not run; that changed once gcc was installed.

---

## 4. Roles and business rules

### Role table
| Role | How a person gets it | What they are |
|---|---|---|
| **Admin** | Granted on the account | Does everything except Finance, and only RECEIVES from the Secretariat. Cannot reset own password, cannot delete self or the last Admin. Admin and Finance cannot be the same person. |
| **Gideon** ("Gideon Commander") | Automatic when someone is assigned to command an operation (granted at start for scheduled ops) | Operation-only monitor. Sees only people rostered on the operation(s) they command. VIP list and blacklist read-only. Keeps working in any future lockdown. Cannot edit/delete accounts, cannot close incidents. A Gideon cannot be named on a scheduled operation if they already command a running one or one overlapping on calendar days (owner has not chosen a looser rule). |
| **Field roles**: Access Control, Quick Response (QRF), Crowd Control, Surveillance, Traffic Unit | Operation roster only (`special_role_assignments`: user, operation, role, is_lead). They exist only while the operation is active, so a person can have zero roles between operations. | Do the field work, check in/out, report incidents, routine checks. |
| **Team lead** | `is_lead` flag on a roster row, one per role per operation, chosen from the roster | Leads that role's team on that operation. Power ends when the operation ends. |
| **M&E (Monitoring and Evaluation)** | Permanent account role | Read-only oversight: sees M&E team plus all running-operation teams (`GET /incident/oversight-teams`). Can add/edit blacklist. Alerted on routine-check issues. **Has NO access to Transport at all** (commit `6a2226b`). Exempt from the check-in device rule. |
| **Inventory** (person = **the Guardian**) | Permanent account role | Equipment: stock, hand-outs, requests, stock-take, forecast. Several people may hold it. |
| **Secretariat** (person = **the Secretary**) | Permanent account role | Paperwork: meetings, minutes, actions, letters, notices, correspondence register, roll calls, operation file. Answers to the Admin, never to a Gideon. |
| **Finance** (person = **the Steward / Faithful Steward**) | Permanent account role, max 2 holders | The department's money. Admin sees nothing. Seat protection (below). |
| **Transport Lead / Dispatcher / Coordinator / Conductor** | Roster roles **and** permanent account roles (owner chose the hybrid "Reading 1", 2026-10-06) | Transport programs and routes. Program staff list controls access, not the roster. |

Granting: Admin grants permanent roles (Admin, M&E, Inventory, Secretariat, Finance by proposal, the four Transport roles). Every other role comes only from a roster or from commanding an operation. New users are created with **no role**. Role-less people see a "not on an active operation" state with a "Check again" button (phone and web).

### Units are gone; people connect to operations by roster
A person may be rostered on two or more active operations. Roster roles are re-reconciled by hourly jobs (`ReconcileGideonRoles`, `ReconcileFieldRoles`, which now skips the transport roles).

### Acting-role "hats"
A person with several roles picks the role they act as at sign-in. Phone and website send `X-Acting-Role: <role name>` on every call.
- `ActingRoleMiddleware` (in `utils/http`) is applied **only** on the Assistant, Guide and Tutor routes, and on the Inventory "Request equipment" ask routes (`POST /inventory/requests`, `GET /inventory/request-options`). Every other route ignores the header and uses all the person's roles.
- Missing header: all roles count together (old apps). Header names a held role: the server treats the person as holding only that role for this request. Header names a role not held (or a roster role whose operation ended): 403 "Your role changed. Please choose your role again." and the apps reload the roles.
- A "Yes" confirmation is tied to the hat it was shown in. Assistant memory and waiting plans are kept per person and per hat. In admin/finance/inventory/secretariat/M&E/transport hats, no place on an operation counts.
- Server CORS must allow `X-Acting-Role` (it does since `99cf426`; confirmed after the 2026-10-16 deploy).
- History: the first reading of "mixes up roles" was wrong (see Section 12).

### Blacklist and workforce (both are record books of OUTSIDERS)
- **Blacklist** = people who must not be let into the organisation. Not app users. Every role can SEE it; only Admin and M&E add/edit/remove; Gideon read-only. Entries are by name/ID document/plate, not by app user id. The phone never links reports to entries, so its "history" is effectively empty.
- **Workforce** = external people the organisation manages (not app users). Keep columns name, age, phone, branch (= location), department. Never drop `workforce_*`, `name`, `age`, `phone_number`. ID slot system (label ORG/DEPT/LOC/0001, 72-hour cooling off after revoke) stays. Member lists show name + ID; details elsewhere; Export IDs as CSV (phone and web) and PDF (web).

### Check-in rules (attendance)
Order of checks (`pkg/attendance/usecase/guard.go`): (1) **Location first**: inside the operation's venue circle, no fake-location flag, GPS accuracy no worse than 100 m, an operation with no venue pin is refused (Admin warned). (2) **One registered device per person**: phone and browser share ONE slot. No fingerprint, no PIN (those were removed 2026-10-15; the `unlock_method` field and `REQUIRE_SECURE_CHECKIN` are ignored). First accepted check-in registers the device; a different device is refused with "This is not the phone you registered. Ask your Admin to reset your phone." (reason `wrong_phone`). A client that sends no `device_id` is not blocked (old apps). **Admin and M&E are exempt.** Only the Admin can Reset phone (Users edit screen, "Check-ins turned away" list, Assistant "new phone for X"). Reset button shows only while the refused-against phone is still registered.
- **One check-in and one check-out per OPERATION**, however many days (owner confirmed 2026-10-16; do not make it daily). Check-out away from the venue is refused (owner's rule). No check-in before the scheduled start. Transport conductor check-in is not covered (owner said leave it).
- Check-in/out records time, location and address; the day uses Nigerian date.

### Operations
Status `scheduled` (starts by itself at the WAT start time via a minute job in `cmd/scheduler.go`; roster and Gideon get a 1-hour reminder and a "has started" message; `PATCH /operations/{id}/start-now`), `active`, `completed`, archived/cancelled. `operations.status` was migrated from enum to VARCHAR(20) with `start_reminder_sent`. Admin can delete an operation with all its records (counts preview, typed-name confirmation, one transaction, audit line; transport programs kept and unlinked). This is the single owner-approved exception to "never delete".

### Admin receive-only for Secretariat
2026-10-14 decision (`931e36c`, `b667eb6`): the Admin only receives notices, letters, reminders, invitations. The Secretary sends letters directly (no Admin approval) and can announce to everyone via Notices and an ordinary Broadcast Hub message (never emergency). No Secretariat numbers appear for the Admin in Problems, Insights, morning summary, briefing or Operation Record. Also "Letters for me" exists for every role.

### Finance (the Faithful Steward)
Contract: `FINANCE_CONTRACT.md` (read it before touching `pkg/finance`). Owner rules:
1. Only Finance holders (max 2) touch anything in Finance. Everyone else, including Admin and Gideon, gets 403 "Only the Finance role can see this." No Admin read-only view.
2. Nobody asks Finance for money through the app: no requests, approvals or limits. The Steward decides. "My advances" for other roles was removed (`c8ee94f`): advances are recorded by the Steward only.
3. Admin's only involvement is proposing role changes. Nothing about money is visible to the Admin anywhere (Findings, Insights, analytics, search, Assistant, audit log, notifications). Finance warnings go only to the Steward, never on the Admin Problems page or morning summary. No notification text carries an amount, payee or balance.
4. Two holders at most (`MaxFinanceHolders` in `pkg/users/usecase/users_usecase.go`, plus a hard-coded `MaxHolders: 2` in `pkg/finance/usecase/reports.go` WhoAmI; change both if the owner decides to allow one holder). Role grants are serialized to keep the cap (`4e10f03`).
5. Money is int64 kobo, NGN, WAT dates. The ledger is append-only: corrections are reversals, never edits or deletes. Month lock/close exists.
6. Finance has its own audit trail (`fin_audit`), never the shared audit log.
7. Documents: official receipts (ORIGINAL, DUPLICATE copy N, CANCELLED mark), payment vouchers, advance slips as PDFs with amount in words and the KSF badge; numbering like `KSF-2026-0001`, `PV-2026-0001`, `AS-2026-0001`. Payee confirms a voucher/advance slip by a private link: public page `/confirm/:token`, table `fin_confirm_links`, hashed token, 14 days, rate limited, logs scrub link secrets (`FINANCE_CONFIRM_LINKS.md`).
8. The Steward's Assistant has a "wall" (`finance_wall*.go`) so ordinary sentences are not swallowed and others are refused in one line.

**Seat protection** (`FINANCE_SEAT_PROTECTION.md`, rules R1-R8, commit `f67bf10`, deployed 2026-10-16):
- R1 Admin and Finance cannot be one person (existing both-role accounts are flagged, not broken; the owner's test account is one).
- R2 Admin can only propose; adding needs ALL current holders, removing needs all except the removed one; proposals expire after 7 days; the first holder can be seated directly when the seat is empty (owner is emailed).
- R3 Everything is written to `fin_audit` and shown to holders; the Admin sees only the neutral sentence "A change to a protected seat is waiting for approval."
- R4 The owner is emailed outside the app for seat events (never with an amount).
- R5 A holder's password reset is allowed but alerted; Finance still needs the seat code on a new phone.
- R6 The Admin has no power over a holder's account (no suspend/delete/demote) while they hold the seat.
- R7 Seat code: 6-12 characters, bcrypt, never logged, 5 wrong tries lock 15 minutes. The Assistant never takes it.
- R8 One Finance phone each (`fin_devices`, `X-Device-Id`), separate slot from the check-in device.
- Leaving: hand over my seat, one holder removes the other, approved request, or the owner-run break-glass script `scripts/finance_vacate_seat.sql`.
- Old apps show "Update your app to use Finance." Existing holders choose a seat code once. The owner's alert email list and SMTP settings are server `.env` values (Section 8). A "Send a test email" button exists on the Seat screen (`b71c07f`), **not yet deployed** as of this writing.

### Inventory (the Guardian)
Plan `INVENTORY_ROLE_PLAN.md`. Ledger of moves (`inventory_moves` with `store_delta` and `holder_delta`); undo writes the opposite row; stock is computed. Items may be counted (vests) or numbered pieces (Radio 3). Features: requests from Gideon/team leads/field officers (`Request equipment`), receiver-confirmed handover ("Confirm your equipment" card), hand-out desk (what each person collected, due date, returned/lost with reason), collect-back chase, stock-take, forecast/patterns, find through the person (WhereIs), natural-language search, kits, readiness check.
- **Fix count** (counted items only): `POST /inventory/items/{id}/set-count {count, reason}`, one adjust move, undo window 10 minutes.
- **Purchase details** on Add stock (price per item stored as kobo, supplier, receipt no, date bought; table `inventory_purchases`; not linked to Finance; do not show to ordinary roles).
- **Retire = delete.** "Delete X" in the Assistant or the website Items page sets `active=false` and takes the store count off the books by an adjust row; history stays; refused while anyone holds it or a pending request needs it; "bring back X" reverses it. There is no Retire button on the phone screens (known gap).
- **Approval tick-box** "Also hand these to <name> now": items go straight to the requester as a person (they get the "Confirm your equipment" card). Box off: items stay with the operation and the requester gets an **"I received it"** button (`POST /inventory/requests/{id}/received`, columns `received_at/received_note`).
- A Guardian who is also a field officer can ask: `canAskFor` no longer blocks the Guardian role globally, and the ask routes follow the acting role.
- Renamed items always show "name (code)" (`inventory_items.renamed`).

### Transport
Plan docs `TRANSPORT_API_DOCUMENTATION.md`, `TRANSPORT_UNIT_DASHBOARD.md`. Programs have an optional operation link (`OperationID` is a pointer). Visibility: Admin sees all programs (M&E does NOT, since `6a2226b`); a Lead sees programs they created; Dispatcher/Coordinator/Conductor see programs they are staffed on (`transport_program_staff`). `programScopeMiddleware` enforces access on program/route/alert/vehicle-request/assignment URLs. A Lead (or Admin; `isTransportLead` includes Admin in the router code, verify before telling the owner) can assign any holder of the Coordinator/Conductor role straight from the route; that auto-adds them to the program team (`72edb63`, picker flag `on_program`). Transport leads and dispatchers do NOT see or message Admin/M&E (owner decision 2026-10-07). M&E must not read the transport operations log. Transport roles use no check-in and no routine checks.

### Push notifications, last seen, routine checks, traffic zones
- **Phone push** works (verified on a real phone 2026-10-02 and again 2026-10-09). If a phone gets none: clear the KSF app data (`adb shell pm clear com.koinoniaspecialforces.ksf`) or sign out/in; a stale Google registration was the cause once. The server logs Expo refusals and deletes `DeviceNotRegistered` tokens (`cadd307`). Chat only notifies members not currently connected to that chat's websocket. The app signs out after 5 minutes in background but keeps its push token (`aef20ee`). Owner's Infinix should have KSF battery set to Unrestricted.
- **Web push** works since 2026-10-08 (Firebase web app "KSF Web Dashboard"). Service account JSON stays on the server at `~/ksf-secrets/firebase.json` (mounted read-only by `deploy.sh`) and at the repo root (gitignored). Lessons: Vercel env values must be added with `--value '...' --type config --yes`, never piped from PowerShell (a hidden BOM broke the app id); the Firebase worker registers on its own scope.
- **Last seen**: `pkg/presence` stores Redis `lastactive:<id>`; grey dot shows "Last seen ...". Android background location is a separate feature (committed, **untested on a real phone**; Infinix battery killers unproven).
- **Routine checks** (`pkg/routine_check`): anyone on a running operation can send a check (ok|issue + note). Person on no running operation: refused. Issue alerts go to the operation's Gideon, the sender's team leads, every Admin and every M&E; a Gideon's own check goes to Admin + M&E; sender never alerted. Requests: team lead to own team, Gideon to person/everyone on their operation, Admin to person/everyone on a running op; M&E and members cannot ask; open 48 h.
- **Traffic zones** (`pkg/traffic_control`): officers update parked counts and mark zones FULL; reroute to several zones; alerts go to all traffic officers, the traffic team lead, the Gideon of every running operation and Admin (not M&E). Count above capacity is allowed and shown as OVER by N (lead + Admin alerted). History in `parking_zone_logs`.

### Assistant vs Guide vs Tutor (all rule-based)
- **Assistant** (`pkg/assistant`, `POST /api/v1/assistant/message`): the actor. One engine, "flows" (questions, summary with "Yes", action or look-up). Each flow has a `Who` rule; **empty `Who` means Admin only**, any flow for other roles MUST set `Who`. Understands whole sentences, typos (words of 4+ letters), keeps conversation memory (30 min, per person and hat), warns before acting, verifies after, multi-step plans with one Yes (`plan.go`), corrections, "Why?", "I understood" chips, voice clean-up. Safety core (`6916158`): confirm ticket (a Yes counts only for the summary the server showed), no repeat on double tap, honest partial failures, audit lines, rate limit. Never takes passwords or seat codes. `actor_id` is stamped server-side.
- **Sentence-table harness** (`pkg/assistant/usecase/sentences_harness_test.go` and `sentences_*_test.go`): about 1,360 everyday sentences in tables per role; each row says who, what is said, which flow it must reach (`Want`, or `a|b`, or `""` for no task, or `Todo` for a known misroute). Only the first reply is checked, so no action runs. **0-miss rule: a change must leave 0 misses**; fix the routing (`routing_*.go`, `slice*_aliases_*.go`) rather than deleting a row. Run: `go test ./pkg/assistant/usecase -run TestSentences -v`.
- **Guide** (`pkg/guide`): greets by name, operation and role, answers "how do I..." from about 80+ written topics, filtered by audience, with "Take me there" buttons on the web (layout/page maps in `web/src/components/shared/GuidePanel.tsx`; keep in step with each `*Layout.tsx`). Step wording must match real screen labels; update `pkg/guide/usecase/catalog*.go` when a label changes.
- **Tutor** (`pkg/tutor`): interactive step-by-step lessons on the REAL screens (about 34+ lessons). Lessons are Go literals in `pkg/tutor/model/catalog*.go` with per-area extension files; only each person's place is stored (`tutor_progress`, `tutor_profile`). Highlight markers on real buttons exist on web and phone; a web test fails if a lesson points at a button that no longer exists. Risky buttons are explain-only. Docs `TUTOR_CONTRACT.md`, `TUTOR_LESSONS.md` (generated from the catalog).
- **Findings** (`pkg/findings`): 13 detectors every 5 minutes, Admin Problems screen, per-check settings, morning summary (default 07:00 WAT), noise control. A round opening more than 5 problems sends ONE summary alert (`fcdc799`).

---

## 5. Local development and QA recipe

All paths are on the owner's PC. Repo `C:\Users\SOPHIA\Projects\KSF`. QA notes `C:\Users\SOPHIA\KSF_QA`. Tools (no admin installs): Go in `%LOCALAPPDATA%\Programs\go`, Node 24 in `...\nodejs`, JDK 17 at `...\jdk-17`, Android SDK `%LOCALAPPDATA%\Android\Sdk`, Android Studio portable, Docker Desktop, gcc at `C:\msys64\ucrt64\bin`.

### Local backend
1. Start the databases: `docker compose up -d mysql redis` (containers `ksf-mysql-1`, `ksf-redis-1`; database `ksf_service`, user `ksf`). The MySQL password is inside the container: `docker exec ksf-mysql-1 printenv MYSQL_PASSWORD` (read it, never print it into chat or notes).
2. Build and run from the repo root: `go build -o $env:TEMP\ksf-localN.exe .` then start it hidden with working directory = repo root (`Start-Process ... -WorkingDirectory C:\Users\SOPHIA\Projects\KSF -RedirectStandardOutput ... -WindowStyle Hidden`). Use a NEW exe name each time (`ksf-local30.exe` was the last). Startup runs migrations; `/health` answers in about 10 seconds to 2 minutes. Port 8080. Older exes are stale; never start an old one.
3. Local DB tricks: a bcrypt hash made by a throwaway Go program using `utils/encryption.HashPassword`; users are inserted by SQL; **never put `$2a$...` in a double-quoted PowerShell string** (use a single-quoted here-string piped to `docker exec -i ksf-mysql-1 mysql ...`).
4. Cleanup after QA: delete test `user_roles` rows, delete `audits` rows BEFORE deleting test users (FK `fk_audits_user`), restore operation 619 `gideon_id=32` if touched.

### Phone app: `frontend/.env`
`frontend/.env` is gitignored and has two blocks. **LOCAL block** (`EXPO_PUBLIC_API_HOST=10.0.2.2:8080`, http, ws) for the emulator; **PRODUCTION block** (`api.koinoniaspecialforces.site`, https, wss) for release builds. A backup copy of the production block exists next to it (check `frontend/.env*`). **State the active block every time you change it, and flip back to PRODUCTION before any release build.** Dev builds have a guard so they never fall back to the live server (`0d63bfd`), but verify anyway.

### Metro and the emulator
- Metro: from `frontend/` run `npx expo start --dev-client --port 8081 --offline`. **Never set CI=1** (it turns off file watching, so Metro serves a stale bundle). Background commands die after 2 hours; restart Metro.
- AVD **`Pixel_8_API_35`**: `emulator -avd Pixel_8_API_35 -no-snapshot-save -memory 3072`. About 3 GB RAM; free RAM first (`gradlew --stop`, close the web preview).
- **ALWAYS `adb -s emulator-5554 ...`**. The helper `A` in `emu.ps1` does that.
- Open the dev client: `adb -s emulator-5554 shell am start -a android.intent.action.VIEW -d "ksf://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8081"`. First bundle takes about 1-2 minutes. Confirm Metro printed "Bundled ..." before trusting the screen (a cached bundle shows old removed UI; see Section 12).
- **Do not use the dev-menu Reload.** To pick up JS edits: `adb -s emulator-5554 shell am force-stop com.koinoniaspecialforces.ksf`, relaunch with the URL above, wait about 60 s, then CHECK the host: `String(process.env.EXPO_PUBLIC_API_HOST)` through the debugger must print `10.0.2.2:8080`.
- **Location:** `adb -s emulator-5554 emu geo fix <LONGITUDE> <LATITUDE>` (longitude first!). The QA operation venue is latitude 7.4855, longitude 9.0596 so the command is `geo fix 9.0596 7.4855`. A geo fix does not move the fused location unless GPS is requested; run it before opening screens that need location to stop the location-error popup.
- First sign-in shows PIN setup: tap "Skip Setup" then "SKIP"; location prompt: "While using the app". A screen-lock PIN `1234` and one fingerprint (`adb -s emulator-5554 emu finger touch 1`) are enrolled on the emulator; after boot the lock can block `/sdcard` until you swipe up and enter it. A "System UI isn't responding" dialog just needs "Wait".
- Drive the UI with `uiautomator dump` + `input tap/text/swipe`. `uiautomator` also lists off-screen nodes; check coordinates are on screen. Screenshots: `adb shell screencap -p /sdcard/s.png` then `adb pull` (PowerShell `>` corrupts binary).
- A DEBUG build cannot run the headless background-location task; for that, use a release-style build with `android:usesCleartextTraffic="true"` temporarily (revert with `git checkout` of the manifest right after) and the LOCAL env block.
- Back key with no keyboard open exits the app on a top-level screen; use the "Go back" arrow.
- Build times: debug cold about 34 minutes, incremental 2-7; release 3-20.

### Helper scripts (`C:\Users\SOPHIA\KSF_QA`)
- `emu_pass\emu.ps1`: dot-source it in EVERY PowerShell call (`. C:\Users\SOPHIA\KSF_QA\emu_pass\emu.ps1`). Functions: `A`, `Dump`, `Texts`, `TapText "text" [-Exact] [-Nth n]`, `TapLast`, `Tile`, `Back`, `Shot name`, `Scroll`, `Txt` (never name a function `Type`), `SE idx text`, `Toasts` (dismiss dev error toasts), `Login/SignIn/SignOut`, `Launch`, `Bot "sentence"` (Assistant), `Res id status note` (appends to results.md), `SQL "..."` (local MySQL), `Api user path` (local REST with a token).
- `emu_pass\multi.ps1`: multi-role tests (`Hat`, `Go <route>` via deep link `ksf:///route`, `Learn`, `GuideOpen`).
- `emu_pass\STATE.md`: environment and pitfalls log; `results.md`: PASS/FAIL evidence per workflow; `emu_pass\shots\`: screenshots. `EMULATOR_PASS_PLAN.md`: the workflow list per role.
- Older tools: `qa.ps1`, `phone.ps1`, `phone_crawl.ps1`, `walk\` (web + phone crawlers, compare.py), `fix_mojibake.ps1`.
- Never write `Set-Content` or `-Value ""` near `KSF_QA\admin_button_inventory.md` (it was wiped once); only `Add-Content` to tracker-style files.

### QA accounts (names only; the shared QA password is the one line in `C:\Users\SOPHIA\KSF_QA\emu_pass\qa_pw.txt`; never print it)
`qa.admin`, `qa.secretary`, `qa.fin1`, `qa.fin2` (two Finance holders), `qa.fin3` (refused third holder, keep as the cap test), `qa.guardian`, `qa.gideon`, `qa.lead`, `qa.m1`, `qa.m2`, `qa.me`; later `qa.traffic`, `qa.multi`, `qa.norole`, `qa.forced`, `qa.far`. Older local-only accounts `admin` (id 31), `test.user` (id 32, used for many-role tests; remove its extra `user_roles` rows afterwards). These exist ONLY in the local database. QA operations: `QA Emu Running` (id 90846, venue 7.4855/9.0596, radius 300 m) and `QA Emu Scheduled` (id 90847).

### The website locally
Create gitignored **`web/.env.local`** containing `VITE_API_BASE_URL=http://localhost:8080/api/v1` (without it the web falls back to the production address). Start Vite (`npm run dev` in `web/`, port 5173) or the preview tool. Log in with a local QA user (web tokens last 30 minutes). **DELETE `web/.env.local` before any website deploy and after QA** (otherwise the live bundle points every user at their own computer). Tools: the Claude Browser pane / preview; the browser tool times out around 45 s, so run long page crawls in the background and poll.

### Evidence and recording
Each QA item gets a PASS/FAIL row in `emu_pass\results.md` with screenshots in `emu_pass\shots`. Cleanup notes go in `STATE.md`. `ISSUE_TRACKER.md` holds every audit issue with status words OPEN, PROPOSED, APPROVED, DONE (tested in code), VERIFIED-LIVE.

---

## 6. Verification recipe before every commit

Run these from the repo root unless noted. If you changed nothing in a layer, skip that layer but say so.

**Go (server)**
```
go build ./...
go vet ./...
go test -count=1 ./pkg/<changed packages>/... 
```
For a wide change run `go test -count=1 ./...` (it is slow; give it a long timeout, up to 10 minutes per foreground call or run it in the background). The `pkg/assistant/usecase` package is the slowest (thousands of sentences); run it on its own (`go test -count=1 ./pkg/assistant/usecase`) when you touch the Assistant, routing, Guide or Tutor. One operations test is **flaky** (an alert/incident-code test was fixed in `bbcee33`; if a different operations or alert test fails once, rerun it alone before blaming your change; verify which one is flaky today). A known old failing test: `pkg/rule_engine TestEvaluateBlacklistMatch` (SQLite ESCAPE quirk), unrelated. Real-database tests (`*_realdb_test.go`) need the local MySQL.

**Website (`web/`)**
```
npx tsc -p tsconfig.app.json --noEmit
npm run build
```
A plain `npx tsc --noEmit` checks nothing (solution-style tsconfig). The repo has a baseline of **about 35 OLD type errors** in untouched files (verify the current number by running it on a clean tree first and saving the output); **you must add none**: filter the output for the files you touched. Type-check passing does NOT prove an icon import exists at runtime (`IdCard` from lucide-react does not exist and blanked the whole app): check `node -e "console.log(!!require('lucide-react').Name)"` and load the changed page in a browser, reading the console. A wrong relative import is only caught in the browser. `npm run build` must succeed (a Vercel build once failed on the 2 MiB PWA precache limit; `vite.config.ts` now allows 6 MiB). `web/.env.local` must NOT exist before a deploy.

**Phone (`frontend/`)**
```
npx tsc --noEmit
npx eslint <touched files>
```
There is a small baseline of old errors (see `KSF_QA\tsc_baseline.txt`, ScannerScreen); add none. Selftests are plain TypeScript files named `*.selftest.ts` (for example `frontend/src/utils/actingRole.selftest.ts`, `venueCheck.selftest.ts`, `chatSeen.selftest.ts`, `inventoryLabel.selftest.ts`, `autoSelectRole.selftest.ts`, `calendarGrid.selftest.ts`, `emergencyReach.selftest.ts`, `frontend/src/features/finance/money.selftest.ts`, `web/src/pages/finance/money.selftest.ts`). Look at each file's header for how to run it (verify; there is no test runner configured, the previous work executed them with a TypeScript runner).

**Hygiene checks (see Section 7):** BOM check on files you wrote; line endings unchanged; mojibake scan after scripted edits; `git status` shows only the files you meant.

**What "green" means:** build + vet clean; the relevant Go tests pass with `-count=1`; tsc shows no NEW errors in touched files; build passes; hygiene checks clean. Green is "tested in code". It is not "seen on a phone". A phone screen that was only type-checked is "built", not "working" (the 1.0.4 Guide card did nothing on real phones because of a missing route-guard line).

**Honesty vocabulary** (use exactly): *built* (written, compiles) / *tested in code* (unit/integration tests pass) / *tested locally* (local server, browser or emulator, with what you saw) / *deployed* (live server/website/APK delivered) / *seen on a real phone* (the owner said so). Always add what you did NOT test.

---

## 7. File hygiene traps (every one that bit this project)

1. **CRLF vs LF mix.** Many files have mixed line endings (`core.autocrlf=true` on this machine). A multi-line PowerShell `Replace` silently misses because of CRLF/LF differences. Use the **Edit tool** for multi-line edits. The Edit tool can convert a CRLF file to LF; restore the original endings if a diff shows the whole file changed (check `git diff --stat`; a one-line fix that shows hundreds of changed lines is a line-ending flip).
2. **UTF-8 BOM.** Some files start with a BOM (about ten web `.tsx` files and a few phone files, and several Go test files; list them with a quick byte check before editing). Do not add or remove a BOM by accident; keep each file's existing state. New files: UTF-8 **without** BOM. PowerShell 5.1 `Set-Content -Encoding utf8` ADDS a BOM, and `Get-Content` without `-Encoding utf8` reads UTF-8 as ANSI and turns bullets, em-dashes and arrows into garbage ("â€¢", "â€”"). This damaged six web pages on 2026-10-04 (repaired by `KSF_QA\fix_mojibake.ps1 -Root C:\Users\SOPHIA\Projects\KSF\web\src`). Rule: edit with the Edit tool, or always pass `-Encoding utf8`; rescan for mojibake after any scripted batch.
3. **Never write a backslash followed by b through a bash heredoc** (it becomes a backspace control character in the file). Use the Write/Edit tools for files with regex or paths.
4. **MySQL reserved words unquoted** in raw SQL: `rank`, `key`, `order`, `group` (a roll-call SQL broke on `rank`, `0d63bfd`). Quote with backticks in GORM raw strings.
5. **PowerShell traps:**
   - `$2a$10$...` bcrypt hashes in double quotes get silently mangled (`$2a` expands to empty). Use single-quoted here-strings.
   - `$` and backticks inside double-quoted strings eat TypeScript template literals (`${x}`); never script-edit TS template literals; use the Edit tool.
   - A function named `R` clashes with the built-in `r` alias; `$e` and `$E` are the same variable; do not name a function `Type`.
   - Here-strings: closing `'@` must be at column 0.
   - `-like 'ExponentPushToken[*]'` treats `[*]` as a wildcard class; use `StartsWith`.
   - Wildcard `Remove-Item` can delete more than you meant; use exact paths. Never delete a directory junction with a recursive remove (it can delete the target's files).
   - Exit codes: `tsc` exit code 2 is normal (old errors); `-ErrorAction SilentlyContinue` does not stop exit 1 reporting.
   - `Start-Process` sentinels with quotes break; avoid quote characters in sentinel strings.
   - A multi-edit scripted `rep` call can silently fail on the first edit while the rest apply; verify each edit with Grep before committing a message that claims it.
   - A PowerShell call containing a delete command plus an ssh string with quoted `$VARS` was blocked whole by the classifier; run deletes as separate calls.
   - The `mysql` password warning line pollutes ssh output.
   - Interpolation lost text more than once (Section 12); prefer files and the Edit tool.
6. **Gitignored APK.** APKs in the repo root are not tracked; nothing in git proves what was delivered. Record each APK in DEPLOY_LIST.md with versionCode and file name.
7. **`git add -u` / `git add .` sweeps other agents' half-finished files** and the three private CSVs. Commit explicit paths.
8. **The PWA caches the old bundle.** After a website deploy, the installed website (service worker) serves the old bundle until the app is closed and reopened. Say so when you test or when the owner says "I don't see it".
9. **Emulator stale bundle.** The dev client shows a cached JS bundle when Metro is not serving; you can "find" screens that were removed. Verify against source (Section 12).
10. **Windows path limit**: the long scratchpad path breaks downloads; use `%TEMP%`.
11. **RTK Query** has no global `skipPollingIfUnfocused`; set it per query. **Web `User` type uses `firstName/lastName`; the phone uses `firstname/lastname`.** The incident media upload returns `{data:{url}}` though the web type says `{url}`; read both. Check a new list against the real server response (an `searchOperations` list answered `{data:{operations,total}}` and every filtered list was empty once).
12. **Two logins in the same second return an identical JWT** (same claims and iat); wait 1-2 seconds between logins in a "second device" test.

---

## 8. Deployment runbooks

Read this whole section before any deploy. It is also summarised in the old memory `reference_deployment_runbook.md`.

### Facts
- EC2 instance `i-0d7c78d0765cd2afe` ("ksf main"), region **eu-west-1**, Ubuntu, elastic IP **18.202.69.191** (permanent), CPU credits set to **unlimited** (2026-10-03), SNS topic `ksf-server-alerts` with two CloudWatch alarms (`ksf-cpu-credits-low`, `ksf-cpu-extra-credits-in-use`) emailing the owner. Check `CPUCreditBalance` before a deploy.
- Caddy config `/etc/caddy/Caddyfile`: `api.koinoniaspecialforces.site` (and the old `.com`) reverse-proxy to `localhost:1000`. Reload: `sudo systemctl reload caddy`.
- App directory `~/ksf` on the server. Docker container `ksfgeneral` (`--network host`, `--restart unless-stopped`). Image name `ksfgeneral`. Previous image is tagged `ksfgeneral:previous` before each deploy for rollback.
- SSH: key `C:\Users\SOPHIA\.ssh\ksf-deploy-2026` on the owner's PC (ed25519; the original AWS key pair "ksf" was lost). **The security group `sg-029ad26b430227397` allows port 22 only from the owner's current public IP and the AWS Instance Connect range.** The owner's IP changes often. The owner updates the rule in the AWS console (EC2, Security Groups, Edit inbound rules, port 22 row, Source = My IP). You never edit it. SSM Session Manager is not available.
- AWS CLI is installed and logged in on the PC (`aws sts get-caller-identity`), IAM user `ksf-admin`. Credentials are on the PC, never print them.
- The server `.env` (in `~/ksf/.env`, never in git) holds all secrets. Variable NAMES (values never shown): `PORT`, `ENVIRONMENT`, `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `REDIS_ADDR`, `REDIS_USER`, `REDIS_PASSWORD`, `JWT_SECRET`, `ENCRYPT_KEY`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, S3 variables, `CORS_ALLOWED_ORIGINS`, `FINANCE_ALERT_EMAIL` (two owner addresses, comma separated), `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` (Gmail app password, typed by the owner on the server), `FINANCE_CONFIRM_BASE_URL` (set only if the website address changes), `REQUIRE_SECURE_CHECKIN` (ignored now). `deploy.sh` passes through lines starting `ENVIRONMENT|PORT|DB_|REDIS_|S3_|AWS_|AI_|CORS_|SMTP_|FINANCE_` into the container. The Firebase service account is mounted from `~/ksf-secrets/firebase.json` when that file exists.

### Server deploy (run by the owner, in the AWS browser terminal)
Why the browser terminal: it needs no firewall change and is not blocked by the classifier.

What `deploy.sh` does (root of the repo, run ON the server):
1. `git fetch origin` then `git reset --hard origin/priver`.
2. `sudo docker build -t ksfgeneral .` (built BEFORE the old container is touched, so a failed build never takes the app down; takes about 2-3 minutes, a few minutes on a cold cache).
3. Stop and remove the old container.
4. Re-source `.env` in bash and write cleaned `KEY=VALUE` lines to `/tmp/ksf-clean.env` (Docker's own env-file reader does not strip quotes and once corrupted `REDIS_ADDR`), then `docker run -d --name ksfgeneral ...`.
Downtime: a few seconds while the container swaps. Tell the owner first.

**Important:** `deploy.sh` updates itself in step 1, so a deploy that CHANGED `deploy.sh` runs the OLD script that time. Run it a second time (the build is cached, about 1 minute). `deploy.sh` is currently unchanged for the pending deploy, so one run is enough; verify with `git log -- deploy.sh`.

The three lines the owner pastes (AWS Console, EC2, Instances, "ksf main", Connect, EC2 Instance Connect tab, user `ubuntu`):
```
cd ~/ksf
sudo docker tag ksfgeneral ksfgeneral:previous
nohup bash deploy.sh > ~/deploy.log 2>&1 &
```
Then to watch: `tail -f ~/deploy.log` (Ctrl+C stops watching, not the deploy; `nohup` means a dropped session cannot kill the build). The old memory also shows a one-line version run from the owner's PowerShell via `ssh -i ...` with `sudo docker tag ...; cd ~/ksf; nohup bash deploy.sh ...`; it must include `sudo` before docker (without it: "permission denied" on docker.sock) and only works while the security group matches their current IP.

Verify afterwards (you can do these from the PC; they are plain HTTPS requests):
- `https://api.koinoniaspecialforces.site/health` returns 200 "Service is healthy".
- New routes answer **401** without a token (not 404), for example the newest endpoint you shipped.
- Startup log has no new "table-building steps FAILED" beyond the known orphans (`departments` to `organizations`, `chat_messages` to `chat_conversations`; two known orphaned rows, same cleanup process as the transport one).
- **CORS check with the header list:** send an OPTIONS preflight with `Access-Control-Request-Headers` including `authorization,content-type,x-acting-role,x-device-id` from origin `https://koinoniaspecialforces.vercel.app` and confirm each header is in `Access-Control-Allow-Headers`. A missing header would have broken the website (Section 12).
- Migrations are additive and run at server start (for example the `operations.status` conversion; look for its log line).

Rollback: on the server `sudo docker stop ksfgeneral; sudo docker rm ksfgeneral` then run the previous image `ksfgeneral:previous` (rebuild the run command from `deploy.sh`), or `git reset` the server checkout to the earlier commit and rerun `deploy.sh`. An EBS snapshot is advisable before migrations that change live data.

### Website deploy (Vercel)
1. Verify build: `cd web; npx tsc -p tsconfig.app.json --noEmit` (only old errors) and `npm run build`.
2. **Delete `web/.env.local`.**
3. From `web/`: `npx vercel --prod --yes`. Deploys do NOT happen on git push (no GitHub integration). The first run often prints `"status": "error"` or "Not authorized"; **retry once** before investigating. The owner's own terminal may have no Vercel login (`npx vercel login` first, email confirm). First run asks to install vercel: answer y. The classifier can block production deploys; then the owner pastes the command in their PowerShell from `C:\Users\SOPHIA\Projects\KSF\web`.
4. **Alias the SUCCESSFUL deployment host** (the host printed by the run that worked, like `ksf-xxxx-ksf8.vercel.app`) to all three domains, because `vercel --prod` does NOT update them:
```
vercel alias set <successful-host> koinoniaspecialforces.vercel.app
vercel alias set <successful-host> ksf-command.vercel.app
vercel alias set <successful-host> koinonia-ksf.vercel.app
```
Check `vercel alias ls`.
5. Verify the live bundle: fetch `https://koinoniaspecialforces.vercel.app/` with no cache, read the `index-*.js` name and confirm it changed; fetch that JS and confirm it does **not contain `localhost:8080`** and does contain a string from your change. Compare the bundle name with the previous one logged in DEPLOY_LIST.md (last logged: `index-Duc2Z6Jc.js`, 2026-10-17).
6. Tell the owner the installed PWA shows the old version until the app is closed and reopened.
7. Environment variables on Vercel: the Maps key, Firebase web config. Add values with `vercel env add NAME production --value '...' --type config --yes` and never by piping (hidden BOM). The classifier blocks `vercel env add` unless the owner explicitly says so.
8. A web change that needs a new backend endpoint must wait for the server deploy.

### Phone app (APK) build
Reference: old memory `reference_apk_build_process.md`. Output is a local Gradle build signed with the real keystore.
1. **Check `frontend/.env`**: production block active (host `api.koinoniaspecialforces.site`, https, wss), dev block commented. Gitignored, so it only reflects the last edit on this PC. Write down which block you saw.
2. **Bump the version in BOTH** `frontend/android/app/build.gradle` (`versionCode`, `versionName`) and `frontend/app.json` (`version`). Always bump, even for a same-day rebuild: a second file with the same versionCode was refused by the owner's phone as "invalid" (2026-10-09). Current: **versionCode 13 / 1.0.12** (file `KSF-release-2026-10-17.apk`). The next APK would be 1.0.13 / versionCode 14. Edit version files with the Edit tool (BOM/mojibake traps).
3. Gradle can silently reuse an old JS bundle when only `.env` changed. **Delete the generated bundle directories** `frontend/android/app/build/generated/assets/createBundleReleaseJsAndAssets` and `frontend/android/app/build/generated/res/createBundleReleaseJsAndAssets`, then run `.\gradlew.bat :app:createBundleReleaseJsAndAssets --rerun`, then `.\gradlew.bat assembleRelease` from `frontend/android`. Takes 10-20 minutes cold. Fast builds (< 3 min) deserve suspicion.
4. Output: `frontend/android/app/build/outputs/apk/release/app-release.apk` (about 114 MB). Copy it to the repo root as `KSF-release-YYYY-MM-DD.apk` (gitignored).
5. **Signing:** release keystore `frontend/@tonydevi__ksf-person.jks`, referenced by `frontend/android/app/keystore.properties` (gitignored; passwords inside; never print them; format in `keystore.properties.example`). Two old `_OLD_1/_OLD_2` keystores are not the active one. **Never regenerate or swap the keystore**: an APK signed with another key cannot update installed phones. Google Maps keys and `google-services.json` are static files already in the repo/app.json.
6. **Verify inside the APK before delivering:** version via `aapt dump badging` (build-tools 35.0.0 at `%LOCALAPPDATA%\Android\Sdk\build-tools`); signature via `apksigner verify --verbose`; open the APK as a zip and read `assets/index.android.bundle` as Latin1: it must contain `api.koinoniaspecialforces.site` and must NOT contain `10.0.2.2`; check a string from your change. Manifest strings are UTF-16 in binary XML.
7. Deliver the file to the owner (they install it over the old app; same key keeps data). Record it in DEPLOY_LIST.md. APK is needed only when phone code changed; old phones keep working with the new server (new screens simply missing).
8. EAS cloud builds are broken (9 errors since 2026-09-28); do not try them. The classifier may block `gradlew` itself; then hand the owner the exact commands.

### Order
Server, then smoke test (health, routes 401, CORS), then website, then APK. Offer the whole batch together. Warn about brief downtime and about "logins may fail for a few minutes" after a DNS/IP change.

### What each owner-run step looks like
- Server: owner opens the AWS Console, Connect, EC2 Instance Connect, pastes the three lines, waits 3-5 minutes, pastes `tail -30 ~/deploy.log` (or lets you check the health URL).
- Website: owner pastes `cd C:\Users\SOPHIA\Projects\KSF\web` and `npx vercel --prod --yes` in PowerShell if you are blocked; you do the aliases and bundle check.
- APK: owner pastes the gradle commands only if you are blocked.

---

## 9. How the previous assistant worked with sub-agents

The previous assistant used helper agents for big builds and QA. Pattern that worked:

1. **A precise brief.** Goal, owner rules that apply, exact files to read (contracts, existing patterns), decisions already made (so the agent does not re-ask), what is NOT to be done (no deploy, no commit unless told, no touching other areas), tests to write, verification commands, and the exact report format.
2. **Parallel versus sequential.** Run agents in parallel only when they edit **different files** (for example server helper and a web helper working from a written contract file such as `FINANCE_CONTRACT.md`, `SECRETARIAT_NEXT_CONTRACT.md`, `TUTOR_CONTRACT.md`). Never run two agents that edit the same files. Do read-only audits in parallel freely. The contract-first approach is why contract files exist in the repo root.
3. **A background build or agent can sweep half-finished files.** If something else is mid-edit, `git add -u` will commit broken work. Commit explicit paths.
4. **Always re-verify an agent's report yourself** before committing: `go build ./...`, `go vet`, the relevant `go test -count=1`, web `tsc` filtered to touched files plus `npm run build`, phone `tsc` and eslint, and read the diff. Agent reports are model output, not facts (several "tests pass" claims were for the wrong reasons: a test that passed because the assertion was vacuous, an `Edit` that missed on CRLF and was never applied).
5. Agents should not receive secrets, should not use the live system, and should not deploy.
6. The user pays for agents you did not need; do small things yourself.

### Reusable brief skeleton
```
GOAL: <one sentence, plain>.
CONTEXT: repo C:\Users\SOPHIA\Projects\KSF, branch priver. Read first: AGENTS.md, HANDOVER_FOR_NEW_CLAUDE.md sections 2, 6, 7, and <contract file>.
OWNER RULES THAT APPLY: <list: no AI, nothing deleted, Admin sees nothing of Finance, plain-language messages, ...>.
DECISIONS ALREADY MADE: <list; do not re-ask>.
YOU MAY EDIT ONLY: <explicit file list/folders>. DO NOT touch: <other areas>, web/.env.local, any .env, any secret.
DO NOT: commit, push, deploy, start servers/emulators (unless this brief says so), print secrets.
BUILD: <steps>. Use the Edit tool for multi-line edits (CRLF/BOM traps). New files UTF-8 without BOM.
TESTS TO ADD: <list>. VERIFY: go build ./..., go vet ./..., go test -count=1 <pkgs>; web tsc -p tsconfig.app.json (no NEW errors in touched files) + npm run build; phone tsc + eslint on touched files.
REPORT FORMAT: files changed (absolute paths); what works (tested how); what you did NOT test; any decision you had to make; any rule conflict you noticed. Separate "built", "tested in code", "tested locally".
```

---

## 10. Current state as of 2026-10-20

### Deployed (per DEPLOY_LIST.md and project_state_2026_10_17.md)
| Part | State | Source |
|---|---|---|
| Server | Deployed by the owner up to `fc31814` (two deploys on 2026-10-16 night). Includes one-device check-in (`1284c86`), Finance with seat protection and email, Secretariat, Inventory incl. Fix count/retire/tick-box/I received it, payee confirm links, hats/acting role, findings summary alert, Transport assign-from-route. | `project_state_2026_10_17`, DEPLOY_LIST |
| Website | Live: bundle `index-Duc2Z6Jc.js` (map BOM fix `bf3642c`), 2026-10-17, three aliases, no `localhost:8080`. | DEPLOY_LIST |
| APK | **1.0.12 (versionCode 13)**, file `KSF-release-2026-10-17.apk` in the repo root, built and delivered. | DEPLOY_LIST |

### Committed, NOT deployed (as of HEAD `ee1c8e1`)
- `b71c07f` Finance Seat "Send a test email" button (server + website + phone; phone side needs APK 1.0.13).
- `ee1c8e1` website Items page "Delete this item" with Deleted items list and Bring back (website only; tutor/guide text changed so the server needs a deploy too).
- Next deploy plan: owner runs the server deploy once (deploy.sh unchanged), then you deploy the website, then optionally APK 1.0.13. **Verify with `git log fc31814..HEAD` and the tail of DEPLOY_LIST.md before saying this to the owner.**

### Real-phone items still unproven
Per the notes the owner had not yet reported results for APK 1.0.12: fingerprint-free check-in on a second phone, Finance PDFs by eye, push on the new APK, **Android background location** (Infinix battery killers), Finance email delivery (untested until the test button ships), the "Your access is ready" pop-up, single-role skip of the role selector, phone Tutor overlays, Assistant phone screen on role-less accounts, nothing from today tried on a real phone.

### Open owner decisions (source file in brackets)
1. Receipt heading wording "A department of Koinonia Global" (keep or change) [project_state_2026_10_17].
2. "Payment Voucher" versus "Payment Receipt" title [same].
3. One versus two Finance holders (`MaxFinanceHolders` plus hard-coded `MaxHolders: 2`; server-only change) [same].
4. Should the Admin also assign transport routes. Code: `isTransportLead` in `pkg/transport/api/transport_router.go` already includes Admin, so the Admin probably can; verify and tell the owner [same].
5. Self-approval when a person is both Guardian and a field officer [same].
6. Wording nits: after confirming a handed-over request the message "Confirm it on your home screen" stays; Guardian line "Waiting for the requester to confirm" also shows for tick-box-off approvals; the daily summary titled "Good morning:" shows in the afternoon [project_state, one_device note].
7. Copy the `KSF_QA` notes (DEPLOY_LIST.md and tracker) into the repo for backup: the owner said "not yet, remind me later" (2026-10-13). Remind once at a natural pause, do not copy without a yes [project_deploy_list_backup_reminder].
8. Rename to "Ksec" (not started, ask before touching the package id) [project_rename_to_ksec].
9. GPS weak-signal limit: check-in refuses accuracy worse than 100 m; owner has not been asked whether that is right in the field [one-device/check-in notes, verify].
10. Old-incident age: should the "unassigned incident" Findings check ignore incidents older than N days (170-200 day-old ones flooded alerts); owner has not been asked for a number [one_device note].
11. Gideon scheduling conflict rule (day-level block) versus looser options; owner has not chosen [project_scheduled_operations].
12. Operation end time read as UTC (one hour late): fix proposed, owner said not to change [project_apk_1_0_3].
13. Whether Admin should still see Secretariat-derived numbers (resolved on 2026-10-15: Admin sees none; `b667eb6`). Mentioned only so you do not re-ask.
14. Self sign-up, Huawei/location look-up/Gemini ideas: parked [project_self_signup_suggestion, project_web_push_and_ideas_2026_10_04].
15. M&E/transport questions were answered 2026-10-07 and 2026-10-14: no access. Do not re-ask.

### Known limitations and parked items
- `B13b` notification deep-links only partly done; `E7b` gate entry/exit feature has no screen; unused second parking system `pkg/parking`; unreachable Traffic endpoints; Operational Zones screen not reachable. Owner said leave these as is (`project_b1b_pending_decision`).
- Uploaded files are public-read (A7b). No cap on simultaneous logins (the 50 is the DB connection pool). Production runs on one small server (brief outage per deploy; a second server behind a load balancer is the real fix). Docker builds burn server CPU; building images off the server is an unbuilt idea.
- Phone "Lost & Found" reads `status` and `item_name` the server never sends (phone fix awaits owner OK) [project_phone_lost_found_status_bug]. Web copied the layout but reads real data.
- Production orphan rows: `departments` to `organizations`, `chat_messages` to `chat_conversations` (not urgent, needs the owner to run a cleanup) [project_two_new_orphan_fks].
- Open item: `mongor.james` (Access Control lead on "Jericho March") saw "not on an active operation"; production check blocked by the classifier; owner to check the roster themselves [project_mongor_james_no_roles_and_ssh_rule].
- Bulk import deleted-account quarantine: deleted usernames are reserved 90 days; re-importing the same people fails unless the matching `deleted_account_reservations` rows are cleared (scope by time window or username list). Temp passwords from an import are shown ONCE; capture the screen immediately [project_bulk_import_deleted_account_quarantine].
- No Retire/Restore button on the phone (Assistant + endpoints + website only). Guide: Transport role guides, Pidgin/Hausa not built. iPhone background tracking impossible for a PWA; real iOS app needs Apple Developer Program (not started).
- `ALL_ENDPOINTS.md` partly stale; `web/AGENTS.md` mentions Supabase (stale); GitHub Actions does not run `go test`.
- Qualities not yet proven: PDFs by eye, Finance real emails, the Findings engine's tuning on real data, Tutor on phone.

---

## 11. Where everything lives

| Place | What |
|---|---|
| `C:\Users\SOPHIA\Projects\KSF\HANDOVER_FOR_NEW_CLAUDE.md` | This file |
| `AGENTS.md` (root), `frontend\AGENTS.md`, `web\AGENTS.md` | Coding rules (web one partly stale) |
| `ALL_ENDPOINTS.md` | API list incl. the Acting role (hat) section; partly stale, routers are truth |
| `ADMIN_CAPABILITIES.md`, `SECRETARIAT_CAPABILITIES.md` | What those roles can do, read from code (2026-10-12) |
| `ADMIN_AGENT_PLAN.md`, `ASSISTANT_ALL_ROLES_PLAN.md`, `ASSISTANT_SMARTS_PLAN.md` | Assistant plans (safe core, slices, per-role, edit/reason) |
| `FINDINGS_CONTRACT.md`, `FINDINGS_SETTINGS_CONTRACT.md` | Findings API (Admin only) and its settings/morning summary |
| `INSIGHTS_CONTRACT.md` | Analytics Studio (Admin charts); Secretariat metrics removed |
| `OPERATION_RECORD_CONTRACT.md` | Admin Operation Record, PDF/CSV export |
| `FINANCE_ROLE_PLAN.md` (v2), `FINANCE_CONTRACT.md`, `FINANCE_SEAT_PROTECTION.md`, `FINANCE_CONFIRM_LINKS.md` | Finance plan, spec, seat rules R1-R8, payee link |
| `SECRETARIAT_ROLE_PLAN.md`, `SECRETARIAT_NEXT_CONTRACT.md` | Secretary plan and the later contract |
| `INVENTORY_ROLE_PLAN.md` | Guardian plan and decisions |
| `TUTOR_CONTRACT.md`, `TUTOR_LESSONS.md`, `GUIDE_DRAFT.md` | Tutor spec, generated lesson list, original Guide draft |
| `SECURE_CHECKIN_PLAN.md` | Check-in plan (superseded in parts; the note at the bottom has the final rule) |
| `CHAT_SEEN_CONTRACT.md` | Chat seen ticks |
| `TRANSPORT_API_DOCUMENTATION.md`, `TRANSPORT_UNIT_DASHBOARD.md` | Transport docs |
| `Koinonia_Security_Hub_Requirements (1).docx`, `Koinonia_Security_Hub_Gap_Analysis.pdf` | Original requirements and gap analysis |
| `scripts\finance_vacate_seat.sql` | Break-glass (owner only) |
| `C:\Users\SOPHIA\KSF_QA\DEPLOY_LIST.md` | **Running deploy log. Read the tail first.** Outside git, no backup yet |
| `...\KSF_QA\ISSUE_TRACKER.md` | The audit tracker (phases A-Z); update the status column and LOG after every fix |
| `...\KSF_QA\DEPLOY_PLAN.md`, `PLAN_2026-10-05.md`, `WEB_PARITY_WALKTHROUGH_QUEUE.md`, `EMULATOR_PASS_PLAN.md` | Plans |
| `...\KSF_QA\emu_pass\` | STATE.md, results.md, emu.ps1, multi.ps1, shots, qa_pw.txt (secret) |
| `...\KSF_QA\report.md`, `admin_audit.md`, `gideon_audit.md`, `legacy_unit_code.md`, `qa_test_accounts.md` | Older audits |
| `C:\Users\SOPHIA\.claude\projects\C--Users-SOPHIA-Projects-KSF\memory\` | The previous assistant's memory (about 70 files). `MEMORY.md` is the index. **Read `project_state_2026_10_17.md`, `reference_deployment_runbook.md`, `reference_apk_build_process.md`, `reference_dev_environment.md` and all `feedback_*.md` first.** |

**Ask the owner to COPY the memory folder and the KSF_QA folder into the new account's machine/session**, or to put this document and AGENTS.md in the first message. If you cannot reach them, work from this document and the repo, and treat DEPLOY_LIST.md as unavailable (rebuild the picture from `git log`).

Where secrets live (never print or paste any of them):
| Secret | Location |
|---|---|
| Server secrets (DB, Redis, JWT, ENCRYPT_KEY, AWS, S3, SMTP app password, alert emails) | Server `~/ksf/.env` |
| Phone env (host, Maps keys) | `frontend/.env` (gitignored); Maps keys in `frontend/app.json` |
| Release signing | `frontend/android/app/keystore.properties` (+ keystore `frontend/@tonydevi__ksf-person.jks`) |
| Local QA password | `C:\Users\SOPHIA\KSF_QA\emu_pass\qa_pw.txt` |
| Website env (Maps key, Firebase web config) | Vercel project `web` environment |
| Firebase service account | Repo root `ksf-firebase-service-account.json` (gitignored) and server `~/ksf-secrets/firebase.json` |
| SSH key | `C:\Users\SOPHIA\.ssh\ksf-deploy-2026` |
| AWS CLI credentials | Configured on the PC |
| Local MySQL password | Inside the Docker container env |

---

## 12. Incident log and lessons

| Incident | What happened | Rule it produced |
|---|---|---|
| **Dev reload hit the live API** (2026-10-14/15) | Dev-menu Reload lost the env block; the emulator app fell back to the production host and about 6 sign-in attempts as a throwaway QA user reached the LIVE server ("Too many failed sign-in attempts"). | Never use dev-menu Reload; force-stop and relaunch; check the host reads `10.0.2.2:8080`; dev builds never fall back to live (`0d63bfd`). |
| **Findings alert flood** (2026-10-16) | The Findings engine ran for the first time on live data and sent one alert per old open problem (incidents 170-200 days old, blank titles) plus a "Good morning" summary. | `fcdc799`: more than 5 new problems in a round send ONE summary. Test new schedulers against realistic old data. Open idea: age limit. |
| **BOM in the Google Maps key** (2026-10-17) | Vercel env key carried a hidden BOM; Google accepted the key but drew NO tiles (blank beige map). I had said "web map works" with too lenient a check. | `vite.config.ts` strips non-key characters (`bf3642c`). **A map check must confirm tile images (`maps.googleapis.com/maps/vt`) load**, not just that the key is accepted. Add Vercel env values with `--value`, never piped. |
| **CORS header missing** (2026-10-15/16) | The new `X-Acting-Role` header was not in the server's CORS allow list; the website would have failed on those routes. Caught by the bug hunt (`99cf426`). | Deploy server before website; do a preflight check with the full header list after every server deploy. |
| **"Mixes up" read wrongly** | The owner said the Assistant/Guide "mixes up" when a person has several roles; the first reading was a data bug, the real issue was the missing "hat" concept. Fixed with acting-role headers (`0f0bb66`) after a 10-point multi-role test. | Ask what exactly is mixed up and reproduce with a multi-role test account before designing a fix. |
| **Overstated "done"** | The 1.0.4 Guide and Assistant cards did nothing on real phones (missing `canAccessScreen` entries); only type-checked, never opened. Also "web map works". | Add every new phone screen to `canAccessScreen` and open it before handing over an APK. Use the honesty vocabulary. |
| **Tests that passed for the wrong reasons** | An Edit that missed on CRLF never applied while the test still passed; a multi-edit `rep` silently failed; emulator showed an OLD cached bundle and a whole "VIP" web page was built from fiction and shipped, then reverted (2026-10-03). | Verify each edit with Grep; trust source over emulator observation until Metro is confirmed to serve current code; read tsc output before deploying. |
| **deploy.sh updates itself** | A deploy that changed `deploy.sh` ran the OLD script (its first step is `git reset --hard`). | Run it twice when deploy.sh changed. |
| **`git add -u` swept half-finished work** | A commit contained another agent's unfinished files. | Commit explicit paths. |
| **Classifier blocked production reads and deploys** (2026-10-02, 10-04, 10-06, 10-12) | ssh read of prod, `vercel env add`, `modify-instance-attribute` user-data on a running instance, deploys. | Do not work around. Hand over a script; the owner runs it. Stop-first sequence for instance user-data. |
| **PowerShell interpolation losing text** | `$2a$...` hashes, `${x}` in TS templates, backticks, `$e/$E` collisions, `R` alias clash, `-like` with `[*]`. | See Section 7 item 5. Prefer files and the Edit tool. |
| **Password change killed the user's own session** (2026-10-03) | First login ended in an endless spinner for new accounts. Real cause: `ChangePassword` invalidated all sessions including the caller's. Fix `d2d0698` keeps the caller's session. A separate PIN-setup routing bug (`75bdbeb`) was a different, smaller cause. | Reproduce with curl before blaming the phone; two symptoms can share one visible effect. |
| **EC2 CPU credit exhaustion** (2026-10-02) | A deploy build burned credits; the app slowed for everyone. | Unlimited mode + alarms; check credits before a deploy; batch deploys. |
| **SSH unreachable** (2026-10-06/08) | Security group allowed only the owner's old IP. | Use the Instance Connect browser terminal; the owner edits the security group; you never do. |
| **Bulk import quarantine** (2026-10-03) | Deleting 56 accounts then re-importing failed for 90 days. | Section 10 note. |
| **Same versionCode twice** (2026-10-09) | Phone refused the second APK as invalid. | Always bump both versionCode and versionName. |
| **Silent stale JS bundle in a release build** (2026-10-09) | A "production" APK came out pointed at `10.0.2.2` because Gradle reused the bundle. | Delete the generated bundle dirs, rerun the bundle task, verify strings inside the APK. |
| **Mojibake** (2026-10-04) | PowerShell 5.1 default encoding damaged six web pages that were live. | Edit tool or `-Encoding utf8`; rescan. |
| **Vercel build refused the bundle** (2026-10-16) | Precache limit of 2 MiB. | `workbox.maximumFileSizeToCacheInBytes` raised to 6 MiB in `web/vite.config.ts`. |

---

## 13. First-day checklist for the new Claude

1. Read this whole document, then `AGENTS.md`, `frontend/AGENTS.md`, skim `web/AGENTS.md` (remember it is partly stale).
2. Ask the owner to copy the memory folder and `KSF_QA` (or confirm they are already visible). Read `MEMORY.md`, `project_state_2026_10_17.md` and every `feedback_*.md`.
3. In `C:\Users\SOPHIA\Projects\KSF` run `git status` and `git log --oneline -60`. Confirm HEAD is `ee1c8e1` or later and that the tree has only the three private CSVs untracked. Note anything newer than this document.
4. Read the last 60 lines of `C:\Users\SOPHIA\KSF_QA\DEPLOY_LIST.md` and reconcile with the git log (what is deployed versus built).
5. Run the verification recipe on the clean tree to learn the baseline: `go build ./...`, `go vet ./...`, `go test -count=1` on a few packages; in `web/`, `npx tsc -p tsconfig.app.json --noEmit` (save the output as the baseline of old errors) and `npm run build`; in `frontend/`, `npx tsc --noEmit`. Make sure `web/.env.local` does not exist.
6. Bring up the local environment only if you need it: Docker containers, local backend on :8080, check `/health`.
7. Check `frontend/.env` and say aloud which block (LOCAL or PRODUCTION) is active.
8. Skim the plan/contract files for the area the owner names next (Finance, Secretariat, Inventory, Assistant, Tutor, Transport).
9. Open `emu_pass\STATE.md` and `results.md` headings to see what QA covered; open the emulator only when a task needs it, always with `adb -s emulator-5554`.
10. Check which APK is installed on the owner's phone (they tell you the file name) and which website bundle is live.
11. Ask the owner, in plain words, **what is next**, and list the 5 most relevant open decisions from Section 10 so they can answer in one message.
12. Say back the rules in plain words: no live testing, no deploys unless told, no secrets, no co-author lines, commit and push finished work, honest wording, one step at a time.
13. Before your first change, run `git status` again; commit explicit paths only.
14. After the first finished item: update `DEPLOY_LIST.md` (entry with date, what, built/tested/deployed status), add a note to the memory, commit, push.
15. Offer once, at a natural pause, to back up `KSF_QA` notes into the repo (the owner said "not yet, remind me later").

---

## Glossary

| Term | Meaning |
|---|---|
| **KSF** | Koinonia Special Forces (the force); in some old code comments "Kalamoon Security Force". A department of the church Koinonia Global. |
| **Owner** | The person you work for; also holds the Admin account. Non-developer. |
| **Operation** | A planned event/duty with dates, a venue (map pin and radius), a Gideon and a roster. Status scheduled, active, completed. Reports and check-ins belong to an operation. |
| **Gideon** | The commander of one operation; role granted by being assigned to command. Operation-only. |
| **Roster** | The list of people on an operation with their field role (`special_role_assignments`). |
| **Team lead** | A rostered person marked lead for their role on that operation. |
| **Field roles** | Access Control, Quick Response (QRF), Crowd Control, Surveillance, Traffic. |
| **M&E** | Monitoring and Evaluation: permanent read-only oversight role. |
| **The Guardian** | The person who holds the Inventory role. |
| **The Secretary** | The person who holds the Secretariat role. |
| **The Steward / Faithful Steward** | The person who holds the Finance role (at most two). |
| **Seat** | The protected Finance role slot; changes need holder approval and a seat code. |
| **Seat code** | A holder's own secret code (6-12 characters) for Finance on a new phone and approvals. |
| **Break-glass** | Owner-run server script that empties a Finance seat when nobody can act. |
| **Hat** | The role a multi-role person is acting as, sent in `X-Acting-Role`. |
| **Retire** | Hide an item or record with history kept; what "delete" means in Inventory. |
| **Withdraw** | Secretariat's version of delete: stays in history with a reason. |
| **Check-in / check-out** | Location-checked arrival and departure, one each per person per operation, one registered device per person. |
| **Reset phone** | Admin-only action that lets a person register a new device for check-in. |
| **Routine check** | A quick "all ok / issue" report from someone on a running operation. |
| **Zone / reroute / FULL** | Parking zones in Traffic: count, mark full, send cars to other zones. |
| **Program / route / coordinator / conductor** | Transport hierarchy: a program has routes, routes have a coordinator and conductors. |
| **Assistant** | The rule-based doer: sentences, actions with a Yes, look-ups. |
| **Guide** | The rule-based "how do I..." helper with a greeting and Take-me-there buttons. |
| **Tutor** | Step-by-step lessons that highlight the real buttons. |
| **Findings / Problems** | The server's automatic problem detector and the Admin's list of results. |
| **Flow** | One thing the Assistant can do (questions, summary, action). |
| **Sentence table** | The big Go test of everyday sentences per role; must stay at 0 misses. |
| **Hybrid (Reading 1)** | The Transport decision: roster roles and permanent roles both exist. |
| **Classifier** | Claude Code's safety filter that blocks some production commands; do not work around it. |
| **Instance Connect** | The AWS browser terminal used to deploy the server. |
| **PWA** | The installable website; caches the old bundle until reopened. |
| **priver** | The deploy branch. |
| **DEPLOY_LIST** | `KSF_QA\DEPLOY_LIST.md`, the running log of what was built and deployed. |
| **Ksec** | Future name the owner wants for the app; not started. |
| **WAT** | West Africa Time (UTC+1), used for dates and check-ins. |
