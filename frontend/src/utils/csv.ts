// Shared CSV helpers for the app's export screens (operations, personnel,
// incidents) — previously duplicated per-screen; kept in one place so quoting
// rules only need to be right once.
export const escapeCSV = (val: unknown): string => {
  if (val === null || val === undefined) return '';
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
};

export const rowToCSV = (cols: unknown[]) => cols.map(escapeCSV).join(',');

export const toCSV = (headers: string[], rows: unknown[][]) =>
  [headers, ...rows].map(rowToCSV).join('\n');
