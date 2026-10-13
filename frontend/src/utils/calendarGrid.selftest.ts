// Plain checks for calendarGrid.ts. The phone app has no test runner, so these run with:
//   npx tsx src/utils/calendarGrid.selftest.ts      (throws on the first wrong answer)
import { buildMonthGrid, daysInMonth, todayWAT, addDays, shiftMonth, friendlyDay, parseDay } from './calendarGrid'

const eq = (a: unknown, b: unknown, what: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`) }

// Leap year: February 2028 has 29 days, and 1 Feb 2028 is a Tuesday (second column).
eq(daysInMonth(2028, 2), 29, 'Feb 2028 length')
eq(daysInMonth(2027, 2), 28, 'Feb 2027 length')
const feb = buildMonthGrid(2028, 2)
eq(feb[0][1].day, '2028-02-01', 'Feb 2028 starts Tuesday')
eq(feb[0][0].inMonth, false, 'Monday before the 1st is outside the month')
eq(feb.flat().filter((c) => c.inMonth).length, 29, 'Feb 2028 in-month cells')
eq(feb.every((r) => r.length === 7), true, 'full rows')

// Month starting on a Monday: Feb 2027 -> first cell is the 1st, and 4 full rows.
const m = buildMonthGrid(2027, 2)
eq(m[0][0].day, '2027-02-01', 'Feb 2027 starts Monday')
eq(m.length, 4, 'Feb 2027 rows')

// Month starting on a Sunday: Nov 2026 -> the 1st is the last cell of the first row.
const s = buildMonthGrid(2026, 11)
eq(s[0][6].day, '2026-11-01', 'Nov 2026 starts Sunday')
eq(s[0][0].day, '2026-10-26', 'Nov 2026 first cell')

// minDate rule: days before are disabled, the day itself is allowed.
const o = buildMonthGrid(2026, 10, '2026-10-20', '2026-10-25').flat()
eq(o.find((c) => c.day === '2026-10-19')!.disabled, true, 'before min')
eq(o.find((c) => c.day === '2026-10-20')!.disabled, false, 'min day')
eq(o.find((c) => c.day === '2026-10-26')!.disabled, true, 'after max')

// Bad input never throws.
eq(buildMonthGrid(2026, 13), [], 'bad month')
eq(parseDay('2026-02-30'), null, 'not a real day')
eq(friendlyDay('nonsense'), '', 'bad value shows empty')
eq(friendlyDay('2026-10-20'), 'Tue 20 Oct 2026', 'friendly')

// Today uses Nigerian time: 23:30 UTC on 12 Oct is already 13 Oct in Lagos.
eq(todayWAT(Date.UTC(2026, 9, 12, 23, 30)), '2026-10-13', 'WAT midnight roll')
eq(addDays('2026-12-30', 3), '2027-01-02', 'addDays year roll')
eq(shiftMonth(2026, 12, 1), { year: 2027, month: 1 }, 'next from Dec')
eq(shiftMonth(2026, 1, -1), { year: 2025, month: 12 }, 'prev from Jan')
console.log('calendarGrid self-test: all good')
