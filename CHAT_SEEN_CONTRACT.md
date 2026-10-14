# Chat "seen" indicators - contract

Built 2026-10-14. Nothing new is stored: it is all worked out from `chat_conversation_members.last_read_at`.
No migration, no new columns.

## The rule

A message is SEEN by member X when `X.last_read_at >= message.created_at` and X is not the sender.

Extra rules:
- Only ACTIVE other members count (deleted, suspended or inactive accounts are left out of every total).
- A member who deleted the chat from their own list ("delete for me") only counts as having seen messages written AFTER they deleted it. Deleting stamps `last_read_at`, which must not look like reading.
- `last_read_at` only moves forward and never into the future (server clock). Marking read with nothing new changes nothing.
- Old messages need no migration: they derive from `last_read_at` like new ones.

## REST: `GET /api/v1/chat/conversations/{id}/messages`

Each message the CALLER sent also has (other people's messages have none of these fields):

| field | meaning |
| --- | --- |
| `seen_count` | other active members who have seen it |
| `seen_total` | number of other active members (1 in a 1-to-1 chat) |
| `seen_by` | `[{user_id, name, seen_at}]`, most recent first, max 50. `seen_at` = the time that member read the conversation UP TO (their `last_read_at`), so label it "Seen 14:05", not "opened at" |
| `not_seen_by` | `[{user_id, name}]`, by name, max 50 |

`seen_count` / `seen_total` are always the full numbers; only the two lists are capped (clients show "and N more").
Non-members get an error (same as before) and so can never read any of this.

## WebSocket event

`/api/v1/chat/ws?conversation_id=N` (one socket per open conversation, members only). When a member reads the conversation, everyone ELSE connected to that conversation receives:

```json
{ "type": "conversation_read", "conversation_id": 7, "user_id": 12, "name": "Mia Okoro",
  "read_at": "2026-10-14T14:05:09.123Z", "timestamp": "..." }
```

- Sent after `POST /conversations/{id}/read` and after sending a message (writing in a chat means you have seen what came before).
- Sent ONLY when last_read_at really moved forward AND there was at least one message from someone else newer than the previous read time. A repeat call with nothing new sends nothing.
- Never sent to the reader (all of the reader's own connections are skipped), never to another conversation's sockets.
- Older app versions fall through to the default case of their message switch and ignore it.
- People who do not have that conversation open get no event; they see the ticks on the next load (REST has the data).

## What the screens show (web `TeamChat.tsx`, phone `ChatScreen.tsx`)

Own messages only. A small white chip with ticks at the bottom right of the bubble:
- one grey tick = sent (nobody has seen it yet)
- two grey ticks = seen by some (group only)
- two BLUE ticks = seen by everyone (in a 1-to-1: seen by the other person)
- Not colour alone: tick count differs, and there is a spoken/aria label ("Sent", "Seen by Mia", "Seen by 3 of 5", "Seen by everyone (5)").

Words under the bubble:
- 1-to-1: "Seen 14:05 today" only under the LAST own message that was seen.
- Group: a button "Seen by 3 of 5" (44px tall) once someone has seen it; it opens a sheet with a "Seen" list (name + "Seen 14:05 today") and a "Not yet" list.

Live update: a `conversation_read` event updates the ticks at once (client keeps the latest `read_at` per reader per conversation and never moves it back). A fresh REST load replaces it with the server's numbers.

Marking read: opening a chat marks it read (web: when selected and unread; phone: always). New messages that arrive while the chat is open also mark it read, but only when the app/tab is in front: web needs `document.visibilityState === 'visible'` (and catches up when the tab returns); phone needs the app in the foreground AND the chat screen focused (and catches up on resume).

Shared logic (identical copy in both apps): `web/src/utils/chatSeen.ts` and `frontend/src/utils/chatSeen.ts`; self-test: `cd frontend && npx tsx src/utils/chatSeen.selftest.ts`.

## Privacy note

This shows read times to the sender, like WhatsApp's default. There is deliberately no on/off setting yet. A "hide my read receipts" option would need: one additive boolean column on users (or a member row) such as `hide_read_receipts`; the server then (a) skips the `conversation_read` broadcast for that reader, (b) leaves that reader out of `seen_by` / `seen_count` (they stay in `seen_total`, so they show as "not yet"), and, as in WhatsApp, (c) that person would not see others' receipts either (optional); plus one Settings toggle in web and phone and a tiny `PATCH` endpoint to save it. Roughly half a day including tests.

## Known limits

- `seen_at` is the time the person read the conversation up to, not the moment they looked at that exact message.
- The group sheet is a snapshot of when it was opened.
- If a group has more than 50 readers and a live event arrives for one already counted but cut from the capped list, the client may show the count one behind until the next reload.
- Dead socket note: the web chat hook does not close the previous conversation's socket when you switch chats (existing behaviour); events are filtered per conversation id so this cannot mix up ticks.
