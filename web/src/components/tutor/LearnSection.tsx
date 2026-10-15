import React, { useCallback, useEffect, useState } from 'react';
import { GraduationCap, Check, Loader2 } from 'lucide-react';
import { tutorApi, TutorHistoryItem, TutorLessonSummary, TutorNext } from '../../services/tutorApi';
import { useAuth } from '../../hooks/useAuth';

// "Learn step by step": the entry point to the interactive tutor, shown at the top of the Guide.
// It only lists lessons and starts one; the overlay (TutorOverlay) then takes over the real screens.
// If the lessons cannot be loaded, it says so in plain words and never breaks the Guide.

const badge = 'inline-flex items-center gap-1 text-xs font-bold rounded-full px-2 py-0.5 border';

const StatusBadge: React.FC<{ l: TutorLessonSummary }> = ({ l }) => {
  if (l.status === 'done') return <span className={`${badge} bg-emerald-50 border-emerald-300 text-emerald-800`}><Check className="w-3 h-3" /> Done</span>;
  if (l.status === 'in_progress') return <span className={`${badge} bg-amber-50 border-amber-300 text-amber-900`}>In progress {l.steps_done}/{l.steps_total}</span>;
  return <span className={`${badge} bg-indigo-50 border-indigo-300 text-indigo-800`}>New</span>;
};

// Dates are shown in Nigerian time, such as 13 Oct 2026.
const niceDate = (iso: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' });
  } catch {
    return d.toDateString();
  }
};

const historyLine = (h: TutorHistoryItem): string => {
  if (h.status === 'done') {
    const when = niceDate(h.finished_at);
    const score = h.quiz_answered > 0 ? ` · got ${h.quiz_correct} of ${h.quiz_answered}` : '';
    return `Finished ${when}${score}`.replace('Finished  ', 'Finished ').trim();
  }
  const last = h.finished_at ? ` · last finished ${niceDate(h.finished_at)}` : '';
  return `In progress ${h.steps_done} of ${h.steps_total} steps${last}`;
};

const LearnSection: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const role = useAuth().user?.selectedRole;
  const [next, setNext] = useState<TutorNext | null>(null);
  const [lessons, setLessons] = useState<TutorLessonSummary[]>([]);
  const [history, setHistory] = useState<TutorHistoryItem[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [busyId, setBusyId] = useState('');
  const [problem, setProblem] = useState('');

  const load = useCallback(() => {
    setState('loading');
    Promise.all([tutorApi.next(), tutorApi.lessons(), tutorApi.history()])
      .then(([n, l, h]) => { setNext(n); setLessons(l); setHistory(h); setState('ready'); })
      .catch(() => setState('failed'));
  }, [role]); // the lessons follow the role being acted as
  useEffect(load, [load]);

  // Starting a lesson: tell the overlay to look again, then get the Guide out of the way.
  const begin = async (id: string, beforeStart?: () => Promise<void>) => {
    setBusyId(id);
    setProblem('');
    try {
      if (beforeStart) await beforeStart();
      const v = await tutorApi.start(id);
      if (!v) throw new Error('I could not start that lesson just now. Please try again.');
      try { window.dispatchEvent(new Event('ksf:tutor-refresh')); } catch { /* harmless */ }
      onClose();
    } catch (e) {
      setProblem(e instanceof Error && e.message ? e.message : 'I could not start that lesson just now. Please try again.');
    } finally {
      setBusyId('');
    }
  };

  const notNow = async () => {
    setBusyId('first-day');
    try { await tutorApi.firstDayDismiss(); } catch { /* the offer simply stays; nothing is lost */ }
    setBusyId('');
    setNext((n) => (n ? { ...n, offer_first_day: false } : n));
  };

  const sorted = [...lessons].sort((a, b) => Number(b.recommended) - Number(a.recommended));

  return (
    <section className="bg-white border border-indigo-200 rounded-2xl p-5 space-y-3" aria-label="Learn step by step">
      <div className="flex items-center gap-2">
        <GraduationCap className="w-5 h-5 text-indigo-600" />
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-gray-900">Learn step by step</h2>
      </div>

      {state === 'loading' && <Loader2 className="w-5 h-5 animate-spin text-gray-400" />}

      {state === 'failed' && (
        <div className="space-y-2">
          <p className="text-sm text-gray-700">Lessons are not available right now.</p>
          <button onClick={load} className="min-h-[44px] px-4 rounded-xl border-2 border-indigo-600 text-indigo-700 text-sm font-bold hover:bg-indigo-50">Try again</button>
        </div>
      )}

      {state === 'ready' && next?.offer_first_day && (
        <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-4 space-y-3">
          <div className="font-extrabold text-gray-900">New here? Let me show you around (5 minutes)</div>
          <p className="text-sm text-gray-800">I point at the real buttons, one at a time. You can stop whenever you like.</p>
          <div className="flex gap-2">
            <button
              disabled={!!busyId}
              onClick={() => begin('first-day', () => tutorApi.firstDayOffered())}
              className="flex-1 min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-extrabold"
            >
              {busyId === 'first-day' ? 'Starting…' : 'Start'}
            </button>
            <button disabled={!!busyId} onClick={notNow} className="flex-1 min-h-[44px] rounded-xl border-2 border-gray-300 bg-white text-gray-800 font-bold hover:bg-gray-100 disabled:opacity-60">Not now</button>
          </div>
        </div>
      )}

      {state === 'ready' && !next?.offer_first_day && (
        <>
          {next?.progress_line && <p className="text-sm text-gray-800">{next.progress_line}</p>}
          {sorted.length === 0 ? (
            <p className="text-sm text-gray-700">Lessons are not available right now.</p>
          ) : (
            <div className="space-y-2">
              {sorted.map((l) => (
                <div key={l.id} className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-gray-900">{l.title}</span>
                    <StatusBadge l={l} />
                    {l.recommended && l.status !== 'done' && <span className={`${badge} bg-gray-900 border-gray-900 text-white`}>Suggested</span>}
                  </div>
                  {l.summary && <p className="text-sm text-gray-700">{l.summary}</p>}
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-gray-600">{l.minutes} min</span>
                    <button
                      disabled={!!busyId}
                      onClick={() => begin(l.id)}
                      className="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-bold"
                    >
                      {busyId === l.id ? 'Starting…' : l.status === 'in_progress' ? 'Continue' : l.status === 'done' ? 'Do again' : 'Start'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-2" aria-label="Your history">
            <h3 className="text-xs font-extrabold uppercase tracking-wide text-gray-900">Your history</h3>
            {history.length === 0 ? (
              <p className="text-sm text-gray-700">You have not started a lesson yet.</p>
            ) : (
              <ul className="space-y-1">
                {history.map((h) => (
                  <li key={h.lesson_id} className="text-sm text-gray-800">
                    <span className="font-bold text-gray-900">{h.title}</span>
                    <span className="block text-gray-700">{historyLine(h)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      {problem && <p className="text-sm text-red-700">{problem}</p>}
    </section>
  );
};

export default LearnSection;
