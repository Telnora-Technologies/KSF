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
  // A plain phone number or number (+2348012345678, -5) is not a formula: prefixing it
  // put a literal apostrophe in front of every phone number in the exports.
  const looksNumeric = /^[+-]?[\d\s().-]+$/.test(s);
  if (FORMULA_TRIGGER_CHARS.includes(s[0]) && !looksNumeric) {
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

// Minimal RFC4180-ish parser for the bulk-import preview (G10b) - only needs
// to handle what a real spreadsheet export produces: quoted fields, escaped
// "" inside a quoted field, and commas/newlines inside quotes. Not a general
// CSV library (no papaparse dependency in this project) - just enough to
// show a real preview of what escapeCSV/toCSV above would have written.
export const parseCSV = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const pushField = () => { row.push(field); field = ''; };
  const pushRow = () => { pushField(); rows.push(row); row = []; };

  // Normalize line endings and strip a leading BOM, same as the backend
  // parser this has to match the output of.
  const normalized = text.replace(/^﻿/, '').replace(/\r\n/g, '\n');

  for (let i = 0; i < normalized.length; i++) {
    const c = normalized[i];
    if (inQuotes) {
      if (c === '"') {
        if (normalized[i + 1] === '"') { field += '"'; i++; } else { inQuotes = false; }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      pushField();
    } else if (c === '\n') {
      pushRow();
    } else {
      field += c;
    }
  }
  // Last field/row, if the file doesn't end with a trailing newline.
  if (field !== '' || row.length > 0) pushRow();

  return rows.filter(r => !(r.length === 1 && r[0] === ''));
};
