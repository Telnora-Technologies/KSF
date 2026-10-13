# Finance role (the "Faithful Steward"): plan (draft for owner approval, 2026-10-13)

Status: PLAN ONLY. Nothing is built. Build starts when the owner says "go". Nothing is deployed until the owner says "deploy".

## What it is

A new permanent role, **Finance**, nickname **the Faithful Steward**. Like M&E, Secretariat and Inventory it is not tied to an operation. It is the only place in the whole system where money lives. (The rule "no money in Inventory or Secretariat" stays exactly as it is: Finance is the single exception, and Inventory still never gets prices or values.)

The Steward's job in one line: *know where every naira went, where it is going, and warn early when something looks wrong, with a full paper trail that nobody can quietly rewrite.*

The Steward answers to the Admin. The Admin sees everything Finance sees and approves the big things. Nobody else sees money, except the narrow views listed under "Who sees what".

## Decisions taken (defaults; tell me any you want different)

1. **One currency, Naira (NGN), Nigerian time (WAT).** Amounts are stored as whole kobo (integers), never decimals, so there are no rounding errors. A currency column is kept so another currency could be added later; version 1 uses one.
2. **The record can never be rewritten.** Every money movement is a line in an append-only ledger (the same idea as the inventory ledger). A mistake is fixed by a reversal line with a reason, never by editing or deleting. Nothing is ever deleted.
3. **Two sets of eyes on big money.** The Admin sets thresholds. Below the limit the Steward can pay alone (still fully recorded). Above it, the Admin must approve first. The Steward can never approve their own spending, and the Admin cannot be bypassed by the Assistant either.
4. **Money is private.** Finance and Admin only. The Assistant refuses money questions from every other role in plain words. Money never appears in broadcasts, chat previews, push notification text (the notification says "Finance needs you", never the amount), or the Guide screenshots.
5. **No AI.** The Assistant stays rule-based (your earlier decision). "Intelligent" here means careful arithmetic, pattern checks and plain-language reasons the Steward can read, not a language model. Every warning says *why* it was raised and what number it was based on.
6. **No payroll in version 1.** Allowances and payments to people are recorded as payments with a purpose. Salaries, tax and pension are a separate, much bigger project.
7. **Same pattern as the other roles:** four-layer Go module `pkg/finance`, a `Who` rule on every Assistant flow, web and phone screens, Guide topics, tutor lessons, findings checks.

## The money story (what the Steward actually does)

### 1. Accounts (where money sits)
Main cash, Bank, Petty cash, and one **Operation fund** per operation when money is set aside for it. Every line moves money from one account to another or in/out of the organisation. The Steward can see each balance and its full history.

### 2. Money in
Record contributions, donations, grants, and any other income: who from (a name, not necessarily a user), amount, date, purpose, which account it went into, and a **receipt number** (auto-numbered, printable). Restricted gifts ("only for the Jericho March") are tagged so they cannot be spent elsewhere without a warning.

### 3. Budgets
- A budget per **operation** (by category: transport, feeding, equipment-running costs, communication, medical, other) and a general monthly budget per category.
- Always visible: budget, committed (approved but not yet paid), spent, left.
- Changing a budget is a recorded change with a reason, never an overwrite.

### 4. Asking for money (funds requests)
Mirrors the equipment request you just approved:
- Gideon and team leads (and the Admin) ask for money for an operation: amount, purpose, category, needed-by date (real calendar).
- The Steward reviews (checks budget and balance), then **approves, queries or declines with a reason**. Above the Admin's limit it goes to the Admin to approve.
- The requester is told the decision. The team lead and Gideon get the quiet FYI, nobody gets two notices.
- Ordinary officers do not ask for money (they ask their team lead). Easy to open up later.

### 5. Paying out
- The Steward records a payment: to a person or vendor, amount, from which account, purpose, operation, category, method (cash, transfer, other) and reference.
- **Receipt photo** is attached (camera or library on the phone, file on web), resized for the server, stored privately. A payment without a receipt is allowed but flagged "receipt missing" and chased.
- For cash given to a person (an **advance**), the recipient confirms receipt on their dashboard with fingerprint/PIN, exactly like equipment, or the Steward ticks "collected in person" for people who do not use the app.

### 6. Advances and retirement (the part that usually goes wrong)
- Money given to a person for an operation is an **advance**. They must **retire** it: report what was spent (lines with receipt photos) and return what is left.
- The Steward sees every open advance, who holds it, how long, and what is unretired. Overdue advances are chased automatically with a reminder, then escalated to the Admin.
- Unspent money returned is a normal ledger line back into the account.

### 7. Reconciliation
- **Cash count**: the Steward counts the petty cash and enters the number; the system shows the difference to the record and asks for a reason before closing it (same idea as stock-take).
- **Bank check**: enter the bank balance (or the statement lines in a simple list) and the system shows what does not match.
- **Monthly close**: a checklist (receipts missing, open advances, unmatched items, budgets reviewed). Closing a month locks it: later corrections can only be reversals dated into the open month, with the Admin told.

### 8. Reports
Monthly statement, operation spend versus budget, spend by category, outstanding advances, income by source, and an **audit pack** (the ledger for a period as a printable page and a spreadsheet file). Read-only for the Admin at any time.

## The "intelligent" part (rule-based, explainable, no AI)

All of these run as checks in the Findings module you already have (so they appear on the Admin's Problems page, the morning summary, and the Steward's own dashboard), each with a plain "why".

1. **Burn forecast.** From spending so far and the operation's end date: "At this pace the Jericho March budget runs out around 22 Oct, 4 days before it ends." Based on a simple pace calculation, shown with the numbers.
2. **Cash runway.** "At the last 30 days' average, Main cash lasts about 18 days."
3. **Possible duplicate payment.** Same payee and amount (or nearly) within a few days.
4. **Unusual amount.** A payment far above the usual for that category or payee (compared with the median of past ones, not the average, so one big past payment does not hide the next).
5. **Just under the limit.** Several payments to the same payee that together pass the approval limit but each sit just under it (a splitting pattern).
6. **Receipt missing** for more than N days. **Advance overdue** for more than N days. **Retirement does not add up** (spent + returned does not equal the advance).
7. **Restricted money used elsewhere**, **budget category exceeded**, **account would go negative** (blocked before it happens).
8. **Odd timing**: entries at unusual hours or on a closed day, reversals clustering on one person.
9. **Can we afford this?** Before approving, the Steward (or Assistant) gets a one-line check: balance after, budget after, and any open commitments it collides with.
10. **Smart entry.** The Assistant understands Nigerian money wording: "15k", "N15,000", "fifteen thousand", "two and half million", with typos, and suggests the category and operation from earlier payments to the same payee ("last 3 payments to Musa were Transport").
11. **Month-end preparation.** "Three things to fix before you can close October."
12. **Explain / Why?** Every warning and every suggestion answers "Why?" in plain words with the exact numbers used. The Steward can mark a finding as understood with a note (it stays in the record).

Checks have on/off switches and limits that the Admin can change through the existing check settings (and by sentence), just like the other findings.

## Assistant (Finance flows with a `Who` rule: Steward and Admin only)

Rule-based flows with the same safety core as the Admin Assistant (confirm ticket, "Yes" before doing, read-back verify, rate limit, per-person lock):
- Record money in / a payment / an expense, with item lines and receipt reminder.
- Approve / query / decline a funds request; approve above the limit (Admin only).
- Give an advance, record that someone retired one, mark returned, "kemi collected 20,000 for fuel, in person".
- Reverse an entry (with reason).
- Questions: balances, "how much have we spent on the Jericho March", "what is left in transport", "who holds advances", "what is overdue", "last 10 payments to Musa", "how is October looking", "what do we owe".
- Reminders and chases: "remind Kemi to retire his advance".
- Forecast and "can we afford ..." questions; "why did you flag that?".
- Multi-step plans (for example "pay Musa 20k for fuel for the gate operation and note it as urgent") use the existing plan engine.
- Typos, Nigerian English, voice dictation clean-up, corrections ("no, 25k"), same as the other roles.
- Other roles asking about money get a plain refusal and, where useful, the right person to ask.

## Screens (web first for the desk work; phone for approvals and field)

**Steward workspace (web and phone):** dashboard (balances, what needs me, warnings), Money in, Payments, Funds requests, Advances, Budgets, Reconciliation, Reports, Receipts to chase.
**Admin (web and phone):** a "Finance" view: balances, requests waiting for approval (approve with fingerprint/PIN on phone), warnings, reports, and the limits and check settings.
**Gideon / team lead:** "Ask for money" form and "My requests and advances" list; Gideon also sees his own operation's budget versus spent (totals only, no payee details). Everyone with an advance sees and retires their own.
Same house style as the rest: real calendar for dates, plain words, 44px targets, dark and light.

## Who sees what

| Person | Sees |
|---|---|
| Finance (Steward) | everything |
| Admin | everything, approves above the limit, sets limits and checks |
| Gideon | his operation's budget, committed, spent, left; his own requests |
| Team lead | their own requests and advances |
| Anyone holding an advance | their own advance and its retirement |
| Everyone else | nothing about money |

## Safety rules I will keep

- Append-only ledger; reversals only; closed months locked; every change audited with who, when and why.
- Steward cannot approve their own spending; Admin approval above the limit cannot be skipped by any route, including the Assistant and bulk actions.
- Payments from the phone need fingerprint or PIN (the same secure check as check-in).
- Receipt photos stored privately, type- and size-checked, never publicly linked.
- Amounts are integers in kobo; no floating point money anywhere.
- Rate limits on payment actions; the Assistant refuses anything in a locked month.
- Notification texts never contain amounts.
- A real-MySQL pass and an emulator pass before anything is called done (the same discipline as the other roles). New phone screens are added to the route guard on day one.

## Data (new tables, additive; created by the existing automatic migration)

`fin_accounts`, `fin_ledger` (append-only lines: account, direction, amount_kobo, kind, operation, category, counterparty, method, reference, reverses_id, month), `fin_categories`, `fin_budgets` and `fin_budget_changes`, `fin_requests` (+ lines/decisions), `fin_advances` and `fin_retirements` (+ lines), `fin_receipts` (private file address), `fin_receipt_numbers`, `fin_counts` (cash counts), `fin_months` (open/closed), `fin_settings` (limits, thresholds), plus new `finding_*` rows for the checks.

## Build order (each stage tested, committed, not deployed until you say)

0. Foundation: role constant and grant path (Admin grants it like the other permanent roles), accounts, categories, ledger core with reversals and month lock, settings, audit. Tests for money arithmetic and the append-only rule first.
1. Money in and payments with receipts and receipt numbers; reports (statement, by category).
2. Budgets, funds requests with approval and thresholds, notifications.
3. Advances and retirement, recipient confirmation (reusing the equipment confirmation flow), chasing.
4. Reconciliation: cash count, bank check, monthly close and lock.
5. Assistant flows, money-wording parser, routing rules and big sentence tables (per-area files like the other roles).
6. Smart checks (the 12 above) into the Findings module, morning summary line, Admin check settings.
7. Web screens, then phone screens (with route guard), Guide topics, tutor lessons and markers.
8. Hardening: permission matrix tests for every role on every endpoint, security review pass, real MySQL pass, emulator pass, then the write-up and deploy list.

This is a large build (about the size of Inventory plus the Admin agent upgrade together). I would run it as the stages above with helpers in parallel where the files do not overlap, and report after each stage.

## Not in version 1 (for later, if wanted)

Payroll and tax, multiple currencies, bank-feed import, vendor contracts and purchase orders, asset depreciation, donor portals, mobile-money integration, scheduled recurring payments (a simple "monthly commitments" list is the likely first addition).

## Open questions (defaults above if you do not answer)

1. **Approval limit:** I would start with the Steward paying alone up to ₦100,000 per payment and the Admin approving anything above; the Admin can change it. OK?
2. **Who may ask for money:** Gideon, team leads and the Admin only (ordinary officers ask their team lead). OK?
3. **Does Gideon see his operation's budget totals?** Default yes (totals only).
4. **Income:** do you receive donations or contributions to record, or is money only spent? Default: yes, build "money in".
5. **Allowances to people** for an operation: record as payments with a purpose, no payroll. OK?
6. **Receipt rule:** payments over ₦20,000 must have a receipt photo within 3 days or they are flagged; smaller ones within 7. OK?
7. **Who holds the role?** One person, set by the Admin like the Guardian. Anyone else, for example a deputy?
