// "Seen" indicators for chat - pure functions, no React. The SAME file lives at
// web/src/utils/chatSeen.ts; keep the two identical. Checked by chatSeen.selftest.ts:
//   npx tsx src/utils/chatSeen.selftest.ts      (throws on the first wrong answer)
//
// The server (see CHAT_SEEN_CONTRACT.md) sends, for the asker's OWN messages only:
//   seen_count, seen_total, seen_by [{user_id,name,seen_at}], not_seen_by [{user_id,name}]
// and pushes {type:'conversation_read', conversation_id, user_id, name, read_at}
// over the chat socket when someone else reads.

export interface SeenPerson { user_id: number; name: string; seen_at: string }
export interface NotSeenPerson { user_id: number; name: string }

export interface SeenFields {
  seen_count?: number
  seen_total?: number
  seen_by?: SeenPerson[]
  not_seen_by?: NotSeenPerson[]
}

export interface SeenMessage extends SeenFields {
  sender_id: number
  created_at: string
}

export interface ChatMember { id: number; name: string }

/** A "conversation_read" notice kept per reader: the latest moment that reader has read up to. */
export interface LiveRead { name: string; read_at: string }
export type LiveReads = Record<number, LiveRead>

/** sent = one grey tick; some = two grey ticks (group, seen by some); all = two blue ticks. */
export type TickState = 'sent' | 'some' | 'all'

export interface EffectiveSeen {
  count: number
  total: number
  seenBy: SeenPerson[]
  notSeenBy: NotSeenPerson[]
}

const time = (iso: string): number => {
  const t = new Date(iso).getTime()
  return Number.isNaN(t) ? 0 : t
}

/**
 * The seen picture for one of MY messages: what the server said, plus any live
 * "conversation_read" notices that arrived since. Never goes backwards. When a
 * message has no server fields yet (it was just sent, or it arrived over the live
 * socket) it starts from "nobody yet" out of the conversation's member list.
 */
export function effectiveSeen(
  message: SeenMessage,
  members: ChatMember[],
  liveReads: LiveReads = {},
): EffectiveSeen {
  const others = members.filter((m) => m.id !== message.sender_id)
  const seen = new Map<number, SeenPerson>()
  for (const p of message.seen_by || []) seen.set(p.user_id, p)

  const created = time(message.created_at)
  for (const key of Object.keys(liveReads)) {
    const uid = Number(key)
    const live = liveReads[uid]
    if (uid === message.sender_id || !live || time(live.read_at) < created) continue
    const before = seen.get(uid)
    if (!before || time(live.read_at) > time(before.seen_at)) {
      seen.set(uid, { user_id: uid, name: live.name || before?.name || '', seen_at: live.read_at })
    }
  }

  const serverTotal = message.seen_total
  const total = serverTotal !== undefined ? serverTotal : others.length
  const serverCount = message.seen_count
  // A person already counted by the server but cut off its capped list is not counted twice.
  const count = Math.min(total, serverCount !== undefined ? Math.max(serverCount, seen.size) : seen.size)

  const seenBy = Array.from(seen.values()).sort((a, b) => time(b.seen_at) - time(a.seen_at))
  let notSeenBy: NotSeenPerson[]
  if (message.not_seen_by) {
    notSeenBy = message.not_seen_by.filter((p) => !seen.has(p.user_id))
  } else {
    notSeenBy = others.filter((m) => !seen.has(m.id)).map((m) => ({ user_id: m.id, name: m.name }))
  }
  return { count, total, seenBy, notSeenBy }
}

/** One tick (sent), two grey (some), two blue (all). Nobody else in the chat = just sent. */
export function tickState(count: number, total: number): TickState {
  if (total <= 0 || count <= 0) return 'sent'
  return count >= total ? 'all' : 'some'
}

/** Screen-reader / tooltip words for the ticks. */
export function tickLabel(
  state: TickState,
  seen: EffectiveSeen,
  isGroup: boolean,
): string {
  if (state === 'sent') return 'Sent'
  if (!isGroup) return seen.seenBy[0] ? `Seen by ${seen.seenBy[0].name}` : 'Seen'
  if (state === 'all') return `Seen by everyone (${seen.total})`
  return `Seen by ${seen.count} of ${seen.total}`
}

/** "Seen by 3 of 5" - groups only, and only once someone has seen it. */
export function groupSeenText(seen: EffectiveSeen): string {
  if (seen.count <= 0) return ''
  return `Seen by ${seen.count} of ${seen.total}`
}

const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** "14:05 today", "14:05 yesterday", or "12 Oct, 14:05" - in the viewer's own time zone. */
export function formatSeenWhen(iso: string, now: Date = new Date()): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86400000)
  if (days === 0) return `${hm} today`
  if (days === 1) return `${hm} yesterday`
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${hm}`
}

/**
 * 1-to-1 chats show "Seen 14:05 today" under only ONE message: the LAST of my own
 * messages that the other person has seen. Returns that message's id, or null.
 */
export function lastSeenOwnMessageId<T extends SeenMessage & { id: number }>(
  messages: T[],
  myId: number,
  members: ChatMember[],
  liveReads: LiveReads = {},
): number | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m.sender_id !== myId) continue
    const s = effectiveSeen(m, members, liveReads)
    if (tickState(s.count, s.total) === 'all') return m.id
  }
  return null
}

/** The "Seen 14:05 today" words for a 1-to-1 chat (empty if not seen). */
export function directSeenText(seen: EffectiveSeen, now: Date = new Date()): string {
  const first = seen.seenBy[0]
  if (!first) return ''
  const when = formatSeenWhen(first.seen_at, now)
  return when ? `Seen ${when}` : 'Seen'
}
