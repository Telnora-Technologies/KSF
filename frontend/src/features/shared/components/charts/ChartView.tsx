import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View, LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../../../../theme/useAppTheme';
import type { AppTheme } from '../../../../theme/useAppTheme';
import type { Chart } from '../../../../types';
import {
  barPathH, barPathV, categoryLabels, chartShareText, chartTable, formatTick, formatValue, longLabel,
  niceScale, seriesColor, shortLabel, slicePath, valueAt,
} from './chartUtils';

// Renders any Chart from the Insights contract (INSIGHTS_CONTRACT.md) with react-native-svg only.
//  line / area : thin lines, tap anywhere to read the nearest point; forecast = dashed continuation + shaded range
//  bar / hbar  : grouped or stacked, 4px rounded data ends, 2px gap between fills, tap a bar to read it
//  pie / donut : tap a slice (or a legend row); the legend always lists every slice with its share
//  stat        : tiles (tone is shown with an icon and a word, never colour alone)
//  table       : the rows as given; every other chart can also be shown as a table
// Text always wears theme text colours; series colours are only on the marks and legend swatches.

type Props = { chart: Chart; compact?: boolean };
type Sel = { cat: number; ser: number } | null;

const MAX_ROWS_COMPACT = 6;

const ChartView: React.FC<Props> = ({ chart: rawChart, compact = false }) => {
  // The server used to send "points": null for a chart with no data; read that as an empty list.
  const chart = useMemo<Chart>(() => ({
    ...rawChart,
    series: (rawChart.series ?? []).map((s) => ({ ...s, points: s.points ?? [] })),
    insights: rawChart.insights ?? [],
    forecast: rawChart.forecast ? { ...rawChart.forecast, points: rawChart.forecast.points ?? [] } : rawChart.forecast,
  }), [rawChart]);
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [width, setWidth] = useState(300);
  const [asTable, setAsTable] = useState(false);
  const [sel, setSel] = useState<Sel>(null);
  const [sliceSel, setSliceSel] = useState<number | null>(null);

  useEffect(() => { setSel(null); setSliceSel(null); setAsTable(false); }, [chart.id, chart.generated_at]);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 0 && Math.abs(w - width) > 1) setWidth(w);
  };

  const share = async () => {
    try { await Share.share({ title: chart.title, message: chartShareText(chart) }); } catch { /* user closed the sheet */ }
  };

  const isPie = chart.type === 'pie' || chart.type === 'donut';
  const hasData = chart.type === 'table' || chart.type === 'stat' || chart.series.some((s) => s.points.length > 0);
  const canTable = chart.type !== 'table' && hasData;

  return (
    <View style={styles.card} onLayout={onLayout} accessibilityLabel={`Chart: ${chart.title}`}>
      <View style={styles.headRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{chart.title}</Text>
          {chart.subtitle ? <Text style={styles.subtitle}>{chart.subtitle}</Text> : null}
        </View>
        {hasData ? (
          <TouchableOpacity onPress={share} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel="Share this chart">
            <Ionicons name="share-outline" size={20} color={theme.colors.primary} />
          </TouchableOpacity>
        ) : null}
      </View>

      {!hasData ? (
        <Text style={styles.empty}>No data for this period yet.</Text>
      ) : asTable ? (
        <TableBlock data={chartTable(chart)} theme={theme} styles={styles} limit={compact ? MAX_ROWS_COMPACT : undefined} />
      ) : chart.type === 'stat' ? (
        <StatTiles chart={chart} theme={theme} styles={styles} />
      ) : chart.type === 'table' ? (
        <TableBlock data={chartTable(chart)} theme={theme} styles={styles} limit={compact ? MAX_ROWS_COMPACT : undefined} />
      ) : isPie ? (
        <PieBlock chart={chart} width={width - 24} compact={compact} sel={sliceSel} onSel={setSliceSel} theme={theme} styles={styles} />
      ) : chart.type === 'hbar' ? (
        <HBarBlock chart={chart} width={width - 24} compact={compact} sel={sel} onSel={setSel} theme={theme} styles={styles} />
      ) : (
        <CartesianBlock chart={chart} width={width - 24} compact={compact} sel={sel} onSel={setSel} theme={theme} styles={styles} />
      )}

      {hasData && !asTable && chart.series.length >= 2 && !isPie && chart.type !== 'stat' && chart.type !== 'table' ? (
        <View style={styles.legend}>
          {chart.series.map((s, i) => (
            <View key={s.name + i} style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: seriesColor(i, theme.isDark) }]} />
              <Text style={styles.legendText}>{s.name}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {chart.forecast && !asTable && (chart.type === 'line' || chart.type === 'area' || chart.type === 'bar') ? (
        <View style={styles.fcBox}>
          <View style={styles.fcHead}>
            <View style={styles.estimateTag}><Text style={styles.estimateTagText}>Estimate</Text></View>
            <Text style={styles.fcConf}>{chart.forecast.confidence} confidence</Text>
          </View>
          <Text style={styles.fcNote}>{chart.forecast.note}</Text>
        </View>
      ) : null}

      {chart.anomalies?.length && !asTable ? (
        <View style={styles.block}>
          {chart.anomalies.slice(0, compact ? 2 : 6).map((a, i) => (
            <View key={a.label + i} style={styles.anomRow}>
              <Ionicons name="warning" size={15} color={theme.colors.warning} style={{ marginTop: 2 }} />
              <Text style={styles.anomText}>
                <Text style={styles.bold}>{longLabel(a.label)}: {formatValue(a.value, chart.unit)}. </Text>
                {a.reason}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {chart.insights?.length ? (
        <View style={styles.block}>
          {chart.insights.slice(0, compact ? 2 : chart.insights.length).map((s, i) => (
            <View key={i} style={styles.insightRow}>
              <View style={styles.bullet} />
              <Text style={styles.insightText}>{s}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {canTable ? (
        <TouchableOpacity onPress={() => setAsTable((v) => !v)} style={styles.toggle} accessibilityRole="button" accessibilityLabel={asTable ? 'Show as chart' : 'Show as table'}>
          <Ionicons name={asTable ? 'bar-chart-outline' : 'grid-outline'} size={16} color={theme.colors.primary} />
          <Text style={styles.toggleText}>{asTable ? 'Show as chart' : 'Show as table'}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

type BlockProps = { theme: AppTheme; styles: ReturnType<typeof createStyles> };

// ---------------------------------------------------------------------------------------------
// Line / area / bar (vertical, grouped or stacked), with forecast and anomalies
// ---------------------------------------------------------------------------------------------
const CartesianBlock: React.FC<BlockProps & { chart: Chart; width: number; compact: boolean; sel: Sel; onSel: (s: Sel) => void }> = ({ chart, width, compact, sel, onSel, theme, styles }) => {
  const isBar = chart.type === 'bar';
  const isArea = chart.type === 'area';
  const stacked = !!chart.stacked && chart.series.length > 1;
  const H = compact ? 170 : 230;
  const padL = 40, padR = 10, padT = 14, padB = 26;
  const plotW = Math.max(60, width - padL - padR);
  const plotH = H - padT - padB;

  const actual = categoryLabels(chart);
  const fc = chart.forecast?.points ?? [];
  const labels = [...actual, ...fc.map((p) => p.label).filter((l) => !actual.includes(l))];
  const n = labels.length;
  const ink = theme.colors.textSecondary;
  const grid = theme.colors.border;
  const surface = theme.colors.card;

  // value domain
  let lo = 0, hi = 0;
  actual.forEach((l) => {
    if (stacked) {
      let pos = 0, neg = 0;
      chart.series.forEach((_, si) => { const v = valueAt(chart, si, l) ?? 0; if (v >= 0) pos += v; else neg += v; });
      hi = Math.max(hi, pos); lo = Math.min(lo, neg);
    } else {
      chart.series.forEach((_, si) => { const v = valueAt(chart, si, l); if (v !== null) { hi = Math.max(hi, v); lo = Math.min(lo, v); } });
    }
  });
  fc.forEach((p) => { hi = Math.max(hi, p.high, p.value); lo = Math.min(lo, p.low, p.value); });
  const scale = niceScale(lo, hi, compact ? 3 : 4);
  const yOf = (v: number) => padT + plotH - ((v - scale.min) / (scale.max - scale.min)) * plotH;
  const y0 = yOf(0);

  const band = plotW / Math.max(1, n);
  const xLine = (i: number) => (n === 1 ? padL + plotW / 2 : padL + (i * plotW) / (n - 1));
  const xCenter = (i: number) => padL + band * i + band / 2;
  const xAt = (i: number) => (isBar ? xCenter(i) : xLine(i));

  const maxLabels = Math.max(2, Math.floor(plotW / 46));
  const every = Math.max(1, Math.ceil(n / maxLabels));

  const anomalyByLabel = new Map((chart.anomalies ?? []).map((a) => [a.label, a]));

  const onPress = (e: any) => {
    const x = e.nativeEvent.locationX as number;
    if (n === 0) return;
    let cat: number, ser = 0;
    if (isBar) {
      cat = Math.min(n - 1, Math.max(0, Math.floor((x - padL) / band)));
      if (!stacked && chart.series.length > 1) {
        const inner = band - 4;
        const gw = inner / chart.series.length;
        ser = Math.min(chart.series.length - 1, Math.max(0, Math.floor((x - padL - band * cat - 2) / gw)));
      }
    } else {
      const step = n === 1 ? 1 : plotW / (n - 1);
      cat = Math.min(n - 1, Math.max(0, Math.round((x - padL) / step)));
    }
    onSel(sel && sel.cat === cat && sel.ser === ser ? null : { cat, ser });
  };

  // paths for line / area
  const linePath = (si: number) => {
    let d = '';
    actual.forEach((l, i) => {
      const v = valueAt(chart, si, l);
      if (v === null) return;
      d += `${d ? 'L' : 'M'}${xLine(i)} ${yOf(v)} `;
    });
    return d;
  };
  const cum: number[][] = []; // stacked area tops per series
  if (isArea && stacked) {
    const run = actual.map(() => 0);
    chart.series.forEach((_, si) => {
      actual.forEach((l, i) => { run[i] += valueAt(chart, si, l) ?? 0; });
      cum.push([...run]);
    });
  }

  const selLabel = sel ? labels[sel.cat] : undefined;
  const selFc = selLabel ? fc.find((p) => p.label === selLabel) : undefined;
  const selAnom = selLabel ? anomalyByLabel.get(selLabel) : undefined;

  const lastActual = actual.length - 1;
  const fcStartIdx = actual.length;

  return (
    <View>
      {chart.unit ? <Text style={styles.axisUnit}>{chart.unit}</Text> : null}
      <Pressable onPress={onPress} accessibilityRole="image" accessibilityLabel={`${chart.title}. Tap to read a value.`}>
        <Svg width={width} height={H} pointerEvents="none">
          {scale.ticks.map((t) => (
            <G key={t}>
              <Line x1={padL} x2={padL + plotW} y1={yOf(t)} y2={yOf(t)} stroke={grid} strokeWidth={t === 0 ? 1.2 : 0.6} opacity={t === 0 ? 0.9 : 0.6} />
              <SvgText x={padL - 6} y={yOf(t) + 3.5} fontSize={10} fill={ink} textAnchor="end">{formatTick(t)}</SvgText>
            </G>
          ))}
          {labels.map((l, i) => (i % every === 0 ? (
            <SvgText key={l} x={xAt(i)} y={H - 8} fontSize={10} fill={ink} textAnchor="middle">{shortLabel(l, 7)}</SvgText>
          ) : null))}

          {/* selection crosshair for line / area */}
          {sel && !isBar ? <Line x1={xLine(sel.cat)} x2={xLine(sel.cat)} y1={padT} y2={padT + plotH} stroke={ink} strokeWidth={1} strokeDasharray="3,3" /> : null}

          {/* ---- bars ---- */}
          {isBar && actual.map((l, ci) => {
            const inner = band - 4;
            if (stacked) {
              let posTop = 0, negTop = 0;
              const lastPos = [...chart.series.keys()].reverse().find((si) => (valueAt(chart, si, l) ?? 0) > 0);
              return chart.series.map((_, si) => {
                const v = valueAt(chart, si, l) ?? 0;
                if (v === 0) return null;
                const from = v >= 0 ? posTop : negTop;
                const to = from + v;
                if (v >= 0) posTop = to; else negTop = to;
                const bw = Math.min(inner, 38);
                const bx = xCenter(ci) - bw / 2;
                return (
                  <Path key={`${l}-${si}`} d={barPathV(bx, yOf(from), yOf(to), bw, 4, si === lastPos)} fill={seriesColor(si, theme.isDark)} stroke={surface} strokeWidth={1.5} opacity={sel && sel.cat !== ci ? 0.55 : 1} />
                );
              });
            }
            const gw = inner / chart.series.length;
            return chart.series.map((_, si) => {
              const v = valueAt(chart, si, l);
              if (v === null) return null;
              const bw = Math.min(gw - 2, 34);
              const bx = padL + band * ci + 2 + gw * si + (gw - bw) / 2;
              const isSel = sel && sel.cat === ci && (chart.series.length === 1 || sel.ser === si);
              return (
                <Path key={`${l}-${si}`} d={barPathV(bx, y0, yOf(v), bw, 4)} fill={seriesColor(si, theme.isDark)} opacity={sel && !isSel ? 0.5 : 1} stroke={isSel ? theme.colors.text : 'none'} strokeWidth={isSel ? 1.5 : 0} />
              );
            });
          })}
          {/* forecast bars: pale, dashed outline, range whisker */}
          {isBar && fc.map((p, j) => {
            const ci = fcStartIdx + j;
            const bw = Math.min(band - 6, 34);
            const bx = xCenter(ci) - bw / 2;
            const c = seriesColor(0, theme.isDark);
            return (
              <G key={`fc${j}`}>
                <Path d={barPathV(bx, y0, yOf(p.value), bw, 4)} fill={c} fillOpacity={0.3} stroke={c} strokeWidth={1.2} strokeDasharray="3,2" />
                <Line x1={xCenter(ci)} x2={xCenter(ci)} y1={yOf(p.low)} y2={yOf(p.high)} stroke={ink} strokeWidth={1.2} />
                <Line x1={xCenter(ci) - 4} x2={xCenter(ci) + 4} y1={yOf(p.high)} y2={yOf(p.high)} stroke={ink} strokeWidth={1.2} />
                <Line x1={xCenter(ci) - 4} x2={xCenter(ci) + 4} y1={yOf(p.low)} y2={yOf(p.low)} stroke={ink} strokeWidth={1.2} />
              </G>
            );
          })}

          {/* ---- area fills ---- */}
          {isArea && chart.series.map((_, si) => {
            if (!actual.length) return null;
            const c = seriesColor(si, theme.isDark);
            if (stacked) {
              const top = cum[si];
              const bottom = si === 0 ? actual.map(() => 0) : cum[si - 1];
              let d = actual.map((_l, i) => `${i === 0 ? 'M' : 'L'}${xLine(i)} ${yOf(top[i])}`).join(' ');
              for (let i = actual.length - 1; i >= 0; i--) d += ` L${xLine(i)} ${yOf(bottom[i])}`;
              return <Path key={`a${si}`} d={`${d} Z`} fill={c} fillOpacity={0.35} stroke={surface} strokeWidth={1.5} />;
            }
            const pts = actual.map((l, i) => ({ i, v: valueAt(chart, si, l) })).filter((p) => p.v !== null) as { i: number; v: number }[];
            if (!pts.length) return null;
            const d = pts.map((p, k) => `${k === 0 ? 'M' : 'L'}${xLine(p.i)} ${yOf(p.v)}`).join(' ');
            return <Path key={`a${si}`} d={`${d} L${xLine(pts[pts.length - 1].i)} ${y0} L${xLine(pts[0].i)} ${y0} Z`} fill={c} fillOpacity={0.18} />;
          })}

          {/* ---- forecast band + dashed continuation (line / area) ---- */}
          {!isBar && fc.length > 0 && lastActual >= 0 ? (() => {
            const c = seriesColor(0, theme.isDark);
            const lastV = valueAt(chart, 0, actual[lastActual]);
            const start = lastV === null ? null : { x: xLine(lastActual), y: yOf(lastV) };
            const upper = fc.map((p, j) => `${xLine(fcStartIdx + j)} ${yOf(p.high)}`);
            const lower = fc.map((p, j) => `${xLine(fcStartIdx + j)} ${yOf(p.low)}`).reverse();
            const bandD = start
              ? `M${start.x} ${start.y} L${upper.join(' L')} L${lower.join(' L')} Z`
              : `M${upper.join(' L')} L${lower.join(' L')} Z`;
            const dash = (start ? `M${start.x} ${start.y} ` : 'M') + fc.map((p, j) => `${j === 0 && !start ? '' : 'L'}${xLine(fcStartIdx + j)} ${yOf(p.value)}`).join(' ');
            return (
              <G>
                <Path d={bandD} fill={c} fillOpacity={0.16} />
                <Path d={dash} stroke={c} strokeWidth={2} strokeDasharray="5,4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                <SvgText x={xLine(fcStartIdx)} y={padT - 3} fontSize={10} fontWeight="bold" fill={theme.colors.text}>Estimate</SvgText>
              </G>
            );
          })() : null}
          {isBar && fc.length > 0 ? <SvgText x={xCenter(fcStartIdx)} y={padT - 3} fontSize={10} fontWeight="bold" fill={theme.colors.text}>Estimate</SvgText> : null}

          {/* ---- lines ---- */}
          {!isBar && chart.series.map((s, si) => {
            const d = linePath(si);
            if (!d) return null;
            const c = seriesColor(si, theme.isDark);
            const dots = actual.length <= 20;
            return (
              <G key={`l${si}`}>
                <Path d={d} stroke={c} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                {dots ? actual.map((l, i) => {
                  const v = valueAt(chart, si, l);
                  if (v === null) return null;
                  return <Circle key={l} cx={xLine(i)} cy={yOf(v)} r={3} fill={c} stroke={surface} strokeWidth={1.5} />;
                }) : null}
              </G>
            );
          })}
          {/* selected-point markers */}
          {sel && !isBar ? chart.series.map((_, si) => {
            const l = labels[sel.cat];
            const v = valueAt(chart, si, l);
            const fp = fc.find((p) => p.label === l);
            const val = v !== null ? v : si === 0 && fp ? fp.value : null;
            if (val === null) return null;
            return <Circle key={`s${si}`} cx={xLine(sel.cat)} cy={yOf(val)} r={5.5} fill={seriesColor(si, theme.isDark)} stroke={surface} strokeWidth={2} />;
          }) : null}

          {/* ---- anomalies: ring + exclamation above the value ---- */}
          {actual.map((l, i) => {
            const a = anomalyByLabel.get(l);
            if (!a) return null;
            const x = xAt(i);
            const y = yOf(Math.max(a.value, 0));
            return (
              <G key={`an${l}`}>
                <Circle cx={x} cy={isBar ? y - 9 : yOf(a.value)} r={isBar ? 7 : 8} fill="none" stroke={theme.colors.warning} strokeWidth={2} />
                {isBar ? <SvgText x={x} y={y - 5.5} fontSize={10} fontWeight="bold" fill={theme.colors.text} textAnchor="middle">!</SvgText> : null}
              </G>
            );
          })}
        </Svg>
      </Pressable>

      <View style={styles.readout}>
        {sel && selLabel ? (
          <View>
            <Text style={styles.readoutTitle}>{longLabel(selLabel)}{selFc ? '  (estimate)' : ''}</Text>
            {selFc ? (
              <Text style={styles.readoutLine}>About {formatValue(selFc.value, chart.unit)}, likely between {formatValue(selFc.low, chart.unit)} and {formatValue(selFc.high, chart.unit)}</Text>
            ) : (
              chart.series.map((s, si) => {
                const v = valueAt(chart, si, selLabel);
                if (v === null) return null;
                return (
                  <View key={s.name + si} style={styles.readoutRow}>
                    <View style={[styles.swatch, { backgroundColor: seriesColor(si, theme.isDark) }]} />
                    <Text style={styles.readoutLine}>{chart.series.length > 1 ? `${s.name}: ` : ''}<Text style={styles.bold}>{formatValue(v, chart.unit)}</Text></Text>
                  </View>
                );
              })
            )}
            {(() => {
              const note = chart.series[0]?.points.find((p) => p.label === selLabel)?.note;
              return note ? <Text style={styles.readoutNote}>{note}</Text> : null;
            })()}
            {selAnom ? (
              <View style={styles.readoutRow}>
                <Ionicons name="warning" size={14} color={theme.colors.warning} />
                <Text style={styles.readoutLine}>{selAnom.reason}</Text>
              </View>
            ) : null}
          </View>
        ) : (
          <Text style={styles.hint}>{isBar ? 'Tap a bar to see its value' : 'Tap the chart to see a value'}</Text>
        )}
      </View>
    </View>
  );
};

// ---------------------------------------------------------------------------------------------
// Horizontal bars
// ---------------------------------------------------------------------------------------------
const HBarBlock: React.FC<BlockProps & { chart: Chart; width: number; compact: boolean; sel: Sel; onSel: (s: Sel) => void }> = ({ chart, width, compact, sel, onSel, theme, styles }) => {
  const labels = categoryLabels(chart);
  const shown = compact ? labels.slice(0, 8) : labels;
  const nSer = chart.series.length;
  const rowH = nSer > 1 ? 14 * nSer + 12 : 30;
  const H = Math.max(60, shown.length * rowH + 8);
  const labelW = Math.min(120, Math.max(70, width * 0.32));
  const padR = 56;
  const plotW = Math.max(40, width - labelW - padR);
  const max = Math.max(1, ...shown.flatMap((l) => chart.series.map((_, si) => valueAt(chart, si, l) ?? 0)));
  const scale = niceScale(0, max, 3);
  const xOf = (v: number) => labelW + (Math.max(0, v) / scale.max) * plotW;
  const ink = theme.colors.textSecondary;

  const onPress = (e: any) => {
    const y = e.nativeEvent.locationY as number;
    const cat = Math.min(shown.length - 1, Math.max(0, Math.floor((y - 4) / rowH)));
    const within = (y - 4 - cat * rowH) / rowH;
    const ser = nSer > 1 ? Math.min(nSer - 1, Math.max(0, Math.floor(within * nSer))) : 0;
    onSel(sel && sel.cat === cat && sel.ser === ser ? null : { cat, ser });
  };
  const selLabel = sel ? shown[sel.cat] : undefined;

  return (
    <View>
      {chart.unit ? <Text style={styles.axisUnit}>{chart.unit}</Text> : null}
      <Pressable onPress={onPress} accessibilityRole="image" accessibilityLabel={`${chart.title}. Tap a bar to read it.`}>
        <Svg width={width} height={H} pointerEvents="none">
          <Line x1={labelW} x2={labelW} y1={2} y2={H - 2} stroke={theme.colors.border} strokeWidth={1} />
          {shown.map((l, ci) => {
            const top = 4 + ci * rowH;
            const gh = (rowH - 10) / nSer;
            const bh = Math.min(16, gh - (nSer > 1 ? 2 : 0));
            return (
              <G key={l}>
                <SvgText x={labelW - 8} y={top + rowH / 2 + 1} fontSize={11} fill={theme.colors.text} textAnchor="end">{shortLabel(l, Math.floor(labelW / 6.2))}</SvgText>
                {chart.series.map((_, si) => {
                  const v = valueAt(chart, si, l);
                  if (v === null) return null;
                  const by = top + 5 + si * gh + (gh - bh) / 2;
                  const isSel = sel && sel.cat === ci && (nSer === 1 || sel.ser === si);
                  return (
                    <G key={si}>
                      <Path d={barPathH(labelW, by, xOf(v), bh, 4)} fill={seriesColor(si, theme.isDark)} opacity={sel && !isSel ? 0.5 : 1} stroke={isSel ? theme.colors.text : 'none'} strokeWidth={isSel ? 1.5 : 0} />
                      {nSer === 1 ? <SvgText x={xOf(v) + 6} y={by + bh / 2 + 3.5} fontSize={10.5} fill={ink}>{formatTick(v)}</SvgText> : null}
                    </G>
                  );
                })}
              </G>
            );
          })}
        </Svg>
      </Pressable>
      {compact && labels.length > shown.length ? <Text style={styles.hint}>+{labels.length - shown.length} more (open Insights to see all)</Text> : null}
      <View style={styles.readout}>
        {sel && selLabel ? (
          <View>
            <Text style={styles.readoutTitle}>{longLabel(selLabel)}</Text>
            {chart.series.map((s, si) => {
              const v = valueAt(chart, si, selLabel);
              if (v === null) return null;
              return (
                <View key={si} style={styles.readoutRow}>
                  <View style={[styles.swatch, { backgroundColor: seriesColor(si, theme.isDark) }]} />
                  <Text style={styles.readoutLine}>{nSer > 1 ? `${s.name}: ` : ''}<Text style={styles.bold}>{formatValue(v, chart.unit)}</Text></Text>
                </View>
              );
            })}
          </View>
        ) : (
          <Text style={styles.hint}>Tap a bar to see its value</Text>
        )}
      </View>
    </View>
  );
};

// ---------------------------------------------------------------------------------------------
// Pie / donut: ONE series, points are the slices. Legend rows double as the tap list.
// ---------------------------------------------------------------------------------------------
const PieBlock: React.FC<BlockProps & { chart: Chart; width: number; compact: boolean; sel: number | null; onSel: (i: number | null) => void }> = ({ chart, width, compact, sel, onSel, theme, styles }) => {
  const raw = (chart.series[0]?.points ?? []).filter((p) => p.value > 0);
  // more than 8 slices: fold the smallest into "Other" (a 9th colour is never generated)
  let slices = raw;
  if (raw.length > 8) {
    const sorted = [...raw].sort((a, b) => b.value - a.value);
    const rest = sorted.slice(7);
    slices = [...sorted.slice(0, 7), { label: 'Other', value: rest.reduce((a, p) => a + p.value, 0) }];
  }
  const total = slices.reduce((a, p) => a + p.value, 0);
  const size = Math.min(width, compact ? 170 : 210);
  const cx = size / 2, cy = size / 2;
  const rO = size / 2 - 6;
  const rI = chart.type === 'donut' ? rO * 0.6 : 0;
  let acc = -Math.PI / 2;
  const arcs = slices.map((p) => {
    const a0 = acc;
    const a1 = acc + (p.value / total) * Math.PI * 2;
    acc = a1;
    return { a0, a1 };
  });

  const onPress = (e: any) => {
    const x = (e.nativeEvent.locationX as number) - (width - size) / 2;
    const y = e.nativeEvent.locationY as number;
    const dx = x - cx, dy = y - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > rO + 4 || dist < rI) { onSel(null); return; }
    let ang = Math.atan2(dy, dx);
    if (ang < -Math.PI / 2) ang += Math.PI * 2;
    const idx = arcs.findIndex((a) => ang >= a.a0 && ang < a.a1);
    onSel(idx === sel ? null : idx >= 0 ? idx : null);
  };

  if (total <= 0) return <Text style={styles.empty}>No data for this period yet.</Text>;
  const s = sel !== null ? slices[sel] : null;

  return (
    <View>
      <View style={{ alignItems: 'center' }}>
        <Pressable onPress={onPress} accessibilityRole="image" accessibilityLabel={`${chart.title}. Tap a slice to read it.`}>
          <View style={{ width: size, height: size }}>
            <Svg width={size} height={size} pointerEvents="none">
              {slices.map((p, i) => (
                <Path key={p.label + i} d={slicePath(cx, cy, rO + (sel === i ? 3 : 0), rI, arcs[i].a0, arcs[i].a1)} fill={seriesColor(i, theme.isDark)} stroke={theme.colors.card} strokeWidth={2} opacity={sel !== null && sel !== i ? 0.55 : 1} />
              ))}
            </Svg>
            {chart.type === 'donut' ? (
              <View style={styles.donutCenter} pointerEvents="none">
                <Text style={styles.donutValue}>{s ? formatNumber0(s.value) : formatNumber0(total)}</Text>
                <Text style={styles.donutCaption}>{s ? `${Math.round((s.value / total) * 100)}%` : chart.unit || 'total'}</Text>
              </View>
            ) : null}
          </View>
        </Pressable>
      </View>
      <View style={{ marginTop: 8, gap: 2 }}>
        {slices.map((p, i) => (
          <TouchableOpacity key={p.label + i} onPress={() => onSel(sel === i ? null : i)} style={[styles.pieRow, sel === i && styles.pieRowOn]} accessibilityRole="button" accessibilityLabel={`${p.label}: ${formatValue(p.value, chart.unit)}`}>
            <View style={[styles.swatch, { backgroundColor: seriesColor(i, theme.isDark) }]} />
            <Text style={styles.pieLabel} numberOfLines={1}>{p.label}</Text>
            <Text style={styles.pieValue}>{formatValue(p.value, chart.unit)}  ·  {Math.round((p.value / total) * 100)}%</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

const formatNumber0 = (v: number) => formatValue(v);

// ---------------------------------------------------------------------------------------------
// Stat tiles
// ---------------------------------------------------------------------------------------------
const StatTiles: React.FC<BlockProps & { chart: Chart }> = ({ chart, theme, styles }) => (
  <View style={styles.tiles}>
    {(chart.stats ?? []).map((s, i) => {
      const icon = s.tone === 'good' ? 'checkmark-circle' : s.tone === 'bad' ? 'alert-circle' : 'remove-circle-outline';
      const color = s.tone === 'good' ? theme.colors.success : s.tone === 'bad' ? theme.colors.error : theme.colors.textSecondary;
      const word = s.tone === 'good' ? 'Good' : s.tone === 'bad' ? 'Needs attention' : '';
      return (
        <View key={s.label + i} style={styles.tile} accessibilityLabel={`${s.label}: ${s.value}. ${word} ${s.hint ?? ''}`}>
          <Text style={styles.tileLabel} numberOfLines={2}>{s.label}</Text>
          <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>{s.value}</Text>
          <View style={styles.tileFoot}>
            <Ionicons name={icon as any} size={14} color={color} />
            <Text style={styles.tileHint} numberOfLines={2}>{[word, s.hint].filter(Boolean).join(' · ')}</Text>
          </View>
        </View>
      );
    })}
  </View>
);

// ---------------------------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------------------------
const TableBlock: React.FC<BlockProps & { data: { columns: string[]; rows: string[][] }; limit?: number }> = ({ data, styles, limit }) => {
  const rows = limit ? data.rows.slice(0, limit) : data.rows;
  const colW = data.columns.length <= 3 ? undefined : 96;
  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={data.columns.length > 3}>
        <View style={{ minWidth: '100%' }}>
          <View style={styles.trHead}>
            {data.columns.map((c, i) => (
              <Text key={i} style={[styles.th, colW ? { width: colW } : { flex: 1 }]} numberOfLines={2}>{c}</Text>
            ))}
          </View>
          {rows.map((r, ri) => (
            <View key={ri} style={[styles.tr, ri % 2 === 1 && styles.trAlt]}>
              {data.columns.map((_, ci) => (
                <Text key={ci} style={[styles.td, colW ? { width: colW } : { flex: 1 }, ci === 0 && styles.bold]} numberOfLines={3}>{r[ci] ?? ''}</Text>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
      {limit && data.rows.length > limit ? <Text style={styles.hint}>+{data.rows.length - limit} more rows</Text> : null}
    </View>
  );
};

// ---------------------------------------------------------------------------------------------
// Loading skeleton (exported for screens)
// ---------------------------------------------------------------------------------------------
export const ChartSkeleton: React.FC<{ height?: number }> = ({ height = 220 }) => {
  const theme = useAppTheme();
  const pulse = useRef(new Animated.Value(0.45)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 800, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.45, duration: 800, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const block = theme.colors.border;
  return (
    <View style={{ backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, padding: 12, gap: 10 }} accessibilityLabel="Loading chart">
      <Animated.View style={{ opacity: pulse, gap: 10 }}>
        <View style={{ height: 16, width: '55%', borderRadius: 6, backgroundColor: block }} />
        <View style={{ height: 11, width: '35%', borderRadius: 6, backgroundColor: block }} />
        <View style={{ height, borderRadius: 10, backgroundColor: block }} />
      </Animated.View>
    </View>
  );
};

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    card: { backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, padding: 12, gap: 8 },
    headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
    title: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
    subtitle: { fontSize: 12.5, color: theme.colors.textSecondary, marginTop: 2 },
    iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
    empty: { fontSize: 14, color: theme.colors.textSecondary, paddingVertical: 18, textAlign: 'center' },
    axisUnit: { fontSize: 11, color: theme.colors.textSecondary, marginBottom: 2 },
    legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    swatch: { width: 10, height: 10, borderRadius: 3 },
    legendText: { fontSize: 12.5, color: theme.colors.text },
    readout: { minHeight: 38, paddingTop: 4 },
    readoutTitle: { fontSize: 13, fontWeight: '800', color: theme.colors.text, marginBottom: 2 },
    readoutRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 },
    readoutLine: { fontSize: 13, color: theme.colors.text, flexShrink: 1 },
    readoutNote: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
    hint: { fontSize: 12, color: theme.colors.textSecondary },
    bold: { fontWeight: '800', color: theme.colors.text },
    fcBox: { borderWidth: 1, borderStyle: 'dashed', borderColor: theme.colors.border, borderRadius: 10, padding: 10, gap: 4 },
    fcHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    estimateTag: { borderWidth: 1, borderColor: theme.colors.textSecondary, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
    estimateTagText: { fontSize: 11, fontWeight: '800', color: theme.colors.text },
    fcConf: { fontSize: 12, color: theme.colors.textSecondary },
    fcNote: { fontSize: 12.5, color: theme.colors.text, lineHeight: 18 },
    block: { gap: 6 },
    anomRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
    anomText: { flex: 1, fontSize: 12.5, color: theme.colors.text, lineHeight: 18 },
    insightRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
    bullet: { width: 5, height: 5, borderRadius: 3, backgroundColor: theme.colors.textSecondary, marginTop: 7 },
    insightText: { flex: 1, fontSize: 13.5, color: theme.colors.text, lineHeight: 19 },
    toggle: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 6 },
    toggleText: { fontSize: 13, fontWeight: '700', color: theme.colors.primary },
    pieRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, paddingHorizontal: 6, borderRadius: 8 },
    pieRowOn: { backgroundColor: theme.colors.background },
    pieLabel: { flex: 1, fontSize: 13, color: theme.colors.text },
    pieValue: { fontSize: 12.5, color: theme.colors.textSecondary },
    donutCenter: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
    donutValue: { fontSize: 20, fontWeight: '800', color: theme.colors.text },
    donutCaption: { fontSize: 11.5, color: theme.colors.textSecondary },
    tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    tile: { flexBasis: '48%', flexGrow: 1, backgroundColor: theme.colors.background, borderRadius: 12, padding: 12, gap: 4, borderWidth: 1, borderColor: theme.colors.border },
    tileLabel: { fontSize: 12, color: theme.colors.textSecondary },
    tileValue: { fontSize: 26, fontWeight: '800', color: theme.colors.text },
    tileFoot: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    tileHint: { flex: 1, fontSize: 11.5, color: theme.colors.textSecondary },
    trHead: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: theme.colors.border, paddingVertical: 6 },
    th: { fontSize: 12, fontWeight: '800', color: theme.colors.textSecondary, paddingHorizontal: 6 },
    tr: { flexDirection: 'row', paddingVertical: 7 },
    trAlt: { backgroundColor: theme.colors.background },
    td: { fontSize: 12.5, color: theme.colors.text, paddingHorizontal: 6 },
  });

export default ChartView;
export { ChartView };
