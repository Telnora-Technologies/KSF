import React, { useEffect, useState } from 'react';
import { FileText, Loader2, Save, Send, CheckCircle2 } from 'lucide-react';
import Button from '../../components/ui/Button';
import {
  operationsApi,
  ApiOperation,
  ApiIncident,
} from '../../services/api';

const formatDate = (dateString?: string) => {
  if (!dateString) return 'N/A';
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return 'N/A';
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
};

// Mirrors admin/OperationReports.tsx's SUMMARY_FIELDS exactly (and in turn
// frontend/src/features/admin/screens/EventSummaryScreen.tsx) so a summary
// filled in by Gideon looks the same as one filled in by Admin.
const SUMMARY_FIELDS: { key: string; label: string; multiline?: boolean }[] = [
  { key: 'total_attendees', label: 'Total Attendees' },
  { key: 'personnel_deployed', label: 'Personnel Deployed' },
  { key: 'incidents_reported', label: 'Incidents Reported' },
  { key: 'arrests_made', label: 'Arrests Made' },
  { key: 'medical_cases', label: 'Medical Cases' },
  { key: 'vehicles_on_ground', label: 'Vehicles on Ground' },
  { key: 'duration_hours', label: 'Duration (hours)' },
  { key: 'overall_rating', label: 'Overall Rating (1-5)' },
  { key: 'notable_incidents', label: 'Notable Incidents', multiline: true },
  { key: 'recommendations', label: 'Recommendations', multiline: true },
  { key: 'conclusion', label: 'Overall Conclusion', multiline: true },
];

// End-of-operation report for the Gideon's own operation: fill in/update the
// event summary (operationsApi.updateEventSummary, the same endpoint
// OperationReports.tsx uses) and send the narrative report to Admin
// (operationsApi.sendOperationReport -> POST /gideon/operations/:id/report,
// matching SendOperationReportScreen.tsx on the phone).
const GideonOperationReport: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [operation, setOperation] = useState<ApiOperation | null>(null);
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);

  const [summaryForm, setSummaryForm] = useState<Record<string, string>>({});
  const [savingSummary, setSavingSummary] = useState(false);
  const [summarySaved, setSummarySaved] = useState(false);

  const [narrative, setNarrative] = useState('');
  const [sendingReport, setSendingReport] = useState(false);
  const [reportSent, setReportSent] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const opsRes = await operationsApi.getGideonOperations();
      const ops = opsRes.success ? opsRes.data : [];
      const activeOp = ops.find((o) => o.status === 'active') || ops[0] || null;
      setOperation(activeOp);

      if (activeOp) {
        const source = (activeOp.event_summary as any) || {};
        const prefilled: Record<string, string> = {};
        SUMMARY_FIELDS.forEach((f) => {
          if (source[f.key] !== undefined) prefilled[f.key] = String(source[f.key]);
        });
        setSummaryForm(prefilled);

        const incRes = await operationsApi.getOperationIncidents(activeOp.id);
        if (incRes.success) setIncidents(incRes.data);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load operation report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleSaveSummary = async () => {
    if (!operation) return;
    for (const f of SUMMARY_FIELDS) {
      if (f.multiline) continue;
      const val = summaryForm[f.key]?.trim();
      if (val && Number.isNaN(Number(val))) {
        alert(`"${f.label}" must be a number (you entered "${val}").`);
        return;
      }
    }
    setSavingSummary(true);
    setSummarySaved(false);
    try {
      const payload: Record<string, any> = {};
      SUMMARY_FIELDS.forEach((f) => {
        const val = summaryForm[f.key]?.trim();
        if (val === undefined || val === '') return;
        payload[f.key] = f.multiline ? val : Number(val);
      });
      const res = await operationsApi.updateEventSummary(operation.id, payload);
      if (!res.success) throw new Error((res as any).message || 'Failed to save summary.');
      setOperation({ ...operation, event_summary: payload });
      setSummarySaved(true);
    } catch (err: any) {
      alert(err.message || 'Failed to save summary.');
    } finally {
      setSavingSummary(false);
    }
  };

  const handleSendReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!operation || !narrative.trim()) return;
    setSendingReport(true);
    setReportSent(false);
    try {
      const res = await operationsApi.sendOperationReport(operation.id, { narrative: narrative.trim() });
      if (!res.success) throw new Error((res as any).message || 'Failed to send report.');
      setReportSent(true);
      setNarrative('');
    } catch (err: any) {
      alert(err.message || 'Failed to send report.');
    } finally {
      setSendingReport(false);
    }
  };

  if (loading) {
    return <div className="p-6 flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-gray-500" /></div>;
  }

  const critical = incidents.filter((i) => i.severity === 'critical').length;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center space-x-3">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center"><FileText className="w-5 h-5 text-gray-900" /></div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Send Operation Report</h1>
          <p className="text-sm text-gray-600">{operation ? operation.name : 'No operation currently assigned'}</p>
        </div>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-4">{error}</div>}

      {!operation ? (
        <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 text-sm rounded-lg p-4">
          You are not currently commanding an active operation.
        </div>
      ) : (
        <>
          <div className="bg-white border border-gray-200 rounded-xl p-6 grid grid-cols-1 md:grid-cols-4 gap-4">
            <div><div className="text-xs text-gray-500 uppercase mb-1">Venue</div><div className="text-sm font-medium text-gray-900">{operation.venue}</div></div>
            <div><div className="text-xs text-gray-500 uppercase mb-1">Date</div><div className="text-sm font-medium text-gray-900">{formatDate(operation.event_date)}</div></div>
            <div><div className="text-xs text-gray-500 uppercase mb-1">Incidents</div><div className="text-sm font-medium text-gray-900">{incidents.length} ({critical} critical)</div></div>
            <div><div className="text-xs text-gray-500 uppercase mb-1">Status</div><div className="text-sm font-medium text-gray-900 capitalize">{operation.status}</div></div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Event Summary</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {SUMMARY_FIELDS.map((f) => (
                <div key={f.key} className={f.multiline ? 'md:col-span-2' : ''}>
                  <label className="block text-xs font-medium text-gray-600 mb-1">{f.label}</label>
                  {f.multiline ? (
                    <textarea rows={2} value={summaryForm[f.key] || ''} onChange={(e) => setSummaryForm((prev) => ({ ...prev, [f.key]: e.target.value }))} className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm" />
                  ) : (
                    <input type="text" value={summaryForm[f.key] || ''} onChange={(e) => setSummaryForm((prev) => ({ ...prev, [f.key]: e.target.value }))} className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm" />
                  )}
                </div>
              ))}
            </div>
            <div className="flex items-center justify-end gap-3 pt-4">
              {summarySaved && <span className="text-sm text-emerald-600 flex items-center"><CheckCircle2 className="w-4 h-4 mr-1" /> Saved</span>}
              <Button disabled={savingSummary} onClick={handleSaveSummary} className="bg-gray-900 hover:bg-gray-800 text-white">
                {savingSummary ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />} Save Summary
              </Button>
            </div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-2">Send Report to Admin</h2>
            <p className="text-sm text-gray-500 mb-4">A written narrative for this operation, sent directly to Admin.</p>
            <form onSubmit={handleSendReport} className="space-y-4">
              <textarea
                rows={6}
                value={narrative}
                onChange={(e) => setNarrative(e.target.value)}
                placeholder="Summarize how the operation went, any notable events, and recommendations..."
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm"
                required
              />
              <div className="flex items-center justify-end gap-3">
                {reportSent && <span className="text-sm text-emerald-600 flex items-center"><CheckCircle2 className="w-4 h-4 mr-1" /> Report sent</span>}
                <Button type="submit" disabled={sendingReport || !narrative.trim()} className="bg-red-600 hover:bg-red-700 text-white">
                  {sendingReport ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Send className="w-4 h-4 mr-2" />} Send Report
                </Button>
              </div>
            </form>
          </div>
        </>
      )}
    </div>
  );
};

export default GideonOperationReport;
