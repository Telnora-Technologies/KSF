import { apiClient } from './api';

// The interactive tutor (server contract: TUTOR_CONTRACT.md at the repo root, GET/POST /tutor/...).
// ALL knowledge of the server's shapes lives in this one file. If the server changes a field name,
// fix it here (types + the small normalisers below) and nothing else needs to change.

export type TutorStepKind = 'tap' | 'screen' | 'look' | 'understand';
export type TutorPhase = 'step' | 'quiz' | 'finished';
export type TutorAction = 'next' | 'back' | 'skip' | 'repeat' | 'hint' | 'tapped' | 'arrived';

export interface TutorStep {
  id: string;
  text: string;
  has_hint: boolean; // the hint text itself only arrives with the 'hint' action
  target?: string; // matches a data-tour="..." marker on a real element
  target_label?: string; // plain name of the target, e.g. "Attendance card"
  target_risky: boolean; // pressing it would send or change something
  screen?: string; // logical screen key, e.g. 'settings', 'problems'
  kind: TutorStepKind;
}

export interface TutorQuestion {
  index: number;
  total: number;
  text: string;
  choices: string[];
}

export interface TutorScore {
  answered: number;
  correct: number;
}

export interface TutorActiveView {
  lesson_id: string;
  title: string;
  step_index: number;
  steps_total: number;
  phase: TutorPhase;
  step: TutorStep | null;
  question: TutorQuestion | null;
  score: TutorScore;
  hint: string; // only after the hint action, otherwise ''
}

export interface TutorAnswerResult {
  correct: boolean;
  explanation: string;
  correct_choice: number; // index of the right choice
  correct_text: string; // the right choice, in words
  already_answered: boolean;
  finished: boolean;
  score: TutorScore;
}

export interface TutorLessonSummary {
  id: string;
  title: string;
  category: string;
  summary: string;
  minutes: number;
  status: 'new' | 'in_progress' | 'done';
  steps_done: number;
  steps_total: number;
  recommended: boolean;
}

// One lesson the person has started (GET /tutor/history), newest activity first.
export interface TutorHistoryItem {
  lesson_id: string;
  title: string;
  category: string;
  status: 'in_progress' | 'done';
  started_at: string;
  finished_at: string | null; // for a lesson restarted after being done this is the LAST finish
  steps_done: number;
  steps_total: number;
  quiz_correct: number;
  quiz_answered: number;
  minutes: number;
}

export interface TutorNext {
  suggested: TutorLessonSummary | null;
  offer_first_day: boolean;
  progress_line: string;
}

interface Envelope<T> {
  success: boolean;
  data?: T; // absent (not a literal null) when there is nothing to send
  message?: string;
}

const KINDS: TutorStepKind[] = ['tap', 'screen', 'look', 'understand'];

const normaliseStep = (raw: unknown): TutorStep | null => {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<TutorStep>;
  return {
    id: String(r.id ?? ''),
    text: String(r.text ?? ''),
    has_hint: !!r.has_hint,
    target: r.target || undefined,
    target_label: r.target_label || undefined,
    target_risky: !!r.target_risky,
    screen: r.screen || undefined,
    kind: KINDS.includes(r.kind as TutorStepKind) ? (r.kind as TutorStepKind) : 'look',
  };
};

const normaliseSummary = (raw: unknown): TutorLessonSummary | null => {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<TutorLessonSummary>;
  if (!r.id) return null;
  return {
    id: String(r.id),
    title: r.title || 'Lesson',
    category: r.category || '',
    summary: r.summary || '',
    minutes: Number(r.minutes) || 0,
    status: r.status === 'done' || r.status === 'in_progress' ? r.status : 'new',
    steps_done: Number(r.steps_done) || 0,
    steps_total: Number(r.steps_total) || 0,
    recommended: !!r.recommended,
  };
};

const normaliseHistory = (raw: unknown): TutorHistoryItem | null => {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<TutorHistoryItem>;
  if (!r.lesson_id) return null;
  return {
    lesson_id: String(r.lesson_id),
    title: r.title || 'Lesson',
    category: r.category || '',
    status: r.status === 'done' ? 'done' : 'in_progress',
    started_at: r.started_at || '',
    finished_at: r.finished_at || null,
    steps_done: Number(r.steps_done) || 0,
    steps_total: Number(r.steps_total) || 0,
    quiz_correct: Number(r.quiz_correct) || 0,
    quiz_answered: Number(r.quiz_answered) || 0,
    minutes: Number(r.minutes) || 0,
  };
};

// Be forgiving about what comes back: anything unusable becomes "no lesson".
const normaliseView = (raw: unknown): TutorActiveView | null => {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<TutorActiveView>;
  if (!r.lesson_id) return null;
  const phase: TutorPhase = r.phase === 'quiz' || r.phase === 'finished' ? r.phase : 'step';
  return {
    lesson_id: String(r.lesson_id),
    title: r.title || 'Lesson',
    step_index: Number(r.step_index) || 0,
    steps_total: Number(r.steps_total) || 0,
    phase,
    step: normaliseStep(r.step),
    question: r.question ?? null,
    score: { answered: Number(r.score?.answered) || 0, correct: Number(r.score?.correct) || 0 },
    hint: typeof r.hint === 'string' ? r.hint : '',
  };
};

const post = (path: string, body: unknown = {}) =>
  apiClient.request<Envelope<unknown>>(path, { method: 'POST', body: JSON.stringify(body) });

export const tutorApi = {
  // The lesson in progress, or null. Never throws for "no lesson".
  active: async (): Promise<TutorActiveView | null> => {
    const res = await apiClient.request<Envelope<unknown>>('/tutor/active');
    return res.success ? normaliseView(res.data) : null;
  },

  // The view after the move. phase 'finished' means a lesson with no quiz just ended.
  // The hint text, after the 'hint' action, is view.hint. `message` is the server's plain line.
  advance: async (action: TutorAction): Promise<{ view: TutorActiveView | null; message: string }> => {
    const res = await post('/tutor/active/advance', { action });
    return { view: res.success ? normaliseView(res.data) : null, message: res.message ?? '' };
  },

  answer: async (question: number, choice: number): Promise<TutorAnswerResult> => {
    const res = await post('/tutor/active/answer', { question, choice });
    const d = res.data as Partial<TutorAnswerResult> | undefined;
    if (!res.success || !d) throw new Error(res.message || 'Could not send your answer.');
    return {
      correct: !!d.correct,
      explanation: d.explanation ?? '',
      correct_choice: Number(d.correct_choice) || 0,
      correct_text: d.correct_text ?? '',
      already_answered: !!d.already_answered,
      finished: !!d.finished,
      score: { answered: Number(d.score?.answered) || 0, correct: Number(d.score?.correct) || 0 },
    };
  },

  // Pauses the lesson (progress is kept). The server sends no data back.
  stop: async (): Promise<void> => {
    await post('/tutor/active/stop');
  },

  next: async (): Promise<TutorNext> => {
    const res = await apiClient.request<Envelope<Partial<TutorNext>>>('/tutor/next');
    const d = res.success ? res.data : undefined;
    return {
      suggested: normaliseSummary(d?.suggested),
      offer_first_day: !!d?.offer_first_day,
      progress_line: d?.progress_line ?? '',
    };
  },

  // The app showed the first-day offer (the server will never offer it again).
  firstDayOffered: async (): Promise<void> => {
    await post('/tutor/first-day/offered');
  },

  // The person said "not now" to the first-day offer.
  firstDayDismiss: async (): Promise<void> => {
    await post('/tutor/first-day/dismiss');
  },

  start: async (lessonId: string): Promise<TutorActiveView | null> => {
    const res = await post(`/tutor/lessons/${encodeURIComponent(lessonId)}/start`);
    return res.success ? normaliseView(res.data) : null;
  },

  lessons: async (): Promise<TutorLessonSummary[]> => {
    const res = await apiClient.request<Envelope<unknown[]>>('/tutor/lessons');
    if (!res.success || !Array.isArray(res.data)) return [];
    return res.data.map(normaliseSummary).filter((l): l is TutorLessonSummary => !!l);
  },

  // Every lesson this person has started, newest first. Never throws: an older server just gives an empty list.
  history: async (): Promise<TutorHistoryItem[]> => {
    try {
      const res = await apiClient.request<Envelope<unknown[]>>('/tutor/history');
      if (!res.success || !Array.isArray(res.data)) return [];
      return res.data.map(normaliseHistory).filter((h): h is TutorHistoryItem => !!h);
    } catch {
      return [];
    }
  },
};
