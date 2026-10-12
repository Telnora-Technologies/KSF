import type { Chart } from '../../../../types';

// Categorical palette (dataviz reference palette, fixed order, never cycled). Each slot has a step
// for the light surface and a step for the dark surface. Beyond 8 series everything folds to a muted
// grey ("Other"), never a generated hue.
const LIGHT = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#4a3aa7', '#e34948'];
const DARK = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767'];

export const seriesColor = (index: number, isDark: boolean): string => {
  const list = isDark ? DARK : LIGHT;
  return index < list.length ? list[index] : isDark ? '#8f9297' : '#8b8f96';
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_RE = /^(\d{4})-(\d{2})$/;

export const isTimeLabel = (l: string) => DAY_RE.test(l) || MONTH_RE.test(l);

// Short label for the axis ("12 Oct", "Oct 26") and a long one for the tap read-out.
export const shortLabel = (l: string, max = 9): string => {
  let m = DAY_RE.exec(l);
  if (m) return `${parseInt(m[3], 10)} ${MONTHS[parseInt(m[2], 10) - 1] ?? ''}`;
  m = MONTH_RE.exec(l);
  if (m) return `${MONTHS[parseInt(m[2], 10) - 1] ?? ''} ${m[1].slice(2)}`;
  return l.length > max ? `${l.slice(0, max - 1)}…` : l;
};
export const longLabel = (l: string): string => {
  let m = DAY_RE.exec(l);
  if (m) return `${parseInt(m[3], 10)} ${MONTHS[parseInt(m[2], 10) - 1] ?? ''} ${m[1]}`;
  m = MONTH_RE.exec(l);
  if (m) return `${MONTHS[parseInt(m[2], 10) - 1] ?? ''} ${m[1]}`;
  return l;
};

const trim = (n: number, digits = 1) => {
  const f = Math.pow(10, digits);
  return String(Math.round(n * f) / f);
};

export const formatNumber = (v: number): string => {
  if (!isFinite(v)) return '0';
  const r = Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10;
  const parts = String(r).split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.join('.');
};

export const formatValue = (v: number, unit?: string): string => {
  const n = formatNumber(v);
  if (!unit) return n;
  if (unit === '%') return `${n}%`;
  return `${n} ${unit}`;
};

// Compact numbers for axis ticks (1.2k).
export const formatTick = (v: number): string => {
  const a = Math.abs(v);
  if (a >= 1_000_000) return `${trim(v / 1_000_000)}M`;
  if (a >= 10_000) return `${trim(v / 1000, 0)}k`;
  if (a >= 1000) return `${trim(v / 1000)}k`;
  return trim(v, a < 10 ? 1 : 0);
};

// "Nice" axis: returns min, max and tick values covering [lo, hi].
export const niceScale = (lo: number, hi: number, target = 4): { min: number; max: number; ticks: number[] } => {
  if (!(hi > lo)) {
    hi = lo + 1;
  }
  const range = hi - lo;
  const rough = range / target;
  const pow = Math.pow(10, Math.floor(Math.log10(rough)));
  const frac = rough / pow;
  const step = (frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 2.5 ? 2.5 : frac <= 5 ? 5 : 10) * pow;
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let t = min; t <= max + step / 2; t += step) ticks.push(Math.round(t * 1e6) / 1e6);
  return { min, max, ticks };
};

// All category labels of a chart, in order: time labels sorted, others in first-seen order.
export const categoryLabels = (chart: Chart): string[] => {
  const seen: string[] = [];
  const set = new Set<string>();
  chart.series.forEach((s) => s.points.forEach((p) => { if (!set.has(p.label)) { set.add(p.label); seen.push(p.label); } }));
  if (seen.length > 0 && seen.every(isTimeLabel)) seen.sort();
  return seen;
};

export const valueAt = (chart: Chart, seriesIndex: number, label: string): number | null => {
  const p = chart.series[seriesIndex]?.points.find((x) => x.label === label);
  return p ? p.value : null;
};

export type TableData = { columns: string[]; rows: string[][] };

// The numbers behind any chart as a table (used by "Show as table" and Share).
export const chartTable = (chart: Chart): TableData => {
  if (chart.type === 'table' && chart.columns && chart.rows) return { columns: chart.columns, rows: chart.rows };
  if (chart.type === 'stat') {
    return { columns: ['Measure', 'Value', 'Note'], rows: (chart.stats ?? []).map((s) => [s.label, s.value, s.hint ?? '']) };
  }
  const labels = categoryLabels(chart);
  const unit = chart.unit;
  const columns = ['Label', ...chart.series.map((s) => s.name || 'Value')];
  const hasFc = !!chart.forecast?.points?.length;
  if (hasFc) columns.push('Estimate', 'Low', 'High');
  const rows = labels.map((l) => {
    const row = [longLabel(l)];
    chart.series.forEach((_, i) => {
      const v = valueAt(chart, i, l);
      row.push(v === null ? '-' : formatValue(v, unit));
    });
    if (hasFc) row.push('', '', '');
    return row;
  });
  if (hasFc && chart.forecast) {
    chart.forecast.points.forEach((p) => {
      const row = [longLabel(p.label)];
      chart.series.forEach(() => row.push(''));
      row.push(formatValue(p.value, unit), formatValue(p.low, unit), formatValue(p.high, unit));
      rows.push(row);
    });
  }
  return { columns, rows };
};

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

// Readable text + CSV for the phone's Share sheet.
export const chartShareText = (chart: Chart): string => {
  const t = chartTable(chart);
  const lines: string[] = [chart.title];
  if (chart.subtitle) lines.push(chart.subtitle);
  if (chart.unit) lines.push(`Unit: ${chart.unit}`);
  lines.push('');
  lines.push(t.columns.map(csvCell).join(','));
  t.rows.forEach((r) => lines.push(r.map(csvCell).join(',')));
  if (chart.forecast) {
    lines.push('');
    lines.push(`Estimate (${chart.forecast.confidence} confidence): ${chart.forecast.note}`);
  }
  if (chart.anomalies?.length) {
    lines.push('');
    lines.push('Unusual values:');
    chart.anomalies.forEach((a) => lines.push(`- ${longLabel(a.label)}: ${formatValue(a.value, chart.unit)}. ${a.reason}`));
  }
  if (chart.insights?.length) {
    lines.push('');
    lines.push('What the numbers say:');
    chart.insights.forEach((s) => lines.push(`- ${s}`));
  }
  lines.push('');
  lines.push(`Made by KSF Insights on ${chart.generated_at}`);
  return lines.join('\n');
};

// Svg path helpers --------------------------------------------------------------

// Vertical bar from baseline y0 to value end y1, data-end rounded (radius r, clipped to size).
export const barPathV = (x: number, y0: number, y1: number, w: number, r: number, roundEnd = true): string => {
  const h = Math.abs(y1 - y0);
  if (h < 0.5) return `M${x} ${y0} h${w} v0.5 h${-w} Z`;
  const rr = roundEnd ? Math.min(r, w / 2, h) : 0;
  if (y1 <= y0) {
    // value end is at the top
    return `M${x} ${y0} V${y1 + rr} Q${x} ${y1} ${x + rr} ${y1} H${x + w - rr} Q${x + w} ${y1} ${x + w} ${y1 + rr} V${y0} Z`;
  }
  return `M${x} ${y0} V${y1 - rr} Q${x} ${y1} ${x + rr} ${y1} H${x + w - rr} Q${x + w} ${y1} ${x + w} ${y1 - rr} V${y0} Z`;
};

// Horizontal bar from baseline x0 to x1, data-end (right) rounded.
export const barPathH = (x0: number, y: number, x1: number, h: number, r: number): string => {
  const w = Math.abs(x1 - x0);
  if (w < 0.5) return `M${x0} ${y} h0.5 v${h} h-0.5 Z`;
  const rr = Math.min(r, h / 2, w);
  return `M${x0} ${y} H${x1 - rr} Q${x1} ${y} ${x1} ${y + rr} V${y + h - rr} Q${x1} ${y + h} ${x1 - rr} ${y + h} H${x0} Z`;
};

const polar = (cx: number, cy: number, r: number, a: number) => ({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });

// Pie slice / donut ring segment between angles a0..a1 (radians, 0 = 3 o'clock, clockwise).
export const slicePath = (cx: number, cy: number, rOuter: number, rInner: number, a0: number, a1: number): string => {
  const sweep = Math.min(a1 - a0, Math.PI * 2 - 0.0001);
  const e = a0 + sweep;
  const large = sweep > Math.PI ? 1 : 0;
  const o0 = polar(cx, cy, rOuter, a0);
  const o1 = polar(cx, cy, rOuter, e);
  if (rInner <= 0) {
    return `M${cx} ${cy} L${o0.x} ${o0.y} A${rOuter} ${rOuter} 0 ${large} 1 ${o1.x} ${o1.y} Z`;
  }
  const i0 = polar(cx, cy, rInner, a0);
  const i1 = polar(cx, cy, rInner, e);
  return `M${o0.x} ${o0.y} A${rOuter} ${rOuter} 0 ${large} 1 ${o1.x} ${o1.y} L${i1.x} ${i1.y} A${rInner} ${rInner} 0 ${large} 0 ${i0.x} ${i0.y} Z`;
};
