import React, { useState, useEffect, useMemo } from 'react';
import {
  BarChart3,
  TrendingUp,
  Clock,
  AlertTriangle,
  Loader2,
  Send,
  Download,
  FileText,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import { incidentApi, broadcastApi, ApiIncident } from '../../services/api';
import { exportToCsv } from '../../utils/exportCsv';

interface RiskReport {
  rising_zones: { region: string; current_week_count: number; previous_week_count: number; total_last_14_days: number }[];
  repeat_subjects: { subject: string; subject_type: string; count: number; incident_ids: number[] }[];
}

const MEAnalytics: React.FC = () => {
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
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
  }, []);

  const stats = useMemo(() => {
    if (incidents.length === 0) return { rate: '0%', avg: 'N/A', total: 0, escalationRate: '0%' };
    const resolved = incidents.filter((i) => i.status === 'Closed').length;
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
    `Resolution Rate: ${stats.rate}\nAvg Response Time: ${stats.avg}\nTotal Incidents: ${stats.total}\nEscalation Rate: ${stats.escalationRate}\n\n` +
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

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center space-x-3">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
          <BarChart3 className="w-5 h-5 text-gray-900" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">Analytics</h1>
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-gray-500" /></div>
      ) : (
        <>
          {/* Stats */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
              <TrendingUp className="w-6 h-6 text-green-600 mb-3" />
              <div className="text-2xl font-bold text-gray-900">{stats.rate}</div>
              <div className="text-sm text-gray-600">Resolution Rate</div>
            </div>
            <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
              <Clock className="w-6 h-6 text-blue-600 mb-3" />
              <div className="text-2xl font-bold text-gray-900">{stats.avg}</div>
              <div className="text-sm text-gray-600">Avg Response</div>
            </div>
            <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
              <AlertTriangle className="w-6 h-6 text-orange-600 mb-3" />
              <div className="text-2xl font-bold text-gray-900">{stats.total}</div>
              <div className="text-sm text-gray-600">Total Incidents</div>
            </div>
            <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
              <AlertTriangle className="w-6 h-6 text-red-600 mb-3" />
              <div className="text-2xl font-bold text-gray-900">{stats.escalationRate}</div>
              <div className="text-sm text-gray-600">Escalation Rate</div>
            </div>
          </div>

          {/* Zone Frequency */}
          <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
            <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4">Incident Hotspots</h3>
            {zoneFrequency.length > 0 ? (
              <div className="space-y-3">
                {zoneFrequency.map((z, i) => {
                  const maxCount = zoneFrequency[0]?.count || 1;
                  return (
                    <div key={i} className="flex items-center gap-3">
                      <div className="w-24 text-xs font-medium text-gray-600 truncate">{z.zone}</div>
                      <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div className="h-full bg-red-500 rounded-full" style={{ width: `${(z.count / maxCount) * 100}%` }} />
                      </div>
                      <div className="w-8 text-xs font-semibold text-gray-900 text-right">{z.count}</div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-gray-500 italic">No zone data available.</p>
            )}
          </div>

          {/* Recurring Risk Patterns */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
              <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4">Rising Zones (14 days)</h3>
              {loadingRisk ? (
                <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
              ) : riskReport?.rising_zones?.length ? (
                <div className="divide-y divide-gray-100">
                  {riskReport.rising_zones.map((z, i) => (
                    <div key={i} className="py-2 flex items-center justify-between">
                      <div>
                        <div className="text-sm font-medium text-gray-900">{z.region}</div>
                        <div className="text-xs text-gray-500">This week: {z.current_week_count} · Last week: {z.previous_week_count}</div>
                      </div>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700">RISING</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500 italic">No zone is trending upward right now.</p>
              )}
            </div>

            <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
              <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-2">Repeat Subjects (30 days)</h3>
              <p className="text-xs text-gray-500 mb-4">Same person or vehicle across 3+ incidents. Review before acting — this is a suggestion, not an automatic blacklist.</p>
              {loadingRisk ? (
                <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
              ) : riskReport?.repeat_subjects?.length ? (
                <div className="divide-y divide-gray-100">
                  {riskReport.repeat_subjects.map((s, i) => (
                    <div key={i} className="py-2 flex items-center justify-between">
                      <div>
                        <div className="text-sm font-medium text-gray-900">{s.subject}</div>
                        <div className="text-xs text-gray-500 capitalize">{s.subject_type} · {s.count} incidents</div>
                      </div>
                      <a
                        href="/monitoring-evaluation?page=blacklist"
                        className="text-xs font-medium text-blue-600 hover:text-blue-800 border border-blue-200 rounded px-2 py-1"
                      >
                        Suggest Review
                      </a>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500 italic">No repeat subjects found.</p>
              )}
            </div>
          </div>

          {/* Escalate / Export */}
          <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Send Intelligence Report to Admin</h3>
            <p className="text-sm text-gray-500 mb-4">
              Add a written assessment — Admin sees your note alongside the real figures above.
            </p>
            <textarea
              value={assessmentNote}
              onChange={(e) => setAssessmentNote(e.target.value)}
              placeholder="e.g. Zone 3 incidents are trending up - recommend extra patrols this week..."
              rows={3}
              className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500 mb-4"
            />
            {sendMessage && (
              <div className="mb-4 text-sm text-gray-700 bg-gray-50 border border-gray-200 rounded-md px-3 py-2">{sendMessage}</div>
            )}
            <div className="flex items-center space-x-3">
              <Button
                className="bg-gray-900 hover:bg-gray-800 text-white"
                onClick={handleEscalateToAdmin}
                disabled={isSending}
              >
                {isSending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
                Send to Admin
              </Button>
              <Button variant="outline" className="text-gray-700 border-gray-300" onClick={handleExportSummary}>
                <FileText className="w-4 h-4 mr-2" />
                Export Summary
              </Button>
              <Button variant="outline" className="text-gray-700 border-gray-300" onClick={handleExportCsv}>
                <Download className="w-4 h-4 mr-2" />
                Export Raw CSV
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default MEAnalytics;
