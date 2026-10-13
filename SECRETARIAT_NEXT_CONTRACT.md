# Secretariat next batch: contract for the web and phone screens (2026-10-13)

All routes are under `/api/v1/secretariat` and need the Secretary or Admin (same middleware as the other staff routes).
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
* Who sees it: exactly the people who may see that register entry (Admin always; an entry marked admin-only only its writer and the Admin). The list already hides such entries.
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

* New task `sec2-edit-meeting` (Secretary, Admin): which meeting, what to change (time, title, agenda, place, add a person, take a person off), the new value; the summary says who will be told; it checks the meeting afterwards.
* `sec2-roll-remove` now asks for a reason, says "withdrawn, not deleted" and checks the line is marked removed and not counted.
* Letters waiting / update-a-letter say "photo attached" when there is a photo.
