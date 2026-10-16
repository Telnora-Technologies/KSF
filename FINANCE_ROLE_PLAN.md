# Finance role (the "Faithful Steward"): plan v2 (draft for owner approval, 2026-10-13)

Status: PLAN ONLY. Nothing is built. Build starts when the owner says "go". Nothing is deployed until the owner says "deploy".

v2 change (owner, same day): KSF is a **department of the church Koinonia Global**. Finance is therefore the **department's own money**, not tied to operations. Operations stay optional: a spend or budget may be tagged with an operation or event for reporting, but nothing depends on it.

## What it is

A new permanent role, **Finance**, nickname **the Faithful Steward**. Like M&E, Secretariat and Inventory it is not tied to an operation. It is the only place in the system where money lives. (The rule "no money in Inventory or Secretariat" stays exactly as it is, and Inventory still never gets prices or values.)

The Steward's job in one line: *keep the department's money faithfully: know where every naira came from and where it went, warn early when something looks wrong, and be able to give the church leadership a clean account at any time.*

The Steward does NOT show their books to the Admin (owner decision, 2026-10-13: **the Admin must not be able to see anything about Finance**). Because KSF is accountable upward to the church, the Steward produces the **report for Koinonia Global** (the monthly account and the audit pack) and hands it over themselves.

## Decisions taken (defaults; tell me any you want different)

1. **One currency, Naira (NGN), Nigerian time (WAT).** Amounts are stored as whole kobo (integers), never decimals. A currency column is kept for later.
2. **The record can never be rewritten.** Every money movement is an append-only ledger line. A mistake is fixed by a reversal with a reason, never by editing or deleting. Nothing is ever deleted.
3. **The Steward is the treasurer and decides.** (Owner, 2026-10-13: there is NO approval limit and the Admin does not approve payments.) The Steward allocates money to whatever is asked of them, large or small. Accountability comes from the record, not from a gate: every action is audited with who did it, and nothing can be rewritten. The audit trail lives in Finance's own private table. The Admin sees NOTHING about Finance: no balances, no ledger, no reports, no warnings, no totals, no audit lines with amounts. The Admin can only grant or remove the role (two holders at most).
3b. **Two holders at most.** Only two people can hold the Finance role at the same time (owner decision). Both have full Steward powers; every line records which of them did it. The grant is refused with a plain sentence if two people already hold it.
4. **Money is private.** Finance holders only (not even the Admin). The Assistant refuses money questions from every other role in plain words. Notifications never contain amounts.
5. **No AI.** Rule-based Assistant (your earlier decision). "Intelligent" means careful arithmetic, pattern checks and plain-language reasons, each saying why and showing the numbers.
6. **No payroll or tax in version 1.** Allowances/welfare paid to people are recorded as payments with a purpose.
7. **Same pattern as the other roles:** four-layer Go module `pkg/finance`, `Who` rule on every Assistant flow, web and phone screens, Guide topics, tutor lessons, findings checks.

## The money story

### 1. Accounts (where the department's money sits)
Cash on hand, Bank, Petty cash, and optional **named funds** the Steward creates (for example "Welfare fund", "Equipment fund", "Outreach fund"). Each has a balance and full history. Money can move between accounts (a transfer is two linked lines).

### 2. Money in (sources are set up by the Steward; defaults below)
- **Allocation from Koinonia Global** (the church sends the department its budget/release).
- **Department contributions** (members' dues or special offerings, recorded as a total per occasion or per giver, as you prefer).
- **Donations and gifts** (a name, not necessarily a user), **other income**.
- Each entry: source, amount, date, account, purpose, an auto-numbered **receipt number** (printable), and an optional note. **Restricted money** ("only for welfare") is tagged and warned about if spent elsewhere.

### 3. Budgets
- A **yearly/monthly budget per category** (for example transport, welfare, equipment running costs, communication, training, events, administration, other). Categories are the Steward's to edit.
- Optional **project/event budgets** (a department event, a camp, an outreach) with their own lines, created when needed. They can be linked to an operation but do not have to be.
- Always visible: budget, committed (approved, not yet paid), spent, left. Changes to a budget are recorded with a reason.
- If the church gives the department a yearly allocation, the budget can be shown against that allocation.

### 4. Asking for money (funds requests)
- Who may ask: **Admin, Gideon, and the holders of the permanent roles** (Guardian, Secretary, M&E, Transport) for their area's needs, plus team leads. Ordinary officers ask their lead (easy to open up later).
- A request: amount, purpose, category, needed-by date (real calendar), optional project/operation, note.
- The Steward reviews (budget and balance check), then **approves, queries or declines with a reason**. The Steward's decision is final; there is no second approval step.
- The requester is told. (removed: there are no requests) Nobody gets two notices.

### 5. Paying out
- The Steward records a payment: to a person or vendor, amount, from which account, purpose, category, method (cash, transfer, other), reference, optional project/operation.
- **Receipt photo** attached (camera or library on the phone, file on web), resized and stored privately. A payment with no receipt is allowed but flagged and chased.
- Cash handed to a person is an **advance**: the person confirms receipt on their dashboard with fingerprint/PIN (the same flow as equipment), or the Steward ticks "collected in person" for people who do not use the app.

### 6. Advances and retirement
- The person **retires** the advance: reports what was spent (lines with receipt photos) and returns what is left.
- The Steward sees every open advance, who holds it, how long, what is unretired. Overdue advances are reminded automatically, then flagged on the Steward's own dashboard (never to the Admin).

### 7. Reconciliation and monthly close
- **Cash count** (petty cash and cash on hand): enter the count, see the difference, give a reason before closing it.
- **Bank check**: enter the bank balance or statement lines; the system shows what does not match.
- **Monthly close**: a checklist (receipts missing, open advances, unmatched items, budgets reviewed). Closing locks the month; later corrections are reversals dated into the open month and the Admin is told.

### 8. Reports
Monthly statement, spend against budget, spend by category, outstanding advances, income by source, **the report for Koinonia Global** (a clean printable monthly account), and an **audit pack** (ledger for a period, printable and as a spreadsheet file). Read-only for the Admin at any time.

## The "intelligent" part (rule-based, explainable, no AI)

All run as checks in the Findings module you already have (shown ONLY to the Steward on their own Finance warnings list, never on the Admin's Problems page, morning summary or any Admin total), each with a plain "why" and its numbers.

1. **Budget burn forecast.** "At this pace the Transport budget runs out around 22 Oct, 9 days before the month ends."
2. **Cash runway.** "At the last 30 days' average, Cash on hand lasts about 18 days."
3. **Possible duplicate payment.** Same payee and amount (or nearly) within a few days.
4. **Unusual amount.** Far above the usual for that category or payee (compared with the median of past ones, so one big past payment does not hide the next).
5. **Large payment notice** (optional, off by default): a note on the Steward's own list when one payment is above a size the Steward chooses. Informational only, never blocks.
6. **Receipt missing** too long. **Advance overdue.** **Retirement does not add up.**
7. **Restricted money used elsewhere**, **category over budget**, **account would go negative** (blocked before it happens).
8. **Odd timing**: unusual hours, entries on a closed day, reversals clustering on one person.
9. **Can we afford this?** A one-line check before approving: balance after, budget after, commitments it collides with.
10. **Smart entry.** Understands Nigerian money wording ("15k", "N15,000", "fifteen thousand", "two and half million"), typos and corrections, and suggests the category from earlier payments to the same payee.
11. **Month-end preparation.** "Three things to fix before you can close October."
12. **Why? / Understood.** Every warning answers "Why?" with the exact numbers. The Steward can mark a finding understood with a note (it stays in the record).
13. **Church-allocation tracking** (if you use allocations): "You have used 64% of this quarter's allocation, 41% of the quarter has passed."

Checks have on/off switches and limits that the Steward changes (the Admin cannot see or change them).

## Assistant (Finance flows with a `Who` rule: Finance holders only; the Admin's Assistant refuses all money questions)

Same safety core as the Admin Assistant (confirm with "Yes" before doing, read-back verify, rate limit, per-person lock):
- Record money in, a payment, an expense; give an advance; record that someone retired one; mark returned; "kemi collected 20,000 for fuel, in person".
- Approve / query / decline a funds request; reverse an entry (with reason).
- Questions: balances, "how much have we spent on transport this month", "what is left in welfare", "who holds advances", "what is overdue", "last 10 payments to Musa", "how is October looking", "how much have we used of the church allocation".
- Reminders and chases, forecasts, "can we afford ...", "why did you flag that?", multi-step plans, voice clean-up, corrections.
- Other roles asking about money get a plain refusal and the right person to ask.

## Screens (web for the desk work; phone for approvals and the field)

**Steward workspace (web and phone):** dashboard (balances, what needs me, warnings), Money in, Payments, Funds requests, Advances, Budgets, Reconciliation, Reports, Receipts to chase.
**Admin:** no Finance view at all.
**Requesters:** "Ask for money" and "My requests and advances".
House style as elsewhere: real calendar for dates, plain words, 44px targets, dark and light.

## Who sees what

| Person | Sees |
|---|---|
| Finance (Steward) | everything |
| Admin | NOTHING about money (owner rule). Can only grant/remove the role, and ask for money like any requester, seeing only their own requests |
| Role holders and leads who may ask | their own requests and advances; totals for their own area's budget only if the Admin turns it on |
| Anyone holding an advance | their own advance and its retirement |
| Everyone else | nothing about money |

## Safety rules I will keep

Append-only ledger, reversals only, closed months locked, every change audited. No approval gate by owner decision, so the safety is the record: audit on every action naming which holder did it, no edits or deletes, month lock, and the Admin's full view. Only two holders can exist. Payments from the phone need fingerprint or PIN. Receipts stored privately, type- and size-checked. Integer kobo everywhere. Rate limits on payment actions. Notification texts never contain amounts. A permission-matrix test of every role on every endpoint, a real-MySQL pass and an emulator pass before anything is called done. New phone screens go in the route guard on day one.

## Data (new tables, additive; created by the existing automatic migration)

`fin_accounts`, `fin_ledger` (append-only: account, direction, amount_kobo, kind, category, counterparty, method, reference, reverses_id, month, optional project_id and operation_id), `fin_categories`, `fin_projects`, `fin_budgets` and `fin_budget_changes`, `fin_allocations` (church releases), `fin_requests` (+ lines/decisions), `fin_advances` and `fin_retirements` (+ lines), `fin_receipts`, `fin_receipt_numbers`, `fin_counts`, `fin_months`, `fin_settings`, plus new `finding_*` rows for the checks.

## Build order (each stage tested, committed, not deployed until you say)

0. Foundation: role constant and Admin grant, accounts, categories, ledger core with reversals and month lock, settings, audit. Money arithmetic and the append-only rule tested first.
1. Money in and payments with receipts and receipt numbers; first reports.
2. Budgets and projects, funds requests with approval and limits, notifications.
3. Advances and retirement, recipient confirmation (reusing the equipment confirmation flow), chasing.
4. Reconciliation, monthly close and lock, the Koinonia Global report and audit pack.
5. Assistant flows, money-wording parser, routing rules and big sentence tables.
6. Smart checks into the Findings module, a private Steward morning line and Steward check settings (nothing for the Admin).
7. Web screens, then phone screens (route guard), Guide topics, tutor lessons and markers.
8. Hardening: permission matrix, security review, real MySQL, emulator, write-up and deploy list.

About the size of Inventory plus the Admin agent upgrade together; run as stages with helpers in parallel where files do not overlap.

## Not in version 1

Payroll and tax, multiple currencies, bank-feed import, purchase orders and vendor contracts, asset depreciation, mobile-money integration, recurring scheduled payments (a simple "monthly commitments" list is the likely first addition).

## Owner answers (2026-10-13): "go with your defaults"

Defaults accepted, with these changes: NO approval limit and NO Admin approval (the Steward is the treasurer who allocates); only TWO people may hold the role. BUILD STARTED.

## Open questions (all defaulted)

1. **Where does the department's money come from?** Default: an allocation from Koinonia Global, member contributions, and donations. Which of these are real for KSF, and does the church require a particular report format?
2. **Approval limit:** NONE (the Steward is the treasurer and allocates).
3. **Who may ask for money:** NOBODY. Finance operates on its own (owner, 2026-10-13).
4. **Does the church finance office need its own login or just a printed/exported report?** Default: report only, no church login.
5. **Welfare:** does KSF give financial help to members or the people it serves? Default: yes, as a "Welfare" category and fund with a recorded reason, nothing deleted.
6. **Receipt rule:** payments over ₦20,000 need a receipt photo within 3 days, smaller within 7. OK?
7. **Who holds the role?** One person, granted by the Admin like the Guardian. A deputy?


## Owner decision #3 (2026-10-13): NO REQUESTS

**No one can request money. Finance operates on its own.** The whole funds-request feature (section 4, the Ask-for-money screens, request notifications, request-options, the requester permission matrix) is REMOVED. The Steward alone decides and records what to pay, give as an advance, or move. Nobody else can create anything in Finance, and nobody else (not even the Admin) can see anything. Budgets remain; 'committed' stays empty until a later stage adds planned commitments. The older text in this file about requests, requesters and FYI notices is superseded by this decision.


## Stage 0-2 built (server, 2026-10-13)

Built in `pkg/finance` (model, usecase, api, init), under the three owner overrides: Finance holders ONLY (the Admin sees nothing, not even read-only; the Admin only grants or takes the role), NO requests at all, and at most TWO holders (enforced on every grant path). Role constant `finance`, middleware `AuthMiddlewareFinance`, tables `fin_*`, own audit table `fin_audit` (nothing about money goes into the shared audit log), no notifications. Done: accounts, categories, projects, append-only ledger with reversals, balances from sums, negative balance blocked, month close and lock, income with receipt numbers, payments with receipt photos and chasing, transfers, budgets with change history, church allocations, statement, by-category and audit-pack (JSON and CSV) reports, settings. Not built yet: advances, cash count and bank check, Koinonia Global printable report, Findings checks, Assistant flows, web and phone screens. The full endpoint list and exact bodies are in `FINANCE_CONTRACT.md`.


## Stage 3-6 built (server, 2026-10-14)

Built in `pkg/finance` (nothing committed or deployed): advances with recipient confirmation (fingerprint/PIN, same idea as the equipment handover) and retirement (the person reports lines with optional receipt photos and what is handed back; the Steward accepts, sends back, or reports for a person without the app); overdue reminders to the recipient on the due day, +3, +7 days, then weekly (no amounts in any text); cash counts (a difference needs a reason and writes one `count_adjustment` line, never an edit); bank checks (statement vs ledger as of the date, greedy matching within 3 days, nothing written to the ledger); the month-close checklist (close is never refused, it returns `warnings[]`); the report for Koinonia Global (JSON, CSV and a self-contained escaped printable HTML page); and the Steward's PRIVATE warning engine with 15 rule-based checks (budget burn, cash runway, duplicate payment, unusual amount by median and MAD, receipt missing, advance overdue, retirement mismatch, restricted money misuse, category over budget, odd timing, reversal cluster, month-end prep, allocation pace, and the two off-by-default large payment and account low), each warning explaining WHY with its exact numbers, with understood notes, settings with limits, a summary, a forecast and a can-afford check. A background job (`cmd.StartFinanceScheduler`, every 30 minutes, protected by safego) runs the checks, the reminders and a once-a-day 07:00 WAT digest to the Finance holders only ("Finance has N things to look at."). The only routes open to non-holders are three `finance-me` routes for a person's own advances. The isolation test now allows only `cmd/scheduler.go` and `pkg/assistant/usecase/finance_*.go` to import the Finance use case package (table names stay forbidden everywhere outside `pkg/finance`). Not built yet: Assistant flows, web and phone screens, real-MySQL pass.


## Tutor lessons built (2026-10-14)

11 interactive tutor lessons for the Finance role (`fin-*`, catalog in `pkg/tutor/model/catalog_finance.go`, 28 targets in `targets_finance.go`, markers on web and phone). Visible, startable and listed ONLY for Finance holders; the Admin list, the Admin progress report (lessons, names and the not-started count), the Admin Assistant's progress answers, history of non-holders and the Assistant's "teach me" sentences all leave them out. Money-writing buttons are explain-only. Tests prove it. Not run in a browser or on a device.

## Advances are recorded by the Steward only (owner decision 2026-10-15)

The owner said: remove the button called "My advances" from all roles, no one needs it. What this means now:
- The "My advances" card, screen and notices are gone on web and phone, for every role (the Finance holders' dashboards and the shared card every working role sees).
- The Steward records an advance when the cash is handed over. It is always recorded as handed over in person: open at once, no confirmation by the person, nothing sent to the person.
- The Steward records the person's report for them ("Record their report for them"), then accepts it or sends it back. The person does not report, confirm or download anything.
- No reminders go to the person. An advance still open after its due day shows only on the Steward's own Warnings list.
- The advance slip is issued by the Steward from the Documents page; it has a signature line for the person.
- The Assistant no longer answers "what do I owe Finance" or "my advance" for anyone; a person outside Finance gets the normal money refusal.
- Advances that were still waiting for confirmation are opened once at server start, so none is stuck.

## Acting role (hat), 2026-10-15
A person who holds Finance and another role (for example Admin) gets the Finance Assistant, Guide and lessons only while the Finance hat is on (the app sends `X-Acting-Role: finance`). In the Admin hat the same person gets the one money refusal ("Money matters are only for the Finance role.") and no Finance chips, briefing or lessons; in the Finance hat they get Finance only. No header means today's behaviour. Detail: ALL_ENDPOINTS.md, "Acting role (hat)".


## Protected seat added 2026-10-16

Owner decision: the Admin must not be able to take the Finance seat, give it to himself or a fake account, or sign in as a holder. Built: one person cannot be both Admin and Finance (old accounts that are both are flagged, not broken); the Admin can only PROPOSE seat changes and the holders approve with their own seat code (adding needs all holders, removing needs every holder except the one removed, 7 days to answer, the very first holder can be seated directly); the Admin cannot suspend, delete or strip a holder; each holder has a seat code (5 wrong tries lock it 15 minutes) and one registered Finance phone (a new phone needs the seat code); every seat event goes to Finance's own trail, to the holders in the app and by email to the owner (`FINANCE_ALERT_EMAIL`); ways out: hand over my seat, remove the other holder, an approved request, and an owner-run break-glass SQL script. This refines "Only two holders" (3b) and "The Admin can only grant or remove the role": the Admin can now only ask. Read FINANCE_SEAT_PROTECTION.md. The "no approval limits on payments" rule is unchanged.
