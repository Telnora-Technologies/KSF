// Pure helpers for the calendar date picker (components/DateField.tsx). No React in here so the
// logic can be tested on its own. Days are plain "YYYY-MM-DD" strings; weeks start on Monday.
// "Today" is decided in Nigerian time (WAT, UTC+1, no daylight saving), not by the phone's own timezone.

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const pad = (n: number) => String(n).padStart(2, '0')

export const toDayString = (y: number, m: number, d: number): string => `${y}-${pad(m)}-${pad(d)}`

/** Parses "YYYY-MM-DD" into parts, or null if it is not a real calendar day. */
export function parseDay(s?: string | null): { y: number; m: number; d: number } | null {
  if (!s) return null
  const mt = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim())
  if (!mt) return null
  const y = Number(mt[1]), m = Number(mt[2]), d = Number(mt[3])
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null
  return { y, m, d }
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

/** Today's day in Nigerian time. `now` is only for tests. */
export function todayWAT(now: number = Date.now()): string {
  const d = new Date(now + 3600000)
  return toDayString(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

/** Moves a day string by a number of days (negative = back). Returns '' for a bad input. */
export function addDays(day: string, n: number): string {
  const p = parseDay(day)
  if (!p) return ''
  const d = new Date(Date.UTC(p.y, p.m - 1, p.d + n))
  return toDayString(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

/** "Tue 20 Oct 2026", or '' when the value is not a real day. */
export function friendlyDay(day?: string | null): string {
  const p = parseDay(day)
  if (!p) return ''
  const wd = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()
  return `${SHORT_DAYS[wd]} ${p.d} ${SHORT_MONTHS[p.m - 1]} ${p.y}`
}

/** True when the day is allowed: not before min and not after max (both optional, compared as text). */
export function isDayAllowed(day: string, minDate?: string, maxDate?: string): boolean {
  if (minDate && parseDay(minDate) && day < minDate) return false
  if (maxDate && parseDay(maxDate) && day > maxDate) return false
  return true
}

export interface GridCell { day: string; date: number; inMonth: boolean; disabled: boolean }

/**
 * The month as rows of 7 cells, Monday first. Cells before the 1st and after the last day are
 * filled with the neighbouring months' days (inMonth false) so every row is complete.
 * Returns an empty list for a bad year or month.
 */
export function buildMonthGrid(year: number, month: number, minDate?: string, maxDate?: string): GridCell[][] {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || year < 1 || year > 9999) return []
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay() // 0 = Sunday
  const lead = (first + 6) % 7 // blanks before the 1st when the week starts on Monday
  const total = daysInMonth(year, month)
  const rowCount = Math.ceil((lead + total) / 7)
  const rows: GridCell[][] = []
  for (let r = 0; r < rowCount; r++) {
    const row: GridCell[] = []
    for (let c = 0; c < 7; c++) {
      const dt = new Date(Date.UTC(year, month - 1, 1 - lead + r * 7 + c))
      const day = toDayString(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
      row.push({ day, date: dt.getUTCDate(), inMonth: dt.getUTCMonth() === month - 1, disabled: !isDayAllowed(day, minDate, maxDate) })
    }
    rows.push(row)
  }
  return rows
}

/** Next or previous month, rolling over the year. */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const idx = year * 12 + (month - 1) + delta
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 }
}
