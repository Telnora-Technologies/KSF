import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, GraduationCap, Lightbulb, Navigation, RotateCcw, ArrowLeft, SkipForward, Check } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import {
  tutorApi,
  TutorAction,
  TutorActiveView,
  TutorAnswerResult,
  TutorLessonSummary,
  TutorScore,
} from '../../services/tutorApi';
import { useTarget } from './useTarget';
import { baseOf, isOnScreen, urlForScreen } from './screens';

// The interactive tutor. It points at the REAL buttons of the website, shows one short instruction,
// waits for the person, then moves on; each lesson ends with an easy quiz. It is mounted once (App.tsx)
// and asks the server what lesson is in progress. If anything goes wrong it quietly hides itself and
// never blocks the app.

const Z_RING = 9998;
const Z_CARD = 9999;
const NO_TUTOR_PATHS = ['/login', '/role-selector', '/'];

const btnBase = 'min-h-[44px] px-3 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50';
const btnGhost = `${btnBase} border border-gray-300 bg-white text-gray-800 hover:bg-gray-100`;
const btnPrimary = `${btnBase} bg-indigo-600 hover:bg-indigo-700 text-white`;

const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.');

const TutorInner: React.FC = () => {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [view, setView] = useState<TutorActiveView | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hintText, setHintText] = useState('');
  const [chosen, setChosen] = useState<number | null>(null);
  const [answer, setAnswer] = useState<TutorAnswerResult | null>(null);
  const [localDone, setLocalDone] = useState<{ lessonId: string; title: string; score: TutorScore } | null>(null);
  const [next, setNext] = useState<TutorLessonSummary | null>(null);
  const [error, setError] = useState('');
  const [cardH, setCardH] = useState(0);

  const reqId = useRef(0);
  const sent = useRef<Set<string>>(new Set());
  const dismissed = useRef<Set<string>>(new Set());
  const busyRef = useRef(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const lastLesson = useRef('');
  const viewRef = useRef<TutorActiveView | null>(null);

  const enabled = !!user?.selectedRole && !NO_TUTOR_PATHS.includes(location.pathname) && !location.pathname.startsWith('/confirm/');

  const applyView = useCallback((v: TutorActiveView | null) => {
    if (v && v.phase === 'finished' && dismissed.current.has(v.lesson_id)) v = null;
    viewRef.current = v;
    setView(v);
  }, []);

  const refresh = useCallback(async () => {
    const id = ++reqId.current;
    try {
      const v = await tutorApi.active();
      if (id !== reqId.current) return; // an older answer arrived late: ignore it
      // A lesson without a quiz ends with a 'finished' card; the server then has no active lesson,
      // so keep showing that card until the person closes it.
      if (!v && viewRef.current?.phase === 'finished') return;
      applyView(v);
    } catch { /* quietly ignore: the app must never depend on the tutor */ }
  }, [applyView]);

  // Ask the server on mount, on every screen change, and when the Assistant says a lesson changed.
  useEffect(() => {
    if (!enabled) { setView(null); return; }
    refresh();
  }, [enabled, location.pathname, location.search, user?.selectedRole, refresh]);

  useEffect(() => {
    if (!enabled) return;
    const onRefresh = () => { refresh(); };
    window.addEventListener('ksf:tutor-refresh', onRefresh);
    return () => window.removeEventListener('ksf:tutor-refresh', onRefresh);
  }, [enabled, refresh]);

  // A different lesson opens expanded.
  useEffect(() => {
    if (view && view.lesson_id !== lastLesson.current) {
      lastLesson.current = view.lesson_id;
      setCollapsed(false);
    }
    if (view && view.phase !== 'finished') setLocalDone(null);
  }, [view]);

  const step = view?.phase === 'step' ? view.step : null;
  const question = view?.phase === 'quiz' ? view.question : null;
  const stepKey = view ? `${view.lesson_id}:${view.step_index}:${view.phase}:${step?.id ?? question?.index ?? ''}` : '';

  // New step or question: clear what belonged to the old one.
  useEffect(() => {
    setHintText('');
    setError('');
    if (!question) { setChosen(null); setAnswer(null); }
  }, [stepKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const advance = useCallback(async (action: TutorAction, once = false) => {
    if (!view) return;
    const key = `${stepKey}:${action}`;
    if (once) {
      if (sent.current.has(key)) return; // each completion is sent only once per step
      sent.current.add(key);
    } else if (busyRef.current) {
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      const r = await tutorApi.advance(action);
      reqId.current++; // drop any older fetch still on its way
      if (action === 'hint') {
        setHintText(r.view?.hint || r.message || 'Look for the highlighted button.');
        if (r.view) applyView(r.view);
      } else {
        applyView(r.view);
      }
    } catch (e) {
      if (once) sent.current.delete(key);
      setError(errorText(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [view, stepKey, applyView]);
  const advanceRef = useRef(advance);
  advanceRef.current = advance;

  // The spotlight: find the real element.
  const { el, rect, notFound } = useTarget(step?.target, stepKey, !!step && enabled);

  // Things that send or change something are only ever pointed at, never pressed through the highlight.
  const guarded = !!step && (step.kind === 'understand' || step.target_risky);

  // While such a thing is highlighted, swallow any press on it (mouse, touch or keyboard) so a
  // lesson can never cause a check-in, a send or a password change by accident.
  useEffect(() => {
    if (!el || !guarded) return;
    const block = (e: Event) => {
      const t = e.target as Node | null;
      if (t && el.contains(t)) { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); }
    };
    const types = ['click', 'pointerup', 'mouseup', 'submit'];
    types.forEach((ty) => window.addEventListener(ty, block, true));
    return () => types.forEach((ty) => window.removeEventListener(ty, block, true));
  }, [el, guarded, stepKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Completion for 'tap' (and only 'tap', never a risky thing): a capture-phase listener that
  // does not stop the real click. 'look' and 'understand' steps get no tap listener at all.
  useEffect(() => {
    if (!el || !step || step.kind !== 'tap' || step.target_risky) return;
    const onClick = () => { advanceRef.current('tapped', true); };
    el.addEventListener('click', onClick, true);
    return () => el.removeEventListener('click', onClick, true);
  }, [el, step?.kind, stepKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Completion for 'screen': arriving on the named screen.
  useEffect(() => {
    if (!step || step.kind !== 'screen' || !step.screen) return;
    if (!isOnScreen(step.screen, location.pathname, location.search)) return;
    const t = window.setTimeout(() => { advanceRef.current('arrived', true); }, 400);
    return () => window.clearTimeout(t);
  }, [stepKey, location.pathname, location.search]); // eslint-disable-line react-hooks/exhaustive-deps

  // Escape folds the lesson away.
  useEffect(() => {
    if (!view) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCollapsed(true); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view]);

  // The suggested next lesson, once this one is finished.
  const finishedNow = view?.phase === 'finished' || (!view && !!localDone);
  useEffect(() => {
    if (!finishedNow) return;
    let live = true;
    tutorApi.next().then((n) => { if (live) setNext(n.suggested); }).catch(() => { if (live) setNext(null); });
    return () => { live = false; };
  }, [finishedNow, user?.selectedRole]);

  // Keep the card from covering the thing it points at.
  useEffect(() => {
    const h = cardRef.current?.offsetHeight ?? 0;
    if (Math.abs(h - cardH) > 2) setCardH(h);
  });

  if (!enabled) return null;
  if (!view && !localDone) return null;

  const base = baseOf(location.pathname);
  const title = view?.title ?? localDone?.title ?? 'Lesson';
  const navUrl = step?.screen ? urlForScreen(step.screen, base) : undefined;
  const onThatScreen = step?.screen ? isOnScreen(step.screen, location.pathname, location.search) : true;
  const showTakeMe = !!navUrl && !!step && !onThatScreen && (step.kind === 'screen' || (!!step.target && !el));
  const showNotFound = !!step && !!step.target && !el && notFound && step.kind !== 'screen';

  const stop = async () => {
    try { await tutorApi.stop(); } catch { /* ignore */ }
    reqId.current++;
    setView(null);
    setLocalDone(null);
  };

  const notNow = () => {
    if (view) dismissed.current.add(view.lesson_id);
    if (localDone) dismissed.current.add(localDone.lessonId);
    tutorApi.stop().catch(() => undefined);
    reqId.current++;
    setView(null);
    setLocalDone(null);
    setNext(null);
  };

  const startNext = async () => {
    if (!next) return;
    setBusy(true);
    try {
      const v = await tutorApi.start(next.id);
      reqId.current++;
      setNext(null);
      setLocalDone(null);
      setCollapsed(false);
      applyView(v);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const choose = async (i: number) => {
    if (!question || chosen !== null || busy) return;
    setChosen(i);
    setBusy(true);
    setError('');
    try {
      setAnswer(await tutorApi.answer(question.index, i));
    } catch (e) {
      setChosen(null);
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const afterAnswer = () => {
    if (answer?.finished && view) setLocalDone({ lessonId: view.lesson_id, title: view.title, score: answer.score });
    setAnswer(null);
    setChosen(null);
    refresh();
  };

  // ---- placement of the card (bottom by default, top when the real element would be hidden) ----
  const nearBottom = !!rect && rect.top + rect.height > window.innerHeight - cardH - 12;
  const atTop = nearBottom && rect!.top > cardH + 12;
  const showRing = !!step && !!rect && !collapsed;

  const labelText = step?.kind === 'tap' && !step.target_risky ? 'Tap this' : step?.kind === 'screen' ? 'Look here' : 'Look, but do not press';
  const labelAbove = !!rect && rect.top >= 48;

  const score = view?.score ?? localDone?.score ?? { answered: 0, correct: 0 };

  if (collapsed) {
    const label = view?.phase === 'step' && view.steps_total
      ? `Lesson: ${title} · step ${Math.min(view.step_index + 1, view.steps_total)} of ${view.steps_total}`
      : view?.phase === 'quiz' ? `Lesson: ${title} · quick check` : `Lesson: ${title} · finished`;
    return (
      <div className="fixed left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md" style={{ zIndex: Z_CARD, bottom: 'calc(env(safe-area-inset-bottom) + 12px)' }}>
        <button
          onClick={() => setCollapsed(false)}
          aria-label="Open the lesson"
          className="w-full min-h-[44px] px-4 rounded-full bg-indigo-600 text-white text-sm font-bold shadow-lg flex items-center gap-2 text-left"
        >
          <GraduationCap className="w-4 h-4 shrink-0" />
          <span className="truncate">{label}</span>
        </button>
      </div>
    );
  }

  const cardPos = atTop
    ? 'top-0 sm:top-4 rounded-b-2xl sm:rounded-2xl'
    : 'bottom-0 sm:bottom-4 rounded-t-2xl sm:rounded-2xl';

  return (
    <>
      <style>{`
        @keyframes ksfTutorPulse { 0%,100% { box-shadow: 0 0 0 3px #facc15, 0 0 0 9999px rgba(0,0,0,0.45); } 50% { box-shadow: 0 0 0 6px #fde047, 0 0 0 9999px rgba(0,0,0,0.45); } }
        @media (prefers-reduced-motion: no-preference) { .ksf-tutor-ring { animation: ksfTutorPulse 1.6s ease-in-out infinite; } }
      `}</style>

      {showRing && rect && (
        <>
          {guarded && (
            <div
              aria-hidden="true"
              style={{ position: 'fixed', zIndex: Z_RING, top: rect.top, left: rect.left, width: rect.width, height: rect.height, cursor: 'not-allowed' }}
            />
          )}
          <div
            className="ksf-tutor-ring"
            aria-hidden="true"
            style={{
              position: 'fixed',
              zIndex: Z_RING,
              pointerEvents: 'none',
              top: rect.top - 6,
              left: rect.left - 6,
              width: rect.width + 12,
              height: rect.height + 12,
              borderRadius: 14,
              boxShadow: '0 0 0 3px #facc15, 0 0 0 9999px rgba(0,0,0,0.45)',
            }}
          />
          <div
            aria-hidden="true"
            style={{
              position: 'fixed',
              zIndex: Z_RING,
              pointerEvents: 'none',
              left: Math.max(8, Math.min(rect.left, window.innerWidth - 190)),
              top: labelAbove ? rect.top - 6 - 30 : rect.top + rect.height + 6 + 6,
              background: '#facc15',
              color: '#111827',
              fontWeight: 800,
              fontSize: 12,
              padding: '4px 10px',
              borderRadius: 999,
              whiteSpace: 'nowrap',
            }}
          >
            {labelAbove ? '▼ ' : '▲ '}{labelText}
          </div>
        </>
      )}

      <div
        ref={cardRef}
        role="dialog"
        aria-label={`Lesson: ${title}`}
        className={`fixed inset-x-0 sm:inset-x-auto sm:right-4 sm:w-[26rem] bg-white text-gray-900 shadow-2xl border border-gray-200 overflow-y-auto ${cardPos}`}
        style={{
          zIndex: Z_CARD,
          maxHeight: '55vh',
          paddingBottom: atTop ? undefined : 'env(safe-area-inset-bottom)',
          paddingTop: atTop ? 'env(safe-area-inset-top)' : undefined,
        }}
      >
        <div className="p-4 space-y-3">
          <div className="flex items-start gap-2">
            <span className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center shrink-0"><GraduationCap className="w-4 h-4 text-white" /></span>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-bold text-gray-600 truncate">Lesson: {title}</div>
              <div className="text-xs text-gray-500">
                {view?.phase === 'step' && view.steps_total ? `Step ${Math.min(view.step_index + 1, view.steps_total)} of ${view.steps_total}`
                  : view?.phase === 'quiz' && question ? `Quick check · question ${question.index + 1} of ${question.total}`
                  : 'Finished'}
              </div>
            </div>
            <button onClick={() => setCollapsed(true)} aria-label="Fold the lesson away" className="min-w-[44px] min-h-[44px] -mt-2 -mr-2 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-700">
              <ChevronDown className="w-5 h-5" />
            </button>
          </div>

          {/* ---------- a step ---------- */}
          {step && (
            <>
              <p className="text-base font-semibold text-gray-900 whitespace-pre-line">{step.text}</p>
              {guarded && (
                <p className="text-sm text-gray-700">This one can change things, so please do not press it now. I only want you to know where it is.</p>
              )}
              {hintText && (
                <div className="flex gap-2 rounded-xl bg-amber-50 border border-amber-300 p-3 text-sm text-gray-900">
                  <Lightbulb className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" /> <span>{hintText}</span>
                </div>
              )}
              {showNotFound && (
                <p className="text-sm font-semibold text-amber-800 bg-amber-50 border border-amber-300 rounded-xl p-3">
                  {showTakeMe ? `I can't see ${step.target_label ? `“${step.target_label}”` : 'it'} on this screen. Tap Take me there, or Skip.` : `I can't see ${step.target_label ? `“${step.target_label}”` : 'it'} on this screen. You can tap Skip.`}
                </p>
              )}
              {showTakeMe && (
                <button onClick={() => navigate(navUrl!)} className={`${btnPrimary} w-full`}>
                  <Navigation className="w-4 h-4" /> Take me there
                </button>
              )}
              {(step.kind === 'look' || step.kind === 'understand') && (
                <button onClick={() => advance('next')} disabled={busy} className={`${btnPrimary} w-full`}>
                  <Check className="w-4 h-4" /> {step.kind === 'understand' ? 'I understand' : 'Got it'}
                </button>
              )}
              {step.kind === 'tap' && !showNotFound && (
                <p className="text-sm font-semibold text-indigo-700">Waiting for you to tap it&hellip;</p>
              )}
              {step.kind === 'screen' && (
                <p className="text-sm font-semibold text-indigo-700">Waiting for you to open that screen&hellip;</p>
              )}
              <div className="flex flex-wrap gap-2">
                <button onClick={() => advance('back')} disabled={busy || view!.step_index === 0} className={btnGhost}><ArrowLeft className="w-4 h-4" /> Back</button>
                <button onClick={() => advance('repeat')} disabled={busy} className={btnGhost}><RotateCcw className="w-4 h-4" /> Repeat</button>
                {step.has_hint && <button onClick={() => advance('hint')} disabled={busy} className={btnGhost}><Lightbulb className="w-4 h-4" /> Hint</button>}
                <button onClick={() => advance('skip')} disabled={busy} className={btnGhost}><SkipForward className="w-4 h-4" /> Skip</button>
              </div>
              <button onClick={stop} className="min-h-[44px] text-sm font-bold text-gray-600 underline">Stop lesson</button>
            </>
          )}

          {/* ---------- the quiz ---------- */}
          {question && (
            <>
              <p className="text-base font-semibold text-gray-900">{question.text}</p>
              <div className="space-y-2">
                {question.choices.map((c, i) => (
                  <button
                    key={i}
                    onClick={() => choose(i)}
                    disabled={chosen !== null}
                    className={`w-full min-h-[48px] px-4 py-2 rounded-xl border-2 text-left text-base font-semibold text-gray-900 ${chosen === i ? 'border-indigo-600 bg-indigo-50' : 'border-gray-300 bg-white hover:bg-gray-50'} disabled:opacity-80`}
                  >
                    {c}
                  </button>
                ))}
              </div>
              {answer && (
                <div className={`rounded-xl border p-3 text-sm text-gray-900 space-y-1 ${answer.correct ? 'bg-emerald-50 border-emerald-300' : 'bg-amber-50 border-amber-300'}`}>
                  <div className="font-extrabold">{answer.correct ? 'Yes, that is right.' : 'Good try.'}</div>
                  {answer.already_answered && <div>You already answered this one, so nothing changed.</div>}
                  {!answer.correct && answer.correct_text && <div>The right answer is: <strong>{answer.correct_text}</strong></div>}
                  {answer.explanation && <div>{answer.explanation}</div>}
                </div>
              )}
              {answer && (
                <button onClick={afterAnswer} className={`${btnPrimary} w-full`}>{answer.finished ? 'Finish' : 'Next question'}</button>
              )}
              <button onClick={stop} className="min-h-[44px] text-sm font-bold text-gray-600 underline">Stop lesson</button>
            </>
          )}

          {/* ---------- finished ---------- */}
          {finishedNow && !step && !question && (
            <>
              <p className="text-lg font-extrabold text-gray-900">Lesson finished</p>
              {score.answered > 0 && <p className="text-base text-gray-900">You got {score.correct} of {score.answered}. Well done for finishing.</p>}
              {score.answered === 0 && <p className="text-base text-gray-900">Well done for finishing.</p>}
              {next && (
                <div className="rounded-xl bg-gray-50 border border-gray-200 p-3 text-sm text-gray-900">
                  <div className="font-bold">Next: {next.title}</div>
                  {next.summary && <div className="text-gray-700 mt-0.5">{next.summary}</div>}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {next && <button onClick={startNext} disabled={busy} className={btnPrimary}>Start: {next.title}</button>}
                <button onClick={notNow} className={btnGhost}>Not now</button>
              </div>
            </>
          )}

          {error && <p className="text-sm text-red-700">{error}</p>}
        </div>
      </div>
    </>
  );
};

// If anything in the tutor throws, hide the tutor silently. The app itself carries on.
class TutorErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { /* silent on purpose */ }
  render() { return this.state.failed ? null : this.props.children; }
}

const TutorOverlay: React.FC = () => (
  <TutorErrorBoundary>
    <TutorInner />
  </TutorErrorBoundary>
);

export default TutorOverlay;
