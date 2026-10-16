# The protected Finance seat (owner decision 2026-10-16)

Status: BUILT locally (server, website, phone). Not committed, not deployed, not tried on a real screen. Deploy only when the owner says so.

## The threat this stops

The Admin can create accounts, change roles and reset passwords. Without protection he could remove a Finance holder and make himself (or a fake account) the holder, or reset a holder's password and sign in as them. After this change none of that works, and any attempt is seen by the holders and by the owner outside the app.

## The rules, in plain words

1. **The Admin and the Finance seat cannot be the same person.** Refused everywhere the role can be given: the Roles screen, Add User, the bulk import, the Admin's Assistant. Message: "The Admin and the Finance seat cannot be held by the same person." An account that already holds both (the owner's test account does) keeps working, but is flagged: a private warning on the Finance warnings list ("<name> holds both Admin and Finance. Separate them before real use.") and an email to the owner, at most once a day.
2. **The Admin cannot change who holds the seat. He can only ask.** He sends a request ("Propose adding / removing"). Adding a person needs the approval of ALL current holders. Removing a holder needs the approval of every holder EXCEPT that person (so a holder can never block their own removal). Each holder approves with their own seat code, or says no. A request that nobody answers ends after 7 days. Any "no" from a holder who decides it ends the request. The only thing the Admin can do directly is seat the very FIRST holder when nobody holds the seat; that loudly alerts the owner (rule 4) and the new holder must choose a seat code before Finance opens.
3. **Everything is written down privately.** Every request, approval, refusal, removal, handing over, new phone, locked seat code, holder password reset, first-holder seating, break-glass use and every refused Admin attempt is written to Finance's own trail (`fin_audit`) and told to every holder inside the app. The Admin never sees any of it. The Admin sees only the neutral sentence "A change to a protected seat is waiting for approval." and the names of the people in the request. No money, no amounts, no totals.
4. **The owner is told outside the app.** An email to the private address list for: any request, any approval done, any removal, a holder's password reset, a holder moving Finance to a new phone, a locked seat code, break-glass, the first holder being seated, an attempt by the Admin that was stopped, and the "holds both Admin and Finance" flag. No email ever contains a money amount.
5. **Password reset of a holder.** The reset is allowed (a holder can forget a password) but is alerted. And Finance only opens on the holder's own registered Finance phone, so a temporary password alone gets nobody into Finance from another device: it is refused until the holder's SEAT CODE is entered.
6. **The Admin has no power over a holder's seat.** While a person holds the seat the Admin cannot suspend, switch off or delete their account, cannot take the Finance role, cannot change their roles in a way that drops Finance. All of these are refused with: "This person holds the protected Finance seat. A seat change needs the Finance holders' approval." and the attempt is alerted. After the person has left the seat (see below) the Admin may disable or delete the account for ordinary reasons.
7. **Seat code.** Each holder chooses their own at first use (6 to 12 characters). It is kept only as a one-way scramble (bcrypt), never logged and never sent back by any route. Five wrong tries in a row lock it for 15 minutes and raise an alert. It can be changed with the old code. The Assistant never takes it: it only says "open Finance, then Seat".
8. **One Finance phone each.** Finance opens only from the phone or browser the holder registered for it (its own slot, separate from the check-in phone, so resetting a check-in phone changes nothing here). The first time, choosing the seat code registers the phone. A different phone is refused with "This is not your registered Finance phone. Enter your seat code to use this phone." and the holder fixes it with the seat code on the Seat screen (this alerts the other holder and the owner). The Assistant's Finance answers follow the same rule.

## How each person meets it

- **The Admin:** in the user editor the Finance role is a "Propose adding / removing" button, not a switch. He sees the plain refusal sentences above. He sees "A change to a protected seat is waiting for approval." and can take back his own request. He never sees Finance data.
- **A holder:** Finance, then Seat. First time: "Choose your seat code". Then: who holds the seat, change my seat code, the requests waiting (Approve with the seat code / Refuse), Hand over my seat, Remove the other holder. On a new phone: enter the seat code once.
- **The other holder:** the same screen; they decide requests about adding someone, or about removing the first holder.
- **The owner:** gets the emails (see "What the owner must set"). Holds the break-glass tool.

## How a person leaves the seat (every case)

(a) **Step down.** The holder presses "Hand over my seat" on the Seat screen and types the seat code. The seat is empty at once. Logged and alerted.
(b) **Remove the other holder.** With two holders, one can remove the other (gone, unreachable, died): Seat, "Remove <name>", a reason, their own seat code. Immediate, kept on record, the owner is emailed. If both try to remove each other at the same moment, only one succeeds.
(c) **Approved request.** The Admin asks to remove a holder and the other holder approves.
(d) **Break-glass (nobody can act).** When the only holder is gone, or both are gone and nobody can type a seat code, the owner runs the server step below. It touches no money record.
(e) **After the seat is empty** the Admin can disable or delete the person's account as usual, and a new holder is seated by the same rules: the first holder directly (alert), the next by the holders' approval.

If only ONE holder exists, the Admin cannot even ask to remove them ("Only one person holds the seat. Only that person can hand it over."). Their ways out are (a) or (d).

## Break-glass: emptying a seat from the server (owner only)

Use it only when no holder can act. It removes the Finance role from that person, clears their seat code and registered Finance phone, ends waiting requests about them and writes a `break_glass` line in the private trail. The next background round (within 30 minutes) tells the other holder in the app and emails the owner.

In the AWS terminal, in the project folder on the server (the one that has `.env`):

```
set -a; source .env; set +a
mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -p "$DB_NAME"
```
(type the database password when asked). Find the person's number:

```
SELECT id, firstname, lastname, user_name FROM users WHERE user_name = 'their.username';
```
Then, with their number and a short reason:

```
SET @vacate_user_id = 12;
SET @vacate_reason = 'Alice lost her phone and her seat code; the other holder cannot be reached';
SOURCE scripts/finance_vacate_seat.sql;
```
The last thing it prints is the list of people who still hold the seat. If the person did not hold the seat nothing is changed. Afterwards the Admin can seat a new holder (the first one directly if the seat is now empty).

## What the owner must set on the server (alerts are SILENTLY OFF until this is done)

Add these lines to the server's `.env` (the file `deploy.sh` reads):

```
FINANCE_ALERT_EMAIL=koinoniaspecialforces@gmail.com,poguyahaya@gmail.com
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=<the sending Gmail address>
SMTP_PASSWORD=<a Gmail "app password", not the normal password>
SMTP_FROM=<the same Gmail address>
```

- `FINANCE_ALERT_EMAIL` is a comma list: BOTH addresses receive every alert.
- Sending needs a mail account. With Gmail: turn on 2-step verification for the sending address, create an "App password" (Google Account, Security, App passwords) and use it as `SMTP_PASSWORD`. With Amazon SES instead: `SMTP_HOST=email-smtp.eu-west-1.amazonaws.com`, `SMTP_PORT=587`, `SMTP_USER` / `SMTP_PASSWORD` = the SES SMTP credentials, `SMTP_FROM` = a verified sender address. Port 587 with STARTTLS is what is supported (not 465).
- **If `FINANCE_ALERT_EMAIL` or `SMTP_HOST` / `SMTP_FROM` is missing, nothing is emailed and the server only writes one line in its log.** The in-app alerts and the private trail still work. Sending never slows or blocks a request.
- `deploy.sh` was changed so that `SMTP_*` and `FINANCE_*` lines from `.env` reach the container (before, only ENVIRONMENT, PORT, DB_, REDIS_, S3_, AWS_, AI_ and CORS_ did). This takes effect once the change is pushed and the server pulls it.


## How to check the email settings work

Open Finance, then Seat, find the card "Alert emails" and press "Send a test email" (website or phone; holders only). The server sends one short message at once to every address in `FINANCE_ALERT_EMAIL` and tells you in plain words what happened:

- Green "Test email sent to 2 addresses. Check the inbox and the spam folder." Look in both inboxes. The message is titled "KSF Finance: test message" and holds no money details.
- "Email is not set up on the server yet." `FINANCE_ALERT_EMAIL` or `SMTP_HOST` / `SMTP_FROM` is missing on the server.
- "The mail server refused the sign-in. Check the Gmail address and the app password on the server." `SMTP_USER` / `SMTP_PASSWORD` is wrong. For Gmail it must be an App password, not the normal password.
- "The server could not reach the mail server." `SMTP_HOST` / `SMTP_PORT` is wrong, or the server cannot reach out on that port.
- "The mail server did not accept the message." Usually a wrong `SMTP_FROM`, or an address that does not exist.
- "You already sent a test a moment ago." The limit is 3 tests per person per hour.

Each press writes one line (who, result, how many addresses) in the private Finance trail. Nobody else is told, and the Admin cannot see it. The password and the mail server's own wording are never shown or logged.

## Deploy order and old apps

1. **Deploy the server first, then the website.** The website sends a new header (`X-Device-Id`) on Finance calls; the server's cross-origin list must already allow it, or the browser blocks every Finance call.
2. The phone app needs a new APK (the Seat screens and the header). **Old apps that send no `X-Device-Id` are refused on Finance with "Update your app to use Finance."** Finance is new and its holders are known, so this is deliberate. Everything else in the old app keeps working.
3. After the server is deployed the existing Finance holders have no seat code yet: each must open Finance, choose a seat code and so register their phone before Finance opens again.
4. The new tables (`fin_seat_codes`, `fin_devices`, `fin_seat_proposals`, `fin_seat_decisions`) are created by the normal automatic migration. Nothing is deleted.

## What is NOT covered (be honest about it)

- If the Admin controls the database or the server itself (the AWS account), he can bypass any of this. The protection is against the Admin as an app user.
- Before a newly seated holder has chosen their seat code, whoever signs in as that person first can choose it. The owner is emailed when a first holder is seated, so watch for it and make sure the right person sets up straight away.
- Two holders who both lose their phones AND forget their seat codes need the break-glass step.
- The Assistant, Guide and Tutor check the Finance phone only on real requests from the apps; the phone must send the header.
- Nothing was run on a real screen, a real phone, a real mail server or a real MySQL database.

## Tests

Server: `pkg/users/usecase/finance_seat_guard_test.go`, `finance_cap_test.go` (Admin paths: grant, take away, suspend, delete, create, bulk, reset); `pkg/finance/usecase/seat_test.go` (codes, lockout, phone binding, requests and approval maths, expiry, withdrawal, simultaneous approvals, step down, remove other, break-glass SQL run on SQLite, the both-roles flag, fake email); `pkg/finance/api/seat_api_test.go` (real door with the phone rule, Admin routes show no Finance data); `middleware/middleware_test.go` (the cross-origin list allows `X-Device-Id`); `pkg/finance/usecase/isolation_test.go` (nothing outside Finance touches the new tables); `utils/mailer/mailer_test.go`; Assistant sentences and phone gate: `pkg/assistant/usecase/sentences_finance_seat_test.go`.
