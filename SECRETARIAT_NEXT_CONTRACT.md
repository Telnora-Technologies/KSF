# Secretariat next batch: contract for the web and phone screens (2026-10-13)

All routes are under `/api/v1/secretariat`. CHANGED 2026-10-14: the routes below need the SECRETARY ONLY (middleware `AuthMiddlewareSecretariat`); the Admin gets 403 "Only the Secretary can do that." The Admin is not a Secretariat user; the few "receive" routes (my/summary, my/actions, my/invitations, my/notices, actions/{id}/done, meetings/{id} GET and reply, notices/{id}/read, minutes, library GET, search, last-meeting) stay open to every signed-in person, the Admin included, and show only what is addressed to them.
Every answer uses the standard envelope `{success, data, message, error?}`. Errors are HTTP 400 with a plain-words `message`.
Nothing here deletes anything. No money.

## 1. Edit a planned meeting

`PATCH /api/v1/secretariat/meetings/{id}`

Only a meeting with status `planned` can be edited (held or cancelled: refused with "only a planned meeting can be changed").
Send ONLY the fields that change; a field that is left out (or null) stays as it is.

```json
{
  "title": "Heads briefing",
  "venue": "Hall B",
  "agenda": "text, replaces the old agenda",
  "starts_at": "2026-10-20 14:30",
  "duration_minutes": 90,
  "recurrence": "weekly",
  "add_people_ids": [12, 15],
  "add_guests": ["Chief Obi"],
  "remove_people_ids": [9],
  "remove_guests": ["Pastor Dave"],
  "force": false
}
```

* `starts_at` is `YYYY-MM-DD HH:MM` in Nigerian time (or RFC3339). `duration_minutes` changes the end time; the length is kept when only `starts_at` is sent.
* `recurrence`: `""` (no repeat), `"weekly"` or `"monthly"`.
* Adding someone already invited, or removing someone who is not on it, is ignored. If nothing at all would change the answer is 400 `"nothing to change: that is how the meeting already is"`.
* "Moved" means the time, the length or the place changed. When it moved: everyone with an account still invited gets "Meeting moved: ..." and their reply goes back to `pending`, the one-hour reminder is armed again, and `reschedules` goes up by 1. A new title or agenda alone does not message anyone.
* Newly added people get the normal invitation; removed people get "You are no longer invited".
* Removing a person deletes only that invitation line (their invitation, not a record); the change is written in the audit log in words, old -> new.

Success (200) `data`:

```json
{
  "meeting": { "...same shape as GET /meetings/{id}: id,title,venue,agenda,starts_at,ends_at,status,recurrence,reschedules,people[],coming,cannot,pending,..." },
  "changes": ["time Tue 20 Oct, 10:00 am -> Wed 21 Oct, 2:30 pm", "added Mia T", "removed Pastor Dave (guest)"],
  "notified": 3,
  "moved": true,
  "reminder": true,
  "reschedules": 1,
  "clash": { "clashes": [], "suggestion": "" }
}
```

Clash refused (HTTP 400, `success:false`). `data` is the clash result, the same shape the create call uses:

```json
{ "success": false, "message": "some people clash with that time (see the list); choose another time or confirm to go ahead",
  "data": { "clashes": [ { "person": "Mia T", "why": "is on Rising Sun until Tue 20 Oct, 6:00 pm" } ], "suggestion": "2026-10-21 09:00" } }
```

Show the list, then send the same request again with `"force": true` if the Secretary decides to go ahead. When forced, the success answer still carries the clash list in `data.clash`.

## 2. Photo of an incoming letter

* Register entries (list `GET /register`, detail `GET /register/{id}`, and every answer that returns an entry) now carry `photo_url` (string, omitted when there is no photo). The old `photo` field is gone (it used to hold raw picture text).
* `POST /register` (log an incoming letter) accepts an optional `"photo": "data:image/jpeg;base64,..."`. A bad photo refuses the whole entry (nothing is numbered).
* `POST /register/{id}/photo` body `{"photo": "data:image/jpeg;base64,..."}` attaches or replaces the photo. Answer (200): the register entry with `photo_url`.
* Allowed: real jpeg, png or webp pictures (judged by their bytes, not the label), at most 8 MB after decoding. Errors in plain words: "that photo is too large: it can be at most 8 MB", "that is not a usable photo: send a jpeg, png or webp picture", "the photo could not be saved, please try again".
* Replacing a photo keeps the old address in the audit line; the old file is never deleted.
* Who sees it: exactly the people who may see that register entry (the Secretary; an entry marked admin-only only its writer and the people named on it; the Admin has no exemption since 2026-10-14). The list already hides such entries.
* `GET /register/{id}` is new: one entry with its photo, 400 "that register entry was not found" if hidden or withdrawn.

## 3. Roll call: removing a person is now a withdrawal with a reason

`POST /api/v1/secretariat/roll-calls/{id}/remove`

```json
{ "entry_id": 123, "reason": "he was added by mistake" }
```

Or by account: `{ "user_id": 5, "reason": "..." }` (when `entry_id` is 0 or left out).

* `reason` is required, at most 200 characters. Without it: 400 "give the reason this person is taken off the roll call".
* Only an OPEN roll call. A person who checked in on their phone still cannot be removed (mark them absent).
* The line is marked removed, not deleted. The person is no longer counted anywhere: not in `counts`, not in `entries`, not in lists, closing (unmarked become absent only for the active lines), "who attended", a person's attendance record, or the attendance patterns.
* Answer: the roll-call detail (below). Message: "Taken off the roll call (kept on record with the reason, not deleted)".
* Marking the same person again later (mark / mark-all / mark-guest) adds a NEW active line; the withdrawn line stays as history. Reopening a closed roll call keeps withdrawn lines withdrawn.

Roll-call detail (`GET /roll-calls/{id}` and every answer that returns one) gains a `removed` array (always present, may be empty):

```json
{
  "id": 7, "title": "Sunday service", "status": "open", "counts": {"present":1,"late":0,"absent":0,"excused":0,"unmarked":1,"total":2},
  "entries": [ { "id": 1, "user_id": 5, "name": "Mia T", "status": "present", "source": "secretary", "...": "..." } ],
  "removed": [
    { "entry_id": 2, "user_id": 6, "name": "Tom T", "withdrawn_by": "Sade Secretary", "withdrawn_by_id": 3,
      "reason": "he was added by mistake", "removed_at": "2026-10-13T14:05:00Z", "was_marked": "unmarked" }
  ]
}
```

Show `removed` in a small "Taken off this list" section with the reason, who and when, so nothing is hidden from the record.
List rows (`GET /roll-calls`) show counts without the withdrawn lines.

## Database (additive)

* `sec_meetings.reschedules` (int, default 0)
* `sec_register.photo_url` (varchar 500, nullable); the old `sec_register.photo` column stays but is no longer written or sent
* `sec_roll_call_entries.removed_at` (nullable datetime, indexed), `removed_by_id` (nullable), `removed_reason` (varchar 200)
* The unique index `idx_sec_roll_user` on `sec_roll_call_entries (roll_call_id, user_id)` is dropped at start-up and replaced by the plain index `idx_sec_roll_entry`, so a withdrawn person can be added again (and several guests, who all have user_id 0, can share a roll call).

## Assistant

* New task `sec2-edit-meeting` (Secretary only since 2026-10-14): which meeting, what to change (time, title, agenda, place, add a person, take a person off), the new value; the summary says who will be told; it checks the meeting afterwards.
* `sec2-roll-remove` now asks for a reason, says "withdrawn, not deleted" and checks the line is marked removed and not counted.
* Letters waiting / update-a-letter say "photo attached" when there is a photo.

## CHANGE 2026-10-14: Secretary only, letters sent directly, announcements
* Every `/api/v1/secretariat/*` route in the contract above is SECRETARY ONLY. Everyone else (the Admin included) gets HTTP 403 and the message `Only the Secretary can do that.` The "receive" routes listed at the top stay open to every signed-in person.
* `POST /api/v1/secretariat/documents/{id}/submit` now numbers, seals and SENDS at once (letters, memos and circulars) and returns the sealed document. Message: letter/memo `Sealed as KSF/OUT/2026/0042 and sent. It is entered in the correspondence register.`; circular `Sealed as KSF/CIR/2026/0003 and sent to 12 people.` (the circular goes out as a notice to its audience). A draft that still has blanks or no text is refused as before.
* `POST .../documents/{id}/approve` and `.../return` are retired: they answer HTTP 410 `Letters no longer need approval.` (kept only so an old app gets a plain answer).
* Documents an older version left in status `awaiting` become `draft` with return_note `Ready to send: letters no longer need the Admin's approval.` the first time the list, one document, the morning brief or a submit is read. So nothing is stuck: the Secretary sends them with the normal Send. The brief field `letters_awaiting_approval` stays in the JSON but is always an empty list.
* No Secretariat notification goes to the Admin any more: no "waits for your approval", no weekly digest, no "badly overdue" escalation (the Secretary gets those). The Admin still receives notices, meeting invitations and actions addressed to him, like anyone.
* `ConfAdminOnly` ("admin only") now means: the person who wrote it and the people named on it. The Admin is no longer able to open it unless named.
* Announcing to everyone, two ways: a Notice (`POST /api/v1/secretariat/notices`, with read tracking), or an ordinary Broadcast Hub message (`POST /api/v1/broadcast`, see below).
* `GET /api/v1/secretariat/priorities` is for the Secretary only and no longer carries the Admin-only items (operation without Gideon, serious incidents, equipment requests); "letters waiting for approval" became "a letter is written but not sent" (a draft older than two days).

### Secretary's Broadcast Hub message to everyone
`POST /api/v1/broadcast` (any signed-in person; the server decides). The exact JSON the web CommunicationCenter sends for "Everyone" is a broadcast with NO targets:
`{ "title": "Parade moved", "message": "The parade is now on Friday.", "type": "text" }`  (the `targets` key is absent or an empty list; `type` is `text`).
For the Secretary the server accepts ONLY this shape: `type` must be `text` (no `emergency`, no `audio`), and `targets` is either empty (everyone) or a list of `{ "role_name": "gideon" }` role targets. A person target (`user_id`), an `operation_id` or `team_leads_only` is refused with HTTP 403.
Refusals (HTTP 403): `The Secretary can send an ordinary message to everyone, not an emergency alert.` / `the Secretary can send a written message to everyone` / `the Secretary can send a message to everyone or to a role, not to one person or an operation`.
Success: HTTP 201 `Broadcast created and notifications recorded`, same body as for other senders. The Secretary reads receipts (`GET /api/v1/broadcast/{id}/receipts`) and recalls (`DELETE /api/v1/broadcast/{id}`, only while nobody has read it) for HER OWN broadcasts only; "remove for everyone" stays Admin only. Admin and Gideon abilities are unchanged.

## CHANGE 2026-10-15: "Letters for me" (every role, the Admin included)
Owner decision: a letter or memo the Secretary sends can be delivered to people in KSF, and every role has a list "Letters for me" (before this a letter reached a person only as a notification, or as a notice if it was a circular).

### Who a letter or memo goes to
* `audience` on a document (draft create/update) now also works for letters and memos. Values: `""` (nobody in the app: printed and entered in the register only, exactly as before), `all`, `role:<name>`, `operation:<id>`, and the new `user:<id>[,<id>...]` (named people, active accounts only; an unknown or inactive person is refused with `one of the people you chose cannot receive letters (not found or not active)`). `to` stays the free-text addressee printed on the letter. To take the people off a draft again send `audience: "none"` (letters and memos only). The column is now `varchar(1000)` on `sec_documents.audience` and `sec_notices.audience` (it was 60) so a list of named people fits.
* A confidential letter (`confidentiality` `restricted` or `admin`) can only be addressed to named people (`user:`), otherwise: `a confidential letter can only be sent to named people`. Nobody else (the Admin included) can see it.
* Sending (`POST /documents/{id}/submit`) numbers and seals as before and, for a letter or memo with an audience, writes one `sec_document_recipients` row per person (the sender is never a recipient), sends each a notification titled `You have a letter: <subject>` (reference_type `sec_document`, reference_id = the document id, body `Open Letters for me to read it.`: NEVER the letter text), and writes the audit line `delivered letter KSF/OUT/... to N people in KSF`. The message becomes `Sealed as KSF/OUT/2026/0042 and sent to 3 people in KSF. It is entered in the correspondence register.` A circular is unchanged: it becomes a notice (it already has recipients) and the new list joins it in via the notice's `document_id`.
* The document JSON of a sealed letter or memo gains `recipient_count` (omitted when 0).
* NEW, Secretary only: `POST /api/v1/secretariat/audience/preview` body `{ "audience": "user:5,9" }` returns `{ "count": 3, "label": "3 named people", "names": ["Mia Obi", "Tom Ade"] }` (count excludes the Secretary; `names` are the first two). The screens use it for the confirm sentence `Send this letter now to Mia Obi and 3 others? It will be numbered KSF-... and cannot be changed after sending.` (1 or 2 people: their names; more: first name and `N others`).

### Database (additive, auto-migrated)
* New table `sec_document_recipients`: `id`, `created_at`, `document_id` (index), `user_id` (index), `read_at` (nullable). Unique `idx_sec_doc_user (document_id, user_id)`. A legacy letter has no rows and simply never appears in anybody's list.
* `sec_documents.audience` and `sec_notices.audience`: varchar 60 to varchar 1000 (widening only).

### Receive routes (any signed-in user, same group as `/my/notices`)
* `GET /api/v1/secretariat/my/letters?unread=1&page=1&limit=30` returns `{ "items": [ { "id", "kind": "letter|memo|circular", "ref_code", "subject", "from", "sealed_at", "read", "preview" } ], "total", "unread" }`. `id` is the document id. Newest first; `unread=1` keeps unread ones; `preview` is at most 140 characters of the text on one line; `from` is the Secretary's name. Only sealed documents addressed to the caller (a letter or memo by their own recipient row, a circular by their notice; a withdrawn document or notice is left out). Never a draft, never anybody else's.
* `GET /api/v1/secretariat/my/letters/{id}` returns the item plus `to` (printed addressee), `body` (full text) and `attachments` (always `[]` for now). It marks the letter read (the circular's notice too). HTTP 404 `That letter was not found.` when it is not addressed to the caller (same answer for a letter that does not exist).
* `POST /api/v1/secretariat/my/letters/{id}/read` marks read without opening; 404 as above.
* `GET /api/v1/secretariat/my/summary` gains `letters_unread` (unread letters, memos and circulars in the combined list; additive). A circular therefore counts in both `unread_notices` and `letters_unread`.

### Screens
* Phone: new screen `secMyLetters` (`app/(app)/secMyLetters.tsx`, listed in `screenConfigs`, allowed for every role in `canAccessScreen`). The shared "For you" card shows a row `N new letters` and a footer link `Letters for me`. A notification tap on `sec_document` opens `/(app)/secMyLetters?id=<id>` for everyone except the Secretary (she keeps `secLetters`). Empty state: `No letters have been sent to you.`
* Web: the shared "For you" card shows the same row and opens a pop-up "Letters for me" (works inside every role layout, so no sidebar link is needed). A notification tap goes to the role's dashboard with `?letter=<id>` and the card opens that letter.
* Secretary composer (phone `LetterSheet`, web Letters > draft): `Deliver to people in KSF` (Nobody in the app / Named people / Everyone / One role / One operation), shown before Send, with the confirm sentence above.

### Assistant and Guide
* New look-up task `sec-my-letters` for every role (the Admin included): "what letters did I get", "any letter for me", "my letters" (typos and Nigerian English work). It answers with the number of unread letters, the subjects of the newest three and where to open the list; it never reads the letter out. Sentences about writing, sending, registering or approving letters are unchanged (the Admin still gets the one Secretariat refusal line). The personal opening line adds `N new letter(s) were sent to you` with a `Show my letters` button.
* Guide: `sec-my-letters` (everyone) is new; `sec-admin-receives` and `sec-letter` were updated.

## CHANGE 2026-10-15 (bug-hunt fixes)
* Confidential letters: notification title "You have a confidential letter", empty body. Confidential circulars: "You have a confidential notice", empty body. Ordinary letters keep "You have a letter: <subject>" and NEVER carry the letter text; ordinary circulars keep their short body.
* Sending is once only: `POST /documents/{id}/submit` claims the document with `UPDATE ... WHERE status IN ('draft','awaiting')`; the loser of two quick calls gets "That document was already sent." (no second number, register line or notices).
* `audience` over 1000 characters: "Too many named people for one letter. Send it in two parts or choose a role or an operation."
* `GET /my/letters` pages first, batches the sender names and loads letter text only for the rows on the page. `GET /my/notices` skips circulars (document_id set); `my/summary.unread_notices` skips circulars and withdrawn notices.
* A confidential ("admin") draft belongs to its writer: another Secretary gets "not found" on edit, send, withdraw, brief and open.
* The overdue-action alert marks `admin_told` only when at least one Secretary exists to be told; otherwise it is tried again.
* Minutes list, search and last-meeting check visibility before the 200 limit (so a person with few visible minutes still gets them).
* Admin never reads audit lines with action `secretariat`.
* Assistant: "my letters" look-up needs me/my/for me in the sentence ("show me letters for approval" and "list the letters" stay the Admin's Secretariat refusal; the Secretary keeps her own letter look-ups). The "send a letter for approval" lesson alias is gone (there is no approval step).
