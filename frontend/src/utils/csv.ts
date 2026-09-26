// Shared CSV helpers for the app's export screens (operations, personnel,
// incidents) — previously duplicated per-screen; kept in one place so quoting
// rules only need to be right once.
//
// escapeCSV also guards against CSV/formula injection: a value beginning
// with =, +, -, or @ is treated as a live formula by Excel/Sheets when the
// file is opened (e.g. a name of `=HYPERLINK("http://evil.com","click")`).
// Prefixing such a value with a leading `'` is the standard mitigation —
// Excel/Sheets then render it as plain text instead of evaluating it.
const FORMULA_TRIGGER_CHARS = ['=', '+', '-', '@'];

export const escapeCSV = (val: unknown): string => {
  if (val === null || val === undefined) return '';
  let s = String(val);
  if (FORMULA_TRIGGER_CHARS.includes(s[0])) {
    s = `'${s}`;
  }
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
};

export const rowToCSV = (cols: unknown[]) => cols.map(escapeCSV).join(',');

export const toCSV = (headers: string[], rows: unknown[][]) =>
  [headers, ...rows].map(rowToCSV).join('\n');
