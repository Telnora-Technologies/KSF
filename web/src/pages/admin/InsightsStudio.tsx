import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Loader2, RefreshCw } from 'lucide-react';
import { insightsApi, ApiInsightsChart, ApiInsightsMetric, ApiInsightsPeriod, ApiInsightsQuery } from '../../services/api';
import { ChartSkeleton, ChartView } from '../../components/charts/ChartView';

// Analytics Studio (Admin). Opens with the overview charts, then lets the Admin pick a measure, a period, how to
// group it and how to draw it, optionally with an estimate of the next days and a comparison with the period
// before. All numbers come from the server (rule-based statistics, no AI); this page only asks and draws.

const PERIODS: { id: ApiInsightsPeriod; label: string }[] = [
  { id: '7d', label: 'Last 7 days' }, { id: '30d', label: 'Last 30 days' }, { id: '90d', label: 'Last 90 days' },
  { id: 'this_month', label: 'This month' }, { id: 'last_month', label: 'Last month' }, { id: 'custom', label: 'Custom dates' },
];

const GROUP_LABEL: Record<string, string> = {
  operation: 'Operation', severity: 'Severity', status: 'Status', type: 'Type', team: 'Team', reason: 'Reason', kind: 'Kind', owner: 'Owner',
};
const TYPE_LABEL: Record<string, string> = {
  auto: 'Best fit', line: 'Line', area: 'Area', bar: 'Bars', hbar: 'Horizontal bars', pie: 'Pie', donut: 'Donut', table: 'Table',
};

const todayIso = () => new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 10); // Nigerian time (UTC+1)

const errText = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.');

const FIELD = 'w-full h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500';
const LABEL = 'block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1';

const InsightsStudio: React.FC = () => {
  const [overview, setOverview] = useState<ApiInsightsChart[] | null>(null);
  const [overviewError, setOverviewError] = useState('');
  const [metrics, setMetrics] = useState<ApiInsightsMetric[]>([]);
  const [metricsError, setMetricsError] = useState('');

  const [metricId, setMetricId] = useState('');
  const [period, setPeriod] = useState<ApiInsightsPeriod>('30d');
  const [from, setFrom] = useState(todayIso());
  const [to, setTo] = useState(todayIso());
  const [groupBy, setGroupBy] = useState('');
  const [type, setType] = useState('auto');
  const [forecast, setForecast] = useState(false);
  const [compare, setCompare] = useState(false);

  const [result, setResult] = useState<ApiInsightsChart | null>(null);
  const [resultError, setResultError] = useState('');
  const [busy, setBusy] = useState(false);

  const metric = useMemo(() => metrics.find((m) => m.id === metricId), [metrics, metricId]);

  const loadOverview = useCallback(async () => {
    setOverview(null); setOverviewError('');
    try {
      const res = await insightsApi.overview(period === 'custom' ? '30d' : period);
      if (!res.success) throw new Error('The overview could not be loaded.');
      setOverview(res.data?.charts ?? []);
    } catch (e) {
      setOverviewError(errText(e));
    }
  }, [period]);

  useEffect(() => { loadOverview(); }, [loadOverview]);

  useEffect(() => {
    let off = false;
    insightsApi.metrics()
      .then((res) => {
        if (off) return;
        if (!res.success) throw new Error('The list of measures could not be loaded.');
        setMetrics(res.data ?? []);
        if (res.data?.length) setMetricId((cur) => cur || res.data[0].id);
      })
      .catch((e) => { if (!off) setMetricsError(errText(e)); });
    return () => { off = true; };
  }, []);

  // Changing the measure resets options it does not support.
  useEffect(() => {
    if (!metric) return;
    setGroupBy((g) => (g && !metric.groups.includes(g) ? '' : g));
    setType((t) => (t !== 'auto' && !metric.chart_types.includes(t) ? 'auto' : t));
    if (!metric.supports_forecast) setForecast(false);
  }, [metric]);

  const dateError = period === 'custom' && (!from || !to || from > to) ? 'Pick a start date that is on or before the end date.' : '';

  const run = async () => {
    if (!metric || dateError) return;
    const q: ApiInsightsQuery = { metric: metric.id, period, bucket: 'auto', group_by: groupBy as ApiInsightsQuery['group_by'], type: type as ApiInsightsQuery['type'], forecast, compare };
    if (period === 'custom') { q.from = from; q.to = to; }
    setBusy(true); setResultError('');
    try {
      const res = await insightsApi.chart(q);
      if (!res.success) throw new Error(res.message || 'The chart could not be built.');
      setResult(res.data);
    } catch (e) {
      setResult(null);
      setResultError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const toggles = 'flex items-start gap-2 text-sm text-gray-900 cursor-pointer select-none';

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-blue-600"><BarChart3 className="w-6 h-6 text-white" /></div>
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900">Analytics Studio</h1>
          <p className="text-xs text-gray-600">Trends, comparisons and estimates built from your real records. No AI: plain sums, averages and trends.</p>
        </div>
      </div>

      {/* ---- builder */}
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 space-y-4" aria-label="Build a chart">
        <h2 className="text-base font-bold text-gray-900">Build your own chart</h2>
        {metricsError && <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{metricsError}</div>}
        <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
          <div data-tour="ins.measure" className="sm:col-span-2">
            <label className={LABEL} htmlFor="ins-metric">What to measure</label>
            <select id="ins-metric" className={FIELD} value={metricId} onChange={(e) => setMetricId(e.target.value)} disabled={!metrics.length}>
              {!metrics.length && <option value="">{metricsError ? 'Not available' : 'Loading…'}</option>}
              {metrics.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
            </select>
            {metric?.description && <p className="text-xs text-gray-600 mt-1">{metric.description}</p>}
          </div>
          <div data-tour="ins.period">
            <label className={LABEL} htmlFor="ins-period">Period</label>
            <select id="ins-period" className={FIELD} value={period} onChange={(e) => setPeriod(e.target.value as ApiInsightsPeriod)}>
              {PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </div>
          <div data-tour="ins.split">
            <label className={LABEL} htmlFor="ins-group">Split by</label>
            <select id="ins-group" className={FIELD} value={groupBy} onChange={(e) => setGroupBy(e.target.value)} disabled={!metric}>
              <option value="">Nothing (one total)</option>
              {(metric?.groups ?? []).map((g) => <option key={g} value={g}>{GROUP_LABEL[g] ?? g}</option>)}
            </select>
          </div>
          {period === 'custom' && (
            <>
              <div>
                <label className={LABEL} htmlFor="ins-from">From</label>
                <input id="ins-from" type="date" className={FIELD} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
              </div>
              <div>
                <label className={LABEL} htmlFor="ins-to">To</label>
                <input id="ins-to" type="date" className={FIELD} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
              </div>
            </>
          )}
          <div>
            <label className={LABEL} htmlFor="ins-type">Draw it as</label>
            <select id="ins-type" className={FIELD} value={type} onChange={(e) => setType(e.target.value)} disabled={!metric}>
              <option value="auto">{TYPE_LABEL.auto}</option>
              {(metric?.chart_types ?? []).filter((t) => t !== 'auto').map((t) => <option key={t} value={t}>{TYPE_LABEL[t] ?? t}</option>)}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <label data-tour="ins.forecast" className={`${toggles} ${!metric?.supports_forecast ? 'opacity-50 cursor-not-allowed' : ''}`}>
            <input type="checkbox" className="mt-0.5 w-4 h-4" checked={forecast} disabled={!metric?.supports_forecast} onChange={(e) => setForecast(e.target.checked)} />
            <span>Predict the next days <span className="text-xs text-gray-600">{metric && !metric.supports_forecast ? '(not available for this measure)' : '(an estimate with a range)'}</span></span>
          </label>
          <label className={toggles}>
            <input type="checkbox" className="mt-0.5 w-4 h-4" checked={compare} onChange={(e) => setCompare(e.target.checked)} />
            <span>Compare with the previous period</span>
          </label>
        </div>

        {dateError && <div role="alert" className="text-sm text-red-700">{dateError}</div>}
        <div>
          <button
            type="button" onClick={run} disabled={!metric || busy || !!dateError}
            className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <BarChart3 className="w-4 h-4" />} Show chart
          </button>
        </div>

        {busy && <ChartSkeleton />}
        {resultError && !busy && <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{resultError}</div>}
        {result && !busy && <ChartView chart={result} />}
      </section>

      {/* ---- overview */}
      <section data-tour="ins.overview" aria-label="Overview" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-gray-900">Overview{period !== 'custom' ? ` · ${PERIODS.find((p) => p.id === period)?.label.toLowerCase()}` : ' · last 30 days'}</h2>
          <button type="button" onClick={loadOverview} className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:text-blue-900 px-2 py-1 rounded-lg">
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
        </div>
        {overviewError && (
          <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {overviewError} <button type="button" onClick={loadOverview} className="font-bold underline">Try again</button>
          </div>
        )}
        {!overview && !overviewError && (
          <div className="grid gap-4 grid-cols-1 xl:grid-cols-2"><ChartSkeleton /><ChartSkeleton /><ChartSkeleton /><ChartSkeleton /></div>
        )}
        {overview && overview.length === 0 && <p className="text-sm text-gray-600">Nothing to show yet.</p>}
        {overview && overview.length > 0 && (
          <div className="grid gap-4 grid-cols-1 xl:grid-cols-2">
            {overview.map((c) => (
              <div key={c.id} className={c.type === 'stat' || c.type === 'table' ? 'xl:col-span-2' : ''}><ChartView chart={c} /></div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default InsightsStudio;
