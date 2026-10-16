import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, AlertOctagon, AlertTriangle, BarChart3, CheckCircle2, ClipboardCheck, Download, Gauge, Info, Layers,
  Loader2, Printer, RefreshCw, ShieldAlert, Timer, UserCheck, UserMinus, X, ChevronUp, ChevronDown,
} from 'lucide-react';
import { analyticsApi, checkInSecurityApi, ApiAnalyticsOverview, ApiAnalyticsParams, ApiAnalyticsPerson, ApiAnalyticsKPI } from '../../services/api';
import {
  AttendanceTrend, ChartCard, CountBars, DeltaChip, formatValue, HourlyChart, IncidentTrend, Legend, Sparkline,
  SEVERITY_COLOR, TeamBars, BLUE, GRID,
} from '../../components/analytics/charts';

// Command Analytics (Admin). Replaces the old four-number "Daily Summary". Every number comes from
// one server report built from the real check-ins, routine checks and incidents; the definitions are
// written in pkg/analytics/model/analytics.go. Pick a period, filter by operation or team, hover any
// chart for the exact figure, and click a team, a card or an operation to see who is behind it.

type Period = ApiAnalyticsParams['period'];
const PERIODS: { id: Period; label: string }[] = [
  { id: 'today', label: 'Today' }, { id: 'yesterday', label: 'Yesterday' }, { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' }, { id: 'custom', label: 'Custom' },
];

const KPI_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  attendance: UserCheck, missed: UserMinus, late: Timer, routine: ClipboardCheck, incidents: AlertTriangle,
  serious: ShieldAlert, response: Gauge, operations: Layers, onduty: Activity,
};

type Drill =
  | { kind: 'team'; role: string }
  | { kind: 'missing' }
  | { kind: 'routine' }
  | { kind: 'operation'; id: number }
  | null;

const todayIso = () => {
  const n = new Date(Date.now() + 60 * 60 * 1000); // Nigerian time (UTC+1)
  return n.toISOString().slice(0, 10);
};

const statusTone = (rate: number, expected: number) => {
  if (expected <= 0) return { text: 'text-gray-500', bg: 'bg-gray-100', label: 'no one expected' };
  if (rate >= 90) return { text: 'text-green-800', bg: 'bg-green-100', label: 'good' };
  if (rate >= 70) return { text: 'text-amber-800', bg: 'bg-amber-100', label: 'watch' };
  return { text: 'text-red-800', bg: 'bg-red-100', label: 'low' };
};

const csvCell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;

const KpiCard: React.FC<{ kpi: ApiAnalyticsKPI; onClick?: () => void }> = ({ kpi, onClick }) => {
  const Icon = KPI_ICON[kpi.id] || BarChart3;
  const content = (
    <>
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-gray-500"><Icon className="w-4 h-4" /> {kpi.title}</span>
        <Sparkline values={kpi.series || []} />
      </div>
      <div className="mt-2 text-3xl font-extrabold text-gray-900 tabular-nums">{kpi.has_value ? formatValue(kpi.value, kpi.format) : '–'}</div>
      <div className="text-xs text-gray-500 mt-0.5">{kpi.has_value ? kpi.detail : 'nothing to measure yet'}</div>
      <div className="mt-2"><DeltaChip kpi={kpi} /></div>
    </>
  );
  const cls = 'text-left bg-white rounded-2xl border border-gray-200 shadow-sm p-4 w-full';
  return onClick ? (
    <button onClick={onClick} className={`${cls} hover:border-blue-400 hover:shadow transition`} title="Click to see who is behind this number">{content}</button>
  ) : <div className={cls}>{content}</div>;
};

const PersonList: React.FC<{ people: ApiAnalyticsPerson[]; empty: string }> = ({ people, empty }) => {
  if (people.length === 0) return <p className="text-sm text-gray-500 py-6 text-center">{empty}</p>;
  return (
    <ul className="divide-y divide-gray-100">
      {people.map((p, i) => (
        <li key={`${p.id}-${p.operation}-${i}`} className="py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-gray-900 truncate">{p.name}</div>
            <div className="text-xs text-gray-500 truncate">{p.operation}</div>
          </div>
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 capitalize shrink-0">{p.role.replace(/_/g, ' ')}</span>
        </li>
      ))}
    </ul>
  );
};

const DailySummary: React.FC = () => {
  const [period, setPeriod] = useState<Period>('today');
  const [from, setFrom] = useState(todayIso());
  const [to, setTo] = useState(todayIso());
  const [operationId, setOperationId] = useState(0);
  const [role, setRole] = useState('');
  const [data, setData] = useState<ApiAnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drill, setDrill] = useState<Drill>(null);
  const [confirmReset, setConfirmReset] = useState(0);
  const [phoneNote, setPhoneNote] = useState('');
  const resetPhone = async (userId: number, name: string) => {
    setConfirmReset(0);
    try {
      const res = await checkInSecurityApi.resetPhone(userId);
      setPhoneNote(res.message || (res.success ? `${name}'s phone was reset. They can now check in from a new phone, which becomes their only phone.` : 'Could not reset the phone.'));
    } catch {
      setPhoneNote('Could not reset the phone. Please try again.');
    }
  };
  const [sortKey, setSortKey] = useState<'name' | 'rostered' | 'rate' | 'late' | 'incidents' | 'routine'>('rate');
  const [sortAsc, setSortAsc] = useState(true);
  const seq = useRef(0);

  const load = useCallback(async (quiet = false) => {
    const mine = ++seq.current;
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const res = await analyticsApi.overview({ period, from, to, operationId: operationId || undefined, role: role || undefined });
      if (mine !== seq.current) return; // an older answer arriving late must not overwrite a newer one
      if (!res.success) throw new Error('The report could not be loaded');
      setData(res.data);
    } catch (e) {
      if (mine !== seq.current) return;
      setError(e instanceof Error && e.message ? e.message : 'The report could not be loaded');
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [period, from, to, operationId, role]);

  useEffect(() => {
    if (period === 'custom' && (!from || !to || to < from)) return;
    load();
  }, [load, period, from, to]);

  // Today's numbers refresh by themselves once a minute.
  useEffect(() => {
    if (!data?.range.includes_today) return;
    const t = setInterval(() => load(true), 60000);
    return () => clearInterval(t);
  }, [data?.range.includes_today, load]);

  const allMissing = useMemo(() => {
    const seen = new Set<string>();
    const out: ApiAnalyticsPerson[] = [];
    (data?.operations || []).forEach((o) => o.missing.forEach((p) => {
      const key = `${p.id}-${p.operation}`;
      if (!seen.has(key)) { seen.add(key); out.push(p); }
    }));
    return out;
  }, [data]);

  const sortedOps = useMemo(() => {
    const rows = [...(data?.operations || [])];
    const val = (o: ApiAnalyticsOverview['operations'][number]): number | string => {
      switch (sortKey) {
        case 'name': return o.name.toLowerCase();
        case 'rostered': return o.rostered;
        case 'late': return o.late;
        case 'incidents': return o.incidents;
        case 'routine': return o.has_routine_rate ? o.routine_rate : -1;
        default: return o.rostered > 0 ? o.rate : 101;
      }
    };
    rows.sort((a, b) => {
      const x = val(a), y = val(b);
      const c = x < y ? -1 : x > y ? 1 : 0;
      return sortAsc ? c : -c;
    });
    return rows;
  }, [data, sortKey, sortAsc]);

  const sortBy = (k: typeof sortKey) => {
    if (k === sortKey) setSortAsc((v) => !v); else { setSortKey(k); setSortAsc(k === 'name' || k === 'rate'); }
  };

  const exportCsv = () => {
    if (!data) return;
    const lines: string[] = [];
    lines.push(`Command Analytics,${csvCell(data.range.label)},${csvCell(data.range.from + ' to ' + data.range.to)}`);
    lines.push('');
    lines.push('Headline numbers');
    lines.push(['Measure', 'Value', 'Previous period', 'Detail'].map(csvCell).join(','));
    data.kpis.forEach((k) => lines.push([k.title, k.has_value ? formatValue(k.value, k.format) : '-', k.has_prev ? formatValue(k.prev, k.format) : '-', k.detail].map(csvCell).join(',')));
    lines.push('');
    lines.push('Teams');
    lines.push(['Team', 'Expected', 'Checked in', 'Attendance %', 'Late'].map(csvCell).join(','));
    data.teams.forEach((t) => lines.push([t.label, t.rostered, t.present, Math.round(t.rate), t.late].map(csvCell).join(',')));
    lines.push('');
    lines.push('Operations');
    lines.push(['Operation', 'Status', 'Gideon', 'Expected', 'Checked in', 'Attendance %', 'Late', 'Incidents', 'Open incidents', 'Routine check %'].map(csvCell).join(','));
    data.operations.forEach((o) => lines.push([o.name, o.status, o.gideon || '-', o.rostered, o.present, Math.round(o.rate), o.late, o.incidents, o.open_incidents, o.has_routine_rate ? Math.round(o.routine_rate) : '-'].map(csvCell).join(',')));
    lines.push('');
    lines.push('Day by day');
    lines.push(['Day', 'Expected', 'Checked in', 'Late', 'Incidents', 'Serious', 'Routine checks sent', 'Routine checks expected'].map(csvCell).join(','));
    data.daily.forEach((d) => lines.push([d.day, d.rostered, d.present, d.late, d.incidents, d.serious, d.routine_sent, d.routine_expected].map(csvCell).join(',')));
    lines.push('');
    lines.push(`Not checked in on ${data.range.to}`);
    lines.push(['Name', 'Team', 'Operation'].map(csvCell).join(','));
    allMissing.forEach((p) => lines.push([p.name, p.role, p.operation].map(csvCell).join(',')));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `analytics-${data.range.from}-to-${data.range.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const levelStyle = {
    good: { Icon: CheckCircle2, cls: 'bg-green-50 border-green-200 text-green-900' },
    info: { Icon: Info, cls: 'bg-blue-50 border-blue-200 text-blue-900' },
    warn: { Icon: AlertTriangle, cls: 'bg-amber-50 border-amber-200 text-amber-900' },
    bad: { Icon: AlertOctagon, cls: 'bg-red-50 border-red-200 text-red-900' },
  } as const;

  const lastDayLabel = data ? (data.range.to === todayIso() ? 'today' : data.range.to) : '';

  // ------------------------------------------------------------------ drill-down panel
  const drillBody = (() => {
    if (!data || !drill) return null;
    if (drill.kind === 'team') {
      const t = data.teams.find((x) => x.role === drill.role);
      if (!t) return null;
      return {
        title: `${t.label}: not checked in ${lastDayLabel}`,
        sub: `${t.present} of ${t.rostered} checked in over this period (${Math.round(t.rate)}%)`,
        body: <PersonList people={t.missing} empty="Everybody in this team has checked in." />,
      };
    }
    if (drill.kind === 'missing') {
      return { title: `Not checked in ${lastDayLabel}`, sub: 'People who were expected and have no check-in', body: <PersonList people={allMissing} empty="Everybody expected has checked in." /> };
    }
    if (drill.kind === 'routine') {
      return {
        title: `No routine check ${lastDayLabel}`, sub: `${data.routine.sent} of ${data.routine.expected} routine checks sent`,
        body: <PersonList people={data.routine.missing} empty="Everybody has sent a routine check." />,
      };
    }
    const o = data.operations.find((x) => x.id === drill.id);
    if (!o) return null;
    const incs = data.incidents.open_list.filter((i) => i.operation === o.name);
    return {
      title: o.name,
      sub: `${o.status} · ${o.gideon ? 'Gideon ' + o.gideon : 'no Gideon'}`,
      body: (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2 text-center">
            {[['Expected', o.rostered], ['Checked in', o.present], ['Late', o.late]].map(([l, v]) => (
              <div key={l as string} className="rounded-xl bg-gray-50 border border-gray-200 py-2"><div className="text-xl font-extrabold text-gray-900">{v}</div><div className="text-[11px] text-gray-500">{l}</div></div>
            ))}
          </div>
          <div className="text-sm text-gray-700">Attendance <b>{o.rostered > 0 ? `${Math.round(o.rate)}%` : '–'}</b> · Routine checks <b>{o.has_routine_rate ? `${Math.round(o.routine_rate)}%` : '–'}</b> · Incidents <b>{o.incidents}</b> ({o.open_incidents} open)</div>
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-1">Not checked in {lastDayLabel}</h4>
            <PersonList people={o.missing} empty="Everybody expected has checked in." />
          </div>
          {incs.length > 0 && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-1">Open incidents</h4>
              <ul className="space-y-1.5">{incs.map((i) => <li key={i.id} className="text-sm text-gray-800"><b className="capitalize">{i.severity}</b> · {i.title} <span className="text-gray-500">({i.minutes_open} min)</span></li>)}</ul>
            </div>
          )}
        </div>
      ),
    };
  })();

  const th = (label: string, key: typeof sortKey, align = 'text-right') => (
    <th className={`py-2 px-2 ${align} text-[11px] uppercase tracking-wide text-gray-500 font-bold cursor-pointer select-none whitespace-nowrap`} onClick={() => sortBy(key)}>
      <span className="inline-flex items-center gap-0.5">{label}{sortKey === key && (sortAsc ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />)}</span>
    </th>
  );

  // ------------------------------------------------------------------ page
  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-7xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: BLUE }}><BarChart3 className="w-6 h-6 text-white" /></div>
          <div>
            <h1 className="text-2xl font-extrabold text-gray-900">Daily Analytics</h1>
            <p className="text-xs text-gray-500 flex items-center gap-1.5">
              {data ? <>{data.range.label} · updated {data.generated_at}</> : 'Loading…'}
              {data?.range.includes_today && <span className="inline-flex items-center gap-1 text-green-700 font-bold"><span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" /> live</span>}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <button onClick={() => load()} disabled={loading} title="Refresh" aria-label="Refresh" className="p-2 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 disabled:opacity-50"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></button>
          <button onClick={exportCsv} disabled={!data} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-300 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"><Download className="w-4 h-4" /> CSV</button>
          <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-300 text-sm font-semibold text-gray-700 hover:bg-gray-50"><Printer className="w-4 h-4" /> Print</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <div className="inline-flex max-w-full overflow-x-auto rounded-xl bg-gray-100 p-1" role="tablist" aria-label="Period">
          {PERIODS.map((p) => (
            <button key={p.id} role="tab" aria-selected={period === p.id} onClick={() => setPeriod(p.id)}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-bold transition ${period === p.id ? 'bg-white shadow text-blue-700' : 'text-gray-600 hover:text-gray-900'}`}>{p.label}</button>
          ))}
        </div>
        {period === 'custom' && (
          <div className="inline-flex items-center gap-2 text-sm">
            <input type="date" value={from} max={todayIso()} onChange={(e) => setFrom(e.target.value)} className="h-9 rounded-lg border border-gray-300 px-2" aria-label="From" />
            <span className="text-gray-500">to</span>
            <input type="date" value={to} min={from} max={todayIso()} onChange={(e) => setTo(e.target.value)} className="h-9 rounded-lg border border-gray-300 px-2" aria-label="To" />
          </div>
        )}
        <select value={operationId} onChange={(e) => setOperationId(Number(e.target.value))} className="h-9 rounded-lg border border-gray-300 px-2 text-sm bg-white" aria-label="Operation">
          <option value={0}>All operations</option>
          {(data?.operation_options || []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        <select value={role} onChange={(e) => setRole(e.target.value)} className="h-9 rounded-lg border border-gray-300 px-2 text-sm bg-white" aria-label="Team">
          <option value="">All teams</option>
          {(data?.role_options || []).map((r) => <option key={r.role} value={r.role}>{r.label}</option>)}
        </select>
        {(operationId !== 0 || role !== '') && <button onClick={() => { setOperationId(0); setRole(''); }} className="text-sm font-bold text-blue-700 inline-flex items-center gap-1"><X className="w-3.5 h-3.5" /> Clear filters</button>}
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-800 text-sm flex items-center justify-between gap-3">
          <span>{error}</span><button onClick={() => load()} className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-bold">Try again</button>
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-busy>
          {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-32 rounded-2xl bg-gray-100 animate-pulse" />)}
          <div className="col-span-full flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
        </div>
      ) : data && !data.has_data ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-gray-200">
          <BarChart3 className="w-12 h-12 text-gray-300 mx-auto" />
          <p className="font-extrabold text-gray-900 mt-3">Nothing to measure in this period</p>
          <p className="text-sm text-gray-500 mt-1 max-w-md mx-auto">No operation was running. Pick another period, or create an operation with a roster and the numbers appear here.</p>
        </div>
      ) : data ? (
        <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          {data.insights.length > 0 && (
            <section className="mb-5" aria-label="Insights">
              <h2 className="text-sm font-extrabold uppercase tracking-wide text-gray-500 mb-2">What stands out</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {data.insights.map((i, k) => {
                  const s = levelStyle[i.level];
                  return <div key={k} className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm ${s.cls}`}><s.Icon className="w-4 h-4 mt-0.5 shrink-0" /><span>{i.text}</span></div>;
                })}
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
            {data.kpis.map((k) => (
              <KpiCard key={k.id} kpi={k} onClick={
                k.id === 'missed' || k.id === 'attendance' ? () => setDrill({ kind: 'missing' })
                  : k.id === 'routine' ? () => setDrill({ kind: 'routine' }) : undefined} />
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
            <ChartCard title="Attendance by team" subtitle="Click a team to see who has not checked in"
              table={{ headers: ['Team', 'Expected', 'Checked in', 'Attendance', 'Late'], rows: data.teams.map((t) => [t.label, t.rostered, t.present, `${Math.round(t.rate)}%`, t.late]) }}>
              <TeamBars teams={data.teams} selected={drill?.kind === 'team' ? drill.role : null} onSelect={(r) => setDrill({ kind: 'team', role: r })} />
            </ChartCard>
            <ChartCard title="When people check in" subtitle="Check-ins by hour of the day (Nigerian time)"
              table={{ headers: ['Hour', 'Check-ins'], rows: data.hourly.map((n, h) => [`${h}:00`, n]).filter((r) => (r[1] as number) > 0) }}>
              {data.hourly.some((n) => n > 0) ? <HourlyChart hourly={data.hourly} /> : <p className="text-sm text-gray-500 py-10 text-center">Nobody has checked in yet in this period.</p>}
            </ChartCard>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
            {data.daily.length > 1 && (
              <ChartCard title="Attendance day by day" subtitle="Hover for the exact figure; the dashed line is the 70% target"
                table={{ headers: ['Day', 'Expected', 'Checked in', 'Attendance'], rows: data.daily.map((d) => [d.day, d.rostered, d.present, d.rostered > 0 ? `${Math.round((d.present / d.rostered) * 100)}%` : '–']) }}>
                <AttendanceTrend daily={data.daily} />
              </ChartCard>
            )}
            <ChartCard title="Incidents" subtitle={data.daily.length > 1 ? 'By day, coloured by severity' : 'By severity'}
              table={{ headers: ['Severity', 'Incidents'], rows: data.incidents.by_severity.map((s) => [s.label, s.count]) }}>
              {data.daily.length > 1 ? <IncidentTrend daily={data.daily} /> : <CountBars rows={data.incidents.by_severity} colorFor={(l) => SEVERITY_COLOR[l] || BLUE} empty="No incidents were reported." />}
              <Legend items={[{ label: 'critical', color: SEVERITY_COLOR.critical }, { label: 'high', color: SEVERITY_COLOR.high }, { label: 'medium', color: SEVERITY_COLOR.medium }, { label: 'low', color: SEVERITY_COLOR.low }]} />
            </ChartCard>
            <ChartCard title="How fast incidents are accepted" subtitle={data.incidents.has_response ? `Average ${formatValue(data.incidents.avg_response_min, 'minutes')} from filed to accepted` : 'No accepted incidents yet'}
              table={{ headers: ['Wait', 'Incidents'], rows: data.incidents.response_buckets.map((b) => [b.label, b.count]) }}>
              <CountBars rows={data.incidents.response_buckets} empty="No incident has been accepted yet." />
            </ChartCard>
            {data.daily.length <= 1 && (
              <ChartCard title="What kind of incidents" subtitle="Most common types" table={{ headers: ['Type', 'Incidents'], rows: data.incidents.by_type.map((s) => [s.label, s.count]) }}>
                <CountBars rows={data.incidents.by_type} empty="No incidents were reported." />
              </ChartCard>
            )}
          </div>

          {data.incidents.open_list.length > 0 && (
            <ChartCard title="Still open" subtitle="Most serious and oldest first" className="mb-5">
              <ul className="divide-y divide-gray-100">
                {data.incidents.open_list.map((i) => (
                  <li key={i.id} className="py-2.5 flex items-center gap-3">
                    <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase px-2 py-0.5 rounded-full text-white shrink-0" style={{ background: SEVERITY_COLOR[i.severity] || '#898781', color: i.severity === 'medium' ? '#0b0b0b' : '#fff' }}>{i.severity}</span>
                    <div className="min-w-0 flex-1"><div className="text-sm font-semibold text-gray-900 truncate">{i.title}</div><div className="text-xs text-gray-500 truncate">{i.operation || 'no operation'} · {i.type} · {i.status}</div></div>
                    <div className="text-xs text-gray-500 shrink-0 text-right">{i.created_at}<div className="font-bold text-gray-700">{i.minutes_open >= 60 ? `${Math.floor(i.minutes_open / 60)} h ${i.minutes_open % 60} min` : `${i.minutes_open} min`}</div></div>
                  </li>
                ))}
              </ul>
            </ChartCard>
          )}

          {data.refused && data.refused.total > 0 && (
            <ChartCard title="Check-ins turned away" subtitle={`${data.refused.total} attempt${data.refused.total === 1 ? '' : 's'} by ${data.refused.people} ${data.refused.people === 1 ? 'person' : 'people'}: ${data.refused.by_reason.map((r) => `${r.label} ${r.count}`).join(', ')}`} className="mb-5">
              {phoneNote && <div className="mb-2 text-sm font-semibold text-emerald-700">{phoneNote}</div>}
              <ul className="divide-y divide-gray-100">
                {data.refused.list.map((r, n) => (
                  <li key={`${r.user_id}-${n}`} className="py-2.5 flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-gray-900 truncate">{r.name} <span className="font-normal text-gray-500">· check-{r.kind} · {r.reason}</span></div>
                      <div className="text-xs text-gray-500 truncate">{r.operation || 'no operation'}{r.distance_m > 0 ? ` · ${Math.round(r.distance_m)} m from the venue` : ''} · {r.when}</div>
                    </div>
                    {r.reason === 'not their registered phone' && r.can_reset && (
                      confirmReset === r.user_id ? (
                        <div className="shrink-0 flex flex-col items-end gap-1 max-w-[16rem]">
                          <div className="text-xs text-amber-900 text-right">Reset {r.name}'s phone? {r.name} can then check in from a new phone, which becomes their only phone. This is recorded.</div>
                          <div className="flex gap-2">
                            <button onClick={() => resetPhone(r.user_id, r.name)} className="text-xs font-bold px-3 py-1.5 rounded-lg bg-red-600 text-white">Yes, reset</button>
                            <button onClick={() => setConfirmReset(0)} className="text-xs font-bold px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50">Cancel</button>
                          </div>
                        </div>
                      ) : (
                        <button onClick={() => setConfirmReset(r.user_id)} className="shrink-0 text-xs font-bold px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50">Reset phone</button>
                      )
                    )}
                  </li>
                ))}
              </ul>
            </ChartCard>
          )}

          <ChartCard title="Operations" subtitle="Click a row for the details. Click a heading to sort." className="mb-5">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200">
                    {th('Operation', 'name', 'text-left')}
                    <th className="py-2 px-2 text-left text-[11px] uppercase tracking-wide text-gray-500 font-bold">Gideon</th>
                    {th('Expected', 'rostered')}
                    {th('Attendance', 'rate')}
                    {th('Late', 'late')}
                    {th('Incidents', 'incidents')}
                    {th('Routine', 'routine')}
                  </tr>
                </thead>
                <tbody>
                  {sortedOps.map((o) => {
                    const tone = statusTone(o.rate, o.rostered);
                    return (
                      <tr key={o.id} onClick={() => setDrill({ kind: 'operation', id: o.id })} className="border-b border-gray-100 hover:bg-blue-50 cursor-pointer">
                        <td className="py-2.5 px-2"><div className="font-bold text-gray-900">{o.name}</div><div className="text-[11px] text-gray-500 capitalize">{o.status}</div></td>
                        <td className="py-2.5 px-2 text-gray-700">{o.gideon || <span className="text-red-700 font-semibold">none</span>}</td>
                        <td className="py-2.5 px-2 text-right tabular-nums">{o.rostered}</td>
                        <td className="py-2.5 px-2">
                          <div className="flex items-center justify-end gap-2">
                            <div className="w-20 h-2 rounded-full hidden sm:block" style={{ background: GRID }}><div className="h-2 rounded-full" style={{ width: `${Math.min(o.rate, 100)}%`, background: BLUE }} /></div>
                            <span className={`text-xs font-bold px-1.5 py-0.5 rounded tabular-nums ${tone.bg} ${tone.text}`} title={tone.label}>{o.rostered > 0 ? `${Math.round(o.rate)}%` : '–'}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums">{o.late}</td>
                        <td className="py-2.5 px-2 text-right tabular-nums">{o.incidents}{o.open_incidents > 0 && <span className="text-red-700 font-bold"> ({o.open_incidents} open)</span>}</td>
                        <td className="py-2.5 px-2 text-right tabular-nums">{o.has_routine_rate ? `${Math.round(o.routine_rate)}%` : '–'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </ChartCard>

          <p className="text-[11px] text-gray-400 print:text-gray-600">
            Attendance = people who checked in ÷ people expected (the roster and the Gideon), counted per day. Late = checked in more than 15 minutes after the operation's start. Compared with the same number of days just before this period ({data.range.prev_from} to {data.range.prev_to}). Incidents are not split by team.
          </p>
        </div>
      ) : null}

      {drillBody && (
        <div className="fixed inset-0 z-40 print:hidden" role="dialog" aria-label={drillBody.title}>
          <div className="absolute inset-0 bg-black/30" onClick={() => setDrill(null)} />
          <aside className="absolute right-0 top-0 h-full w-full max-w-md bg-white shadow-2xl flex flex-col">
            <div className="flex items-start justify-between gap-3 p-5 border-b border-gray-200">
              <div><h3 className="text-lg font-extrabold text-gray-900">{drillBody.title}</h3><p className="text-xs text-gray-500 mt-0.5">{drillBody.sub}</p></div>
              <button onClick={() => setDrill(null)} aria-label="Close" className="p-2 rounded-lg hover:bg-gray-100"><X className="w-5 h-5 text-gray-600" /></button>
            </div>
            <div className="p-5 overflow-y-auto flex-1">{drillBody.body}</div>
          </aside>
        </div>
      )}
      {drill && !drillBody && <span className="sr-only">Nothing to show for that selection.</span>}
    </div>
  );
};

export default DailySummary;
