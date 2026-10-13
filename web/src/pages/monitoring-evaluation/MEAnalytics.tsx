import React, { useState, useEffect, useMemo } from 'react';
import { BarChart3, Loader2, Send, FileText } from 'lucide-react';
import { incidentApi, broadcastApi, operationsApi, ApiIncident } from '../../services/api';
import { exportToCsv } from '../../utils/exportCsv';

interface RiskReport {
  rising_zones: { region: string; current_week_count: number; previous_week_count: number; total_last_14_days: number }[];
  repeat_subjects: { subject: string; subject_type: string; count: number; incident_ids: number[] }[];
}

type Span = 'all' | '7' | '30';
const SPANS: { key: Span; label: string }[] = [
  { key: 'all', label: 'All time' },
  { key: '30', label: 'Last 30 days' },
  { key: '7', label: 'Last 7 days' },
];

const MEAnalytics: React.FC = () => {
  // This page is shared: M&E uses it to judge performance and send a written assessment to the Admin;
  // the Admin is the one who receives that, so the "send to Admin" box is not shown to the Admin.
  const isAdminView = window.location.pathname.startsWith('/admin');
  const [allIncidents, setIncidents] = useState<ApiIncident[]>([]);
  const [span, setSpan] = useState<Span>('all');
  const [operationId, setOperationId] = useState(0);
  const [operationList, setOperationList] = useState<{ id: number; name: string }[]>([]);
  const [riskReport, setRiskReport] = useState<RiskReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingRisk, setLoadingRisk] = useState(true);
  const [assessmentNote, setAssessmentNote] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendMessage, setSendMessage] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const res = await incidentApi.getIncidents();
        if (res.success) setIncidents(res.data || []);
      } finally {
        setLoading(false);
      }
    };
    const fetchRisk = async () => {
      setLoadingRisk(true);
      try {
        const res = await incidentApi.getRecurringRiskPatterns();
        if (res.success) setRiskReport(res.data);
      } finally {
        setLoadingRisk(false);
      }
    };
    fetchData();
    fetchRisk();
    operationsApi.getAllOperations().then((res) => {
      if (res.success && Array.isArray(res.data)) {
        setOperationList(res.data.map((o: any) => ({ id: o.id, name: o.name })).sort((a: any, b: any) => b.id - a.id));
      }
    }).catch(() => undefined);
  }, []);

  // The period and operation chosen above narrow every number and the hotspot list on this page.
  const incidents = useMemo(() => {
    const cutoff = span === 'all' ? 0 : Date.now() - Number(span) * 24 * 60 * 60 * 1000;
    return allIncidents.filter((i) => {
      if (cutoff && new Date(i.created_at).getTime() < cutoff) return false;
      if (operationId && i.operation_id !== operationId) return false;
      return true;
    });
  }, [allIncidents, span, operationId]);

  const scopeText = `${SPANS.find((s) => s.key === span)?.label.toLowerCase()}, ${operationId ? (operationList.find((o) => o.id === operationId)?.name || 'one operation') : 'all operations'}`;

  const stats = useMemo(() => {
    if (incidents.length === 0) return { rate: '0%', avg: 'N/A', total: 0, escalationRate: '0%' };
    // "Resolved" and "Closed" both mean the incident is dealt with.
    const resolved = incidents.filter((i) => ['closed', 'resolved'].includes(String(i.status).toLowerCase())).length;
    const escalated = incidents.filter((i) => i.severity === 'critical').length;
    // Matches AnalyticsScreen.tsx (phone): real average response time from
    // time_accepted - created_at, not a placeholder - this used to always
    // show "N/A" even though the same data used elsewhere on this page
    // already carries time_accepted.
    const responseTimes = incidents
      .filter((i) => i.time_accepted)
      .map((i) => (new Date(i.time_accepted!).getTime() - new Date(i.created_at).getTime()) / 60000)
      .filter((m) => m >= 0);
    const avgMinutes = responseTimes.length > 0
      ? responseTimes.reduce((sum, m) => sum + m, 0) / responseTimes.length
      : null;
    return {
      rate: `${Math.round((resolved / incidents.length) * 100)}%`,
      avg: avgMinutes !== null ? `${avgMinutes.toFixed(1)}m` : 'N/A',
      total: incidents.length,
      escalationRate: `${Math.round((escalated / incidents.length) * 100)}%`,
    };
  }, [incidents]);

  const zoneFrequency = useMemo(() => {
    const zoneMap: Record<string, number> = {};
    incidents.forEach((i) => {
      const zone = i.incident_location?.region || i.incident_location?.address || 'Unknown';
      zoneMap[zone] = (zoneMap[zone] || 0) + 1;
    });
    return Object.entries(zoneMap)
      .map(([zone, count]) => ({ zone, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [incidents]);

  const buildStatsSummary = () =>
    `Showing: ${scopeText}\nResolved: ${stats.rate}\nAvg Response Time: ${stats.avg}\nTotal Incidents: ${stats.total}\nCritical Incidents: ${stats.escalationRate}\n\n` +
    `Top Zones:\n${zoneFrequency.map((z) => `- ${z.zone}: ${z.count}`).join('\n') || 'No zone data available'}\n\n` +
    `Rising Zones (14 days):\n${(riskReport?.rising_zones || [])
      .map((z) => `- ${z.region}: ${z.current_week_count} this week vs ${z.previous_week_count} last week`)
      .join('\n') || 'None'}\n\n` +
    `Repeat Subjects (30 days):\n${(riskReport?.repeat_subjects || [])
      .map((s) => `- ${s.subject} (${s.subject_type}): ${s.count} incidents`)
      .join('\n') || 'None'}`;

  // Matches phone's "SUMMARY" export button - a plain-text report, separate
  // from the raw CSV export below, built from the same buildStatsSummary()
  // used in the Send-to-Admin report. Phone shares it via the OS share
  // sheet; web downloads it as a .txt file instead.
  const handleExportSummary = () => {
    const summary = `M&E Analytics Summary\n\n${buildStatsSummary()}`;
    const blob = new Blob([summary], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'analytics-summary.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    if (incidents.length === 0) return;
    exportToCsv(
      'me-analytics-incidents',
      incidents.map((i) => ({
        id: i.id,
        type: i.type,
        severity: i.severity,
        status: i.status,
        created_at: i.created_at,
        zone: i.incident_location?.region || i.incident_location?.address || 'Unknown',
      }))
    );
  };

  const handleEscalateToAdmin = async () => {
    if (!assessmentNote.trim()) {
      setSendMessage('Add a short written assessment before sending to Admin.');
      return;
    }
    setIsSending(true);
    setSendMessage(null);
    try {
      const report = `M&E Intelligence Report\n\nAssessment:\n${assessmentNote.trim()}\n\n${buildStatsSummary()}`;
      const res = await broadcastApi.createBroadcast({
        title: 'M&E Intelligence Report',
        type: 'text',
        message: report,
        targets: [{ role_name: 'admin' }],
      });
      if (res.success) {
        setAssessmentNote('');
        setSendMessage('Intelligence report sent to Admin.');
      } else {
        throw new Error((res as any).message || 'Failed to send report.');
      }
    } catch (err: any) {
      setSendMessage(err.message || 'Failed to send report to Admin.');
    } finally {
      setIsSending(false);
    }
  };

  const sectionTitle = 'text-xl font-extrabold text-gray-900 mb-3';
  const card = 'bg-white rounded-2xl border border-gray-200 p-5';
  const cardTitle = 'text-[10px] font-black text-gray-500 tracking-[1px] mb-5';
  const statBox = (value: string | number, label: string, color: string) => (
    <div className="rounded-xl text-white p-5 text-center shadow-sm" style={{ backgroundColor: color }}>
      <div className="text-3xl font-extrabold">{value}</div>
      <div className="text-sm font-bold mt-1">{label}</div>
    </div>
  );

  // Mirrors frontend/src/features/m_and_e/screens/AnalyticsScreen.tsx (phone).
  return (
    <div className="p-6 bg-gray-50 h-full overflow-y-auto">
      <div className="max-w-3xl space-y-6">
        <div className="flex items-center gap-4">
          <span className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center">
            <BarChart3 className="w-6 h-6 text-indigo-600" />
          </span>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Analytics</h1>
            <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">Force Efficiency Metrics</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex max-w-full overflow-x-auto rounded-xl bg-gray-100 p-1" role="tablist" aria-label="Period">
            {SPANS.map((s) => (
              <button key={s.key} role="tab" aria-selected={span === s.key} onClick={() => setSpan(s.key)}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-bold whitespace-nowrap transition ${span === s.key ? 'bg-white text-indigo-700 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>
                {s.label}
              </button>
            ))}
          </div>
          <select value={operationId} onChange={(e) => setOperationId(Number(e.target.value))} aria-label="Operation"
            className="h-10 rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-700 max-w-full">
            <option value={0}>All operations</option>
            {operationList.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </div>

        {loading ? (
          <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-gray-500" /></div>
        ) : (
          <>
            <p className="text-xs text-gray-500 -mb-2">Showing {scopeText}: {stats.total} incident{stats.total === 1 ? '' : 's'}.</p>
            <div className="grid grid-cols-2 gap-3">
              {statBox(stats.rate, 'Resolved or closed', '#0C7A52')}
              {statBox(stats.avg, 'Avg time to accept', '#2563EB')}
              {statBox(stats.total, 'Total Incidents', '#B45309')}
              {statBox(stats.escalationRate, 'Critical incidents', '#9B2C2C')}
            </div>
            <p className="text-[11px] text-gray-500 leading-4 -mt-2">
              Resolved or closed = share of incidents marked Resolved or Closed. Avg time to accept = from an incident being filed to someone accepting it
              {stats.avg === 'N/A' ? ' (N/A: none in this view has been accepted yet)' : ''}. Critical incidents = share marked critical.
            </p>

            <section>
              <h2 className={sectionTitle}>Zone-Based Incident Frequency</h2>
              <div className={card} data-tour="analytics.hotspots">
                <h3 className={cardTitle}>INCIDENT HOTSPOTS</h3>
                {zoneFrequency.length > 0 ? (
                  <div className="space-y-4">
                    {zoneFrequency.map((z, i) => {
                      const maxCount = zoneFrequency[0]?.count || 1;
                      return (
                        <div key={i} className="flex items-center gap-3">
                          <div className="w-20 text-[11px] font-bold text-gray-500 truncate">{z.zone}</div>
                          <div className="flex-1 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                            <div className="h-full bg-red-500 rounded-full" style={{ width: `${(z.count / maxCount) * 100}%` }} />
                          </div>
                          <div className="w-9 text-[11px] font-extrabold text-gray-900 text-right">{z.count}</div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[10px] font-black text-gray-500 tracking-[1px]">No zone data available</p>
                )}
              </div>
            </section>

            <section>
              <h2 className={sectionTitle}>Recurring Risk Patterns</h2>
              <div className={card}>
                <h3 className={cardTitle}>RISING INCIDENT ZONES (LAST 14 DAYS)</h3>
                {loadingRisk ? (
                  <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
                ) : riskReport?.rising_zones?.length ? (
                  riskReport.rising_zones.map((z, i) => (
                    <div key={i} className="flex items-center gap-2.5 py-2.5 border-t border-gray-200">
                      <div className="flex-1">
                        <div className="text-[13px] font-bold text-gray-900">{z.region}</div>
                        <div className="text-[11px] text-gray-500 mt-0.5">This week: {z.current_week_count} · Last week: {z.previous_week_count}</div>
                      </div>
                      <span className="text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full bg-red-100 text-red-800">RISING</span>
                    </div>
                  ))
                ) : (
                  <p className="text-[10px] font-black text-gray-500 tracking-[1px]">No zone is trending upward right now.</p>
                )}
              </div>

              <div className={`${card} mt-3`}>
                <h3 className={`${cardTitle} !mb-3`}>REPEAT SUBJECTS (LAST 30 DAYS)</h3>
                <p className="text-[11px] text-gray-500 mb-3.5 leading-4">
                  Same person or vehicle appearing across 3+ separate incidents. Review before acting — this is a suggestion, not an automatic blacklist.
                </p>
                {loadingRisk ? (
                  <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
                ) : riskReport?.repeat_subjects?.length ? (
                  riskReport.repeat_subjects.map((s, i) => (
                    <div key={i} className="flex items-center gap-2.5 py-2.5 border-t border-gray-200">
                      <div className="flex-1">
                        <div className="text-[13px] font-bold text-gray-900">{s.subject}</div>
                        <div className="text-[11px] text-gray-500 mt-0.5">{s.subject_type === 'vehicle' ? 'Vehicle' : 'Person'} · {s.count} incidents</div>
                      </div>
                      <a
                        href={window.location.pathname.startsWith('/admin') ? '/admin?page=reports' : '/m-and-e?page=blacklist'}
                        aria-label={`Suggest review for ${s.subject}`}
                        className="text-[11px] font-bold text-indigo-600 border border-indigo-600 rounded-lg px-2.5 py-1.5 bg-white"
                      >
                        Suggest Review
                      </a>
                    </div>
                  ))
                ) : (
                  <p className="text-[10px] font-black text-gray-500 tracking-[1px]">No repeat subjects found.</p>
                )}
              </div>
            </section>

            {!isAdminView && (
            <section>
              <h2 className={sectionTitle}>Send Intelligence Report to Admin</h2>
              <div className={card}>
                <p className="text-[11px] text-gray-500 mb-3.5 leading-4">
                  Add your own read on the numbers above - Admin sees this note alongside the real figures, not just the raw data.
                </p>
                <textarea
                  value={assessmentNote}
                  onChange={(e) => setAssessmentNote(e.target.value)}
                  placeholder="e.g. Zone 3 incidents are trending up - recommend extra patrols this week..."
                  rows={3}
                  className="w-full border border-gray-200 rounded-[10px] p-3 text-sm text-gray-900 min-h-[80px] mb-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {sendMessage && (
                  <div className="mb-3 text-sm text-gray-700 bg-gray-50 border border-gray-200 rounded-md px-3 py-2">{sendMessage}</div>
                )}
                <button
                  onClick={handleEscalateToAdmin}
                  disabled={isSending}
                  aria-label="Send intelligence report to Admin"
                  className="w-full flex items-center justify-center gap-2 bg-white border border-gray-200 rounded-xl p-4 text-[10px] font-extrabold text-gray-500 disabled:opacity-60"
                >
                  {isSending ? <Loader2 className="w-[18px] h-[18px] animate-spin text-indigo-600" /> : <><Send className="w-[18px] h-[18px] text-indigo-600" /> SEND TO ADMIN</>}
                </button>
              </div>
            </section>
            )}

            <section>
              <h2 className={sectionTitle}>Export Insights</h2>
              <div className="grid grid-cols-2 gap-3">
                <button onClick={handleExportSummary} aria-label="Export summary"
                  className="flex flex-col items-center gap-2 bg-white border border-gray-200 rounded-xl p-4 hover:bg-gray-50">
                  <FileText className="w-6 h-6 text-red-500" />
                  <span className="text-[10px] font-extrabold text-gray-500">SUMMARY</span>
                </button>
                <button onClick={handleExportCsv} aria-label="Export raw CSV"
                  className="flex flex-col items-center gap-2 bg-white border border-gray-200 rounded-xl p-4 hover:bg-gray-50">
                  <BarChart3 className="w-6 h-6 text-green-500" />
                  <span className="text-[10px] font-extrabold text-gray-500">RAW CSV</span>
                </button>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
};

export default MEAnalytics;