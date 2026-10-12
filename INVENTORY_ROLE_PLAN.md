# Inventory role (the "Guardian"): plan (draft for owner approval, 2026-10-12)

Nothing here is built yet. Owner said "your defaults", so every decision below is my recommendation; change any of them before I build.

## What it is
- A new **permanent account role**, like M&E: assigned by the Admin to a person, not tied to an operation roster. Role id `inventory`, shown as **Inventory**; the person holding it is called the **Guardian**.
- Job: know everything the force owns, where it is and who has it; issue it, take it back, and warn before it runs out or goes missing.
- Has its own **Assistant** (same rule-based engine, no AI) so the daily work is one sentence and one tap.

## Decisions taken (defaults)
1. **More than one person may hold the role.** Every action is recorded under the name of the person who did it.
2. **Who can ask for equipment:** the Gideon and team leads of a running operation (for it); the Admin always. The Guardian approves and issues.
3. **No money, ever** (owner, 2026-10-12: "he doesn't handle money"). Only what exists, where it is, and who holds it. There are no prices, costs, values, budgets or suppliers anywhere in this role: not in the data, not on the screens, not in reports, not in the Assistant.
4. **No operation check-in** for the Guardian (office role, exempt like M&E).
5. **Phone and website both.** Assistant on both.
6. **Undo:** every Assistant action can be undone for 10 minutes.
7. **Names:** items get short numbered names automatically ("Radio 14", "Vest 003"); a serial number is optional. QR stickers later.
8. **Admin sees** everything the Guardian sees, and the Guardian's look-ups work for the Admin too.

## Easy by design (the "not cumbersome" part)
- **One sentence, one tap.** The Assistant understands "issue 10 vests to Mia", "Mia returned 3 vests", "radio 14 to Ops Rising Sun", "who has radio 14", "how many vests are left", "what is low", "add 50 vests". It asks only what is missing, shows a one-line summary, and acts after Yes.
- **Smart defaults:** today's date, the item's usual storage place, the last person issued to; near-matches for items and people as buttons; typos forgiven; follow-ups ("and 2 radios", "same for Tom") remembered.
- **Safe:** never issues more than is in stock; warns when the person already holds that item, or has an overdue item; undo for 10 minutes; removing stock needs an extra confirmation.
- **Morning view** when the Assistant opens: low stock, overdue returns, requests waiting, items back damaged, each with a button.
- **One plain screen** beside it: item list with search, big Issue and Return buttons. Nothing else to learn.

## What gets built

### Data (new tables, additive)
- `inventory_items`: id, code ("Radio 14"), name, category, kind (`counted` or `tracked`), unit, serial (optional), condition, location, notes, photo, min_level (low-stock warning), active.
- `inventory_locations`: named storage places.
- `inventory_moves`: the ledger of every change (receive, issue, return, adjust, write-off) with who, when, quantity, to whom or which operation, condition, and a link to the move it undoes. Stock on hand is always worked out from this ledger, so it can never silently drift.
- `inventory_requests`: an operation's equipment request (items and quantities, who asked, status requested / approved / issued / refused) with a note.
- Existing audit table gets a line for every action.

### Server (`pkg/inventory`, four layers like the others)
- Role constant `ROLE_INVENTORY`; middleware `AuthMiddlewareInventory` (Guardian or Admin) and a read-only tier for Gideon / team leads (requests and "what is issued to my operation").
- Endpoints (all under `/api/v1/inventory`): items (list, search, create, update, retire), stock (receive, adjust, write-off), issue, return, undo, requests (create, approve, refuse), "who holds what", "low and overdue", ledger history per item.
- Rules enforced on the server: stock never below zero; a tracked item is held by one person or operation at a time; only the Guardian or Admin issues; every change writes a ledger row and an audit line.
- Operation end: a "to collect back" list for the Guardian and a count of what came back versus what did not; unreturned items raise an alert.

### Assistant (`pkg/assistant`, flows with a `Who` rule: Guardian and Admin)
- Actions: issue, return, add stock, adjust or write off (extra confirm), approve or refuse a request, undo.
- Look-ups: who has an item, how many are left, what is low, what is overdue, what an operation holds, history of an item.
- Gideon and team leads get one extra Assistant flow each: "ask for equipment" (item, quantity, operation), which creates a request for the Guardian, and a look-up of what their operation holds.

### Website and phone
- Role wiring like M&E: role selector entry, layout and sidebar, route guard entries on the phone (the lesson from the Guide bug: every new screen goes in `canAccessScreen`), Admin's Users page can assign the role, role details and help text.
- Screens: Inventory home (the Assistant card, low and overdue strip), Items (search, issue and return buttons), Item detail (history), Requests (approve or refuse), Reports (stock levels, who holds what, losses, per operation).
- Guide topics for the Guardian and for requesting equipment.

### Admin side
- Admin can assign and remove the role, see all inventory data, correct mistakes (adjustments are recorded, never silent edits), and read the Guardian's reports. Daily Analytics gets an "Equipment" card later (not in version 1).

## Build order (each stage tested, committed, not deployed until you say)
1. **Role foundation:** the role itself, assignable by Admin, with its login, role selector, layouts and route guards; empty Inventory home on website and phone; tests that no other role gets in.
2. **Items and stock:** items, locations, receive and adjust, the ledger, search, low-stock level.
3. **Issue and return, undo:** issue to a person or an operation, returns with condition, one holder rule for tracked items, 10-minute undo, overdue.
4. **Requests from operations:** Gideon and team lead request, Guardian approves and issues; operation-end collect-back list and alert.
5. **The Assistant** for the Guardian (and the two small flows for Gideon and team leads), plus the morning view.
6. **Reports** and the Guide topics.
7. **Local test with throwaway accounts and an emulator pass; then docs (endpoints, deploy list, memory).**

## Safety rules I will keep
- The ledger is append-only: nothing is overwritten or deleted; a mistake is corrected by a new row.
- The server checks the role on every call; the phone cannot be tricked into more.
- Tested locally with throwaway accounts only, never on the live system. New database tables are additive.

## Not in version 1 (for later, if wanted)
QR stickers and scanning, maintenance schedules, photos of damage on return, barcode import of existing stock. (Prices, costs and suppliers are not on this list: the Guardian does not handle money, so they are out for good.)

## Open questions (small; defaults above if you do not answer)
1. Is "Guardian" shown only as the title, or should the role also appear as "Guardian" in the role picker? (Default: the picker says "Inventory", the person's title says "Guardian".)
2. Do you already have a list of items to load at the start (a spreadsheet)? If yes, a one-time import is worth adding early. (Default: no import in version 1.)
3. Should the Guardian be able to see people's names and phone numbers to issue to them, like M&E can? (Default: names only, same as chat search.)
