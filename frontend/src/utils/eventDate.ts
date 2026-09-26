// Helpers for "operation date" fields, which are plain calendar dates with no
// time of day. Building or reading them through the ordinary Date object's
// toISOString()/UTC-parsing risks a silent one-day shift, depending on the
// time of day and which time zone the phone is in - these two functions
// avoid that entirely by reading/writing the year/month/day directly, never
// treating the date as a moment in a particular time zone.

// A Date's own on-screen year/month/day (whatever calendar day it's
// currently showing) as "YYYY-MM-DD" - safe to send straight to the server,
// with no UTC round-trip in between to lose or gain a day.
export function dateToEventDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// The reverse: a bare "YYYY-MM-DD" (or a string that starts with one, e.g. a
// full ISO timestamp) turned back into a Date holding exactly that calendar
// day at local midnight - never parsed as a UTC instant, so it can never
// display as "yesterday" just because the phone is west of UTC.
export function eventDateStringToLocalDate(dateStr: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr || '');
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

// C14a: a Date's own on-screen hour/minute as "HH:MM" (24-hour) - same
// "read the picker's own fields directly" reasoning as dateToEventDateString
// above, so the time sent to the server is exactly what the picker showed.
export function dateToTimeOfDayString(d: Date): string {
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${min}`;
}

// The reverse: a "HH:MM" string turned into a Date holding that hour/minute
// on an arbitrary day (today), for feeding straight into a time-mode picker.
export function timeOfDayStringToDate(timeStr?: string): Date | null {
  const m = /^(\d{2}):(\d{2})$/.exec(timeStr || '');
  if (!m) return null;
  const d = new Date();
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return d;
}

// C2b: a real operation duration in hours, only when a real start AND end
// time exist (C14a) - null otherwise, so the caller can fall back to plain
// manual entry instead of showing a fake/zero duration for an operation
// that predates C14a or never had times recorded.
export function operationDurationHours(
  eventDateStr: string,
  startTime?: string,
  endTime?: string,
  endDateStr?: string | null
): number | null {
  if (!startTime || !endTime) return null;
  const startDay = eventDateStringToLocalDate(eventDateStr);
  const endDay = endDateStr ? eventDateStringToLocalDate(endDateStr) : startDay;
  const startMatch = /^(\d{2}):(\d{2})$/.exec(startTime);
  const endMatch = /^(\d{2}):(\d{2})$/.exec(endTime);
  if (!startDay || !endDay || !startMatch || !endMatch) return null;
  const start = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate(), Number(startMatch[1]), Number(startMatch[2]));
  const end = new Date(endDay.getFullYear(), endDay.getMonth(), endDay.getDate(), Number(endMatch[1]), Number(endMatch[2]));
  const diffMs = end.getTime() - start.getTime();
  if (diffMs <= 0) return null;
  return Math.round((diffMs / 3600000) * 10) / 10;
}
