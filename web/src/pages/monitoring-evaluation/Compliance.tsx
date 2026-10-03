import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  UserX,
  CheckCheck,
  AlertCircle,
  Loader2,
  Send,
  FileText,
  Download,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import { performanceApi, broadcastApi, ApiOrgComplianceSummary } from '../../services/api';

type MetricStatus = 'good' | 'warning' | 'critical';

const statusFor = (rate: number): MetricStatus => (rate >= 90 ? 'good' : rate >= 70 ? 'warning' : 'critical');

const statusClasses: Record<MetricStatus, string> = {
  good: 'border-l-green-500 text-green-700 bg-green-50',
  warning: 'border-l-yellow-500 text-yellow-700 bg-yellow-50',
  critical: 'border-l-red-500 text-red-700 bg-red-50',
};

const Compliance: React.FC = () => {
  const [summary, setSummary] = useState<ApiOrgComplianceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [sendMessage, setSendMessage] = useState<string | null>(null);

  const fetchSummary = async () => {
    setLoading(true);
    try {
      const res = await performanceApi.getComplianceSummary();
      if (res.success) setSummary(res.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSummary();
  }, []);

  const hasData = !!summary?.has_data;
  const resolutionRate =
    summary && summary.incident_count > 0 ? (summary.resolved_incident_count / summary.incident_count) * 100 : null;

  const buildReportText = () => {
    if (!summary || !hasData) return 'M&E Compliance Report\n\nNo data available yet.';
    return [
      'M&E Compliance Report',
      '',
      `Compliance: ${Math.round(summary.compliance_score)}% (blend of attendance and incident handling across ${summary.operation_count} active operation${summary.operation_count === 1 ? '' : 's'})`,
      `Missed: ${summary.missed_count} rostered ${summary.missed_count === 1 ? 'person' : 'people'} never checked in`,
      `Attendance: ${Math.round(summary.attendance_rate)}% (${summary.present_count} of ${summary.roster_count} rostered checked in)`,
      `Incident Resolution: ${resolutionRate === null ? 'N/A' : `${Math.round(resolutionRate)}%`} (${summary.resolved_incident_count} of ${summary.incident_count} incidents resolved)`,
    ].join('\n');
  };

  // Phone shares the same text through the share sheet; a browser downloads it.
  const handleExportReport = () => {
    const blob = new Blob([buildReportText()], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'compliance-report.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSendToAdmin = async () => {
    setIsSending(true);
    setSendMessage(null);
    try {
      const res = await broadcastApi.createBroadcast({
        title: 'M&E Compliance Assessment',
        type: 'text',
        message: buildReportText(),
        targets: [{ role_name: 'admin' }],
      });
      if (res.success) {
        setSendMessage('Compliance assessment sent to Admin.');
      } else {
        throw new Error((res as any).message || 'Failed to send assessment.');
      }
    } catch (err: any) {
      setSendMessage(err.message || 'Failed to send assessment to Admin.');
    } finally {
      setIsSending(false);
    }
  };

  const metrics = summary && hasData
    ? [
        {
          id: 'compliance',
          title: 'Compliance',
          value: `${Math.round(summary.compliance_score)}%`,
          subtitle: `Blend of attendance and incident handling across ${summary.operation_count} active operation${summary.operation_count === 1 ? '' : 's'}`,
          status: statusFor(summary.compliance_score),
          icon: ShieldCheck,
        },
        {
          id: 'missed',
          title: 'Missed',
          value: summary.missed_count,
          subtitle: `${summary.missed_count} rostered ${summary.missed_count === 1 ? 'person' : 'people'} never checked in`,
          status: summary.missed_count === 0 ? 'good' : summary.missed_count <= 2 ? 'warning' : 'critical',
          icon: UserX,
        },
        {
          id: 'attendance',
          title: 'Attendance',
          value: `${Math.round(summary.attendance_rate)}%`,
          subtitle: `${summary.present_count} of ${summary.roster_count} rostered checked in`,
          status: statusFor(summary.attendance_rate),
          icon: CheckCheck,
        },
        {
          id: 'incidents',
          title: 'Incident Resolution',
          value: resolutionRate === null ? 'N/A' : `${Math.round(resolutionRate)}%`,
          subtitle:
            resolutionRate === null
              ? 'No incidents reported'
              : `${summary.resolved_incident_count} of ${summary.incident_count} incidents resolved`,
          status: resolutionRate === null ? 'good' : statusFor(resolutionRate),
          icon: AlertCircle,
        },
      ] as { id: string; title: string; value: string | number; subtitle: string; status: MetricStatus; icon: any }[]
    : [];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center space-x-3">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
          <ShieldCheck className="w-5 h-5 text-gray-900" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Compliance</h1>
          <p className="text-sm text-gray-600">Operational Metrics</p>
        </div>
      </div>

      {hasData && !loading && (
        <div className="grid grid-cols-3 gap-3 max-w-xl">
          {[
            { v: metrics[0]?.value, l: 'Compliance', c: 'text-green-600' },
            { v: metrics[1]?.value, l: 'Missed', c: 'text-red-600' },
            { v: metrics[2]?.value, l: 'Attendance', c: 'text-blue-600' },
          ].map((s) => (
            <div key={s.l} className="bg-white rounded-xl border border-gray-200 p-4 text-center shadow-sm">
              <div className={`text-2xl font-extrabold ${s.c}`}>{s.v}</div>
              <div className="text-xs text-gray-500 mt-1">{s.l}</div>
            </div>
          ))}
        </div>
      )}

      <h2 className="text-lg font-bold text-gray-900 -mb-2">Compliance Metrics</h2>
      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-gray-500" /></div>
      ) : hasData ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {metrics.map((metric) => (
            <div key={metric.id} className={`bg-white rounded-lg border border-gray-200 border-l-4 p-6 shadow-sm ${statusClasses[metric.status]}`}>
              <div className="flex items-center justify-between mb-3">
                <metric.icon className="w-6 h-6" />
              </div>
              <div className="text-2xl font-bold text-gray-900 mb-1">{metric.value}</div>
              <div className="text-sm font-semibold text-gray-800">{metric.title}</div>
              <div className="text-xs text-gray-500 mt-1">{metric.subtitle}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 p-12 shadow-sm text-center">
          <ShieldCheck className="w-12 h-12 mx-auto text-gray-300 mb-3" />
          <p className="text-gray-600 font-medium">No data available yet</p>
          <p className="text-sm text-gray-500 mt-1">Compliance metrics appear here once there is an active operation with a roster.</p>
        </div>
      )}

      <h2 className="text-lg font-bold text-gray-900 -mb-2">SOP Documents</h2>
      <div className="bg-white rounded-lg border border-gray-200 p-8 shadow-sm text-center">
        <FileText className="w-12 h-12 mx-auto text-gray-300 mb-2" />
        <p className="text-gray-900 font-semibold">No documents available</p>
        <p className="text-sm text-gray-500 mt-1">SOP documents will appear here when added</p>
      </div>

      <h2 className="text-lg font-bold text-gray-900 -mb-2">Export Reports</h2>
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        {sendMessage && (
          <div className="mb-4 text-sm text-gray-700 bg-gray-50 border border-gray-200 rounded-md px-3 py-2">{sendMessage}</div>
        )}
        <div className="flex flex-col sm:flex-row gap-3">
          <Button className="flex-1 bg-gray-900 hover:bg-gray-800 text-white font-extrabold tracking-wide" onClick={handleExportReport}>
            <Download className="w-4 h-4 mr-2" /> EXPORT REPORT
          </Button>
          <Button className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-extrabold tracking-wide" onClick={handleSendToAdmin} disabled={isSending}>
            {isSending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
            {isSending ? 'SENDING...' : 'SEND TO ADMIN'}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default Compliance;
