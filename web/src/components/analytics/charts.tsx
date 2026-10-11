import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Minus, Table2, BarChart3 } from 'lucide-react';
import { ApiAnalyticsCount, ApiAnalyticsDay, ApiAnalyticsKPI, ApiAnalyticsTeam } from '../../services/api';

// Small, hand-drawn SVG charts for Command Analytics. No chart library: thin marks, rounded data
// ends, hairline grid, one axis per chart, and a tooltip on every mark. Colours follow the dataviz
// reference palette; severity uses the reserved status colours and is always labelled in words.

export const INK = '#0b0b0b';
export const INK2 = '#52514e';
export const MUTED = '#898781';
export const GRID = '#e1e0d9';
export const AXIS = '#c3c2b7';
export const BLUE = '#2a78d6';
export const BLUE_SOFT = '#cde2fb';
export const GOOD = '#0ca30c';
export const GOOD_TEXT = '#006300';
export const WARN = '#fab219';
export const SERIOUS = '#ec835a';
export const CRITICAL = '#d03b3b';

export const SEVERITY_COLOR: Record<string, string> = {
  critical: CRITICAL, high: SERIOUS, medium: WARN, low: GOOD, other: MUTED,
};

export const formatValue = (value: number, format: ApiAnalyticsKPI['format']): string => {
  if (format === 'percent') return `${Math.round(value)}%`;
  if (format === 'minutes') return value < 60 ? `${Math.round(value)} min` : `${Math.floor(value / 60)} h ${Math.round(value % 60)} min`;
  return `${Math.round(value)}`;
};

const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'am' : 'pm'}`;

const Tip: React.FC<{ xPct: number; yPct: number; children: React.ReactNode }> = ({ xPct, yPct, children }) => (
  <div
    className="pointer-events-none absolute z-20 rounded-lg bg-gray-900 text-white text-xs px-2.5 py-1.5 shadow-lg whitespace-nowrap"
    style={{ left: `${Math.min(Math.max(xPct, 12), 88)}%`, top: `${Math.max(yPct, 12)}%`, transform: 'translate(-50%, -110%)' }}
  >
    {children}
  </div>
);

// ---------------------------------------------------------------- sparkline

export const Sparkline: React.FC<{ values: number[]; color?: string; width?: number; height?: number }> = ({ values, color = BLUE, width = 96, height = 28 }) => {
  if (!values || values.length < 2) return <div style={{ width, height }} aria-hidden />;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const step = width / (values.length - 1);
  const pts = values.map((v, i) => [i * step, height - 3 - ((v - min) / span) * (height - 6)] as const);
  const d = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden>
      <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r={3} fill={color} stroke="#fff" strokeWidth={2} />
    </svg>
  );
};

// ---------------------------------------------------------------- change since the previous period

export const DeltaChip: React.FC<{ kpi: ApiAnalyticsKPI }> = ({ kpi }) => {
  if (!kpi.has_value || !kpi.has_prev) return <span className="text-[11px] text-gray-400">no earlier period to compare</span>;
  const diff = kpi.value - kpi.prev;
  const unit = kpi.format === 'percent' ? ' pts' : kpi.format === 'minutes' ? ' min' : '';
  if (Math.abs(diff) < 0.5) {
    return <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-500"><Minus className="w-3 h-3" /> no change</span>;
  }
  const up = diff > 0;
  const good = (kpi.better === 'up') === up;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-bold ${good ? 'text-green-700' : 'text-red-700'}`}>
      {up ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
      {up ? '+' : '-'}{Math.round(Math.abs(diff))}{unit}
      <span className="font-medium text-gray-500 ml-1">{good ? 'better' : 'worse'} than before</span>
    </span>
  );
};

// ---------------------------------------------------------------- check-ins by hour

export const HourlyChart: React.FC<{ hourly: number[] }> = ({ hourly }) => {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 190, L = 28, R = 8, T = 10, B = 24;
  const max = Math.max(...hourly, 1);
  const nice = max <= 4 ? 4 : Math.ceil(max / 4) * 4;
  const bw = (W - L - R) / 24;
  const peak = hourly.indexOf(Math.max(...hourly));
  const y = (v: number) => T + (H - T - B) * (1 - v / nice);
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Check-ins by hour of the day">
        {[0, 1, 2, 3, 4].map((i) => {
          const v = (nice / 4) * i;
          return (
            <g key={i}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={i === 0 ? AXIS : GRID} strokeWidth={1} />
              <text x={L - 6} y={y(v) + 3} textAnchor="end" fontSize={10} fill={MUTED}>{Math.round(v)}</text>
            </g>
          );
        })}
        {hourly.map((v, h) => {
          const x = L + h * bw + 2;
          const barW = Math.max(bw - 4, 2);
          const top = y(v);
          const isPeak = h === peak && v > 0;
          return (
            <g key={h} onMouseEnter={() => setHover(h)} onMouseLeave={() => setHover(null)}>
              <rect x={L + h * bw} y={T} width={bw} height={H - T - B} fill="transparent" />
              {v > 0 && (
                <path
                  d={`M${x},${y(0)} L${x},${top + 4} Q${x},${top} ${x + 4},${top} L${x + barW - 4},${top} Q${x + barW},${top} ${x + barW},${top + 4} L${x + barW},${y(0)} Z`}
                  fill={isPeak || hover === h ? BLUE : '#6da7ec'}
                />
              )}
              {h % 3 === 0 && <text x={x + barW / 2} y={H - 8} textAnchor="middle" fontSize={10} fill={MUTED}>{hourLabel(h)}</text>}
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <Tip xPct={((L + hover * bw + bw / 2) / W) * 100} yPct={(y(hourly[hover]) / H) * 100}>
          <b>{hourLabel(hover)}</b>: {hourly[hover]} check-in{hourly[hover] === 1 ? '' : 's'}
        </Tip>
      )}
    </div>
  );
};

// ---------------------------------------------------------------- attendance by team

export const TeamBars: React.FC<{ teams: ApiAnalyticsTeam[]; selected: string | null; onSelect: (role: string) => void }> = ({ teams, selected, onSelect }) => {
  if (teams.length === 0) return <p className="text-sm text-gray-500 py-6 text-center">No teams were expected in this period.</p>;
  return (
    <ul className="space-y-2.5">
      {teams.map((t) => {
        const low = t.rostered >= 3 && t.rate < 70;
        const active = selected === t.role;
        return (
          <li key={t.role}>
            <button
              onClick={() => onSelect(t.role)}
              className={`w-full text-left rounded-xl px-3 py-2 border transition-colors ${active ? 'border-blue-500 bg-blue-50' : 'border-transparent hover:bg-gray-50'}`}
              aria-pressed={active}
              title="Click to see who is missing"
            >
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="font-semibold text-gray-900 flex items-center gap-1.5">
                  {t.label}
                  {low && <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700"><AlertTriangle className="w-3.5 h-3.5" /> low</span>}
                </span>
                <span className="text-gray-600 tabular-nums">{Math.round(t.rate)}% <span className="text-gray-400">· {t.present}/{t.rostered}</span></span>
              </div>
              <div className="mt-1.5 h-2.5 rounded-full" style={{ background: GRID }}>
                <div className="h-2.5 rounded-full" style={{ width: `${Math.max(Math.min(t.rate, 100), t.present > 0 ? 3 : 0)}%`, background: BLUE, transition: 'width .5s' }} />
              </div>
              {t.missing.length > 0 && <div className="text-[11px] text-gray-500 mt-1">{t.missing.length === 1 ? '1 person' : `${t.missing.length} people`} not checked in</div>}
            </button>
          </li>
        );
      })}
    </ul>
  );
};

// ---------------------------------------------------------------- trend over the days

const shortDay = (iso: string) => {
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

export const AttendanceTrend: React.FC<{ daily: ApiAnalyticsDay[] }> = ({ daily }) => {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 200, L = 34, R = 12, T = 12, B = 26;
  const pts = daily.map((d, i) => ({ i, day: d.day, rate: d.rostered > 0 ? (d.present / d.rostered) * 100 : null, d }));
  const n = Math.max(daily.length - 1, 1);
  const x = (i: number) => L + (i / n) * (W - L - R);
  const y = (v: number) => T + (H - T - B) * (1 - v / 100);
  const known = pts.filter((p) => p.rate !== null) as { i: number; day: string; rate: number; d: ApiAnalyticsDay }[];
  const line = known.map((p, k) => `${k === 0 ? 'M' : 'L'}${x(p.i).toFixed(1)},${y(p.rate).toFixed(1)}`).join(' ');
  const area = known.length > 1 ? `${line} L${x(known[known.length - 1].i)},${y(0)} L${x(known[0].i)},${y(0)} Z` : '';
  const labelEvery = Math.ceil(daily.length / 7);
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Attendance by day"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const rel = ((e.clientX - r.left) / r.width) * W;
          setHover(Math.min(Math.max(Math.round(((rel - L) / (W - L - R)) * n), 0), daily.length - 1));
        }}>
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={v === 0 ? AXIS : GRID} />
            <text x={L - 6} y={y(v) + 3} textAnchor="end" fontSize={10} fill={MUTED}>{v}%</text>
          </g>
        ))}
        <line x1={L} x2={W - R} y1={y(70)} y2={y(70)} stroke={CRITICAL} strokeDasharray="3 4" strokeWidth={1} opacity={0.6} />
        <text x={W - R} y={y(70) - 4} textAnchor="end" fontSize={10} fill={CRITICAL}>70% target</text>
        {area && <path d={area} fill={BLUE} opacity={0.1} />}
        {line && <path d={line} fill="none" stroke={BLUE} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}
        {known.map((p) => <circle key={p.i} cx={x(p.i)} cy={y(p.rate)} r={hover === p.i ? 5 : 3} fill={BLUE} stroke="#fff" strokeWidth={2} />)}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={y(0)} stroke={AXIS} />}
        {pts.map((p) => (p.i % labelEvery === 0 ? <text key={p.i} x={x(p.i)} y={H - 8} textAnchor="middle" fontSize={10} fill={MUTED}>{shortDay(p.day)}</text> : null))}
      </svg>
      {hover !== null && (
        <Tip xPct={(x(hover) / W) * 100} yPct={((pts[hover].rate === null ? 40 : y(pts[hover].rate as number)) / H) * 100}>
          <b>{shortDay(pts[hover].day)}</b>:{' '}
          {pts[hover].rate === null ? 'nobody expected' : `${Math.round(pts[hover].rate as number)}% (${pts[hover].d.present} of ${pts[hover].d.rostered})`}
        </Tip>
      )}
    </div>
  );
};

export const IncidentTrend: React.FC<{ daily: ApiAnalyticsDay[] }> = ({ daily }) => {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 190, L = 28, R = 8, T = 10, B = 26;
  const max = Math.max(...daily.map((d) => d.incidents), 1);
  const nice = max <= 4 ? 4 : Math.ceil(max / 4) * 4;
  const bw = (W - L - R) / daily.length;
  const y = (v: number) => T + (H - T - B) * (1 - v / nice);
  const labelEvery = Math.ceil(daily.length / 7);
  const layers: { key: 'critical' | 'high' | 'medium' | 'low'; label: string }[] = [
    { key: 'critical', label: 'critical' }, { key: 'high', label: 'high' }, { key: 'medium', label: 'medium' }, { key: 'low', label: 'low' },
  ];
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Incidents by day and severity">
        {[0, 1, 2, 3, 4].map((i) => {
          const v = (nice / 4) * i;
          return (
            <g key={i}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={i === 0 ? AXIS : GRID} />
              <text x={L - 6} y={y(v) + 3} textAnchor="end" fontSize={10} fill={MUTED}>{Math.round(v)}</text>
            </g>
          );
        })}
        {daily.map((d, i) => {
          const barW = Math.min(Math.max(bw - 6, 4), 34);
          const x0 = L + i * bw + (bw - barW) / 2;
          let acc = 0;
          return (
            <g key={d.day} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={L + i * bw} y={T} width={bw} height={H - T - B} fill="transparent" />
              {layers.map((l) => {
                const v = d[l.key];
                if (v <= 0) return null;
                const y1 = y(acc), y2 = y(acc + v);
                acc += v;
                return <rect key={l.key} x={x0} y={y2 + 1} width={barW} height={Math.max(y1 - y2 - 2, 1)} rx={2} fill={SEVERITY_COLOR[l.key]} opacity={hover === null || hover === i ? 1 : 0.55} />;
              })}
              {i % labelEvery === 0 && <text x={x0 + barW / 2} y={H - 8} textAnchor="middle" fontSize={10} fill={MUTED}>{shortDay(d.day)}</text>}
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <Tip xPct={((L + hover * bw + bw / 2) / W) * 100} yPct={(y(daily[hover].incidents) / H) * 100}>
          <b>{shortDay(daily[hover].day)}</b>: {daily[hover].incidents} incident{daily[hover].incidents === 1 ? '' : 's'}
          {daily[hover].incidents > 0 && <> ({daily[hover].critical} critical, {daily[hover].high} high, {daily[hover].medium} medium, {daily[hover].low} low)</>}
        </Tip>
      )}
    </div>
  );
};

// ---------------------------------------------------------------- simple counted bars (types, statuses, response time)

export const CountBars: React.FC<{ rows: ApiAnalyticsCount[]; color?: string; colorFor?: (label: string) => string; empty?: string }> = ({ rows, color = BLUE, colorFor, empty = 'Nothing to show.' }) => {
  const total = Math.max(...rows.map((r) => r.count), 1);
  if (rows.length === 0 || rows.every((r) => r.count === 0)) return <p className="text-sm text-gray-500 py-4 text-center">{empty}</p>;
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${r.count}`}>
          <div className="flex items-center justify-between text-[13px]">
            <span className="text-gray-800 capitalize">{r.label}</span>
            <span className="font-semibold text-gray-900 tabular-nums">{r.count}</span>
          </div>
          <div className="mt-1 h-2 rounded-full" style={{ background: GRID }}>
            <div className="h-2 rounded-full" style={{ width: `${(r.count / total) * 100}%`, background: colorFor ? colorFor(r.label) : color, transition: 'width .5s' }} />
          </div>
        </li>
      ))}
    </ul>
  );
};

// ---------------------------------------------------------------- the card around a chart

export interface TableView { headers: string[]; rows: (string | number)[][] }

export const ChartCard: React.FC<{ title: string; subtitle?: string; table?: TableView; right?: React.ReactNode; children: React.ReactNode; className?: string }> = ({ title, subtitle, table, right, children, className }) => {
  const [asTable, setAsTable] = useState(false);
  const body = useMemo(() => table, [table]);
  return (
    <section className={`bg-white rounded-2xl border border-gray-200 shadow-sm p-5 ${className || ''}`}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h3 className="text-base font-extrabold text-gray-900">{title}</h3>
          {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2 print:hidden">
          {right}
          {body && (
            <button
              onClick={() => setAsTable((v) => !v)}
              className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50"
              title={asTable ? 'Show the chart' : 'Show as a table'}
              aria-label={asTable ? 'Show the chart' : 'Show as a table'}
            >
              {asTable ? <BarChart3 className="w-4 h-4" /> : <Table2 className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>
      {asTable && body ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr>{body.headers.map((h) => <th key={h} className="text-left text-[11px] uppercase tracking-wide text-gray-500 font-bold pb-2 pr-3">{h}</th>)}</tr></thead>
            <tbody>{body.rows.map((r, i) => <tr key={i} className="border-t border-gray-100">{r.map((c, j) => <td key={j} className="py-1.5 pr-3 text-gray-800 tabular-nums">{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : children}
    </section>
  );
};

export const Legend: React.FC<{ items: { label: string; color: string }[] }> = ({ items }) => (
  <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3">
    {items.map((i) => (
      <span key={i.label} className="inline-flex items-center gap-1.5 text-xs text-gray-600">
        <span className="w-2.5 h-2.5 rounded-sm" style={{ background: i.color }} /> {i.label}
      </span>
    ))}
  </div>
);
