// Plain checks for chatSeen.ts. Run with:  npx tsx src/utils/chatSeen.selftest.ts
import {
  effectiveSeen, tickState, tickLabel, groupSeenText, formatSeenWhen, lastSeenOwnMessageId, directSeenText,
  type SeenMessage, type ChatMember,
} from './chatSeen'

const eq = (a: unknown, b: unknown, what: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`) }

const members: ChatMember[] = [{ id: 1, name: 'Me' }, { id: 2, name: 'Mia' }, { id: 3, name: 'Obi' }, { id: 4, name: 'Zed' }]
const msg = (over: Partial<SeenMessage> & { id?: number } = {}) => ({ id: 1, sender_id: 1, created_at: '2026-10-14T10:00:00Z', ...over })

// Tick states
eq(tickState(0, 3), 'sent', 'nobody yet')
eq(tickState(1, 3), 'some', 'some')
eq(tickState(3, 3), 'all', 'all')
eq(tickState(1, 1), 'all', '1-to-1 seen')
eq(tickState(0, 0), 'sent', 'nobody else in the chat')

// Server fields are used as given
const g = effectiveSeen(msg({ seen_count: 2, seen_total: 3, seen_by: [{ user_id: 2, name: 'Mia', seen_at: '2026-10-14T10:05:00Z' }, { user_id: 3, name: 'Obi', seen_at: '2026-10-14T10:07:00Z' }], not_seen_by: [{ user_id: 4, name: 'Zed' }] }), members)
eq([g.count, g.total], [2, 3], 'server counts')
eq(g.seenBy.map((p) => p.name), ['Obi', 'Mia'], 'most recent first')
eq(groupSeenText(g), 'Seen by 2 of 3', 'group words')
eq(tickLabel(tickState(g.count, g.total), g, true), 'Seen by 2 of 3', 'group label')

// A freshly sent message (no server fields) starts as "sent" using the member list
const fresh = effectiveSeen(msg(), members)
eq([fresh.count, fresh.total, fresh.notSeenBy.length], [0, 3, 3], 'fresh message')
eq(tickLabel('sent', fresh, true), 'Sent', 'sent label')

// A live notice turns it seen; an older notice does not; a later one moves the time forward only
const live = effectiveSeen(msg(), members, { 2: { name: 'Mia', read_at: '2026-10-14T10:01:00Z' }, 3: { name: 'Obi', read_at: '2026-10-14T09:00:00Z' } })
eq([live.count, live.notSeenBy.map((p) => p.name)], [1, ['Obi', 'Zed']], 'live read only counts if after the message')
const later = effectiveSeen(msg({ seen_count: 1, seen_total: 3, seen_by: [{ user_id: 2, name: 'Mia', seen_at: '2026-10-14T10:05:00Z' }] }), members, { 2: { name: 'Mia', read_at: '2026-10-14T10:03:00Z' } })
eq(later.seenBy[0].seen_at, '2026-10-14T10:05:00Z', 'never moves backward')
eq(later.count, 1, 'same person is not counted twice')

// Everyone in a group
const all = effectiveSeen(msg(), members, { 2: { name: 'Mia', read_at: '2026-10-14T10:01:00Z' }, 3: { name: 'Obi', read_at: '2026-10-14T10:02:00Z' }, 4: { name: 'Zed', read_at: '2026-10-14T10:03:00Z' } })
eq(tickState(all.count, all.total), 'all', 'all seen')
eq(tickLabel('all', all, true), 'Seen by everyone (3)', 'all label')

// 1-to-1
const pair: ChatMember[] = [{ id: 1, name: 'Me' }, { id: 2, name: 'Mia' }]
const d = effectiveSeen(msg(), pair, { 2: { name: 'Mia', read_at: '2026-10-14T10:05:00Z' } })
eq(tickState(d.count, d.total), 'all', '1-to-1 seen')
eq(tickLabel('all', d, false), 'Seen by Mia', '1-to-1 label')

// "Seen 14:05" goes only on the LAST own message that was seen
const ms = [msg({ id: 1 }), msg({ id: 2, created_at: '2026-10-14T10:10:00Z' }), { ...msg({ id: 3, created_at: '2026-10-14T10:11:00Z' }), sender_id: 2 }, msg({ id: 4, created_at: '2026-10-14T10:20:00Z' })]
eq(lastSeenOwnMessageId(ms, 1, pair, { 2: { name: 'Mia', read_at: '2026-10-14T10:15:00Z' } }), 2, 'last seen own message')
eq(lastSeenOwnMessageId(ms, 1, pair, {}), null, 'none seen')

// Time words (local time zone: build "now" and the moment from local parts)
const now = new Date(2026, 9, 14, 18, 0, 0)
eq(formatSeenWhen(new Date(2026, 9, 14, 14, 5).toISOString(), now), '14:05 today', 'today')
eq(formatSeenWhen(new Date(2026, 9, 13, 9, 7).toISOString(), now), '09:07 yesterday', 'yesterday')
eq(formatSeenWhen(new Date(2026, 9, 2, 9, 7).toISOString(), now), '2 Oct, 09:07', 'older')
eq(directSeenText(d, new Date(d.seenBy[0].seen_at)), 'Seen ' + formatSeenWhen(d.seenBy[0].seen_at, new Date(d.seenBy[0].seen_at)), 'direct words')
console.log('chatSeen selftest: all good')
