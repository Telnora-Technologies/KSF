import React, { useCallback, useEffect, useState } from 'react';
import { Sun, ChevronDown, ChevronUp, Loader2, CloudOff, RefreshCw, CheckCircle2, AlertTriangle, Users } from 'lucide-react';
import { findingsApi, ApiMorningSummary } from '../../services/findingsApi';

const errMsg = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.');

const STATUS_WORDS: Record<string, string> = { scheduled: 'Not started', active: 'Running', completed: 'Finished', ended: 'Finished' };
const statusWord = (s: string) => STATUS_WORDS[s] || s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

const ProblemsToday: React.FC = () => {
  const [open, setOpen] = useState(true);
  const [data, setData] = useState<ApiMorningSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const r = await findingsApi.morning();
      if (!r.success || !r.data) throw new Error(r.message || "I could not load today's summary.");
      setData(r.data);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const nothing = !!data && (data.lines ?? []).some((l) => l.includes('Nothing needs you today'));
  const ops = data?.starting_today ?? [];
  const overdueLines = data?.overdue?.lines ?? [];
  const y = data?.yesterday;

  return (
    <section data-tour="problems.today_section" className="bg-white rounded-2xl border border-gray-200 shadow-sm" aria-labelledby="today-heading">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="today-body"
        className="w-full min-h-[44px] flex items-center justify-between gap-3 p-4 text-left"
      >
        <span className="flex items-center gap-2">
          <Sun className="w-5 h-5 text-amber-600" aria-hidden="true" />
          <span id="today-heading" className="text-xl font-extrabold text-gray-900">Today</span>
        </span>
        <span className="flex items-center gap-1 text-sm font-bold text-gray-700">
          {open ? 'Hide' : 'Show'} {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {open && (
        <div id="today-body" className="px-4 pb-4 space-y-4">
          {loading ? (
            <div className="flex items-center gap-2 py-4 text-gray-600"><Loader2 className="w-5 h-5 animate-spin" /> Loading...</div>
          ) : error ? (
            <div className="text-center space-y-3 py-2">
              <CloudOff className="w-8 h-8 mx-auto text-gray-500" />
              <p role="alert" className="text-gray-900 font-semibold">{error}</p>
              <button onClick={load} className="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold inline-flex items-center gap-2">
                <RefreshCw className="w-4 h-4" /> Try again
              </button>
            </div>
          ) : data && (
            <>
              {nothing && ops.length === 0 ? (
                <div className="flex items-center gap-2 text-gray-900 font-semibold">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" aria-hidden="true" /> Nothing needs you today.
                </div>
              ) : (
                <ul className="space-y-1">
                  {(data.lines ?? []).map((l, i) => (
                    <li key={i} className={`text-sm text-gray-900 ${i === 0 ? 'font-extrabold text-base' : ''}`}>{l}</li>
                  ))}
                </ul>
              )}

              {ops.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-extrabold uppercase tracking-wide text-gray-700">Operations today</h3>
                  <ul className="space-y-2">
                    {ops.map((o) => (
                      <li key={o.id} className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-extrabold text-gray-900 min-w-0 break-words">{o.name}</p>
                          <span className="text-xs font-bold text-gray-800 bg-white border border-gray-300 rounded-full px-2.5 py-1">
                            {o.start_time} · {statusWord(o.status)}
                          </span>
                        </div>
                        <p className="text-sm text-gray-900 flex flex-wrap items-center gap-x-3 gap-y-1">
                          {o.gideon ? (
                            <span>Gideon: <span className="font-semibold">{o.gideon}</span></span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-bold text-amber-900 bg-amber-100 border border-amber-300 rounded-full px-2 py-0.5">
                              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" /> No Gideon yet
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5" aria-hidden="true" /> {o.roster_count} on the roster</span>
                        </p>
                        {o.needs && <p className="text-xs font-semibold text-amber-900">Needs: {o.needs}</p>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {overdueLines.length > 0 && (
                <div className="space-y-1">
                  <h3 className="text-sm font-extrabold uppercase tracking-wide text-gray-700">Overdue</h3>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {overdueLines.map((l, i) => <li key={i} className="text-sm text-gray-900">{l}</li>)}
                  </ul>
                </div>
              )}

              {y && (
                <div className="space-y-1">
                  <h3 className="text-sm font-extrabold uppercase tracking-wide text-gray-700">Yesterday</h3>
                  <p className="text-sm text-gray-900">
                    {y.incidents} incident{y.incidents === 1 ? '' : 's'}
                    {y.critical_incidents ? ` (${y.critical_incidents} critical)` : ''}, {y.check_ins} check-in{y.check_ins === 1 ? '' : 's'},
                    {' '}{y.refused_check_ins} refused check-in{y.refused_check_ins === 1 ? '' : 's'}.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
};

export default ProblemsToday;
