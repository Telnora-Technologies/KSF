import { Share } from 'react-native'

// Small helpers for the Secretariat screens. All times shown are Nigerian time (West Africa Time,
// UTC+1, no daylight saving), whatever the phone's own clock says.

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = (n: number) => String(n).padStart(2, '0')

// A moment from the server, moved to Nigerian time and read with the UTC getters.
const wat = (iso: string): Date | null => {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return null
  return new Date(t + 3600000)
}

/** "Mon 13 Oct, 14:30" */
export const fmtWhen = (iso?: string): string => {
  if (!iso) return ''
  const d = wat(iso)
  if (!d) return iso
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
}

/** "Mon 13 Oct 2026" from a server moment. */
export const fmtDateTimeLong = (iso?: string): string => {
  if (!iso) return ''
  const d = wat(iso)
  if (!d) return iso
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
}

/** "Fri 17 Oct" from a plain day "YYYY-MM-DD". */
export const fmtDay = (day?: string): string => {
  if (!day) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!m) return day
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
}

/** The text sent as starts_at: "YYYY-MM-DD HH:mm", read as Nigerian time. The picked date's own clock fields are used as-is. */
export const toStartsAt = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`

export const toDay = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const isStartsAt = (s: string): boolean => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(s.trim())

/** The server's own words if it gave any, otherwise a plain fallback. */
export const errText = (e: any, fallback = 'Could not do that. Please try again.'): string =>
  e?.data?.message || e?.message || fallback

/** Opens the phone's Share sheet with some text. Never throws. */
export const shareText = async (title: string, message: string) => {
  try {
    await Share.share({ title, message })
  } catch {
    // The person closed the sheet, or sharing is not available: nothing to do.
  }
}

export const plural = (n: number, one: string, many?: string) => `${n} ${n === 1 ? one : many ?? one + 's'}`

export const dueText = (a: { due_date?: string; overdue: boolean; days_overdue?: number }): string => {
  if (!a.due_date) return 'No date set'
  if (a.overdue) return `${plural(a.days_overdue ?? 1, 'day')} overdue (was due ${fmtDay(a.due_date)})`
  return `Due ${fmtDay(a.due_date)}`
}
