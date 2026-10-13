# Finance contract (Stages 0-2, server) - for the web, phone and Assistant helpers

Built 2026-10-13 in `pkg/finance` (model, usecase, api, init). Nothing is deployed. Plan: `FINANCE_ROLE_PLAN.md`.

## Owner rules that shape everything

1. **Only people who hold the Finance role (the Faithful Steward, at most two) can touch anything in Finance.** The Admin, a Gideon, team leads, every other role holder and every ordinary person get the same plain refusal on every Finance route: HTTP **403**, `{"success":false,"message":"Only the Finance role can see this."}`. There is no Admin read-only view.
2. **Nobody asks Finance for money through the app.** There are no requests, no request notifications, no approval step and no limit. The Steward alone decides what to pay and records it.
3. **The Admin's only involvement** is giving and taking the role in the normal role screen (`PATCH /api/v1/admin/users/{id}/roles`, also the Admin Assistant, Add User and bulk import). The role then shows in the normal user and role lists like any other role. Nothing about money is visible to the Admin anywhere (Findings, Insights, analytics, search, Assistant, audit log, notifications).
4. **Two holders at most.** Giving the role to a third active person is refused with `Only two people can hold the Finance role. Take it from one of them first.` (HTTP 400). Covered paths: role editor (`UpdateUserRole`, used by the role screen and by the Admin Assistant), Add User (`RegisterUser`) and the bulk import (per row, same function). A person who already holds it is never counted twice; deleted or non-active accounts do not hold a seat.
5. **Money is whole kobo (int64)**, never decimals. Currency is `NGN`. Dates and months are Nigerian time (WAT, UTC+1).
6. **The ledger is append-only.** There is no update or delete anywhere. A mistake is corrected by a reversal. Balances are always computed from the lines.
7. **No money in the shared audit log** (the one the Admin can read) and no notifications of any kind from Finance. Finance keeps its own trail (`fin_audit`, `GET /finance/audit`, Finance holders only), naming the holder who acted.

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
| ledger `kind` | `opening`, `income`, `expense`, `transfer_in`, `transfer_out`, `reversal` (`advance`, `advance_return` are reserved for the advances stage and are never written yet) |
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
- `GET /settings` -> `{"receipt_days_large":3,"receipt_days_small":7,"receipt_large_threshold_kobo":2000000}`
- `PUT /settings` body: any of those keys with an integer, e.g. `{"receipt_days_small":10}` -> the full settings. Days 1..90; threshold 0..10,000,000,000 naira in kobo. Unknown key -> `I do not know the setting X.` (There is no large-payment notice: nobody is notified about money.)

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

Funds requests, approval, query/answer, request notifications, Admin read access, Admin settings, large-payment notice, `can_ask`; advances and retirement, cash counts, bank check, Koinonia Global printable report, Findings checks, Assistant flows, screens (later stages).

## Tables (additive, created by automatic migration)

`fin_accounts`, `fin_categories`, `fin_projects`, `fin_ledger`, `fin_receipts`, `fin_receipt_numbers`, `fin_budgets`, `fin_budget_changes`, `fin_allocations`, `fin_months`, `fin_settings`, `fin_audit`.
The receipt link lives in `fin_receipts` (ledger line id), not on the ledger line, so the ledger itself is never updated.
