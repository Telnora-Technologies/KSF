import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckSquare, ClipboardList, Clock, LogIn, MapPin, Activity, RefreshCw } from 'lucide-react';
import { errText, opsRecordApi, RecSummary } from '../../../services/opsRecordApi';
import { dayHeading, EmptyState, ErrorState, ExportBar, humanize, localParts, Spinner, TAB_LABEL, whenText } from './shared';
import RecordList from './RecordList';
import RecordGps from './RecordGps';

type Tab = 'overview' | 'timeline' | 'incidents' | 'routine_checks' | 'attendance' | 'activity' | 'gps';

const dayOf = (iso?: string | null): string => (iso ? localParts(iso).day : '');

const RecordPage: React.FC<{ opId: number; onBack: () => void }> = ({ opId, onBack }) => {
  const [sum, setSum] = useState<RecSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('overview');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setSum(await opsRecordApi.summary(opId)); }
    catch (e) { setError(errText(e)); }
    finally { setLoading(false); }
  }, [opId]);
  useEffect(() => { setTab('overview'); load(); }, [load]);

  if (loading && !sum) return <Spinner text="Opening the record…" />;
  if (error && !sum) return (
    <div className="space-y-3">
      <button onClick={onBack} className="min-h-[44px] px-3 text-sm font-semibold text-indigo-700">← All operations</button>
      <ErrorState message={error} onRetry={load} />
    </div>
  );
  if (!sum) return null;

  const op = sum.operation;
  const c = sum.counts;
  const tabs: { id: Tab; count?: number }[] = [
    { id: 'overview' },
    { id: 'timeline', count: c.incidents + c.routine_checks + c.routine_requests + c.attendance + c.activity },
    { id: 'incidents', count: c.incidents },
    { id: 'routine_checks', count: c.routine_checks + c.routine_requests },
    { id: 'attendance', count: c.attendance },
    { id: 'activity', count: c.activity },
    { id: 'gps', count: c.gps_people },
  ];
  const tiles: { id: Tab; icon: React.ElementType; label: string; value: number; hint: string }[] = [
    { id: 'incidents', icon: AlertTriangle, label: 'Incidents', value: c.incidents, hint: 'Reported during the operation' },
    { id: 'routine_checks', icon: ClipboardList, label: 'Routine checks', value: c.routine_checks, hint: `${c.routine_requests} request${c.routine_requests === 1 ? '' : 's'} sent` },
    { id: 'attendance', icon: LogIn, label: 'Attendance', value: c.attendance, hint: 'Check-ins and check-outs' },
    { id: 'activity', icon: Activity, label: 'Activity', value: c.activity, hint: 'What people did in the app' },
    { id: 'gps', icon: MapPin, label: 'GPS trails', value: c.gps_people, hint: `${c.gps_points} location points` },
    { id: 'timeline', icon: Clock, label: 'Timeline', value: c.incidents + c.routine_checks + c.routine_requests + c.attendance + c.activity, hint: 'Everything, in order' },
  ];
  const nothing = tiles.every((t) => t.id === 'timeline' || t.value === 0);
  const period = op.start_time && op.end_time ? `${String(op.start_time).slice(0, 5)} - ${String(op.end_time).slice(0, 5)}` : '';
  const startDay = op.event_date ? String(op.event_date).slice(0, 10) : '';
  const endDay = op.end_date ? String(op.end_date).slice(0, 10) : '';
  const dateText = startDay ? (endDay && endDay !== startDay ? `${dayHeading(startDay)} to ${dayHeading(endDay)}` : dayHeading(startDay)) : '';

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2">
        <button onClick={onBack} aria-label="Back to all operations" className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-gray-900 hover:bg-gray-100">←</button>
        <div className="flex-1 min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-600">Operation record · OP-{op.id}</div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-gray-900 break-words">{op.name}</h1>
          <p className="text-sm text-gray-700">
            {[humanize(op.status), op.venue, dateText, period, op.gideon_name ? `Gideon: ${op.gideon_name}` : ''].filter(Boolean).join(' · ')}
          </p>
        </div>
        <button onClick={load} aria-label="Refresh" className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100"><RefreshCw className="w-5 h-5" /></button>
      </div>

      {sum.notes && sum.notes.length > 0 && (
        <p className="text-xs text-gray-600">Some activity sources could not be read: {sum.notes.join(' ')}</p>
      )}

      <div data-tour="rec.tabs" role="tablist" aria-label="Parts of the record" className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`flex-shrink-0 min-h-[44px] px-3.5 rounded-full border text-sm font-semibold whitespace-nowrap ${tab === t.id ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-gray-300 text-gray-900'}`}>
            {TAB_LABEL[t.id]}{t.count !== undefined ? ` (${t.count})` : ''}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-4">
          {nothing ? <EmptyState title="Nothing recorded here yet." hint="Once people check in, report incidents or answer routine checks, it all appears here." /> : (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              {tiles.map((t) => (
                <button key={t.id} onClick={() => setTab(t.id)} className="text-left bg-white border border-gray-200 rounded-2xl p-4 min-h-[44px] hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-gray-900" aria-label={`${t.label}: ${t.value}. Open`}>
                  <t.icon className="w-5 h-5 text-indigo-600 mb-2" />
                  <div className="text-2xl font-extrabold text-gray-900">{t.value}</div>
                  <div className="text-sm font-bold text-gray-900">{t.label}</div>
                  <div className="text-xs text-gray-600">{t.hint}</div>
                </button>
              ))}
            </div>
          )}
          <div className="bg-white border border-gray-200 rounded-2xl p-4 space-y-2 text-sm text-gray-900">
            <div className="flex items-start gap-2"><CheckSquare className="w-4 h-4 mt-0.5 text-gray-600" /><span><b>First thing recorded:</b> {whenText(sum.first_event_at)}</span></div>
            <div className="flex items-start gap-2"><CheckSquare className="w-4 h-4 mt-0.5 text-gray-600" /><span><b>Last thing recorded:</b> {whenText(sum.last_event_at)}</span></div>
            <div className="flex items-start gap-2"><CheckSquare className="w-4 h-4 mt-0.5 text-gray-600" /><span><b>People on this operation:</b> {sum.people_total}</span></div>
            {sum.first_event_at && sum.last_event_at && dayOf(sum.first_event_at) !== dayOf(sum.last_event_at) && (
              <p className="text-xs text-gray-600">The record of this operation covers more than one day.</p>
            )}
          </div>
          <ExportBar opId={opId} category={null} filters={{}} tabLabel="Overview" />
        </div>
      )}

      {tab === 'gps' ? <RecordGps key={opId} opId={opId} retentionDays={sum.gps_retention_days} />
        : tab !== 'overview' ? <RecordList key={`${opId}-${tab}`} opId={opId} category={tab} /> : null}
    </div>
  );
};

export default RecordPage;
