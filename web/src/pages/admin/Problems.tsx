import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AlertOctagon, AlertTriangle, Info, CheckCircle2, Eye, XCircle, Loader2, RefreshCw, CloudOff, Play, Lightbulb,
} from 'lucide-react';
import {
  findingsApi, findingKindLabel, ago,
  ApiFinding, ApiFindingJob, ApiFindingsSummary, ApiFindingsRunResult, FindingStatus,
} from '../../services/findingsApi';
import ProblemsToday from './ProblemsToday';
import ProblemsSettings from './ProblemsSettings';

type Tab = 'open' | 'acknowledged' | 'resolved' | 'settings';

const TAB_TOUR: Record<string, string> = { open: 'problems.tab_open', acknowledged: 'problems.tab_seen', resolved: 'problems.tab_closed', settings: 'problems.tab_settings' };

const TABS: { id: Tab; label: string; empty: string }[] = [
  { id: 'open', label: 'Open', empty: 'Nothing is wrong that I can see. The system checks by itself every few minutes.' },
  { id: 'acknowledged', label: 'Seen', empty: 'Nothing here. Problems you mark as seen will wait here until they are fixed.' },
  { id: 'resolved', label: 'Closed', empty: 'No closed problems yet.' },
  { id: 'settings', label: 'Settings', empty: '' },
];

// Severity is always shown with an icon AND a word, never by colour alone.
const SEVERITY = {
  critical: { label: 'Critical', Icon: AlertOctagon, badge: 'bg-red-100 text-red-800 border-red-300', bar: 'border-l-red-600' },
  warning: { label: 'Warning', Icon: AlertTriangle, badge: 'bg-amber-100 text-amber-900 border-amber-300', bar: 'border-l-amber-500' },
  info: { label: 'Info', Icon: Info, badge: 'bg-gray-100 text-gray-800 border-gray-300', bar: 'border-l-gray-400' },
} as const;

const JOB_STATUS: Record<ApiFindingJob['status'], { label: string; cls: string }> = {
  ok: { label: 'Working', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  stale: { label: 'Stopped', cls: 'bg-red-100 text-red-800 border-red-300' },
  failing: { label: 'Failing', cls: 'bg-red-100 text-red-800 border-red-300' },
  waiting: { label: 'Waiting to run', cls: 'bg-gray-100 text-gray-800 border-gray-300' },
};

const errMsg = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.');

const jobName = (n: string) => n.replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

const FindingCard: React.FC<{
  f: ApiFinding;
  first?: boolean;
  highlighted: boolean;
  onChanged: () => void;
}> = ({ f, first, highlighted, onChanged }) => {
  const sev = SEVERITY[f.severity] ?? SEVERITY.info;
  const ref = useRef<HTMLDivElement>(null);
  const [noting, setNoting] = useState(false);
  const [note, setNote] = useState('');
  const [confirmClose, setConfirmClose] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    if (highlighted && ref.current) ref.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [highlighted]);

  const act = async (kind: 'ack' | 'close') => {
    setBusy(true); setProblem('');
    try {
      const res = kind === 'ack' ? await findingsApi.acknowledge(f.id, note.trim()) : await findingsApi.resolve(f.id, note.trim());
      if (!res.success) throw new Error(res.message || 'That did not work.');
      setConfirmClose(false); setNoting(false); setNote('');
      onChanged();
    } catch (e) {
      setProblem(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      ref={ref}
      id={`finding-${f.id}`}
      data-tour={first ? 'problems.finding_card' : undefined}
      className={`bg-white rounded-2xl border border-gray-200 border-l-8 ${sev.bar} p-4 shadow-sm space-y-3 ${highlighted ? 'ring-4 ring-indigo-400' : ''}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-flex items-center gap-1 text-xs font-extrabold uppercase tracking-wide border rounded-full px-2.5 py-1 ${sev.badge}`}>
          <sev.Icon className="w-3.5 h-3.5" /> {sev.label}
        </span>
        <span className="text-xs font-semibold text-gray-600">{findingKindLabel(f.kind)}</span>
        {f.status === 'acknowledged' && (
          <span className="inline-flex items-center gap-1 text-xs font-bold text-indigo-800 bg-indigo-100 border border-indigo-300 rounded-full px-2.5 py-1">
            <Eye className="w-3.5 h-3.5" /> Seen
          </span>
        )}
        {f.status === 'resolved' && (
          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 rounded-full px-2.5 py-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> Closed
          </span>
        )}
      </div>

      <div>
        <h3 className="text-lg font-extrabold text-gray-900 leading-snug">{f.title}</h3>
        {f.subject_label && <p className="text-sm font-semibold text-gray-700">{f.subject_label}</p>}
        <p className="text-xs text-gray-600 mt-0.5">
          Opened {ago(f.opened_at)}
          {f.status === 'resolved' && f.resolved_at ? ` · closed ${ago(f.resolved_at)}` : ''}
        </p>
      </div>

      {f.why && <p className="text-sm text-gray-900">{f.why}</p>}

      {f.suggestion && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
          <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-amber-900">
            <Lightbulb className="w-3.5 h-3.5" /> What to do
          </p>
          <p className="text-sm text-gray-900 mt-1">{f.suggestion}</p>
        </div>
      )}

      {f.note && <p className="text-sm text-gray-800 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2">Note: {f.note}</p>}

      {f.score_reason && <p className="text-xs text-gray-500">Why this is ranked here: {f.score_reason}</p>}

      {f.status !== 'resolved' && (
        <div className="space-y-2">
          {noting && f.status === 'open' && (
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              maxLength={300}
              placeholder="Add a note (optional)"
              aria-label="Note (optional)"
              className="bg-white w-full rounded-lg border border-gray-300 p-2 text-sm"
            />
          )}
          <div className="flex flex-wrap gap-2">
            {f.status === 'open' && (
              noting ? (
                <>
                  <button disabled={busy} onClick={() => act('ack')} className="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-60">
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />} Save as seen
                  </button>
                  <button disabled={busy} onClick={() => { setNoting(false); setNote(''); }} className="min-h-[44px] px-4 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-sm font-bold">
                    Cancel
                  </button>
                </>
              ) : (
                <button onClick={() => setNoting(true)} className="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold flex items-center gap-2">
                  <Eye className="w-4 h-4" /> I have seen it
                </button>
              )
            )}
            <button onClick={() => setConfirmClose(true)} disabled={busy} className="min-h-[44px] px-4 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-900 text-sm font-bold flex items-center gap-2 border border-gray-300">
              <XCircle className="w-4 h-4" /> Close it
            </button>
          </div>
        </div>
      )}

      {problem && <p role="alert" className="text-sm font-semibold text-red-700">{problem}</p>}

      {confirmClose && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" role="presentation" onClick={() => !busy && setConfirmClose(false)}>
          <div role="dialog" aria-modal="true" aria-label="Close this problem?" onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl p-5 max-w-md w-full shadow-xl space-y-3">
            <h4 className="text-lg font-extrabold text-gray-900">Close this problem?</h4>
            <p className="text-sm text-gray-800">
              If the problem is still there, the next check can open it again. Close it only if you have dealt with it.
            </p>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              maxLength={300}
              placeholder="What was done? (optional)"
              aria-label="What was done (optional)"
              className="bg-white w-full rounded-lg border border-gray-300 p-2 text-sm"
            />
            <div className="flex gap-2 justify-end">
              <button disabled={busy} onClick={() => setConfirmClose(false)} className="min-h-[44px] px-4 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-sm font-bold">
                Keep it open
              </button>
              <button disabled={busy} onClick={() => act('close')} className="min-h-[44px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-60">
                {busy && <Loader2 className="w-4 h-4 animate-spin" />} Yes, close it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const Problems: React.FC = () => {
  const location = useLocation();
  const deepId = Number(new URLSearchParams(location.search).get('id')) || 0;

  const [tab, setTab] = useState<Tab>('open');
  const [items, setItems] = useState<ApiFinding[]>([]);
  const [summary, setSummary] = useState<ApiFindingsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<ApiFindingsRunResult | null>(null);
  const [checkError, setCheckError] = useState('');
  const deepHandled = useRef(0);

  const load = useCallback(async (which: FindingStatus) => {
    setLoading(true); setFailed(false);
    try {
      const [list, sum] = await Promise.all([findingsApi.list(which), findingsApi.summary()]);
      if (!list.success) throw new Error('load failed');
      setItems(list.data?.findings ?? []);
      if (sum.success && sum.data) setSummary(sum.data);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (tab !== 'settings') load(tab); }, [tab, load]);

  // A link like ?page=findings&id=12 (from a notification): find out which tab that problem is in.
  useEffect(() => {
    if (!deepId || deepHandled.current === deepId) return;
    deepHandled.current = deepId;
    findingsApi.get(deepId)
      .then((r) => { if (r.success && r.data) setTab(r.data.status as Tab); })
      .catch(() => { /* stay on the Open tab */ });
  }, [deepId]);

  const runNow = async () => {
    setChecking(true); setCheckError(''); setCheckResult(null);
    try {
      const r = await findingsApi.runNow();
      if (!r.success) throw new Error(r.message || 'The check did not run.');
      setCheckResult(r.data);
      await load(tab === 'settings' ? 'open' : tab);
    } catch (e) {
      setCheckError(errMsg(e));
    } finally {
      setChecking(false);
    }
  };

  const checkSentence = (r: ApiFindingsRunResult) => {
    const parts: string[] = [];
    if (r.opened) parts.push(`${r.opened} new problem${r.opened === 1 ? '' : 's'} found`);
    if (r.reopened) parts.push(`${r.reopened} came back`);
    if (r.resolved) parts.push(`${r.resolved} fixed by itself`);
    const head = parts.length ? parts.join(', ') : 'Nothing new found';
    const fail = r.failed_detectors?.length ? ` ${r.failed_detectors.length} check${r.failed_detectors.length === 1 ? '' : 's'} could not run: ${r.failed_detectors.map(findingKindLabel).join(', ')}.` : '';
    return `${head}. I looked at ${r.detectors} kinds of problem.${fail}`;
  };

  const stat = (label: string, value: number | undefined, cls: string, Icon: React.ElementType) => (
    <div className={`rounded-xl border p-3 text-center ${cls}`}>
      <Icon className="w-5 h-5 mx-auto" aria-hidden="true" />
      <div className="text-2xl font-extrabold leading-tight">{value ?? '-'}</div>
      <div className="text-xs font-bold">{label}</div>
    </div>
  );

  const tabInfo = TABS.find((t) => t.id === tab)!;
  // The internal "detector:..." heartbeats are shown only when one of them has a problem.
  const jobs = (summary?.jobs ?? []).filter((j) => !j.name.startsWith('detector:') || j.status !== 'ok');

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-3xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900">Problems</h1>
          <p className="text-sm text-gray-600">Things the system noticed by itself. It checks every few minutes.</p>
        </div>
        <button
          onClick={runNow}
          disabled={checking}
          data-tour="problems.check_now"
          className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-60"
        >
          {checking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />} Check now
        </button>
      </div>

      {(checkResult || checkError) && (
        <div role="status" className={`rounded-xl border p-3 text-sm font-semibold ${checkError ? 'bg-red-50 border-red-200 text-red-800' : 'bg-emerald-50 border-emerald-200 text-emerald-900'}`}>
          {checkError || (checkResult && checkSentence(checkResult))}
        </div>
      )}

      <ProblemsToday />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {stat('Critical', summary?.critical, 'bg-red-50 border-red-200 text-red-800', AlertOctagon)}
        {stat('Warning', summary?.warning, 'bg-amber-50 border-amber-200 text-amber-900', AlertTriangle)}
        {stat('Info', summary?.info, 'bg-gray-100 border-gray-300 text-gray-800', Info)}
        {stat('Seen', summary?.acknowledged, 'bg-indigo-50 border-indigo-200 text-indigo-800', Eye)}
      </div>

      <div className="flex flex-wrap gap-2" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            data-tour={TAB_TOUR[t.id]}
            className={`min-h-[44px] flex-1 sm:flex-none px-4 rounded-xl text-sm font-bold border ${tab === t.id ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-800 border-gray-300 hover:bg-gray-100'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'settings' ? (
        <ProblemsSettings />
      ) : loading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-gray-600"><Loader2 className="w-5 h-5 animate-spin" /> Loading...</div>
      ) : failed ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-6 text-center space-y-3">
          <CloudOff className="w-8 h-8 mx-auto text-gray-500" />
          <p className="text-gray-900 font-semibold">I could not load the problems list.</p>
          <button onClick={() => load(tab as FindingStatus)} className="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold inline-flex items-center gap-2">
            <RefreshCw className="w-4 h-4" /> Try again
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-6 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-600" />
          <p className="text-gray-900 font-semibold">{tabInfo.empty}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((f, idx) => (
            <FindingCard key={f.id} first={idx === 0} f={f} highlighted={deepId === f.id} onChanged={() => load(tab as FindingStatus)} />
          ))}
        </div>
      )}

      <section className="space-y-2">
        <h2 className="text-xl font-extrabold text-gray-900">Background jobs</h2>
        <p className="text-sm text-gray-600">The helpers that keep watch while you are away.</p>
        {jobs.length === 0 ? (
          <p className="text-sm text-gray-600">No job information yet.</p>
        ) : (
          <ul className="space-y-2">
            {jobs.map((j) => {
              const st = JOB_STATUS[j.status] ?? JOB_STATUS.waiting;
              return (
                <li key={j.name} className="bg-white rounded-xl border border-gray-200 p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-gray-900">{jobName(j.name)}</p>
                    <p className="text-xs text-gray-600">
                      {j.last_finished_at ? `Last ran ${ago(j.last_finished_at)}` : 'Has not run yet'}
                      {j.status === 'failing' && j.fail_streak > 1 ? ` · failed ${j.fail_streak} times in a row` : ''}
                    </p>
                    {(j.detail || (j.status !== 'ok' && j.last_error)) && (
                      <p className="text-xs text-gray-500 break-words">{j.detail || j.last_error}</p>
                    )}
                  </div>
                  <span className={`text-xs font-extrabold border rounded-full px-2.5 py-1 ${st.cls}`}>{st.label}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};

export default Problems;
