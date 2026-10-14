import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ApiInsightsChart } from '../../services/api';
import { colorVar, downloadCsv, fmtLabel, fmtNum, fmtWithUnit, niceTicks, tableOf, toCsv, truncate } from './chartUtils';

// Draws any Admin Insights Chart (see INSIGHTS_CONTRACT.md) as hand-made inline SVG: no chart library.
// Colours come from the dataviz skill's validated categorical palette (light and dark steps). The chart sits on
// its OWN surface colours, because the app's body text is light-on-dark and would otherwise be unreadable.

const CSS = `
.cv-root{--cv-surface:#fcfcfb;--cv-tile:#f1f0ec;--cv-text:#0b0b0b;--cv-text2:#52514e;--cv-muted:#6b6a66;--cv-grid:#e4e3df;--cv-border:#d9d8d2;
--cv-bad:#d23b3a;--cv-good:#0a7a52;--cv-other:#8a8984;
--cv-s1:#2a78d6;--cv-s2:#eb6834;--cv-s3:#1baf7a;--cv-s4:#eda100;--cv-s5:#e87ba4;--cv-s6:#008300;--cv-s7:#4a3aa7;--cv-s8:#e34948;
color-scheme:light;background:var(--cv-surface);color:var(--cv-text);border:1px solid var(--cv-border);border-radius:14px;padding:14px;
font-size:13px;line-height:1.4;min-width:0}
@media (prefers-color-scheme:dark){:root:where(:not([data-theme="light"])) .cv-root{--cv-surface:#1a1a19;--cv-tile:#262624;--cv-text:#ffffff;--cv-text2:#c3c2b7;--cv-muted:#a09f94;--cv-grid:#34332f;--cv-border:#3d3c38;
--cv-bad:#f07a7a;--cv-good:#4fcf9d;--cv-other:#6f6e68;
--cv-s1:#3987e5;--cv-s2:#d95926;--cv-s3:#199e70;--cv-s4:#c98500;--cv-s5:#d55181;--cv-s6:#008300;--cv-s7:#9085e9;--cv-s8:#e66767;color-scheme:dark}}
:root[data-theme="dark"] .cv-root{--cv-surface:#1a1a19;--cv-tile:#262624;--cv-text:#ffffff;--cv-text2:#c3c2b7;--cv-muted:#a09f94;--cv-grid:#34332f;--cv-border:#3d3c38;
--cv-bad:#f07a7a;--cv-good:#4fcf9d;--cv-other:#6f6e68;
--cv-s1:#3987e5;--cv-s2:#d95926;--cv-s3:#199e70;--cv-s4:#c98500;--cv-s5:#d55181;--cv-s6:#008300;--cv-s7:#9085e9;--cv-s8:#e66767;color-scheme:dark}
.cv-root *{box-sizing:border-box}
.cv-title{font-size:15px;font-weight:700;color:var(--cv-text);margin:0}
.cv-compact .cv-title{font-size:13px}
.cv-sub{font-size:12px;color:var(--cv-text2);margin:2px 0 0}
.cv-svg text{font-family:inherit}
.cv-axis{fill:var(--cv-muted);font-size:11px}
.cv-lab{fill:var(--cv-text2);font-size:11px}
.cv-legend{display:flex;flex-wrap:wrap;gap:6px 14px;margin:8px 0 2px;color:var(--cv-text2);font-size:12px}
.cv-legend span{display:inline-flex;align-items:center;gap:6px}
.cv-sw{width:10px;height:10px;border-radius:3px;display:inline-block;flex:none}
.cv-tip{position:absolute;z-index:5;pointer-events:none;background:var(--cv-surface);color:var(--cv-text);border:1px solid var(--cv-border);
border-radius:8px;padding:6px 9px;box-shadow:0 4px 14px rgba(0,0,0,.25);font-size:12px;width:max-content;max-width:230px;white-space:normal}
.cv-tip b{display:block;margin-bottom:2px}
.cv-tip .row{display:flex;align-items:center;gap:10px;justify-content:space-between}
.cv-tip .row span:first-child{display:inline-flex;align-items:center;gap:6px;color:var(--cv-text2)}
.cv-tip .row span:last-child{font-weight:700;font-variant-numeric:tabular-nums}
.cv-tip .sm{color:var(--cv-text2);font-size:11px;margin-top:2px}
.cv-tip .bad{color:var(--cv-bad);font-size:11px;margin-top:3px}
.cv-ins{margin:10px 0 0;padding:0;list-style:none;color:var(--cv-text);font-size:12.5px}
.cv-ins li{position:relative;padding-left:14px;margin:3px 0}
.cv-ins li:before{content:"";position:absolute;left:2px;top:.6em;width:5px;height:5px;border-radius:50%;background:var(--cv-muted)}
.cv-fc{margin-top:8px;padding:7px 10px;border-radius:8px;background:var(--cv-tile);color:var(--cv-text2);font-size:12px}
.cv-fc b{color:var(--cv-text)}
.cv-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.cv-btn{background:var(--cv-tile);color:var(--cv-text);border:1px solid var(--cv-border);border-radius:8px;padding:5px 10px;font-size:12px;font-weight:600;cursor:pointer}
.cv-btn:hover{border-color:var(--cv-muted)}
.cv-foot{margin-top:6px;color:var(--cv-muted);font-size:11px}
.cv-err{margin-top:6px;color:var(--cv-bad);font-size:12px}
.cv-tabwrap{overflow:auto;margin-top:8px;border:1px solid var(--cv-border);border-radius:8px;max-height:340px}
.cv-tab{border-collapse:collapse;width:100%;font-size:12px;color:var(--cv-text)}
.cv-tab th{position:sticky;top:0;background:var(--cv-tile);color:var(--cv-text);text-align:left;font-weight:700;padding:6px 10px;white-space:nowrap}
.cv-tab td{padding:5px 10px;border-top:1px solid var(--cv-grid);color:var(--cv-text);white-space:nowrap}
.cv-tab td.n{text-align:right;font-variant-numeric:tabular-nums}
.cv-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-top:10px}
.cv-stat{background:var(--cv-tile);border-radius:10px;padding:10px 12px;min-width:0}
.cv-stat .l{font-size:11px;color:var(--cv-text2);font-weight:600;text-transform:uppercase;letter-spacing:.03em}
.cv-stat .v{font-size:24px;font-weight:800;color:var(--cv-text);font-variant-numeric:tabular-nums;line-height:1.2;word-break:break-word}
.cv-compact .cv-stat .v{font-size:19px}
.cv-stat .h{font-size:11.5px;color:var(--cv-text2)}
.cv-tone{display:inline-block;margin-top:3px;font-size:11px;font-weight:700;color:var(--cv-text2)}
.cv-tone.good{color:var(--cv-good)}.cv-tone.bad{color:var(--cv-bad)}
.cv-skel{height:200px;border-radius:10px;background:var(--cv-tile);animation:cvpulse 1.4s ease-in-out infinite}
@keyframes cvpulse{50%{opacity:.5}}
.cv-pie{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;justify-content:center;margin-top:8px}
.cv-pl{list-style:none;margin:0;padding:0;flex:1 1 150px;min-width:140px}
.cv-pl li{display:flex;align-items:center;gap:7px;padding:3px 4px;border-radius:6px;color:var(--cv-text2);font-size:12px}
.cv-pl li.on{background:var(--cv-tile)}
.cv-pl li span.nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cv-pl li span.vl{color:var(--cv-text);font-weight:700;font-variant-numeric:tabular-nums}
@media (prefers-reduced-motion:reduce){.cv-skel{animation:none}}
`;

let cssInjected = false;
function useChartCss() {
  useEffect(() => {
    if (cssInjected || typeof document === 'undefined') return;
    cssInjected = true;
    const el = document.createElement('style');
    el.setAttribute('data-chartview', '1');
    el.textContent = CSS;
    document.head.appendChild(el);
  }, []);
}

/** Loading placeholder with the same look as a chart. */
export const ChartSkeleton: React.FC<{ compact?: boolean }> = ({ compact }) => {
  useChartCss();
  return (
    <div className={`cv-root ${compact ? 'cv-compact' : ''}`} aria-busy="true" aria-label="Loading chart">
      <div className="cv-skel" style={{ height: 18, width: '45%', marginBottom: 10 }} />
      <div className="cv-skel" style={{ height: compact ? 150 : 220 }} />
    </div>
  );
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const Tip: React.FC<{ x: number; y: number; w: number; children: React.ReactNode }> = ({ x, y, w, children }) => (
  <div
    className="cv-tip"
    style={{ left: x, top: Math.max(0, y), transform: x > w * 0.55 ? 'translate(calc(-100% - 12px),0)' : 'translate(12px,0)' }}
  >
    {children}
  </div>
);

const Swatch: React.FC<{ i: number; other?: boolean }> = ({ i, other }) => (
  <i className="cv-sw" style={{ background: other ? 'var(--cv-other)' : colorVar(i) }} />
);

// Bar with only the top corners rounded (anchored to the baseline).
function barPath(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, w / 2, h));
  return `M${x},${y + h}L${x},${y + rr}Q${x},${y} ${x + rr},${y}L${x + w - rr},${y}Q${x + w},${y} ${x + w},${y + rr}L${x + w},${y + h}Z`;
}

type PlotProps = { chart: ApiInsightsChart; w: number; compact: boolean };

// ---------------------------------------------------------------- line / area / bar
const Cartesian: React.FC<PlotProps> = ({ chart, w, compact }) => {
  const [hov, setHov] = useState<number | null>(null);
  const kind = chart.type as 'line' | 'area' | 'bar';
  const H = compact ? 190 : 280;
  const unit = chart.unit;
  const series = chart.series.filter((s) => s.points.length > 0);
  const fcPts = chart.forecast?.points ?? [];

  const g = useMemo(() => {
    const actual: string[] = [];
    series.forEach((s) => s.points.forEach((p) => { if (!actual.includes(p.label)) actual.push(p.label); }));
    const cats = [...actual, ...fcPts.map((p) => p.label).filter((l) => !actual.includes(l))];
    const idx = new Map(cats.map((l, i) => [l, i] as const));
    const vals = series.map((s) => {
      const a: (number | null)[] = Array(cats.length).fill(null);
      s.points.forEach((p) => { a[idx.get(p.label) as number] = p.value; });
      return a;
    });
    return { cats, idx, vals, nA: actual.length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart]);

  const { cats, idx, vals, nA } = g;
  const n = cats.length;
  const stacked = !!chart.stacked && series.length > 1 && kind !== 'line';
  const cum = useMemo(() => {
    const out: number[][] = [];
    vals.forEach((arr, s) => out.push(arr.map((v, i) => (v ?? 0) + (s ? out[s - 1][i] : 0))));
    return out;
  }, [vals]);

  let lo = 0, hi = 0;
  if (stacked) cum.forEach((row) => row.forEach((v) => { hi = Math.max(hi, v); lo = Math.min(lo, v); }));
  else vals.forEach((arr) => arr.forEach((v) => { if (v != null) { hi = Math.max(hi, v); lo = Math.min(lo, v); } }));
  fcPts.forEach((p) => { hi = Math.max(hi, p.high, p.value); lo = Math.min(lo, p.low, p.value); });
  const ticks = niceTicks(lo, hi || 1, compact ? 3 : 4);
  const d0 = ticks[0], d1 = ticks[ticks.length - 1];
  const tickW = Math.max(...ticks.map((t) => fmtNum(t, unit, true).length));
  const L = 10 + tickW * 6.2, R = 10, T = 12, B = 24;
  const plotW = Math.max(40, w - L - R), plotH = H - T - B;
  const band = plotW / Math.max(n, 1);
  const xAt = (i: number) => (kind === 'bar' ? L + band * (i + 0.5) : n <= 1 ? L + plotW / 2 : L + (plotW * i) / (n - 1));
  const yAt = (v: number) => T + plotH * (1 - (v - d0) / (d1 - d0 || 1));
  const y0 = yAt(0);

  const maxLabels = Math.max(2, Math.floor(plotW / (compact ? 46 : 58)));
  const every = Math.ceil(n / maxLabels);

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const i = kind === 'bar' ? Math.floor(px / band) : Math.round((px / plotW) * (n - 1));
    setHov(clamp(i, 0, n - 1));
  };

  const linePath = (arr: (number | null)[]) => {
    let d = '', pen = false;
    for (let i = 0; i < nA; i++) {
      const v = arr[i];
      if (v == null) { pen = false; continue; }
      d += `${pen ? 'L' : 'M'}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };

  // forecast anchor: last real point of the first series
  let li = -1;
  for (let i = nA - 1; i >= 0; i--) if (vals[0]?.[i] != null) { li = i; break; }
  const fcIdx = fcPts.map((p) => idx.get(p.label) as number);
  const fcLine = li >= 0 && fcPts.length && kind !== 'bar'
    ? [{ x: xAt(li), v: vals[0][li] as number, lo: vals[0][li] as number, hi: vals[0][li] as number }, ...fcPts.map((p, k) => ({ x: xAt(fcIdx[k]), v: p.value, lo: p.low, hi: p.high }))]
    : [];

  const barW = (ns: number) => clamp((band * 0.78 - (ns - 1) * 2) / ns, 2, stacked ? 32 : 28);

  const tipFor = (i: number) => {
    const label = cats[i];
    const isFc = i >= nA;
    const f = fcPts.find((p) => p.label === label);
    const an = (chart.anomalies ?? []).filter((a) => a.label === label);
    return (
      <>
        <b>{fmtLabel(label, true)}</b>
        {series.map((s, si) => {
          const v = vals[si][i];
          if (v == null) return null;
          const note = s.points.find((p) => p.label === label)?.note;
          return (
            <div key={si}>
              <div className="row"><span><Swatch i={si} />{series.length > 1 ? s.name : 'Value'}</span><span>{fmtWithUnit(v, unit)}</span></div>
              {note && <div className="sm">{note}</div>}
            </div>
          );
        })}
        {isFc && f && (
          <>
            <div className="row"><span><Swatch i={0} />Estimate</span><span>{fmtWithUnit(f.value, unit)}</span></div>
            <div className="sm">Likely between {fmtNum(f.low, unit)} and {fmtWithUnit(f.high, unit)}</div>
          </>
        )}
        {an.map((a, k) => <div key={k} className="bad">Unusual: {a.reason}</div>)}
      </>
    );
  };

  const gridLines = ticks.map((t) => (
    <g key={t}>
      <line x1={L} x2={L + plotW} y1={yAt(t)} y2={yAt(t)} stroke="var(--cv-grid)" strokeWidth={t === 0 ? 1.5 : 1} />
      <text className="cv-axis" x={L - 6} y={yAt(t) + 4} textAnchor="end">{fmtNum(t, unit, true)}</text>
    </g>
  ));

  const xLabels = cats.map((c, i) => (i % every === 0 ? (
    <text key={c} className="cv-axis" x={xAt(i)} y={H - 6} textAnchor={xAt(i) > w - 26 ? 'end' : 'middle'} fontStyle={i >= nA ? 'italic' : undefined}>{fmtLabel(c)}</text>
  ) : null));

  const hx = hov != null ? xAt(hov) : 0;

  return (
    <div style={{ position: 'relative' }} onPointerLeave={() => setHov(null)}>
      <svg className="cv-svg" width={w} height={H} role="img" aria-label={`${chart.title}. ${chart.subtitle ?? ''}`} style={{ display: 'block', touchAction: 'pan-y' }}>
        {gridLines}
        {xLabels}

        {kind === 'bar' && hov != null && <rect x={L + band * hov} y={T} width={band} height={plotH} fill="var(--cv-text)" opacity={0.07} />}

        {/* area fills */}
        {kind === 'area' && !stacked && vals.map((arr, si) => {
          const pts: [number, number][] = [];
          for (let i = 0; i < nA; i++) if (arr[i] != null) pts.push([xAt(i), yAt(arr[i] as number)]);
          if (pts.length < 2) return null;
          const d = `M${pts[0][0]},${y0}` + pts.map((p) => `L${p[0]},${p[1]}`).join('') + `L${pts[pts.length - 1][0]},${y0}Z`;
          return <path key={si} d={d} style={{ fill: colorVar(si) }} opacity={0.18} />;
        })}
        {kind === 'area' && stacked && [...vals.keys()].reverse().map((si) => {
          const up: string[] = [], dn: string[] = [];
          for (let i = 0; i < nA; i++) {
            up.push(`${xAt(i)},${yAt(cum[si][i])}`);
            dn.unshift(`${xAt(i)},${yAt(si ? cum[si - 1][i] : 0)}`);
          }
          return <polygon key={si} points={[...up, ...dn].join(' ')} style={{ fill: colorVar(si), stroke: 'var(--cv-surface)' }} strokeWidth={1.5} opacity={0.9} />;
        })}

        {/* lines */}
        {(kind === 'line' || (kind === 'area' && !stacked)) && vals.map((arr, si) => (
          <path key={si} d={linePath(arr)} fill="none" style={{ stroke: colorVar(si) }} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {(kind === 'line' || kind === 'area') && nA <= 14 && !stacked && vals.map((arr, si) => arr.slice(0, nA).map((v, i) => (
          v == null ? null : <circle key={`${si}-${i}`} cx={xAt(i)} cy={yAt(v)} r={3} style={{ fill: colorVar(si), stroke: 'var(--cv-surface)' }} strokeWidth={1.5} />
        )))}

        {/* bars */}
        {kind === 'bar' && !stacked && vals.map((arr, si) => {
          const ns = vals.length, bw = barW(ns), gw = ns * bw + (ns - 1) * 2;
          return arr.map((v, i) => {
            if (v == null || i >= nA) return null;
            const x = xAt(i) - gw / 2 + si * (bw + 2);
            const yy = Math.min(yAt(v), y0), h = Math.max(Math.abs(yAt(v) - y0), 1);
            return v >= 0
              ? <path key={`${si}-${i}`} d={barPath(x, yy, bw, h, 4)} style={{ fill: colorVar(si) }} />
              : <rect key={`${si}-${i}`} x={x} y={yy} width={bw} height={h} style={{ fill: colorVar(si) }} />;
          });
        })}
        {kind === 'bar' && stacked && cats.map((_, i) => {
          if (i >= nA) return null;
          const bw = barW(1);
          let top = -1;
          vals.forEach((arr, si) => { if ((arr[i] ?? 0) > 0) top = si; });
          return vals.map((arr, si) => {
            const v = arr[i] ?? 0;
            if (v <= 0) return null;
            const yTop = yAt(cum[si][i]), yBot = yAt(si ? cum[si - 1][i] : 0);
            const x = xAt(i) - bw / 2, h = Math.max(yBot - yTop, 1);
            return si === top
              ? <path key={`${si}-${i}`} d={barPath(x, yTop, bw, h, 4)} style={{ fill: colorVar(si), stroke: 'var(--cv-surface)' }} strokeWidth={1.5} />
              : <rect key={`${si}-${i}`} x={x} y={yTop} width={bw} height={h} style={{ fill: colorVar(si), stroke: 'var(--cv-surface)' }} strokeWidth={1.5} />;
          });
        })}

        {/* forecast: dashed continuation, shaded low-high band, label */}
        {fcLine.length > 1 && (
          <g>
            <line x1={fcLine[0].x} x2={fcLine[0].x} y1={T} y2={T + plotH} stroke="var(--cv-muted)" strokeDasharray="2 3" opacity={0.6} />
            <polygon
              points={[...fcLine.map((p) => `${p.x},${yAt(p.hi)}`), ...[...fcLine].reverse().map((p) => `${p.x},${yAt(p.lo)}`)].join(' ')}
              style={{ fill: colorVar(0) }} opacity={0.16}
            />
            <path d={fcLine.map((p, k) => `${k ? 'L' : 'M'}${p.x},${yAt(p.v)}`).join('')} fill="none" style={{ stroke: colorVar(0) }} strokeWidth={2} strokeDasharray="6 4" />
            {fcLine.slice(1).map((p, k) => <circle key={k} cx={p.x} cy={yAt(p.v)} r={3} style={{ stroke: colorVar(0), fill: 'var(--cv-surface)' }} strokeWidth={1.5} />)}
            <text className="cv-lab" fontStyle="italic" x={Math.min(fcLine[1].x, L + plotW - 4)} y={T + 9} textAnchor={fcLine[1].x > L + plotW * 0.8 ? 'end' : 'start'}>Estimate</text>
          </g>
        )}
        {kind === 'bar' && fcPts.map((p, k) => {
          const i = fcIdx[k], bw = barW(1), x = xAt(i) - bw / 2;
          const yy = Math.min(yAt(p.value), y0), h = Math.max(Math.abs(yAt(p.value) - y0), 1);
          return (
            <g key={k}>
              <rect x={x} y={yy} width={bw} height={h} style={{ fill: colorVar(0), stroke: colorVar(0) }} opacity={0.3} strokeDasharray="4 3" strokeWidth={1.5} />
              <line x1={xAt(i)} x2={xAt(i)} y1={yAt(p.high)} y2={yAt(p.low)} stroke="var(--cv-text2)" strokeWidth={1.5} />
              {k === 0 && <text className="cv-lab" fontStyle="italic" x={xAt(i)} y={T + 9} textAnchor="middle">Estimate</text>}
            </g>
          );
        })}

        {/* anomalies */}
        {(chart.anomalies ?? []).map((a, k) => {
          const i = idx.get(a.label);
          if (i == null) return null;
          let si = vals.findIndex((arr) => arr[i] === a.value);
          if (si < 0) si = 0;
          const yy = yAt(stacked ? cum[si][i] : a.value);
          return (
            <g key={k}>
              <circle cx={xAt(i)} cy={yy} r={7} fill="none" stroke="var(--cv-bad)" strokeWidth={2} />
              <circle cx={xAt(i)} cy={yy} r={3} style={{ fill: 'var(--cv-bad)', stroke: 'var(--cv-surface)' }} strokeWidth={1.5} />
            </g>
          );
        })}

        {/* hover marker */}
        {hov != null && kind !== 'bar' && (
          <g>
            <line x1={hx} x2={hx} y1={T} y2={T + plotH} stroke="var(--cv-muted)" strokeWidth={1} />
            {vals.map((arr, si) => arr[hov] == null ? null : (
              <circle key={si} cx={hx} cy={yAt(stacked ? cum[si][hov] : (arr[hov] as number))} r={4.5} style={{ fill: colorVar(si), stroke: 'var(--cv-surface)' }} strokeWidth={2} />
            ))}
          </g>
        )}

        <rect x={L} y={T} width={plotW} height={plotH} fill="transparent" onPointerMove={onMove} onPointerDown={onMove} />
      </svg>
      {hov != null && <Tip x={hx} y={T} w={w}>{tipFor(hov)}</Tip>}
    </div>
  );
};

// ---------------------------------------------------------------- horizontal bars
const HBars: React.FC<PlotProps> = ({ chart, w, compact }) => {
  const [hov, setHov] = useState<number | null>(null);
  const unit = chart.unit;
  const series = chart.series.filter((s) => s.points.length > 0);
  const labels: string[] = [];
  series.forEach((s) => s.points.forEach((p) => { if (!labels.includes(p.label)) labels.push(p.label); }));
  const ns = series.length;
  const sub = compact ? 11 : 14;
  const rowH = Math.max(compact ? 24 : 28, ns * (sub + 2) + 8);
  const T = 4, B = 4, H = T + labels.length * rowH + B;
  const maxV = Math.max(1, ...series.flatMap((s) => s.points.map((p) => p.value)));
  const maxLen = Math.max(...labels.map((l) => l.length));
  const LW = Math.min(w * 0.42, maxLen * 6.4 + 10);
  const chars = Math.max(4, Math.floor((LW - 8) / 6.2));
  const VW = 46;
  const plotW = Math.max(30, w - LW - VW);
  return (
    <div style={{ position: 'relative' }} onPointerLeave={() => setHov(null)}>
      <svg className="cv-svg" width={w} height={H} role="img" aria-label={`${chart.title}. ${chart.subtitle ?? ''}`} style={{ display: 'block', touchAction: 'pan-y' }}>
        {labels.map((l, i) => {
          const y = T + i * rowH;
          return (
            <g key={l} onPointerMove={() => setHov(i)} onPointerDown={() => setHov(i)}>
              <rect x={0} y={y} width={w} height={rowH} fill={hov === i ? 'var(--cv-text)' : 'transparent'} opacity={hov === i ? 0.07 : 1} />
              <text className="cv-lab" x={LW - 8} y={y + rowH / 2 + 4} textAnchor="end">{truncate(l, chars)}</text>
              {series.map((s, si) => {
                const p = s.points.find((q) => q.label === l);
                if (!p) return null;
                const bh = Math.min(sub, rowH - 8);
                const by = y + (rowH - (ns * (bh + 2) - 2)) / 2 + si * (bh + 2);
                const bw = Math.max(5, (Math.max(p.value, 0) / maxV) * plotW);
                return (
                  <g key={si}>
                    <path d={`M${LW},${by}L${LW + bw - 4},${by}Q${LW + bw},${by} ${LW + bw},${by + 4}L${LW + bw},${by + bh - 4}Q${LW + bw},${by + bh} ${LW + bw - 4},${by + bh}L${LW},${by + bh}Z`} style={{ fill: colorVar(si) }} />
                    <text className="cv-lab" x={LW + bw + 5} y={by + bh / 2 + 4}>{fmtNum(p.value, unit, true)}</text>
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
      {hov != null && (
        <Tip x={Math.min(w * 0.5, LW + 20)} y={T + hov * rowH + rowH} w={w}>
          <b>{labels[hov]}</b>
          {series.map((s, si) => {
            const p = s.points.find((q) => q.label === labels[hov]);
            return p ? (
              <div key={si}>
                <div className="row"><span><Swatch i={si} />{ns > 1 ? s.name : 'Value'}</span><span>{fmtWithUnit(p.value, unit)}</span></div>
                {p.note && <div className="sm">{p.note}</div>}
              </div>
            ) : null;
          })}
        </Tip>
      )}
    </div>
  );
};

// ---------------------------------------------------------------- pie / donut
const Pie: React.FC<PlotProps> = ({ chart, w, compact }) => {
  const [hov, setHov] = useState<number | null>(null);
  const unit = chart.unit;
  const raw = (chart.series[0]?.points ?? []).filter((p) => p.value > 0);
  // More than 8 slices: the smallest fold into "Other" (a 9th colour is never invented).
  const folded = raw.length > 8;
  const slices = folded
    ? [...raw.slice(0, 7), { label: 'Other', value: raw.slice(7).reduce((a, p) => a + p.value, 0), note: `${raw.length - 7} smaller groups` } as { label: string; value: number; note?: string }]
    : raw;
  const total = slices.reduce((a, p) => a + p.value, 0);
  const size = Math.min(compact ? 150 : 200, Math.max(120, w - 20));
  const r = size / 2 - 4, cx = size / 2, cy = size / 2;
  const inner = chart.type === 'donut' ? r * 0.6 : 0;
  let acc = 0;
  const arcs = slices.map((p, i) => {
    const a0 = (acc / total) * Math.PI * 2 - Math.PI / 2;
    acc += p.value;
    const a1 = (acc / total) * Math.PI * 2 - Math.PI / 2;
    const big = a1 - a0 > Math.PI ? 1 : 0;
    const pt = (rad: number, a: number) => `${cx + rad * Math.cos(a)},${cy + rad * Math.sin(a)}`;
    let d: string;
    if (slices.length === 1) {
      d = inner
        ? `M${cx - r},${cy}A${r},${r} 0 1 1 ${cx + r},${cy}A${r},${r} 0 1 1 ${cx - r},${cy}ZM${cx - inner},${cy}A${inner},${inner} 0 1 0 ${cx + inner},${cy}A${inner},${inner} 0 1 0 ${cx - inner},${cy}Z`
        : `M${cx - r},${cy}A${r},${r} 0 1 1 ${cx + r},${cy}A${r},${r} 0 1 1 ${cx - r},${cy}Z`;
    } else if (inner) {
      d = `M${pt(r, a0)}A${r},${r} 0 ${big} 1 ${pt(r, a1)}L${pt(inner, a1)}A${inner},${inner} 0 ${big} 0 ${pt(inner, a0)}Z`;
    } else {
      d = `M${cx},${cy}L${pt(r, a0)}A${r},${r} 0 ${big} 1 ${pt(r, a1)}Z`;
    }
    return { d, p, i, isOther: folded && i === slices.length - 1 };
  });
  const pct = (v: number) => `${+((v / total) * 100).toFixed(1)}%`;
  return (
    <div className="cv-pie">
      <div style={{ position: 'relative', width: size, height: size, flex: 'none' }} onPointerLeave={() => setHov(null)}>
        <svg className="cv-svg" width={size} height={size} role="img" aria-label={`${chart.title}. ${chart.subtitle ?? ''}`}>
          {arcs.map((a) => (
            <path
              key={a.i} d={a.d} fillRule="evenodd"
              style={{ fill: a.isOther ? 'var(--cv-other)' : colorVar(a.i), stroke: 'var(--cv-surface)' }} strokeWidth={2}
              opacity={hov == null || hov === a.i ? 1 : 0.55}
              onPointerEnter={() => setHov(a.i)} onPointerDown={() => setHov(a.i)}
            />
          ))}
          {inner > 0 && (
            <>
              <text x={cx} y={cy - 2} textAnchor="middle" style={{ fill: 'var(--cv-text)', fontSize: 20, fontWeight: 800 }}>
                {hov != null ? fmtNum(slices[hov].value, unit, true) : fmtNum(total, unit, true)}
              </text>
              <text x={cx} y={cy + 14} textAnchor="middle" className="cv-axis">{hov != null ? truncate(slices[hov].label, 14) : 'Total'}</text>
            </>
          )}
        </svg>
        {hov != null && inner === 0 && (
          <Tip x={size / 2} y={4} w={size}>
            <b>{slices[hov].label}</b>
            <div className="row"><span><Swatch i={hov} other={arcs[hov].isOther} />Value</span><span>{fmtWithUnit(slices[hov].value, unit)}</span></div>
            <div className="sm">{pct(slices[hov].value)} of the total</div>
          </Tip>
        )}
      </div>
      <ul className="cv-pl">
        {arcs.map((a) => (
          <li key={a.i} className={hov === a.i ? 'on' : ''} onPointerEnter={() => setHov(a.i)} onPointerLeave={() => setHov(null)} title={a.p.note}>
            <Swatch i={a.i} other={a.isOther} />
            <span className="nm">{a.p.label}</span>
            <span className="vl">{fmtNum(a.p.value, unit, true)}</span>
            <span style={{ width: 44, textAlign: 'right', color: 'var(--cv-muted)' }}>{pct(a.p.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

// ---------------------------------------------------------------- stat tiles and table
const TONE_TEXT = { good: 'Good', bad: 'Needs attention', neutral: '' } as const;
const StatTiles: React.FC<{ chart: ApiInsightsChart }> = ({ chart }) => {
  const stats = chart.stats?.length
    ? chart.stats
    : (chart.series[0]?.points ?? []).map((p) => ({ label: p.label, value: fmtNum(p.value, chart.unit), hint: p.note, tone: 'neutral' as const }));
  return (
    <div className="cv-stats">
      {stats.map((s, i) => (
        <div key={i} className="cv-stat">
          <div className="l">{s.label}</div>
          <div className="v">{s.value}</div>
          {s.hint && <div className="h">{s.hint}</div>}
          {s.tone && s.tone !== 'neutral' && (
            <span className={`cv-tone ${s.tone}`}>{s.tone === 'good' ? '✓ ' : '! '}{TONE_TEXT[s.tone]}</span>
          )}
        </div>
      ))}
    </div>
  );
};

const DataTable: React.FC<{ chart: ApiInsightsChart }> = ({ chart }) => {
  const { columns, rows } = tableOf(chart);
  if (!columns.length) return <div className="cv-foot">No rows to show.</div>;
  return (
    <div className="cv-tabwrap">
      <table className="cv-tab">
        <thead><tr>{columns.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j} className={j > 0 && /^[\d.,%\s()–-]/.test(c) ? 'n' : ''}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

// ---------------------------------------------------------------- the card
export const ChartView: React.FC<{ chart: ApiInsightsChart; compact?: boolean }> = ({ chart: rawChart, compact = false }) => {
  // The server used to send "points": null for a chart with no data; read that as an empty list so one empty chart
  // can never take the whole page down.
  const chart = useMemo<ApiInsightsChart>(() => ({
    ...rawChart,
    series: (rawChart.series ?? []).map((s) => ({ ...s, points: s.points ?? [] })),
    insights: rawChart.insights ?? [],
    forecast: rawChart.forecast ? { ...rawChart.forecast, points: rawChart.forecast.points ?? [] } : rawChart.forecast,
  }), [rawChart]);
  useChartCss();
  const [asTable, setAsTable] = useState(false);
  const [csvError, setCsvError] = useState('');
  const [w, setW] = useState(320);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setW(Math.max(120, Math.floor(el.clientWidth)));
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [asTable]);

  const isTable = chart.type === 'table';
  const isStat = chart.type === 'stat';
  const hasData = !!chart.series?.some((s) => s.points.length > 0);
  const plotType = !isTable && !isStat;
  const showTable = isTable || asTable;
  const multi = (chart.series?.length ?? 0) > 1;

  const download = () => {
    setCsvError('');
    try {
      const { columns, rows } = tableOf(chart, true);
      downloadCsv(chart.title, toCsv(columns, rows));
    } catch {
      setCsvError('Could not create the file. Please try again.');
    }
  };

  let when = '';
  try {
    when = new Date(chart.generated_at).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    if (when.includes('Invalid')) when = '';
  } catch { when = ''; }

  const legend: { key: string; node: React.ReactNode }[] = [];
  if (plotType && multi && chart.type !== 'pie' && chart.type !== 'donut') {
    chart.series.forEach((s, i) => legend.push({ key: s.name, node: <><Swatch i={i} />{s.name}</> }));
  }
  if (plotType && chart.forecast?.points?.length && chart.type !== 'pie' && chart.type !== 'donut') {
    legend.push({ key: '__fc', node: <><svg width="18" height="8"><line x1="0" y1="4" x2="18" y2="4" stroke="var(--cv-text2)" strokeWidth="2" strokeDasharray="4 3" /></svg>Estimate</> });
  }
  if (plotType && chart.anomalies?.length) {
    legend.push({ key: '__an', node: <><svg width="14" height="14"><circle cx="7" cy="7" r="5" fill="none" stroke="var(--cv-bad)" strokeWidth="2" /><circle cx="7" cy="7" r="2" fill="var(--cv-bad)" /></svg>Unusual point</> });
  }

  return (
    <section className={`cv-root ${compact ? 'cv-compact' : ''}`} aria-label={chart.title}>
      <h4 className="cv-title">{chart.title}</h4>
      {chart.subtitle && <p className="cv-sub">{chart.subtitle}</p>}

      <div ref={box} style={{ minWidth: 0 }}>
        {isStat && !showTable && <StatTiles chart={chart} />}
        {showTable && <DataTable chart={chart} />}
        {plotType && !showTable && (hasData ? (
          <>
            {legend.length > 0 && <div className="cv-legend">{legend.map((l) => <span key={l.key}>{l.node}</span>)}</div>}
            {chart.type === 'hbar' ? <HBars chart={chart} w={w} compact={compact} />
              : chart.type === 'pie' || chart.type === 'donut' ? <Pie chart={chart} w={w} compact={compact} />
              : <Cartesian chart={chart} w={w} compact={compact} />}
          </>
        ) : (
          <div className="cv-foot" style={{ padding: '24px 0', textAlign: 'center', fontSize: 13 }}>No data for this period yet.</div>
        ))}
      </div>

      {chart.forecast && plotType && (
        <div className="cv-fc">
          <b>Estimate</b> · confidence {chart.forecast.confidence}. {chart.forecast.note}
          {!compact && chart.forecast.method && <div className="cv-foot">Method: {chart.forecast.method}</div>}
        </div>
      )}

      {chart.insights?.length > 0 && (
        <ul className="cv-ins">{chart.insights.map((s, i) => <li key={i}>{s}</li>)}</ul>
      )}

      <div className="cv-acts">
        {!isTable && (hasData || !!chart.stats?.length) && (
          <button type="button" className="cv-btn" onClick={() => setAsTable((v) => !v)}>{asTable ? 'Show as chart' : 'Show as table'}</button>
        )}
        <button type="button" className="cv-btn" onClick={download}>Download CSV</button>
      </div>
      {csvError && <div className="cv-err" role="alert">{csvError}</div>}
      {!compact && when && <div className="cv-foot">Updated {when}{chart.cached ? ' (saved copy, refreshes about every 90 seconds)' : ''}</div>}
    </section>
  );
};

export default ChartView;
