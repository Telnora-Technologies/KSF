import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Save, Send, CheckCircle2 } from 'lucide-react';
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

// Mirrors frontend/src/features/gideon/screens/SendOperationReportScreen.tsx
// (phone): pick one of your operations, see the auto-pulled incident counts,
// write "Your Summary" and "Send Report to Admin". Kept from the old web page:
// the Event Summary form (the same endpoint Admin's Operation Reports uses).
const PRIMARY = '#4F46E5';

const GideonOperationReport: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [loadingIncidents, setLoadingIncidents] = useState(false);
  const [operations, setOperations] = useState<ApiOperation[]>([]);
  const [selectedOpId, setSelectedOpId] = useState<number | null>(null);
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);

  const [summaryForm, setSummaryForm] = useState<Record<string, string>>({});
  const [savingSummary, setSavingSummary] = useState(false);
  const [summarySaved, setSummarySaved] = useState(false);

  const [narrative, setNarrative] = useState('');
  const [sendingReport, setSendingReport] = useState(false);

  const operation = operations.find((o) => o.id === selectedOpId) || null;

  useEffect(() => {
    (async () => {
      try {
        const opsRes = await operationsApi.getGideonOperations();
        setOperations(opsRes.success ? opsRes.data : []);
      } catch {
        setOperations([]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!operation) { setIncidents([]); return; }
    const source = (operation.event_summary as any) || {};
    const prefilled: Record<string, string> = {};
    SUMMARY_FIELDS.forEach((f) => { if (source[f.key] !== undefined) prefilled[f.key] = String(source[f.key]); });
    setSummaryForm(prefilled);
    setSummarySaved(false);
    setLoadingIncidents(true);
    operationsApi.getOperationIncidents(operation.id)
      .then((r) => setIncidents(r.success ? r.data : []))
      .catch(() => setIncidents([]))
      .finally(() => setLoadingIncidents(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedOpId]);

  const severityCounts = incidents.reduce<Record<string, number>>((acc, i) => {
    acc[i.severity] = (acc[i.severity] || 0) + 1;
    return acc;
  }, {});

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
      setOperations((prev) => prev.map((o) => (o.id === operation.id ? { ...o, event_summary: payload } : o)));
      setSummarySaved(true);
    } catch (err: any) {
      alert(err.message || 'Failed to save summary.');
    } finally {
      setSavingSummary(false);
    }
  };

  const handleSendReport = async () => {
    if (!operation) { alert('Choose which operation this report covers.'); return; }
    if (!narrative.trim()) { alert('Add a short narrative summarizing what happened.'); return; }
    setSendingReport(true);
    try {
      const res = await operationsApi.sendOperationReport(operation.id, { narrative: narrative.trim() });
      if (!res.success) throw new Error((res as any).message || 'Failed to send operation report.');
      alert('Your operation report has been sent to Admin.');
      navigate('/gideon');
    } catch (err: any) {
      alert(err.message || 'Failed to send operation report.');
    } finally {
      setSendingReport(false);
    }
  };

  if (loading) {
    return <div className="p-6 flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-gray-500" /></div>;
  }

  const label = 'text-sm font-bold text-gray-900 mb-2 mt-4';

  return (
    <div className="p-6 max-w-2xl space-y-2">
      <h1 className="text-xl font-bold text-gray-900">Send Operation Report</h1>

      <p className={label}>Operation</p>
      {operations.length === 0 ? (
        <p className="italic text-gray-500">No operations assigned to you yet.</p>
      ) : (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {operations.map((op) => (
            <button key={op.id} onClick={() => setSelectedOpId(op.id)} aria-label={`Operation: ${op.name}${selectedOpId === op.id ? ', selected' : ''}`}
              className={`flex-shrink-0 max-w-[180px] truncate px-4 py-2.5 rounded-full border text-[13px] font-semibold ${selectedOpId === op.id ? 'text-white border-indigo-600' : 'bg-white text-gray-500 border-gray-200'}`}
              style={selectedOpId === op.id ? { backgroundColor: PRIMARY } : undefined}>
              {op.name}
            </button>
          ))}
        </div>
      )}

      {operation && (
        <>
          <div className="bg-white rounded-xl border border-gray-200 p-4 mt-3">
            <p className="text-base font-bold text-gray-900 mb-1">{operation.name}</p>
            <p className="text-[13px] text-gray-500">{operation.venue} · {formatDate(operation.event_date)}</p>
            <p className="text-[13px] text-gray-500 capitalize">Status: {operation.status}</p>
          </div>

          <p className={label}>Auto-Pulled Summary</p>
          {loadingIncidents ? (
            <Loader2 className="w-5 h-5 animate-spin text-indigo-600 my-3" />
          ) : (
            <div className="flex flex-wrap gap-2.5">
              <div className="flex-grow min-w-[90px] text-center bg-white rounded-xl border border-gray-200 py-3.5">
                <div className="text-[22px] font-bold text-gray-900">{incidents.length}</div>
                <div className="text-xs text-gray-500 mt-0.5">Total Incidents</div>
              </div>
              {Object.entries(severityCounts).map(([severity, count]) => (
                <div key={severity} className="flex-grow min-w-[90px] text-center bg-white rounded-xl border border-gray-200 py-3.5">
                  <div className="text-[22px] font-bold text-gray-900">{count}</div>
                  <div className="text-xs text-gray-500 mt-0.5 capitalize">{severity}</div>
                </div>
              ))}
            </div>
          )}

          <p className={label}>Your Summary</p>
          <textarea
            value={narrative}
            onChange={(e) => setNarrative(e.target.value)}
            placeholder="Summarize what happened during this operation — key events, outcomes, concerns..."
            className="w-full min-h-[140px] bg-white rounded-xl border border-gray-200 p-3.5 text-[15px] text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />

          <button onClick={handleSendReport} disabled={sendingReport} aria-label="Send report to Admin" data-tour="gideon.report_send"
            className="w-full mt-3 flex items-center justify-center gap-2 py-4 rounded-xl text-white font-bold disabled:opacity-60" style={{ backgroundColor: PRIMARY }}>
            {sendingReport ? <Loader2 className="w-5 h-5 animate-spin" /> : <><Send className="w-5 h-5" /> Send Report to Admin</>}
          </button>

          {/* Web extra: the event summary form (same endpoint as Admin's Operation Reports). */}
          <div className="bg-white border border-gray-200 rounded-xl p-6 mt-8">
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
        </>
      )}
    </div>
  );
};

export default GideonOperationReport;