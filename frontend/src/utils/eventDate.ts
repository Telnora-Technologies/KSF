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
