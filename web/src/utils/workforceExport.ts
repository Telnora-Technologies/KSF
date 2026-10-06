import type { ApiWorkforce } from '../services/api';

// Export of the people given an ID (workforce members): the ID, name, organization,
// branch, age and phone number. Admin-only screens call this. CSV opens in Excel;
// "PDF" opens a clean printable table - choose "Save as PDF" in the print window.
const HEADERS = ['ID', 'Name', 'Organization', 'Branch', 'Age', 'Phone'];

export const workforceToRows = (members: ApiWorkforce[], organizationName: (organizationId: number) => string): string[][] =>
  members.map((m) => [
    m.label || '',
    m.name || '',
    organizationName(m.organization_id) || m.organization?.name || '',
    m.location?.name || '',
    m.age ? String(m.age) : '',
    m.phone_number || '',
  ]);

// A value starting with = + - @ would be run as a formula by Excel, so it gets a leading
// apostrophe - except plain numbers such as a phone number (+2348012345678), which are
// not formulas and would otherwise show the apostrophe.
const escapeCell = (value: string): string => {
  let s = value;
  const looksNumeric = /^[+-]?[\d\s().-]+$/.test(s);
  if (['=', '+', '-', '@'].includes(s[0]) && !looksNumeric) s = "'" + s;
  if (s.includes(',') || s.includes('"') || s.includes('\n')) return '"' + s.replace(/"/g, '""') + '"';
  return s;
};

const safeName = (base: string) => base.replace(/[^a-zA-Z0-9-_]+/g, '-').replace(/^-+|-+$/g, '') || 'members';

export const downloadWorkforceCsv = (rows: string[][], baseName: string) => {
  const csv = [HEADERS, ...rows].map((r) => r.map(escapeCell).join(',')).join('\n');
  // A leading BOM makes Excel read names with accents correctly.
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'ids-' + safeName(baseName) + '.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Open the (blank) window first, inside the click, so the browser does not block it;
// fill it and print once the rows are ready.
export const openPrintWindow = (): Window | null => window.open('', '_blank');

export const printWorkforceTable = (win: Window | null, rows: string[][], title: string) => {
  if (!win) {
    alert('Your browser blocked the PDF window. Allow pop-ups for this site and try again.');
    return;
  }
  const head = HEADERS.map((h) => '<th>' + esc(h) + '</th>').join('');
  const body = rows.map((r) => '<tr>' + r.map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('');
  win.document.open();
  win.document.write(
    '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>' +
    'body{font-family:Arial,Helvetica,sans-serif;margin:24px;color:#111}h1{font-size:20px;margin:0 0 4px}' +
    'p{margin:0 0 16px;color:#555;font-size:12px}table{border-collapse:collapse;width:100%;font-size:12px}' +
    'th,td{border:1px solid #bbb;padding:6px 8px;text-align:left}th{background:#eee}tr:nth-child(even) td{background:#fafafa}' +
    '@media print{body{margin:10mm}}</style></head><body><h1>' + esc(title) + '</h1><p>' + rows.length +
    ' member' + (rows.length === 1 ? '' : 's') + ' &middot; ' + esc(new Date().toLocaleDateString()) + '</p><table><thead><tr>' + head +
    '</tr></thead><tbody>' + body + '</tbody></table></body></html>'
  );
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 300);
};