import type { ApiInsightsChart } from '../../services/api';

// Small helpers for ChartView (formatting, scales, the table/CSV form of a chart).

export const colorVar = (i: number) => `var(--cv-s${(i % 8) + 1})`;

export function fmtNum(v: number, unit?: string, compact = false): string {
  if (!isFinite(v)) return '–';
  const a = Math.abs(v);
  let s: string;
  if (compact && a >= 1_000_000) s = `${+(v / 1_000_000).toFixed(1)}M`;
  else if (compact && a >= 10_000) s = `${+(v / 1000).toFixed(1)}k`;
  else if (Number.isInteger(v)) s = v.toLocaleString('en-US');
  else s = (+v.toFixed(a < 10 ? 2 : 1)).toLocaleString('en-US');
  if (unit === '%') return `${s}%`;
  return s;
}

/** "with unit" text for tooltips and tables: 12 check-ins, 4.5 hours, 80% */
export function fmtWithUnit(v: number, unit?: string): string {
  const s = fmtNum(v, unit);
  if (!unit || unit === '%') return s;
  return `${s} ${unit}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** YYYY-MM-DD -> "12 Oct", YYYY-MM -> "Oct 2026"; long adds the year. Anything else is returned as is. */
export function fmtLabel(label: string, long = false): string {
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(label);
  if (m) {
    const base = `${+m[3]} ${MONTHS[+m[2] - 1] ?? m[2]}`;
    return long ? `${base} ${m[1]}` : base;
  }
  m = /^(\d{4})-(\d{2})$/.exec(label);
  if (m) return `${MONTHS[+m[2] - 1] ?? m[2]} ${m[1]}`;
  return label;
}

export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!(max > min)) { max = min + 1; }
  const raw = (max - min) / count;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / pow;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v < max + step * 0.999; v += step) ticks.push(+v.toFixed(10));
  return ticks;
}

export function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, Math.max(1, n - 1))}…` : s;
}

/** The chart as plain rows (table view and CSV). raw = machine-friendly values for the CSV. */
export function tableOf(chart: ApiInsightsChart, raw = false): { columns: string[]; rows: string[][] } {
  const unit = chart.unit;
  const val = (v: number) => (raw ? String(v) : fmtNum(v, unit));
  const lab = (l: string) => (raw ? l : fmtLabel(l, true));
  if (chart.type === 'table') return { columns: chart.columns ?? [], rows: chart.rows ?? [] };
  const series = chart.series ?? [];
  if (chart.type === 'stat' && chart.stats?.length) {
    return { columns: ['Measure', 'Value', 'Note'], rows: chart.stats.map((s) => [s.label, s.value, s.hint ?? '']) };
  }
  const labels: string[] = [];
  series.forEach((s) => s.points.forEach((p) => { if (!labels.includes(p.label)) labels.push(p.label); }));
  const columns = [chart.type === 'pie' || chart.type === 'donut' || chart.type === 'hbar' ? 'Name' : 'Date', ...series.map((s) => s.name)];
  const rows = labels.map((l) => [
    lab(l),
    ...series.map((s) => { const p = s.points.find((q) => q.label === l); return p ? val(p.value) : ''; }),
  ]);
  if (chart.forecast?.points?.length) {
    const first = series.length ? 1 : 0;
    chart.forecast.points.forEach((p) => {
      const cells = series.map(() => '');
      if (first) cells[0] = raw ? String(p.value) : `${fmtNum(p.value, unit)} (estimate, ${fmtNum(p.low, unit)} to ${fmtNum(p.high, unit)})`;
      rows.push([lab(p.label), ...cells]);
    });
  }
  return { columns, rows };
}

const csvCell = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
export const toCsv = (columns: string[], rows: string[][]) =>
  [columns, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');

export function downloadCsv(name: string, csv: string) {
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '').toLowerCase() || 'chart'}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
