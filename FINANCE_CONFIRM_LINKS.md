# Payee confirms by link (owner request 2026-10-16)

Status: BUILT locally (server, website, phone). Not committed, not deployed, not tried on a real screen or a real phone. Deploy only when the owner says so.

## Why

The people the Finance Steward pays (the electrician, the fuel station, a person given an advance) usually have no app and no account. Until now they signed the printed voucher with a pen. Now they can also confirm from their own phone, and the answer is kept against the document.

## How it works for the Steward

1. Issue the payment voucher or the advance slip as usual (Finance, Documents).
2. Open that document in Documents and tap **Get confirm link**. (Also offered right after you issue it.)
3. A box shows the link, with **Copy link** and **Share**, and the words "Send this to Musa. It works for 14 days."
4. You send the link yourself, by WhatsApp, SMS or email. The app never sends it.
5. The document shows where it stands:
   - **Waiting for Musa to confirm**
   - **Confirmed by Musa Ibrahim on 17 Oct 2026, 2:30 pm**
   - **Disputed: I was paid 15,000**
   - **Link expired** (make a new one)
6. When the person answers, the Finance holders get a notice in the app, for example "Musa Ibrahim (Musa Fuel) confirmed they received NGN 20,000.00 (PV-2026-0001)".
7. If you print the document again after the answer, the paper has one extra line under the signatures: "Confirmed online by Musa Ibrahim on 17 Oct 2026, 14:30 WAT" (or "Disputed online on ..."). A person can still sign the printed paper by pen as before.

You can **Take the link back** at any time, and **Make a new link** (the old one then stops working). If a person says "this is not right", look at the document, correct it if it needs correcting, then make a fresh link.

The Finance Assistant can answer "did Musa confirm", "which vouchers are not confirmed" and, for "make a confirm link for PV-2026-0001", it only tells you to open Documents and tap Get confirm link (the link is never shown in chat, because chats are kept).

A private Finance warning ("Voucher PV-... to Musa Fuel was not confirmed after 7 days") appears when a link was sent and nobody answered. It can be switched off or changed in the Finance warning settings.

## How it works for the person who was paid

1. They open the link in any browser on their phone. They do not sign in and do not need the app.
2. The page says "Koinonia Special Forces - payment confirmation" and shows what was paid: the kind and number, the date, who was paid, what for and the amount in figures and words.
3. They type their full name, then tap the big green **Yes, I received it**. Or they tap the smaller **This is not right**, may write a short note, and tap to send.
4. They see a thank-you. If they open the link again they are told they already answered.
5. A link that is wrong, old, taken back or whose document was cancelled shows one sentence: "This link is not valid any more. Ask the Steward for a new one."

## Privacy rules

- The link holds a long random secret (32 random bytes). The server keeps only a one-way scramble of it. Nobody, not even the Steward, can read the link back after the box is closed. Lost it? Make a new one.
- The page shows only the facts of that one payment. Never the account, the balance, other payments, or who the Steward is (it says "the Steward").
- All bad links get exactly the same sentence, so nobody can find out which links exist by trying.
- The page can only be reached about 20 times a minute from one address, and a link accepts 5 tries in 10 minutes.
- The server's own log writes the address as `.../finance-confirm/[hidden]`, never with the secret.
- The answer is written in Finance's own private record, never in the shared audit log. The notice goes to the Finance holders in the app only. It has the amount, so it is **never emailed**, and the Admin never sees it, the document state, or any of this.
- What is kept about the answer: the typed name, the note, the time, a scrambled form of the address the answer came from (not the address itself) and a short summary like "Android / Chrome".
- Nothing is deleted. A taken-back or old link is only marked so.
- The Finance seat protection (own phone, seat codes) is unchanged. The Steward's routes are behind it; only the payee's page is open to the world.

## What is NOT covered (be honest)

- **Anyone who has the link can answer.** If the payee forwards it, or somebody else sees the message, that person can tap Yes. The typed name is not proof of identity. Send the link only to the person, and treat the answer as a convenience beside the signed paper, not a replacement for it.
- A confirmed link says "someone with the link typed this name and tapped Yes". It does not prove the money reached the right hand.
- The link is only as private as the WhatsApp, SMS or email it travels in.
- The website host (Vercel) and the proxy in front of the server keep their own request logs outside this program; those may contain the full link. Only people who can open those hosting accounts can read them.
- A link that has not been answered is marked expired only when someone looks at it or makes a new one (it still behaves as expired at once).
- If the Admin controls the database or the AWS account he can bypass anything in Finance. This protects against the Admin as an app user.
- Nothing was run on a real screen, a real phone or a real MySQL database.

## Settings for the server

- `FINANCE_CONFIRM_BASE_URL` (optional): the website the link opens on. Default `https://koinoniaspecialforces.vercel.app`. If you set another website here, also add it to `CORS_ALLOWED_ORIGINS` so the page can talk to the server.
- Behind a proxy (Caddy) the server reads the real visitor address from the last entry of `X-Forwarded-For`. Caddy sets that by itself.

## Deploy order

1. **Server first.** The new table `fin_confirm_links` is created by the normal automatic migration. Nothing is deleted.
2. **Then the website**, because the public page `/confirm/<secret>` calls the server's new public routes. (The website already sends every unknown path to the app, so a link opens the page.)
3. The phone needs a new APK for the Get confirm link button (no new native module; it uses the phone's own share list).

## Tests

Server: `pkg/finance/usecase/confirm_links_test.go` (random secret and only its hash stored, never readable back, confirm once, dispute then fresh link, 14-day expiry, withdraw, new link withdraws the old, cancelled refused, same answer for every bad link, PDF line, warning, simultaneous answers: exactly one wins, Finance-only); `pkg/finance/api/confirm_api_test.go` (Finance-only routes, public page content, rate limits, no sign-in needed, cross-origin list); `pkg/finance/usecase/isolation_test.go` (the new table is on the do-not-touch list); `utils/ratelimit/ratelimit_test.go`; `middleware/middleware_test.go` (the log hides the secret); `pkg/assistant/usecase/sentences_finance_confirm_test.go`.
