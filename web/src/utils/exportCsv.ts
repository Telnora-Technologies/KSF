// Client-side CSV export — no backend endpoint needed. Serializes whatever
// data is already loaded on screen and triggers a browser download.
export function exportToCsv(filename: string, rows: Record<string, unknown>[]) {
  if (!rows || rows.length === 0) {
    alert('Nothing to export yet.');
    return;
  }

  const headers = Array.from(
    rows.reduce((set, row) => {
      Object.keys(row).forEach((k) => set.add(k));
      return set;
    }, new Set<string>())
  );

  // Guards against CSV/formula injection: a value beginning with =, +, -, or
  // @ is treated as a live formula by Excel/Sheets when the file is opened
  // (e.g. a name of `=HYPERLINK("http://evil.com","click")`). Prefixing such
  // a value with a leading `'` is the standard mitigation.
  const FORMULA_TRIGGER_CHARS = ['=', '+', '-', '@'];

  const escapeCell = (value: unknown) => {
    if (value === null || value === undefined) return '';
    let str = typeof value === 'object' ? JSON.stringify(value) : String(value);
    if (FORMULA_TRIGGER_CHARS.includes(str[0])) {
      str = `'${str}`;
    }
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const csvLines = [
    headers.join(','),
    ...rows.map((row) => headers.map((h) => escapeCell(row[h])).join(',')),
  ];

  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
