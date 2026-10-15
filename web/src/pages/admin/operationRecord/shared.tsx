import React, { useEffect, useRef, useState } from 'react';
import { Download, FileSpreadsheet, FileText, X } from 'lucide-react';
import { errText, opsRecordApi, RecCategory, RecExportCategory, RecFilters, RecItem } from '../../../services/opsRecordApi';

// Small pieces shared by the operation record pages. Everything here is read-only and logs nothing.

export const TAB_LABEL: Record<string, string> = {
  overview: 'Overview',
  timeline: 'Timeline',
  incidents: 'Incidents',
  routine_checks: 'Routine checks',
  attendance: 'Attendance',
  activity: 'Activity',
  gps: 'GPS trails',
};

export const SEVERITIES = ['critical', 'moderate', 'minor'];
export const INCIDENT_STATUSES = ['Open', 'In Progress', 'Resolved', 'Closed'];
export const CHECK_STATUSES = ['ok', 'issue', 'waiting', 'partly answered', 'answered'];
export const ACTIVITY_KINDS = [
  'operation_change', 'roster_added', 'roster_removed', 'team_lead_set', 'team_lead_removed', 'gideon_removed', 'incident_closed', 'incident_note',
  'incident_released', 'incident_reassigned', 'broadcast_sent', 'shift_scheduled', 'shift_missed', 'rule_triggered', 'equipment_issue', 'equipment_return',
  'equipment_lost', 'equipment_writeoff', 'equipment_adjust', 'equipment_undo', 'equipment_requested', 'equipment_request_decided', 'roll_call_taken',
  'roll_call_closed', 'transport_program_planned', 'group_chat_opened', 'check_refused',
];
export const TIMELINE_KINDS = ['incidents', 'routine_checks', 'attendance', 'activity', 'routine_checks.check', 'routine_checks.request', 'attendance.check_in', 'attendance.check_out'];

/** What the person on a row did: a routine REQUEST's person is the one who asked. */
export const personRoleLabel = (it: { category: string; kind: string; asked_by?: unknown }): string => {
  if (it.category === 'routine_checks') {
    if (it.kind.endsWith('request')) return 'Asked by';
    return it.asked_by ? 'Answered by' : 'Reported by';
  }
  return it.category === 'incidents' ? 'Reported by' : 'Person';
};

export const humanize = (s: string | null | undefined): string => {
  const t = String(s || '').replace(/[_-]+/g, ' ').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
};

/** The day ("YYYY-MM-DD") and time ("HH:MM") of a row, in Nigerian time. at_local is used when the server sends it. */
export function localParts(at: string | undefined, _atLocal?: string): { day: string; time: string } {
  const d = at ? new Date(at) : null;
  if (!d || isNaN(d.getTime())) return { day: '', time: '' };
  const iso = new Date(d.getTime() + 60 * 60 * 1000).toISOString(); // Nigeria is always UTC+1
  return { day: iso.slice(0, 10), time: iso.slice(11, 16) };
}

export const dayHeading = (day: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return 'Date not known';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
};

export const whenText = (iso?: string | null): string => {
  if (!iso) return 'Not recorded';
  const { day, time } = localParts(iso);
  if (!day) return 'Not recorded';
  return `${dayHeading(day)}, ${time}`;
};

/** "routine_checks.check" -> "Routine checks: check" */
export const kindLabel = (k: string): string => k.split('.').map(humanize).join(': ');

export const distanceText = (m: number): string => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

const SEV_STYLE: Record<string, string> = {
  critical: 'bg-red-100 text-red-800 border-red-300',
  moderate: 'bg-amber-100 text-amber-800 border-amber-300',
  minor: 'bg-green-100 text-green-800 border-green-300',
  high: 'bg-orange-100 text-orange-800 border-orange-300',
  medium: 'bg-amber-100 text-amber-800 border-amber-300',
  low: 'bg-green-100 text-green-800 border-green-300',
};
const STATUS_STYLE = (s: string): string => {
  const t = s.toLowerCase();
  if (/^(resolved|closed|done|ok|complete|accepted|answered)$/.test(t)) return 'bg-green-100 text-green-800 border-green-300';
  if (/(issue|problem|late|refused|overdue|escalat|rejected)/.test(t)) return 'bg-red-100 text-red-800 border-red-300';
  if (/(open|new|pending|waiting|assigned|progress|partly)/.test(t)) return 'bg-blue-100 text-blue-800 border-blue-300';
  return 'bg-gray-100 text-gray-800 border-gray-300';
};

/** A badge always carries its words, so colour is never the only signal. */
export const Badge: React.FC<{ kind: 'severity' | 'status'; value: string }> = ({ kind, value }) => {
  const cls = kind === 'severity' ? (SEV_STYLE[value.toLowerCase()] || 'bg-gray-100 text-gray-800 border-gray-300') : STATUS_STYLE(value);
  return <span className={`inline-block px-2 py-0.5 rounded-full border text-[11px] font-bold ${cls}`}>{kind === 'severity' ? `${humanize(value)} severity` : humanize(value)}</span>;
};

const BASE_KEYS = new Set(['id', 'category', 'kind', 'at', 'at_local', 'person', 'title', 'detail', 'severity', 'status', 'ref']);

const EXTRA_LABEL: Record<string, string> = {
  code: 'Reference code', type: 'Type', location_text: 'Where', reporter: 'Reported by', assigned_to: 'Handled by', resolved_at: 'Resolved at',
  media_count: 'Photos and videos', check_status: 'Answer', note: 'Note', asked_by: 'Asked by', asked_scope: 'Asked of', answered_at: 'Answered at',
  request_id: 'Request number', event: 'What happened', method: 'How', within_venue: 'At the venue', late_minutes: 'Minutes late',
  action: 'Action', source: 'Where it came from', description: 'Description',
};

export const extraFields = (it: RecItem): { label: string; value: string }[] => {
  const out: { label: string; value: string }[] = [];
  Object.entries(it).forEach(([k, v]) => {
    if (BASE_KEYS.has(k) || v === null || v === undefined || v === '') return;
    let text: string;
    if (typeof v === 'boolean') text = v ? 'Yes' : 'No';
    else if (typeof v === 'object') text = JSON.stringify(v);
    else if (/_at$/.test(k)) text = whenText(String(v));
    else if (k === 'late_minutes') text = Number(v) > 0 ? `${v} min late` : 'On time';
    else text = String(v);
    out.push({ label: EXTRA_LABEL[k] || humanize(k), value: k === 'check_status' || k === 'method' || k === 'event' || k === 'source' ? humanize(text) : text });
  });
  return out;
};

export const Spinner: React.FC<{ text?: string }> = ({ text = 'Loading…' }) => (
  <div className="flex items-center justify-center gap-2 py-12 text-gray-700 text-sm" role="status">
    <span className="animate-spin rounded-full h-5 w-5 border-b-2 border-indigo-600" />{text}
  </div>
);

export const EmptyState: React.FC<{ title: string; hint?: string }> = ({ title, hint }) => (
  <div className="text-center py-12 px-4">
    <p className="text-[17px] font-bold text-gray-900 mb-1">{title}</p>
    {hint && <p className="text-[13px] text-gray-600">{hint}</p>}
  </div>
);

export const ErrorState: React.FC<{ message: string; onRetry?: () => void }> = ({ message, onRetry }) => (
  <div className="text-center py-10 px-4" role="alert">
    <p className="text-sm font-semibold text-red-700 mb-3">{message}</p>
    {onRetry && <button onClick={onRetry} className="min-h-[44px] px-5 rounded-xl bg-indigo-600 text-white text-sm font-semibold">Try again</button>}
  </div>
);

/** The pop-up that shows every field of one row. */
export const Sheet: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="bg-white text-gray-900 w-full sm:max-w-lg max-h-[88vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 mb-3">
          <h2 className="flex-1 text-lg font-bold text-gray-900">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="min-w-[44px] min-h-[44px] -m-2 flex items-center justify-center rounded-lg text-gray-700 hover:bg-gray-100"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
};

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * The download buttons: this tab as a PDF or spreadsheet (with the filters on screen), and the whole operation.
 * Only one download runs at a time, and the buttons stay switched off until it is finished.
 */
export const ExportBar: React.FC<{
  opId: number; category: RecExportCategory | null; filters: RecFilters; tabLabel: string;
}> = ({ opId, category, filters, tabLabel }) => {
  const [busy, setBusy] = useState<string>('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const lock = useRef(false);

  const run = async (key: string, cat: RecExportCategory, format: 'pdf' | 'csv', f: RecFilters) => {
    if (lock.current) return;
    lock.current = true; setBusy(key); setError(''); setDone('');
    try {
      const { blob, filename } = await opsRecordApi.exportFile(opId, cat, format, f);
      saveBlob(blob, filename);
      setDone(`Saved ${filename}`);
    } catch (e) { setError(errText(e)); }
    finally { lock.current = false; setBusy(''); }
  };

  const btn = 'min-h-[44px] px-3.5 inline-flex items-center justify-center gap-2 rounded-xl border text-sm font-semibold disabled:opacity-50';
  const light = `${btn} bg-white border-gray-300 text-gray-900 hover:bg-gray-50`;
  const dark = `${btn} bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700`;
  const off = !!busy;
  return (
    <div data-tour="rec.export" className="bg-white border border-gray-200 rounded-2xl p-3 space-y-2 text-gray-900">
      <div className="flex flex-wrap gap-2">
        {category && (
          <>
            <button className={dark} disabled={off} onClick={() => run('tab-pdf', category, 'pdf', filters)} aria-label={`Download ${tabLabel} as PDF`}>
              <FileText className="w-4 h-4" />Download PDF
            </button>
            <button className={dark} disabled={off} onClick={() => run('tab-csv', category, 'csv', filters)} aria-label={`Download ${tabLabel} as spreadsheet`}>
              <FileSpreadsheet className="w-4 h-4" />Download spreadsheet (CSV)
            </button>
          </>
        )}
        <button className={light} disabled={off} onClick={() => run('all-pdf', 'all', 'pdf', { order: 'asc' })}>
          <Download className="w-4 h-4" />Whole operation PDF
        </button>
        <button className={light} disabled={off} onClick={() => run('all-csv', 'timeline', 'csv', { order: 'asc' })}>
          <Download className="w-4 h-4" />Whole operation CSV (timeline)
        </button>
      </div>
      {busy && <p className="text-xs text-gray-700" role="status">{busy.startsWith('all') ? 'Preparing the whole operation file… this can take a little while.' : 'Preparing your file… please wait.'}</p>}
      {done && !busy && <p className="text-xs text-green-700" role="status">{done}</p>}
      {error && <p className="text-xs text-red-700" role="alert">{error}</p>}
      {category && <p className="text-[11px] text-gray-600">The tab buttons use the filters you have set above.</p>}
    </div>
  );
};

export type { RecCategory };
