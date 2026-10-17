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

## The smart features (owner: "your defaults, include, build all", 2026-10-12)
All rule-based on real data (no AI). All are part of the build.
1. **Operation Readiness Check.** Before a scheduled or running operation, the Assistant works out what it needs from the roster size and from past operations of the same kind, and says what is short, what is due for service and what to do (request, borrow from another operation, tell the Admin), each with a button.
2. **Kits that size themselves.** The Guardian defines a kit once ("Access Control kit: vest, radio, torch"). "Issue the Access Control kit to everyone on the roster" gives each person the kit in one tap, with a count and a warning if stock is short.
3. **Handover the receiver confirms.** The receiver confirms in their own app with fingerprint or PIN (same unlock as secure check-in). The record holds who took what, when and where; nobody can confirm for someone else.
4. **Collect-back chase.** When an operation ends, the Assistant lists who still holds what, messages each person, follows up on overdue items, escalates to the team lead, and shows live progress ("42 of 60 vests back").
5. **Guided stock-take.** Monthly, the Assistant walks the Guardian through one storage area at a time, compares the count with the records, and flags differences with the likely cause ("5 vests are still out with Rising Sun").
6. **Forecast from real use.** It learns how fast items are used across operations: "vests run out after about 2 more operations at this rate"; it also flags patterns (a team returning items damaged again and again, one person holding a lot for a long time).
7. **Find it through the person.** A tracked item is with a person, and the app knows where checked-in people are: "Where is radio 14?" answers "With Mia Obi, at the venue, last seen 3 minutes ago."
8. **Search the way people talk.** "Something to light the venue" finds torches and generators; "things for crowd control" finds barriers and whistles (synonym and category rules the Guardian can extend).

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
Stages 1 to 7 as below, then an extra stage 6b for the smart features 1 to 8 above (kits and readiness first; handover confirmation, collect-back chase, stock-take, forecast, find-it-through-the-person and the search rules after).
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

## 2026-10-16 note: approving a request, optionally handing to the person
Approving a request used to leave the items with the operation only, so the person who asked had nothing to confirm yet was told "handed over". Now the Guardian's approval step has a tick-box, "Also hand these to <name> now" (off by default). Off: items go to the operation, the requester is told so, and the Guardian hands them to people later. On: the available items are issued straight to the requester as a person (operation recorded on the move, not held by the operation as well), the requester gets the "Confirm your equipment" card and the Guardian is told when they confirm. Short items stay "still to come" either way. See ALL_ENDPOINTS.md.

## 2026-10-16: Fix count, purchase details, retire instead of delete

Three small additions the owner asked for. Built locally, NOT deployed. The new table `inventory_purchases` is the only schema change (AutoMigrate, additive).

**Fix count.** A counted item (vests, torches) can be set to the real number found on the shelf. The pencil on the item opens "Edit"; there, "Fix count" asks for the real number and a short reason (taps: Counted again, Entered by mistake, Bought more, Damaged). One `adjust` ledger row is written (new minus old), an audit line is added, and Undo works for 10 minutes like any other move. Only the store count changes: what people hold is counted separately, so any number from 0 up is allowed. A single numbered piece (Radio 3) has no Fix count: it is in the store or not, so it is fixed by taking it back, marking it lost or writing it off (the screens and the Assistant say so in plain words). The Assistant does the same by sentence ("update vests to 20", "there are 30 vests now") and asks why if the sentence did not say.

**Purchase details on Add stock.** Optional: price per item (naira, stored as whole kobo), supplier, receipt or invoice number, date bought (calendar picker on the phone, default today, never in the future). Chosen design: a small separate table `inventory_purchases`, one row per receive move that carries any detail, so the ledger and the existing columns are untouched. Reason: the ledger must stay free of money (owner decision 2026-10-12), and the owner's wish now is only a note for records, not accounting. It is NOT linked to Finance and makes no ledger entry. "Recent purchases" in the item's Edit box lists them (date, how many, price each, supplier, receipt). A purchase whose Add stock was undone is not listed.

**Retire instead of delete.** The owner asked the Assistant for "delete item". This system never erases anything (history and audit must stay), so "delete" is built as RETIRE: the item is hidden from the lists and pickers (`active = false`), everything it ever did stays, and it can be brought back ("bring back radio 001", or "show retired items" then the button). Rules: it is refused while anyone still holds some of it (the Assistant says who and how many, and suggests take back or lost), and while it sits in an equipment request that is still waiting. If the store still has some, a second plain question is asked ("This hides 40 Vest from the store (they stay in the history). Retire it?"). A reason is required (the button "No special reason" uses "Retired through the Assistant"). The stock that was in the store is taken off the books by one adjust row at retire and put back by one adjust row at restore, so reports never count hidden things and nothing is lost. A retire cannot be undone with the 10 minute Undo (it would leave the item hidden); "bring back" is the way. A written-off numbered piece is a different thing and is not brought back. Chosen: Assistant plus endpoints (`POST /items/{id}/retire`, `/restore`, `GET /items/retired`); no Retire button on the phone or website, to keep the screens simple and safe.


**Website Delete / Bring back (2026-10-17).** The Items page on the website has a "Delete this item" button in the Edit sheet (it retires underneath: hidden, history stays) and a "Deleted items" list with a Bring back button on each row. Website only; the phone screens do not have it.

## 2026-10-16 note: "I received it" for equipment left with the operation
When the Guardian approves WITHOUT the tick-box, the items go to the operation and nobody confirmed they arrived. Owner decision: the person who asked gets an "I received it" button (with an optional one-line note) on their request under "My requests", on the phone and the website. One tap, one time. The Guardian is told ("<name> says the equipment for <operation> arrived"), an audit line is written, and the request then reads "Approved - you confirmed it arrived <date>". The Guardian's Requests screen shows a small line on approved requests: "Requester confirmed it arrived" or "Waiting for the requester to confirm" (no new button there). Rules: only the requester; only on an approved (also partly approved) request; not when it was handed to the person (they use the fingerprint/PIN "Confirm your equipment" card, and are told so); works in any hat. Stored as two new nullable columns on the request (`received_at`, `received_note`), additive. Built locally, NOT deployed. See ALL_ENDPOINTS.md.
