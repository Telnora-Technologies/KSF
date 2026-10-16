# Finance contract (Stages 0-6, server) - for the web, phone and Assistant helpers

Built 2026-10-13 in `pkg/finance` (model, usecase, api, init). Nothing is deployed. Plan: `FINANCE_ROLE_PLAN.md`.

## Owner rules that shape everything

1. **Only people who hold the Finance role (the Faithful Steward, at most two) can touch anything in Finance.** The Admin, a Gideon, team leads, every other role holder and every ordinary person get the same plain refusal on every Finance route: HTTP **403**, `{"success":false,"message":"Only the Finance role can see this."}`. There is no Admin read-only view.
2. **Nobody asks Finance for money through the app.** There are no requests, no request notifications, no approval step and no limit. The Steward alone decides what to pay and records it.
3. **The Admin's only involvement** is giving and taking the role in the normal role screen (`PATCH /api/v1/admin/users/{id}/roles`, also the Admin Assistant, Add User and bulk import). The role then shows in the normal user and role lists like any other role. Nothing about money is visible to the Admin anywhere (Findings, Insights, analytics, search, Assistant, audit log, notifications).
4. **Two holders at most.** Giving the role to a third active person is refused with `Only two people can hold the Finance role. Take it from one of them first.` (HTTP 400). Covered paths: role editor (`UpdateUserRole`, used by the role screen and by the Admin Assistant), Add User (`RegisterUser`) and the bulk import (per row, same function). A person who already holds it is never counted twice; deleted or non-active accounts do not hold a seat.
5. **Money is whole kobo (int64)**, never decimals. Currency is `NGN`. Dates and months are Nigerian time (WAT, UTC+1).
6. **The ledger is append-only.** There is no update or delete anywhere. A mistake is corrected by a reversal. Balances are always computed from the lines.
7. **No money in the shared audit log** (the one the Admin can read). Finance keeps its own trail (`fin_audit`, `GET /finance/audit`, Finance holders only), naming the holder who acted. **Notifications (stage 3 onwards):** only the advance flow and the private digest send any, to the people involved (never to the Admin because of money), and no notification text ever carries an amount, a payee or a balance (see "Notifications" below).

## Conventions

- Base path `/api/v1/finance`. Header `Authorization: Bearer <token>`.
- Envelope: `{"success": bool, "data": ..., "message": "..."}`. Success is 200 (reads, updates) or 201 (creates). A refusal for a rule or bad input is **400** with a plain sentence in `message`. 401 = not signed in. 403 = not a Finance holder. 500 = `Something went wrong, please try again.`
- **Amounts in requests** (`Amount`): either a JSON string `"15,000.50"` / `"15000"` / `"₦15,000.50"` or a JSON number `15000.5`, in naira. Zero, negative, more than 2 decimals, letters ("15k"), exponent form and more than ₦10,000,000,000 are refused with `Write the amount in naira, like 15000 or 15,000.50 (no more than 2 decimals).` (or `The amount cannot be negative.`, `The amount must be more than zero.`, `Enter an amount.`, `That amount is too large.`). Wording like "15k" is the Assistant's job, not the server's.
- **Amounts in responses**: `amount_kobo` (int), `amount` (`"₦15,000.50"`, decimals only when present), `amount_plain` (`"15000.50"`). Same pattern for balances (`balance_kobo`, `balance`).
- Dates: `YYYY-MM-DD`; empty means today (WAT). A future date is refused (`The date cannot be in the future.`). Months: `YYYY-MM`. Periods: `YYYY-MM`, `YYYY`, `YYYY-Q1`..`YYYY-Q4`.
- ids are positive integers.

## Enums

| Name | Values |
|---|---|
| account `type` | `cash`, `bank`, `petty`, `fund` |
| category `kind` | `income`, `expense` |
| ledger `direction` | `in`, `out` |
| ledger `kind` | `opening`, `income`, `expense`, `transfer_in`, `transfer_out`, `reversal`, `advance` (cash given to a person), `advance_return` (an advance being settled), `count_adjustment` (a cash count found a difference) |
| `method` | `cash` (default), `transfer`, `other` |
| budget `scope` | `category`, `project` |
| month `status` | `open`, `closed` |

## Rules the server enforces (and the sentences)

- A payment (or reversal of an income) that would take an account below zero is **refused**: `That would take {account} below zero. It has {balance} now.`
- A date in a **closed month** is refused: `That date is in a month that has been closed (2026-09). Use a date in the open month.` The only way to correct a closed month is a reversal, which is always dated today (the open month).
- A month can be closed only after it has ended (`A month can be closed only after it has ended.`) and can never be reopened.
- **Reversal**: reason required, 3 to 200 letters (`Give a reason for the reversal (3 to 200 letters).`); a line can be reversed once (`That entry has already been reversed.`); a reversal cannot be reversed (`A reversal cannot be reversed. Record the payment or income again instead.`). Reversing either half of a transfer reverses both. The reversal copies account, category, project, payee and amount, has opposite direction, kind `reversal`, `reverses_id` = the original, `reference` "reversal of line N", `note` = reason. The original then shows `reversed: true`.
- **Accounts, categories, projects are never deleted.** They are switched off (`active:false`). An account that holds money cannot be switched off (`Move the money out of this account first. It cannot be switched off while it holds money.`). A switched-off account refuses new lines (except reversals).
- **Receipts**: a payment (`kind:"expense"`) with no receipt photo has `receipt_missing:true` and `receipt_due_on` = payment date + `receipt_days_large` days if the amount is at least `receipt_large_threshold_kobo`, else + `receipt_days_small` days. A reversed payment is not chased. Photos: base64 data URL, jpeg/png/webp judged by the real bytes, at most 8 MB, stored through the normal S3 helper in the folder `finance_receipts/`. A replaced photo is never removed (its address stays in `fin_receipts` and in the Finance audit trail); the newest is the current one.
- **Income receipt numbers**: every income gets the next printable number for the year, `KSF-2026-0001`, `KSF-2026-0002`, ... (unique; a refused income does not use up a number).
- **Restricted income**: income may carry `restricted_category_id` (an expense category) and/or `restricted_project_id`. Spending from that account on something else is allowed, but if it digs into money still kept aside for the tag, the payment response has `warnings:["This payment uses money that was given only for Welfare. The account has ₦25,000 of that kept aside."]`.
- **Budgets**: one per (category, period) or per project; `committed_kobo` is always 0 for now. Every amount change needs a reason and is recorded.
- Text limits: names 2..80 (project 2..120), payee/source 2..120, reference 80, note 255.

## Endpoints (all 403 for non-holders, including the Admin)

### Who am I
`GET /me` -> `{"is_steward":true,"max_holders":2}`. (Anyone else gets the 403.)

### Dashboard
`GET /dashboard` ->
```json
{"accounts":[AccountView],"total_kobo":0,"total":"₦0","month":"2026-10","month_in":"₦0","month_in_kobo":0,"month_out":"₦0","month_out_kobo":0,
 "receipts_missing":0,"receipts_overdue":0,"past_months_still_open":["2026-09"]}
```
`month_in` = income this month net of income reversals; `month_out` = payments net of payment reversals. Transfers are not income or spending.

### Settings
- `GET /settings` -> `{"receipt_days_large":3,"receipt_days_small":7,"receipt_large_threshold_kobo":2000000}` (plain stored values; kept for compatibility and used by the Assistant).
- `GET /settings/detail` -> the Steward-facing list `[{"key","label","help","unit","min","max","default","value","min_text","max_text","default_text","value_text"}]` in the order large-payment size, days large, days small. `unit` is `naira` or `days`. `min/max/default/value` are the stored numbers (kobo for naira); the `*_text` fields are the same numbers as the Steward reads and types them: naira as plain text without symbol or commas (`"20000"`, `"20000.50"`), days as the number. Example: `{"key":"receipt_large_threshold_kobo","label":"A payment this size or more is large","unit":"naira","value":2000000,"value_text":"20000","min_text":"0","max_text":"10000000000",...}`.
- `PUT /settings` body: any of the three keys. **A JSON string is read in the setting's own unit** (naira for money: `"20,000"`, `"₦20,000.50"`, `"0"`; a whole number for days), **a JSON number is the stored value** (kobo for money; older callers). Days 1..90; the size 0..10,000,000,000 naira. Returns the same list as `GET /settings/detail`. Errors name the setting: `A payment this size or more is large: The amount cannot be negative.`, `A payment this size or more is large must be between ₦0 and ₦10,000,000,000.`, `Days to bring the receipt for a small payment must be between 1 and 90.`; unknown key -> `I do not know the setting X.` (There is no large-payment notice: nobody is notified about money.)

### People (the picker for "Give an advance")
- `GET /people?q=&limit=&offset=` -> `[{"id":7,"name":"Ada Zed","role_labels":["Access Control","QRF"]}]`. Finance holders only (everyone else, the Admin included: 403 `Only the Finance role can see this.`). Only ACTIVE people (not deleted, status active); sorted by name; `q` is split into words and every word must appear (case-insensitive) in the first, last or other name or the username (the username is matched but never returned); `%` and `_` are plain text. `limit` default 20, at most 50; `offset` pages through. Nothing private is returned: no phone, email, username, photo or status. The Finance holders themselves are listed (an advance to yourself is refused by the advance rule: `You cannot give an advance to yourself.`).

### Accounts
`AccountView` = `{"id","name","type","currency":"NGN","active","created_at","updated_at","balance_kobo","balance":"₦103,000.50"}`
- `GET /accounts?include_inactive=true` -> `[AccountView]`
- `POST /accounts` `{"name":"Cash on hand","type":"cash","opening_balance":"100000","opening_date":"2026-10-01"}` (`opening_balance`, `opening_date` optional) -> 201 AccountView. The opening balance becomes an `opening` ledger line. Duplicate name -> `There is already an account with that name.`
- `PATCH /accounts/{id}` `{"name":"Bank (GTB)","active":false}` (either optional) -> AccountView

### Categories
`{"id","name","kind","active","created_at"}`. Seeded once. Expense: Transport, Welfare, Equipment running costs, Communication, Training, Events, Administration, Other. Income: Church allocation, Contributions, Donations, Other income.
- `GET /categories?kind=income|expense&include_inactive=true`
- `POST /categories` `{"name","kind"}` -> 201
- `PATCH /categories/{id}` `{"name":"...","active":false}` (either optional)

### Projects (optional events; money can be tagged with one)
`{"id","name","start_on","end_on","operation_id","active","note","created_at"}`
- `GET /projects?include_inactive=true`
- `POST /projects` `{"name","start_on","end_on","operation_id","note"}` (all but name optional; `operation_id` must exist) -> 201
- `PATCH /projects/{id}` same fields plus `"active"`, any optional

### Money in
`POST /income`
```json
{"source":"Mrs Ade","amount":"5,000.50","date":"2026-10-12","account_id":1,"category_id":10,"method":"cash","reference":"","note":"",
 "restricted_category_id":0,"restricted_project_id":0}
```
`source`, `amount`, `account_id`, `category_id` (an income category) required. -> 201 EntryView with `receipt_number`.

### Payments
`POST /payments`
```json
{"payee":"Musa Fuel","amount":"2000","date":"","account_id":1,"category_id":1,"project_id":0,"operation_id":0,"method":"cash","reference":"","note":"","receipt":"data:image/jpeg;base64,..."}
```
`payee`, `amount`, `account_id`, `category_id` (an expense category) required; `receipt` optional. -> 201 EntryView (may have `warnings`).
`POST /payments/{id}/receipt` `{"receipt":"data:image/png;base64,..."}` -> EntryView (adds or replaces). Refusals: `Send the photo of the receipt.`, `I could not read that photo: send it as a jpeg, png or webp picture.`, `That photo is too large: it can be at most 8 MB.`, `That is not a usable photo: send a jpeg, png or webp picture.`, `The photo could not be saved, please try again.`, `That payment was not found.`, `That payment was reversed, so it needs no receipt.`
`GET /receipts/missing` -> `[EntryView]` payments still without a receipt, oldest first.

### Transfers
`POST /transfers` `{"from_account_id":1,"to_account_id":2,"amount":"40000","date":"","note":""}` -> 201 `{"group_id","out":EntryView,"in":EntryView}`. Both lines are written together or not at all.

### Reversal
`POST /entries/{id}/reverse` `{"reason":"paid the wrong person"}` -> 201 `[EntryView]` (the reversal line, or two lines for a transfer).

### Ledger
`GET /ledger?account=&category=&project=&month=YYYY-MM&kind=&q=&page=1&limit=50` (limit max 200, newest first; `q` searches the payee/source text) ->
`{"items":[EntryView],"total":0,"page":1,"limit":50}`

`EntryView` = `{"id","created_at","account_id","account_name","direction","amount_kobo","amount","amount_plain","currency","kind","category_id","category_name","project_id","project_name","operation_id","counterparty","method","reference","note","receipt_number","restricted_category_id","restricted_project_id","reverses_id","group_id","month","occurred_on","created_by_id","created_by_name","has_receipt","receipt_url","receipt_missing","receipt_due_on","reversed","reversed_by_id","warnings":[]}` (empty fields are omitted).

### Reports
- `GET /reports/statement?month=2026-10` -> `{"month","status","accounts":[{"account_id","name","opening_kobo","opening","in_kobo","in","out_kobo","out","closing_kobo","closing"}],"income_by_category":[{"category_id","name","total_kobo","total"}],"expenses_by_category":[...],"income_kobo","expenses_kobo","opening_kobo","closing_kobo"}`. Opening = balance before the month. Category totals are net of reversals (a reversal counts against the month it is dated in).
- `GET /reports/by-category?from=2026-10-01&to=2026-10-31` -> `{"from","to","income":[CategoryTotal],"expenses":[CategoryTotal],"income_kobo","expenses_kobo"}`
- `GET /reports/audit-pack?from=&to=` -> `[{"id","date","account","kind","direction","amount_kobo","amount","category","project","counterparty","method","reference","note","receipt_number","has_receipt","reverses_id","reversed_by_id","created_by","created_at"}]` (`amount` is plain naira "1000.00"). Add `&format=csv` for a spreadsheet file (`text/csv`, attachment `finance-audit-pack.csv`; text that starts with = + - @ is neutralised).

### Months
- `GET /months` -> `[{"month","status":"closed","closed_at","note"}]` (months with no row are open)
- `POST /months/{YYYY-MM}/close` `{"note":""}` -> `{"month","status":"closed","closed_at","note","receipts_missing":N}`

### Budgets
`BudgetView` = `{"id","scope","period","amount_kobo","amount","category_id","category_name","project_id","project_name","committed_kobo":0,"spent_kobo","spent","left_kobo","left","percent"}`; `percent` = spent as a whole-number share of the budget (can exceed 100); `left_kobo` can be negative. Spent = net payments (reversals give money back) for that category and period (or that project, all time).
- `GET /budgets?period=2026-10` (omit for all; project budgets always show)
- `POST /budgets` `{"scope":"category","period":"2026-10","amount":"50000","category_id":1}` or `{"scope":"project","amount":"200000","project_id":3}` -> 201
- `PATCH /budgets/{id}` `{"amount":"60000","reason":"church released more"}` -> BudgetView
- `GET /budgets/{id}/changes` -> `[{"id","budget_id","old_kobo","new_kobo","reason","by_id","by_name","created_at"}]`

### Church allocations
- `GET /allocations` -> `[{"id","period","amount_kobo","amount","note","received","received_on","ledger_id","created_by_id","created_at"}]`
- `POST /allocations` `{"period":"2026-Q4","amount":"500000","note":"","received":false,"account_id":0,"date":""}`; with `received:true` it also records the money as income in `account_id` (category Church allocation, payee Koinonia Global, with a receipt number) -> 201
- `POST /allocations/{id}/received` `{"account_id":1,"date":""}` -> records it as income (once only)
- `GET /allocations/summary?year=2026` -> `{"year","promised_kobo","received_kobo","used_kobo","used_percent_of_received","allocations":[{...allocation,"used_kobo","used"}]}` (used = net payments in the allocation's period; the top-level `used_kobo` is the whole year)

### Finance's own audit trail
`GET /audit?page=1&limit=50` -> `{"items":[{"id","created_at","user_id","user_name","action","details"}],"total","page","limit"}`. Details may contain amounts and names; only Finance holders can read it.

## Not built (by owner decision or later stage)

Funds requests, approval, query/answer, request notifications, Admin read access, Admin settings, `can_ask` (all removed by owner decision). Built later: advances, counts, bank check, church report and the private warnings (stages 3-6, below). Still to come: Assistant flows and screens.

## Tables (additive, created by automatic migration)

`fin_accounts`, `fin_categories`, `fin_projects`, `fin_ledger`, `fin_receipts`, `fin_receipt_numbers`, `fin_budgets`, `fin_budget_changes`, `fin_allocations`, `fin_months`, `fin_settings`, `fin_audit`.
The receipt link lives in `fin_receipts` (ledger line id), not on the ledger line, so the ledger itself is never updated.


---

# Stages 3-6 (built 2026-10-13/14, server only, not deployed)

Same conventions as above (envelope, amounts as naira text/number in requests and `_kobo` plus formatted text in responses, dates `YYYY-MM-DD`, 403 for non-holders on `/api/v1/finance/*`). New enums:

| Name | Values |
|---|---|
| advance `status` | `open`, `retirement_pending`, `retired`, `cancelled` (`waiting_confirm` existed until 2026-10-15; see the note under "Advances and retirement") |
| retirement `status` | `pending`, `accepted`, `sent_back` |
| warning `status` | `open`, `understood`, `resolved` |
| warning `severity` | `info`, `warning`, `serious` |
| advance `confirm_method` | `in_person` (always; `biometric` and `pin` appear only on advances given before 2026-10-15) |
| check keys | `budget_burn`, `cash_runway`, `duplicate_payment`, `unusual_amount`, `receipt_missing`, `advance_overdue`, `retirement_mismatch`, `restricted_misuse`, `category_over_budget`, `odd_timing`, `reversal_cluster`, `month_end_prep`, `allocation_pace`, `large_payment` (off by default), `account_low` (off by default) |

## Advances and retirement

**OWNER DECISION 2026-10-15: advances are recorded by the Steward only.** The "My advances" card is gone from every role (web and phone). An advance is always recorded as handed over in person: it is `open` at once, there is no confirmation step for the person, the person gets no notice and no reminder, and the person no longer reports, confirms or downloads anything. The Steward records the report for the person (`POST /advances/{id}/retire`) and accepts it or sends it back. The old `/api/v1/finance-me/*` routes were REMOVED (they now answer 404 like any unknown address). Advances that were still `waiting_confirm` when this shipped are opened once at server start (`confirm_method` `in_person`), so none is stuck. The advance slip is issued by the Steward from the Documents page (it has a signature line for the person).

### How the books work (so the screens can explain it)
1. Giving an advance writes ONE ledger line, kind `advance`, direction `out`, from the account (the cash has left the account; the person holds it). It is not spending and not income, and is left out of every category total, budget and the church report's spending.
2. When the Steward **accepts** the person's report, in one transaction: an `advance_return` **in** line for (spent + any accepted shortfall) [the advance being settled by spending]; one `expense` **out** line per spent line (category from the line, else the advance's category; receipt photos move onto them); one `expense` **out** line named `Unaccounted` (category `Unaccounted`, created on first use, note = the Steward's reason, never chased for a receipt) when the report did not add up and was accepted with a reason; and an `advance_return` **in** line for what was handed back (into `returned_account_id`, default the account the advance came from). Net effect on the account: minus what was really spent. Opening + in - out = closing still holds for every account.
3. An advance line can be reversed (`POST /entries/{id}/reverse`) only while the advance is `open`: the advance becomes `cancelled`. With a report waiting: refused `This advance has a retirement waiting. Send it back first, then reverse the advance.` After it is retired: `This advance has already been retired, so it cannot be reversed.` The settling `advance_return` lines can never be reversed one by one: `This entry settles an advance and cannot be reversed on its own.`

### AdvanceView
```json
{"id":1,"created_at":"","updated_at":"","person_id":7,"person_name":"Kemi T","amount_kobo":2000000,"amount":"₦20,000","account_id":1,"account_name":"Cash on hand",
 "ledger_id":3,"purpose":"Fuel for the outreach","category_id":1,"category_name":"Transport","project_id":null,"project_name":"","operation_id":null,
 "given_on":"2026-10-13","due_on":"2026-10-20","status":"open","collected_in_person":true,"confirmed_at":"2026-10-13T10:00:00Z","confirm_method":"in_person","note":"","send_back_note":"",
 "retired_at":null,"created_by_id":2,"overdue":false,"days_overdue":0,"retirements":[RetirementView]}
```
(empty fields are omitted; `retirements` is on the detail and on the replies of give/retire/accept/send-back, newest first, and absent in the list.) `overdue` = status `open` and `due_on` before today; `days_overdue` counts the days late.

`RetirementView` = `{"id","created_at","advance_id","submitted_by_id","submitted_by_name","on_behalf":false,"spent_kobo","spent","returned_kobo","returned","returned_account_id","returned_account_name","diff_kobo","difference","adds_up":true,"problem":"","note","status","accept_reason","send_back_note","decided_by_id","decided_at","lines":[{"id","retirement_id","description","amount_kobo","amount","category_id","category_name","receipt_url","has_receipt":true,"ledger_id","no_receipt":false,"unaccounted":false}]}`. `diff_kobo` = advance - spent - returned: `0` adds up; positive = money not accounted for; negative = the report claims MORE than was given. `problem` is the plain sentence, e.g. `It does not add up: ₦3,000 of the advance is not accounted for (spent ₦12,000 plus handed back ₦5,000 is less than the advance).`

### Steward endpoints (Finance holders only)
- `POST /advances` (201 AdvanceView)
```json
{"person_id":7,"amount":"20,000","account_id":1,"purpose":"Fuel for the outreach","category_id":1,"project_id":0,"operation_id":0,"due_on":"2026-10-20","note":"","date":""}
```
`person_id` (any active user), `amount`, `account_id`, `purpose` (3..200 letters), `category_id` (an expense category), `due_on` required; `date` = the day it is given (default today, never in the future). Refusals: `That person was not found or is not active.`, `You cannot give an advance to yourself.`, `Say what the advance is for (at least 3 letters).`, `Give the date the advance must be accounted for.`, `The due date cannot be before the day the advance is given.`, `The due date is too far away (at most a year).`, plus the normal money rules (`That would take Cash on hand below zero...`, closed month). The advance is ALWAYS recorded as handed over in person: `open` at once, `collected_in_person` true, `confirm_method` `in_person`, and nobody is notified. The old `collected_in_person` request field is still accepted but ignored (true or false makes no difference).
- `GET /advances?status=&person=&overdue=true` -> `[AdvanceView]` (newest first, max 500). `status`: any status or `active` (= open, retirement_pending; the old `waiting_confirm` is still accepted as a filter and finds nothing). `overdue=true` = overdue ones only. Anything else for `status` -> `The status must be active, waiting_confirm, open, retirement_pending, retired or cancelled.`
- `GET /advances/holdings` -> `[{"person_id","person_name","count","holding_kobo","holding","oldest_due_on","overdue_count","retirements_waiting"}]` (what each person holds: advances given and not yet settled).
- `GET /advances/{id}` -> AdvanceView with `retirements`. Unknown id -> 400 `That advance was not found.`
- `POST /advances/{id}/retire` (the Steward recording the report for the person; the only way a report is made) body = the report below (the Steward may also send `returned_account_id`) -> AdvanceView, status `retirement_pending`, the retirement has `on_behalf:true`. Only for an `open` advance (`A report for this advance is already waiting.` / `This advance is already settled.`).
- `POST /advances/{id}/accept-retirement` `{"reason":"","returned_account_id":0}` -> AdvanceView (status `retired`). Rules: report adds up (`diff_kobo` 0) -> accepted, `reason` ignored. Does not add up with a shortfall (`diff_kobo > 0`) -> `reason` 3..200 letters required, else `₦3,000 is not accounted for. Give a reason (3 to 200 letters) to accept it, or send it back to the person.`; accepted, the shortfall is booked as the `Unaccounted` expense with the reason. Claims more than was given (`diff_kobo < 0`) -> always refused: `The report adds up to ₦3,000 more than was given. Send it back to the person with a note.` No waiting report -> `There is no report waiting for this advance.` Nobody is notified.
- `POST /advances/{id}/send-back` `{"note":"Please check the fuel total"}` (3..255 letters) -> AdvanceView, status back to `open`, `send_back_note` set, the retirement `sent_back` (kept on record). Nobody is notified; the Steward records the report again.

### The report body (recorded by the Steward)
```json
{"lines":[{"description":"Fuel","amount":"12,000","category_id":0,"receipt":"data:image/jpeg;base64,..."}],"returned_amount":"5,000","returned_account_id":0,"note":""}
```
At most 20 lines. Each line: `description` 2..200, `amount` > 0, `category_id` optional (an active expense category), `receipt` optional photo (same checks as payment receipts: jpeg/png/webp by the real bytes, at most 8 MB, stored in `finance_receipts/`). `returned_amount` may be `0` or left out. A report must have at least one line or a returned amount (`Say what was spent, or how much is handed back.`). Errors on a line are prefixed `Line 2: ...`. The whole request is limited to 48 MB. `returned_account_id` (optional) is the account the handed-back cash went into (default: the account the advance came from).

### finance-me (REMOVED 2026-10-15)
The routes under `/api/v1/finance-me` (list my advances, confirm, report, own slip) no longer exist. There is now NO route in Finance open to a person who is not a Finance holder. There are also no reminders to the recipient of an advance: an advance still open after its due day is flagged only on the Steward's own Warnings list (`advance_overdue`).

## Cash counts

- `POST /counts` -> 201 CountView (200 with `dry_run:true`)
```json
{"account_id":1,"counted_kobo":9950000,"counted":"","reason":"","note":"","dry_run":false}
```
Send the count as `counted_kobo` (whole kobo) or `counted` (naira text); zero is allowed (the cash is gone); negative or missing -> `Enter the amount you counted.`. The server computes the expected balance (the ledger sum now). **Different from expected -> `reason` 3..200 letters required**: `The count is ₦500 less than the books expect (₦100,000). Give a reason (3 to 200 letters) to record the difference.` Nothing is stored for a refused count. Accepted with a difference -> ONE adjustment line is written (kind `count_adjustment`, direction `in` if more was counted, `out` if less, note = the reason, counterparty `Cash count`); the ledger is never edited. `dry_run:true` stores nothing and only returns the expected balance and the difference (`needs_reason`).
```json
{"id":1,"created_at":"","account_id":1,"account_name":"Cash on hand","counted_on":"2026-10-13","expected_kobo":10000000,"expected":"₦100,000","counted_kobo":9950000,"counted":"₦99,500",
 "diff_kobo":-50000,"difference":"-₦500","reason":"Small change lost","note":"","ledger_id":9,"needs_reason":true,"dry_run":false,"adjustment":EntryView,"created_by_id":2,"created_by_name":"steward T"}
```
(`needs_reason` is true when there was a difference.)
- `GET /counts?account=` -> `[CountView]` newest first (max 200).

## Bank checks

- `POST /bank-checks` -> 201 BankCheckView
```json
{"account_id":2,"statement_date":"2026-10-10","statement_balance_kobo":590000,"statement_balance":"",
 "lines":[{"date":"2026-10-02","description":"Transfer Ade","amount":"5,000","direction":"in"}]}
```
`statement_balance_kobo` (may be negative) or `statement_balance` (naira) required; `lines` optional (max 500; `direction` `in`/`out` as the bank shows it). The server compares with the ledger balance **as of the statement date** (lines with `occurred_on` up to that date) and matches statement lines to ledger lines greedily: same direction, same amount, dates within 3 days (closest first, never the same ledger line twice). A ledger line reversed on or before the statement date is left out together with its reversal; one reversed after that date still counts (the books of that date had it). **No ledger change is made.** Stored in `fin_bank_checks`.
```json
{"id":1,"created_at":"","account_id":2,"account_name":"Bank","statement_date":"2026-10-10","statement_kobo":590000,"statement":"₦5,900","ledger_kobo":658900,"ledger":"₦6,589",
 "diff_kobo":-68900,"difference":"-₦689","lines_given":4,"unmatched_statement_count":1,"unmatched_ledger_count":2,
 "summary":"The statement balance is ₦689 less than the books (₦6,589). 1 statement line(s) have no match in the books (net -₦100) and 2 book entry(ies) have no match on the statement (net ₦589).",
 "matched":[{"statement_index":0,"ledger_id":3}],
 "unmatched_statement":[{"date","description","direction","amount_kobo","amount"}],
 "unmatched_ledger":[{"id","date","direction","amount_kobo","amount","kind","counterparty"}],
 "unmatched_statement_net_kobo":-10000,"unmatched_ledger_net_kobo":58900,"unexplained_kobo":0,"created_by_id":2}
```
`diff_kobo` = statement - ledger. `unexplained_kobo` (only when lines were given) = diff - (net of unmatched statement lines - net of unmatched ledger lines): 0 means the unmatched lines explain the whole difference. Refusals: `Enter the balance shown on the statement.`, `Statement line 2: the direction must be in or out.`, `A check can have at most 500 statement lines.`, `The date cannot be in the future.` (statement date).
- `GET /bank-checks?account=` -> `[BankCheckView]` newest first (max 100), each with its full stored comparison.

## Month checklist and closing

- `GET /months/{YYYY-MM}/checklist` ->
```json
{"month":"2026-09","status":"open","ended":true,"open_items":4,"items":[{"key":"receipts_missing","label":"Receipts missing","count":1,"open":true,"detail":"1 payment in September 2026 still has no receipt photo."}]}
```
Item keys (always all seven, in this order): `receipts_missing` (payments dated in the month with no photo), `open_advances` (advances given by month end and not yet settled), `unretired_advances` (of those, the ones due by month end), `reports_waiting` (advance reports waiting for the Steward), `unmatched` (active bank accounts with no bank check in the month, or whose last check that month has a difference or unmatched lines), `budgets_over` (category budgets of that month overspent), `counts_done` (active cash/petty accounts with activity or a balance and no count in the month). `open` is true when `count` > 0; `detail` is the plain sentence (`Nothing to do.` when 0).
- `POST /months/{YYYY-MM}/close` is unchanged and **never refused for these items**. Its reply gains `"warnings":[...]`: the `detail` sentences of the items still open, e.g. `{"month":"2026-09","status":"closed","closed_at":"...","receipts_missing":1,"warnings":["1 payment in September 2026 still has no receipt photo.", "..."]}` (`warnings` is absent when everything was done).

## The report for Koinonia Global

`GET /reports/church?month=2026-10` or `?quarter=2026-Q4` or `?year=2026` (exactly one; none or a bad value -> `Write the period like month=2026-10, quarter=2026-Q4 or year=2026.`). `&format=` `json` (default), `csv` or `html` (anything else -> `The format must be json, csv or html.`).

JSON:
```json
{"period":"2026-10","title":"October 2026","from_month":"2026-10","to_month":"2026-10","generated_on":"2026-10-25","status":"open","currency":"NGN",
 "opening_kobo":0,"opening":"₦0",
 "accounts":[{"account_id","name","opening_kobo","opening","in_kobo","in","out_kobo","out","closing_kobo","closing"}],
 "allocation":{"promised_kobo","promised","received_kobo","received","used_kobo","used","used_percent_of_received","received_in_period":true},
 "income_by_category":[{"category_id","name","total_kobo","total"}],"expenses_by_category":[...],
 "income_kobo":0,"income":"₦0","expenses_kobo":0,"expenses":"₦0",
 "count_adjustments_kobo":-5000,"count_adjustments":"-₦50",
 "budget_vs_actual":[{"category_id","category","budget_kobo","budget","spent_kobo","spent","left_kobo","left","percent"}],
 "advances_outstanding":[{"person","amount_kobo","amount","given_on","due_on","status"}],"advances_outstanding_kobo":0,"advances_outstanding_total":"₦0",
 "closing_kobo":0,"closing":"₦0",
 "receipt_numbers":{"count":2,"first":"KSF-2026-0001","last":"KSF-2026-0002"},
 "signatures":[{"name":"Faith A","role":"Finance (the Faithful Steward)"}]}
```
- `status`: `closed` (every month in the period is closed), `open`, `partly_closed`.
- `accounts` = per account: opening balance before the period, ALL lines in (including transfers and advance settlements), all lines out, closing. Opening + in - out = closing. `opening_kobo`/`closing_kobo` are the sums over accounts and equal the monthly statement's.
- `income_*`, `expenses_*` are the real income and spending (net of reversals), identical to `/reports/statement`; transfers, advances being given/settled and cash-count adjustments are NOT income or spending.
- `allocation`: `promised` = church allocations whose period overlaps this report; `received` = allocation money that arrived (its `received_on` date) inside the period; `used` = everything spent in the period; `used_percent_of_received` is 0 when nothing was received.
- `budget_vs_actual`: category budgets whose own period lies inside the report period (month budgets for a month/quarter/year report; the year budget too for a year report - when a budget covers exactly the report period only that one is used).
- `advances_outstanding`: advances given on or before the period's last day and not yet settled by then.
- `signatures`: the current active Finance holders.

`format=csv`: `text/csv`, attachment `ksf-account-for-koinonia-global.csv`, columns `section,label,amount_naira,detail` (sections: report, balances, account, allocation, income, expense, adjustments, budget, advance, receipts, signature). Text starting with `= + - @` is neutralised.

`format=html`: a self-contained printable page (`text/html; charset=utf-8`, inline CSS only, no scripts, no images, no outside files; every piece of text is HTML-escaped). Sent with `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'` and `X-Content-Type-Options: nosniff`. It needs the sign-in header, so the screens fetch it and show it as a blob/iframe or print it.

## The Steward's private warnings

Private: only Finance holders can reach them. They are NOT in the Admin's Problems page, morning summary, totals, analytics or Assistant (the engine is separate from `pkg/findings`), and the job rows are Finance's own (`fin_job_runs`), not the shared heartbeat table.

### WarningView
```json
{"id":4,"created_at":"","check_key":"budget_burn","check_label":"Budget running out early","subject_ref":"cat:1:2026-10","severity":"warning","title":"Transport budget may run out early",
 "why":"At this pace the Transport budget runs out around 22 Oct, 9 days before the month ends. You have spent ₦50,000 of ₦100,000 in 11 days (about ₦4,545.45 a day).",
 "data":{"category_id":1,"period":"2026-10","budget_kobo":10000000,"spent_kobo":5000000,"days_passed":11,"days_total":31,"runs_out_on":"2026-10-22","days_early":9},
 "status":"open","understood_note":"","understood_by_id":0,"first_seen":"","last_seen":"","resolved_at":null}
```
Every warning's `why` carries its exact numbers. `data` is the machine-readable form (keys depend on the check). Engine rules: a warning is created the first time a finding appears (`subject_ref` is a stable key per check and subject, unique together with `check_key`); while the finding persists the text, numbers and `last_seen` are refreshed; an `understood` warning stays understood (but is re-opened if the finding becomes more serious); a `resolved` warning is re-opened (same id, `first_seen` kept) if the finding comes back; a warning whose finding has gone away, or whose check was switched off, becomes `resolved`. Nothing is deleted. A check that crashes changes nothing.

### Endpoints
- `GET /warnings?status=open|understood|resolved|all` (default `open`) -> `[WarningView]`, most serious first then newest (max 500). Other value -> `The status must be open, understood, resolved or all.`
- `POST /warnings/{id}/understood` `{"note":"The church approved the extra fuel"}` (3..200 letters) -> WarningView with `status:"understood"`. Errors: `Write a short note (3 to 200 letters) saying why this is fine.`, `That warning was not found.`, `That warning has already cleared.`, `That warning is already marked as understood.`
- `POST /warnings/run` -> `{"created":1,"updated":2,"resolved":0,"open":3}`; at most once a minute: `The checks were run a moment ago. Try again in a minute.` (400)
- `GET /warning-settings` -> `[{"check_key","label","description","enabled","default_enabled","params":[{"name","label","help","unit","min","max","default","value","min_text","max_text","default_text","value_text"}]}]` (all 15 checks). `unit` is `naira`, `days`, `percent`, `times`, `count`, `hour` or `day`. `min/max/default/value` are stored numbers (kobo for `naira` limits, which are the ones named `*_kobo`); `*_text` is the same number in the unit the Steward reads and types (naira as plain text, e.g. `value_text:"100000"` for a stored `10000000`). The `label` of a money limit never says "kobo" (`threshold_kobo` = "Payment size that counts as large", `floor_kobo` = "Lowest balance an account should have").
- `PUT /warning-settings/{check_key}` `{"enabled":true,"params":{"min_days":9}}` (either optional) -> the setting. A param given as a JSON string is read in its unit (`{"params":{"threshold_kobo":"100,000"}}` = N100,000 = stored 10,000,000); a JSON number is the stored value (kobo for money limits; older callers). Money errors name the limit: `Payment size that counts as large: The amount cannot be negative.`, `... must be between ₦0 and ₦10,000,000,000.` Errors: `I do not know the check x.`, `I do not know the limit x for this check.`, `Days into the month before this check starts must be between 1 and 28.` (each limit is checked against its `min`/`max`). The check runs again at once so the list reflects the change.
- `GET /summary` -> counts only:
```json
{"warnings":{"info":1,"warning":2,"serious":0,"total":3},"receipts_missing":1,"receipts_overdue":1,"advances_overdue":1,"advance_reports_waiting":0,"month_end_items":2,"things_to_look_at":3,"morning_line":"Good morning. Finance has 3 things to look at."}
```
`things_to_look_at` = open warnings + advance reports waiting. `morning_line` is for the Steward's own screen (counts only, no amounts).
- `GET /forecast?category_id=1` or `?budget_id=4` -> the numbers behind the burn warning:
```json
{"scope":"category","category_id":1,"category_name":"Transport","budget_id":4,"has_budget":true,"period":"2026-10","budget_kobo":10000000,"budget":"₦100,000","spent_kobo":5000000,"spent":"₦50,000",
 "left_kobo":5000000,"left":"₦50,000","days_passed":11,"days_total":31,"daily_pace_kobo":454545,"projected_kobo":14090909,"projected":"₦140,909.09","runs_out_on":"2026-10-22","days_early":9,"on_track":false,"sentence":"..."}
```
By category it uses this month's budget for the category (else this year's); with none, `has_budget:false` and the pace only. Neither parameter -> `Pick a category or a budget.`
- `POST /can-afford` `{"amount":"25,000","category_id":1,"account_id":1,"project_id":0}` ->
```json
{"ok":false,"balance_kobo":7000000,"balance_after_kobo":4500000,"balance_after":"₦45,000","budget_period":"2026-10","budget_left_after_kobo":-500000,"budget_left_after":"-₦5,000","notes":["After this, Cash on hand would have ₦45,000.","This would put Transport ₦5,000 over its 2026-10 budget (₦30,000 spent of ₦50,000)."]}
```
`ok` is false when the payment would take the account below zero (or the account is switched off) or push its category/project budget over. Restricted-money and church-allocation-pace remarks are notes only and do not change `ok`. Advice only: it writes nothing and blocks nothing.

### The checks (all rule-based; limits are the Steward's to change)
| key | what it looks at | default limits |
|---|---|---|
| `budget_burn` | spending pace of this month's (or year's) category budget; "runs out around 22 Oct, 9 days before the month ends"; serious if within 3 days | `min_days` 5 (1..28; years start after 30 days) |
| `cash_runway` | balance of active cash+bank+petty accounts / average daily outflow of the last 30 days (net expenses + unreturned advances) | `warn_days` 21, `serious_days` 7 (1..365) |
| `duplicate_payment` | same payee (any letter case), amounts within a percent, entered within some days (last 60 days; reversed ones ignored) | `days` 5 (1..30), `percent` 2 (0..10) |
| `unusual_amount` | an expense above median + multiple x MAD of earlier payments to that payee, or in that category, with enough samples (MAD never below a tenth of the median) | `multiple` 4 (2..10), `min_samples` 5 (3..50), `lookback_days` 30 (1..90) |
| `receipt_missing` | a payment past its receipt due day (uses the Finance settings `receipt_days_*`); serious after N days late | `serious_after_days` 14 |
| `advance_overdue` | an advance `open` past its due date | `serious_after_days` 14 |
| `retirement_mismatch` | a waiting report whose spent + returned is not the amount given | none |
| `restricted_misuse` | an account holds less than the restricted income still kept aside | none |
| `category_over_budget` | spending above a category budget (this month/year, or an unclosed past month) or a project budget; serious from N percent | `serious_percent` 120 (101..1000) |
| `odd_timing` | entries created between 23:00 and 05:00 Nigerian time; refused back-dating attempts into a closed month (recorded in `fin_audit` as `closed_month_attempt`) | `lookback_days` 7, `from_hour` 23, `to_hour` 5 |
| `reversal_cluster` | N or more reversals by one holder in some days | `min_count` 3 (2..20), `days` 7 (1..30) |
| `month_end_prep` | from the given day, what blocks closing this month; also months that ended and were never closed (warning) | `from_day` 25 (20..31) |
| `allocation_pace` | percent of a received church allocation used vs percent of its period passed | `margin` 15 points (1..100); serious beyond twice the margin |
| `large_payment` (off) | a payment of at least the size, in the last days; info only | `threshold_kobo` 5,000,000 (0..10^12), `lookback_days` 3 |
| `account_low` (off) | an active account under a floor | `floor_kobo` 1,000,000 (0..10^12) |

## Notifications (the only ones Finance sends; none ever carries an amount, a payee or a balance)
| to | title | body | `reference_type` / id |
|---|---|---|---|
| (none to the person) | Since 2026-10-15 the person who holds an advance is told nothing: no `You have an advance to confirm`, no `A reminder from Finance`, no report accepted or sent back notice, and the holders get no `An advance was confirmed` or `An advance report is waiting` (the Steward records the report themselves). Old notices already stored with `reference_type` `finance_advance` open the advance for a Finance holder and nothing for anybody else. | | |
| every holder (once a day, after 07:00 Nigerian time, only when N > 0) | `Finance` | `Finance has N things to look at.` | `finance_digest` / none |

## The background job
Started by `cmd.StartFinanceScheduler` (first round 3 minutes after start-up, then every 30 minutes, every round protected with `safego`): runs all checks and sends the daily digest (the advance reminders to the recipient were removed on 2026-10-15). The digest is claimed first (`fin_job_runs`, one row per day), so a second round or second server the same day sends nothing; nothing is sent when N is 0 (the day is still claimed). The job writes only to Finance's own tables and to the notifications above; never to the shared `job_runs` or findings tables.

## New tables (additive, automatic migration)
`fin_advances`, `fin_retirements`, `fin_retirement_lines`, `fin_advance_reminders`, `fin_counts`, `fin_bank_checks`, `fin_warnings`, `fin_warning_settings`, `fin_job_runs`.

## Documents (receipt, payment voucher, advance slip) - added 2026-10-14

Official PDFs the Steward can give out. Same rules as everything else here: Finance holders only (the Admin and everyone else get 403 `Only the Finance role can see this.`), nothing deleted, amounts int64 kobo, integer maths only, no amounts in any notification (there are none). EXCEPT: the person who holds an advance may download THEIR OWN advance slip through `finance-me`.

### Kinds, numbers, statuses
| `kind` | made from | `subject_id` | number |
|---|---|---|---|
| `receipt` | a ledger line of kind `income` (money received) | the ledger line id (`EntryView.id`) | the number the income already has, `KSF-2026-0001` (`receipt_number`) |
| `voucher` | a ledger line of kind `expense` (a payment) | the ledger line id | `PV-2026-0001`, given when the voucher is FIRST issued |
| `advance` | a `fin_advances` row | the advance id | `AS-2026-0001`, given when the slip is FIRST issued |

Numbers are one gap-free sequence per kind and year, given inside the same transaction as the first issue row (a failed or refused issue gives its number back), never given twice, never changed. A voucher or slip has `number: null` until it is first issued. Any other `kind` -> 400 `The document kind must be receipt, voucher or advance.` A subject that is not of that kind (an expense id asked as a receipt, an opening line, a reversal line, a missing id) -> 400 `That receipt was not found.` / `That payment was not found.` / `That advance was not found.`

`status`: `original` (nothing issued yet, or this issue is the first), `duplicate` (this issue is the 2nd or later), `cancelled` (the ledger line - or, for an advance, its advance line - was REVERSED, whatever the copy number). `copy_no` is the position of the issue: the original is copy 1, the first duplicate is copy 2, and the paper prints `DUPLICATE - copy 2`. On a PREVIEW `copy_no` is the position the NEXT issue would get and `status` is what it would be. A reversed document can still be issued; it is never an original (the paper says CANCELLED with the reason and date, in place of ORIGINAL/DUPLICATE; the copy number is still counted). A PDF of an older issue is printed with CANCELLED if the line has been reversed since.

### DocView (preview and issue answer)
```json
{"kind":"receipt","subject_id":12,"title":"RECEIPT","number":"KSF-2026-0004","status":"original","copy_no":1,"copies_issued":0,
 "issue_id":0,"issued_at":null,
 "amount_kobo":5000000,"amount":"₦50,000","amount_ngn":"NGN 50,000.00","amount_words":"Fifty thousand naira only",
 "date":"2026-10-12","party_name":"Pastor John","party_role":"","account_name":"Cash on hand","category_name":"Donations",
 "purpose":"","note":"","method":"cash","reference":"","project_name":"","due_on":"",
 "steward_name":"Faith Steward","issued_by_names":[],"department_header":"Koinonia Special Forces - a department of Koinonia Global",
 "reversed":null,"signature_lines":["Received by (the Steward): Faith Steward"],"file_name":"KSF-2026-0004.pdf","pdf_url":""}
```
- `number` is `null` when not assigned yet (vouchers and slips before their first issue). Empty strings are omitted except `number`, `status`, `reversed`, `issued_by_names`, `signature_lines`, `party_name`, `account_name` and the amount fields, which are always present. `issue_id`, `issued_at` and `pdf_url` appear only on an issued document. `party_role` is not filled yet (always absent).
- `party_name`: receipt = who gave the money; voucher = the payee; advance = the person. `purpose` is the ledger note (receipt/voucher) or the advance purpose; `note` is the advance note; `due_on` only for advances.
- `reversed`: `null`, or `{"reason":"recorded twice","date":"2026-10-14"}`.
- `issued_by_names`: the distinct names of everyone who has issued it so far, oldest first. `steward_name` is the name on the signature line (the issuer of that issue; on a preview, the caller).
- `signature_lines` (strings): receipt `["Received by (the Steward): NAME"]`; voucher `["Paid by (the Steward): NAME","Received by (payee): ____ Date: ____"]`; advance `["Given by (the Steward): NAME","Received by PERSON: ____ Date: ____","To be accounted for by 2026-10-20"]`.
- `amount_ngn` is exactly what the PDF prints (the core PDF fonts have no naira sign). `amount_words` is British/Nigerian wording, always ending in `only` ("One thousand, two hundred and fifty naira, fifty kobo only").
- `file_name`: `KSF-2026-0004.pdf`, a duplicate `KSF-2026-0004-copy2.pdf` (a not-yet-numbered preview falls back to `voucher-12.pdf`).

### Endpoints (Finance holders only)
- `GET /api/v1/finance/documents/{kind}/{id}` -> 200 DocView. A preview: changes NOTHING (no number, no issue row, no audit line).
- `POST /api/v1/finance/documents/{kind}/{id}/issue` body `{"note":""}` (optional, may be empty or absent) -> **201** DocView with `issue_id`, `issued_at` and `pdf_url` = `/api/v1/finance/documents/{kind}/{id}/pdf?issue_id=N`. Records one issue row, assigns the number if needed, writes one `document_issued` line in `fin_audit` (who, which copy). Each POST is one issue.
- `GET /api/v1/finance/documents/{kind}/{id}/pdf?issue_id=N` -> `application/pdf` (A5 portrait, one page), `Content-Disposition: attachment; filename="KSF-2026-0004.pdf"`, `Cache-Control: private, no-store`. Regenerated from the books, the same bytes every time for the same issue. Errors (400, plain sentence): `Say which issued copy to open (issue_id).`, `That issued copy was not found.`, `That issued copy belongs to a different document.` (an issue of another subject or another kind).
- `GET /api/v1/finance/documents?kind=&q=&from=&to=&page=&limit=` -> 200
```json
{"items":[{"kind":"receipt","subject_id":12,"number":"KSF-2026-0004","party_name":"Pastor John","amount_kobo":5000000,"amount":"₦50,000","copies":2,
  "issued_at":"2026-10-13T09:00:00Z","last_issued_at":"2026-10-13T09:05:00Z","first_issue_id":7,"last_issue_id":8,"cancelled":false,
  "first_issued_by":"Faith Steward","last_pdf_url":"/api/v1/finance/documents/receipt/12/pdf?issue_id=8"}],"total":1,"page":1,"limit":50}
```
One row per DOCUMENT (not per issue), newest activity first. `copies` = number of issues; `issued_at` = the first issue (the original), times in UTC. `kind` filter as above; `q` matches the number or the party name (letter case ignored); `from`/`to` = `YYYY-MM-DD` Nigerian days, inclusive, applied to the issue time (a document is listed if any of its issues falls in the range). `limit` max 200, default 50. A bad kind or date -> 400 with the plain sentence.
- (REMOVED 2026-10-15) `GET /api/v1/finance-me/advances/{id}/slip.pdf`: the person no longer downloads their own slip. The Steward issues the advance slip from the Documents page like the other papers; it has a signature line for the person to sign.

### What the PDF holds
A5 portrait, built-in Helvetica only: `KOINONIA SPECIAL FORCES` / `A department of Koinonia Global`, title, the big number, a banner (`ORIGINAL`, red `DUPLICATE - copy N`, or a boxed `CANCELLED` with `Reversed on DATE: REASON`; duplicate and cancelled also get a faint diagonal watermark), a two-column table of the fields, an amount box (`NGN 15,000.00` and the words), the signature block(s), and a footer `No. NUMBER`, `Generated 2026-10-13 10:00 WAT` (the issue time, so it never changes) and `Page 1 of 1`. Text is cut to fit, control characters and newlines become spaces and anything outside Latin-1 becomes `?`. The client-side printable receipt on the money-in screen stays, but this PDF is the official one.

### Assistant (Finance holders only)
Flows `fin-doc` (issue; summary and Yes; says ORIGINAL or DUPLICATE - copy N or CANCELLED beforehand and afterwards, then "Open Finance > Documents to print it."), `fin-doc-show` (look, nothing recorded) and `fin-doc-copies` ("how many copies of receipt KSF-2026-0004 have been issued"). Guide topic `fin-documents`. New tables `fin_doc_numbers` and `fin_document_issues`.

## The protected Finance seat (owner decision 2026-10-16)

The full plain-language rules are in `FINANCE_SEAT_PROTECTION.md`. This section is the exact API for the apps.

### The Finance phone id (every Finance call)
Every call to `/api/v1/finance/*` (except the Seat routes, see below) must carry the header `X-Device-Id: <id>`: a random id the app makes once and keeps for Finance only (web: `localStorage` key `ksf_finance_device_id`; phone: secure/async storage key `ksf_finance_device_id`; NOT the check-in id). The server keeps only a SHA-256 fingerprint. The apps also send the same header on the Assistant, Guide and Tutor calls (the Assistant's Finance answers need it).
A refused Finance call is **HTTP 403** with `data.reason` and the plain sentence in `message`:
| `data.reason` | `message` | What the app does |
|---|---|---|
| `update_app` | Update your app to use Finance. | show the sentence |
| `needs_seat_code` | Choose your seat code first. | open the "Choose your seat code" screen |
| `wrong_device` | This is not your registered Finance phone. Enter your seat code to use this phone. | open the "new phone: enter your seat code" screen |
A person who is not a Finance holder still gets 403 `Only the Finance role can see this.` with no `data`.

### Seat routes (holders only, work from ANY phone; the seat code is only ever in a request body and is never returned)
All answer the usual envelope `{success, data, message}`. Wrong input is **400** with a plain `message` (wrong seat code: `That is not your seat code. 3 tries left.`; five wrong in a row: `Too many wrong tries. This seat is locked for 15 minutes.`).
- `GET /api/v1/finance/seat` (send `X-Device-Id`) -> 200
```json
{"ready":{"has_seat_code":true,"device_registered":true,"this_device_ok":true,"ready":true,"reason":"","message":"","locked":false,"locked_minutes":0},
 "holders":[{"id":4,"name":"Faith Steward","is_me":true,"has_seat_code":true}],"max_holders":2,
 "others":[{"id":9,"name":"Musa Bello","is_me":false,"has_seat_code":true}],"can_remove_other":true,
 "pending":[{"id":3,"action":"add","target_id":12,"target_name":"Ada Obi","proposer_name":"The Admin","reason":"...","message":"The Admin asks to add Ada Obi as a Finance holder.","created_at":"...","expires_at":"...","needed_from":["Musa Bello"],"approved_by":["Faith Steward"],"refused_by":[],"my_decision":"approve","can_decide":false,"about_me":false}],
 "seat_code_prompt":"Choose your seat code. You will need it to approve seat changes and to use Finance on a new phone. Nobody else can see it."}
```
  `ready.ready` false means Finance will not open on this phone; `ready.reason` is `update_app` / `needs_seat_code` / `wrong_device`. `action` is `add` or `remove`. `about_me` true means the proposal is about removing the person asking (they cannot decide it).
- `POST /api/v1/finance/seat/code` `{"seat_code":"..."}` (header `X-Device-Id` required) -> 201 `ready` object. First-time choice (6 to 12 characters); also registers this phone as the Finance phone.
- `PUT /api/v1/finance/seat/code` `{"old_code":"...","new_code":"..."}` -> 200.
- `POST /api/v1/finance/device/register` `{"seat_code":"..."}` (header `X-Device-Id`) -> 200 `ready` object. Moves the registration to this phone (alerts the other holder and the owner).
- `POST /api/v1/finance/seat/handover` `{"seat_code":"..."}` -> 200 `{message,done}`. The seat is empty at once; the person loses Finance.
- `POST /api/v1/finance/seat/remove-other` `{"user_id":9,"seat_code":"...","reason":"..."}` -> 200 `{message,done}`. Reason 3 to 255 letters, kept on record.
- `POST /api/v1/finance/seat/proposals/{id}/approve` `{"seat_code":"..."}` -> 200 `{message,done}` (`done` true when the change happened).
- `POST /api/v1/finance/seat/proposals/{id}/refuse` `{}` -> 200 `{message,done}` (no code needed to say no).

### Admin routes (no Finance data; the Admin only ever sees names and the neutral sentence)
- `POST /api/v1/admin/finance-seat/proposals` `{"user_id":12,"action":"add"|"remove","reason":"..."}` -> 201 with the plain sentence in `message`. With nobody in the seat, `add` seats the first holder directly (message says so). 400 for: already a holder, not a holder, an Admin account (`The Admin and the Finance seat cannot be held by the same person.`), seat full (`Only two people can hold the Finance role. Take it from one of them first.`), only one holder to remove, a duplicate waiting proposal.
- `GET /api/v1/admin/finance-seat/proposals` -> `{"count":1,"message":"A change to a protected seat is waiting for approval.","items":[{"id":3,"action":"add","person":"Ada Obi","created_at":"...","expires_at":"...","mine":true}]}`
- `POST /api/v1/admin/finance-seat/proposals/{id}/withdraw` -> 200.
- The existing Admin calls refuse with plain sentences: `PATCH /admin/users/{id}/roles` (400) and `PATCH`/`DELETE /admin/users/{id}` (403) say `This person holds the protected Finance seat. A seat change needs the Finance holders' approval.`, `The Admin and the Finance seat cannot be held by the same person.` or `The Finance seat can only be changed with the Finance holders' approval. Send them a proposal instead.`

### Rules in one place
Admin and Finance cannot be one person (existing accounts that hold both keep working and are flagged on the Finance warnings list and in the owner email). Adding a holder needs ALL current holders; removing a holder needs every holder EXCEPT that person. A proposal runs out after 7 days. Seat code: 6 to 12 characters, bcrypt, 5 wrong in a row = locked 15 minutes. Every seat event is written to `fin_audit` and told to the holders in the app; the important ones are also emailed to `FINANCE_ALERT_EMAIL`. No text carries a money amount.

### Assistant (holders only)
Flows `fin-seat-who` ("who holds the seat"), `fin-seat-waiting` ("any seat changes waiting"), `fin-seat-handover` ("hand over my seat") and `fin-seat-approve` ("approve the change"): the last two only point to Open Finance, then Seat. The seat code is never accepted in chat. On a phone that is not the registered Finance phone every Finance sentence is answered with the device sentence above. The Admin's Assistant ("make Kemi the finance steward") sends a proposal and says plainly that nothing changes until the holders approve.

### New tables (additive, automatic migration)
`fin_seat_codes`, `fin_devices`, `fin_seat_proposals`, `fin_seat_decisions`.

## Payee confirms by link (2026-10-16, local only)

The owner's plain-language description is `FINANCE_CONFIRM_LINKS.md`. This section is the exact API.

### Steward routes (Finance holders only; same door as the other document routes)
- `POST /api/v1/finance/documents/{kind}/{id}/confirm-link` (kind `voucher` or `advance`) -> **201** `{"url":"https://.../confirm/<43 letters>","expires_at":"...","status":"open","number":"PV-2026-0001","party_name":"Musa Fuel","days":14,"replaced":false}`. The only time the address exists outside the payee's message. `Cache-Control: private, no-store`. Refusals (400, plain): `A confirm link can only be made for a payment voucher or an advance slip.`, `Issue the document first, then make the link.`, `This document was cancelled, so it cannot be confirmed.`
- `GET .../confirm-link` -> `{"status":"none|open|confirmed|disputed|withdrawn|expired","created_at","expires_at","responded_at","typed_name","dispute_note"}`. No address, no secret, ever.
- `DELETE .../confirm-link` -> the new state; `There is no waiting link to take back.` when nothing waits.
- `payee_confirmation` (same object, or `null`) is added to the DocView (preview and issue) and to every row of `GET /documents`.

### Public routes (no sign-in)
- `GET /api/v1/public/finance-confirm/{token}` -> `{"heading":"Koinonia Special Forces - a department of Koinonia Global","kind":"voucher","kind_title":"Payment voucher","number":"PV-2026-0001","date":"2026-10-13","party_label":"Paid to","paid_to":"Musa Fuel","purpose":"...","amount_ngn":"NGN 20,000.00","amount_words":"Twenty thousand naira only","from":"the Steward","status":"open"}`. Exactly these keys; never the account, a balance, another document or the Steward's name.
- `POST` same address, body `{"action":"confirm"|"dispute","name":"Musa Ibrahim","note":""}` -> **201** `{"status":"confirmed|disputed","message":"..."}`. 400 plain sentence for a bad name or note (the link is not used up). Exactly one answer is ever recorded per link, even when two arrive together.
- 404 `This link is not valid any more. Ask the Steward for a new one.` for unknown, wrong-shape, expired, taken-back and cancelled-document links (one answer for all). 409 already answered. 429 too many tries.
- Headers: `Cache-Control: no-store`, `Referrer-Policy: no-referrer`. CORS: the global list only (the organisation's websites, plus `CORS_ALLOWED_ORIGINS`). If `FINANCE_CONFIRM_BASE_URL` is set to another website, that website must also be in `CORS_ALLOWED_ORIGINS`.

### Rules
The secret is 32 random bytes (base64url, 43 letters). Only its SHA-256 is stored in `fin_confirm_links.token_hash`. One open link per document; a new link withdraws the old one. A link works 14 days. Confirmed or disputed is final for that link; a dispute does not stop a fresh link. The answer stores the typed name (2 to 80), the dispute note (up to 255), a keyed hash of the address and a coarse browser summary ("Android / Chrome"). Audit lines in `fin_audit`: `confirm_link_made`, `confirm_link_withdrawn`, `payee_confirmed`, `payee_disputed`. The holders get an in-app notice with the payee, the amount and the number; it is never emailed and never reaches the Admin.

### The PDF
A PDF made after an answer exists prints one line under the signatures: `Confirmed online by <name> on 15 Oct 2026, 14:30 WAT` or `Disputed online on ...`. The bytes of an issue are the same as before until an answer exists; the answer is the only thing that changes them.

### Private warning
`confirm_not_answered` (info, on by default, switchable, limit `wait_days` 1 to 14, default 7): `Voucher PV-... to <name> was not confirmed after 7 days`. Cleared by an answer.

### Assistant (holders only)
`fin-confirm-who` ("did Musa confirm"), `fin-confirm-list` ("which vouchers are not confirmed") and `fin-confirm-make` ("make a confirm link for PV-2026-0001": points to Documents > Get confirm link; it never makes, shows or stores a link).

### New table (additive, automatic migration)
`fin_confirm_links`.
