import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  Loader2,
  AlertCircle,
  Users,
  CheckCheck,
  UserMinus,
  Download,
  RefreshCw,
} from 'lucide-react';
import { performanceApi, ApiOrgComplianceSummary } from '../../services/api';

type MetricStatus = 'good' | 'warning' | 'critical';

interface SummaryMetric {
  id: string;
  title: string;
  value: string | number;
  subtitle: string;
  status: MetricStatus;
  Icon: React.ComponentType<{ className?: string }>;
}

const STATUS_STYLES: Record<MetricStatus, { border: string; text: string; dot: string }> = {
  good: { border: 'border-l-green-500', text: 'text-green-600', dot: 'bg-green-500' },
  warning: { border: 'border-l-amber-500', text: 'text-amber-600', dot: 'bg-amber-500' },
  critical: { border: 'border-l-red-500', text: 'text-red-600', dot: 'bg-red-500' },
};

const statusFor = (rate: number): MetricStatus => (rate >= 90 ? 'good' : rate >= 70 ? 'warning' : 'critical');

// Mirrors frontend/src/features/admin/screens/DailySummaryScreen.tsx (phone):
// "Daily Summary / Org-Wide Roster & Attendance", Deployed / Attendance /
// Missed cards, "Today's Numbers" with four status-coloured metric cards, and
// an Export section with EXPORT REPORT. Same endpoint, same numbers, same
// good / warning / critical rules.
const DailySummary: React.FC = () => {
  const [summary, setSummary] = useState<ApiOrgComplianceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const fetchSummary = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await performanceApi.getComplianceSummary();
      if (res.success) {
        setSummary(res.data);
      } else {
        throw new Error('Failed to load the daily summary');
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to fetch the daily summary');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSummary();
  }, []);

  const hasData = !!summary?.has_data;
  const resolutionRate = summary && summary.incident_count > 0
    ? (summary.resolved_incident_count / summary.incident_count) * 100
    : null;

  const metrics: SummaryMetric[] = summary && hasData
    ? [
        {
          id: 'deployed',
          title: 'Personnel Deployed',
          value: summary.roster_count,
          subtitle: `Rostered across ${summary.operation_count} active operation${summary.operation_count === 1 ? '' : 's'}`,
          status: 'good',
          Icon: Users,
        },
        {
          id: 'attendance',
          title: 'Attendance',
          value: `${Math.round(summary.attendance_rate)}%`,
          subtitle: `${summary.present_count} of ${summary.roster_count} rostered checked in`,
          status: statusFor(summary.attendance_rate),
          Icon: CheckCheck,
        },
        {
          id: 'missed',
          title: 'Missed',
          value: summary.missed_count,
          subtitle: `${summary.missed_count} rostered ${summary.missed_count === 1 ? 'person' : 'people'} never checked in`,
          status: summary.missed_count === 0 ? 'good' : summary.missed_count <= 2 ? 'warning' : 'critical',
          Icon: UserMinus,
        },
        {
          id: 'incidents',
          title: 'Incident Resolution',
          value: resolutionRate === null ? 'N/A' : `${Math.round(resolutionRate)}%`,
          subtitle: resolutionRate === null
            ? 'No incidents reported'
            : `${summary.resolved_incident_count} of ${summary.incident_count} incidents resolved`,
          status: resolutionRate === null ? 'good' : statusFor(resolutionRate),
          Icon: AlertCircle,
        },
      ]
    : [];

  const buildReportText = () =>
    `Daily Summary\n\n${hasData
      ? metrics.map((m) => `${m.title}: ${m.value} (${m.status.toUpperCase()})\n${m.subtitle}`).join('\n\n')
      : 'No data available yet.'}`;

  const handleExportReport = () => {
    setExportError(null);
    try {
      const blob = new Blob([buildReportText()], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'daily-summary.txt';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError('Could not export the report.');
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-3xl">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
            <BarChart3 className="w-5 h-5 text-gray-900" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Daily Summary</h1>
            <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">Org-Wide Roster &amp; Attendance</p>
          </div>
        </div>
        <button
          onClick={fetchSummary}
          disabled={loading}
          title="Refresh"
          className="p-2 border border-gray-300 rounded-lg text-gray-500 hover:bg-gray-50 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {loading ? (
        <div>
          <h2 className="text-lg font-bold text-gray-900 mb-3">Today&apos;s Numbers</h2>
          <div className="flex flex-col items-center gap-3 py-10 text-gray-500">
            <Loader2 className="w-10 h-10 animate-spin" />
            <p className="font-semibold">Loading real summary data…</p>
          </div>
        </div>
      ) : error ? (
        <div className="p-6 bg-red-50 border border-red-200 rounded-lg text-center">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-2" />
          <h3 className="text-lg font-medium text-red-800">Error Loading Data</h3>
          <p className="text-red-600 mb-4">{error}</p>
          <button onClick={fetchSummary} className="px-4 py-2 rounded-md bg-red-600 hover:bg-red-700 text-white text-sm font-semibold">Try Again</button>
        </div>
      ) : hasData && summary ? (
        <>
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-blue-700 text-white p-4 text-center shadow-sm">
              <div className="text-3xl font-extrabold">{summary.roster_count}</div>
              <div className="text-xs font-bold mt-1">Deployed</div>
            </div>
            <div className="rounded-xl bg-green-700 text-white p-4 text-center shadow-sm">
              <div className="text-3xl font-extrabold">{Math.round(summary.attendance_rate)}%</div>
              <div className="text-xs font-bold mt-1">Attendance</div>
            </div>
            <div className="rounded-xl bg-red-700 text-white p-4 text-center shadow-sm">
              <div className="text-3xl font-extrabold">{summary.missed_count}</div>
              <div className="text-xs font-bold mt-1">Missed</div>
            </div>
          </div>

          <div>
            <h2 className="text-lg font-bold text-gray-900 mb-3">Today&apos;s Numbers</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {metrics.map((m) => {
                const s = STATUS_STYLES[m.status];
                return (
                  <div key={m.id} className={`bg-white rounded-xl border border-gray-200 border-l-4 ${s.border} p-4 shadow-sm`}>
                    <div className="flex items-center justify-between mb-2">
                      <m.Icon className={`w-6 h-6 ${s.text}`} />
                      <span className={`w-2.5 h-2.5 rounded-full ${s.dot}`} />
                    </div>
                    <div className="text-3xl font-extrabold text-gray-900">{m.value}</div>
                    <div className="text-sm font-bold text-gray-900 mt-1">{m.title}</div>
                    <div className="text-xs text-gray-500 mt-1">{m.subtitle}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <div>
          <h2 className="text-lg font-bold text-gray-900 mb-3">Today&apos;s Numbers</h2>
          <div className="flex flex-col items-center text-center gap-2 py-10 text-gray-500">
            <BarChart3 className="w-12 h-12" />
            <p className="font-bold text-gray-900">No data available yet</p>
            <p className="text-sm max-w-sm">This summary appears once there is an active operation with a roster</p>
          </div>
        </div>
      )}

      <div>
        <h2 className="text-lg font-bold text-gray-900 mb-3">Export</h2>
        {exportError && <div className="p-3 mb-3 text-red-700 bg-red-100 border border-red-300 rounded-md text-sm">{exportError}</div>}
        <button
          onClick={handleExportReport}
          className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold tracking-wide"
        >
          <Download className="w-4 h-4" />
          EXPORT REPORT
        </button>
      </div>
    </div>
  );
};

export default DailySummary;
