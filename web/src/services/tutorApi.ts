import { apiClient } from './api';

// The interactive tutor (server contract: TUTOR contract, GET/POST /tutor/...).
// ALL knowledge of the server's shapes lives in this one file. If the server changes a field name,
// fix it here (types + the small normalisers below) and nothing else needs to change.

export type TutorStepKind = 'tap' | 'screen' | 'look' | 'understand';
export type TutorPhase = 'step' | 'quiz' | 'finished';
export type TutorAction = 'next' | 'back' | 'skip' | 'repeat' | 'hint' | 'tapped' | 'arrived';

export interface TutorStep {
  id: string;
  text: string;
  hint?: string;
  target?: string; // matches a data-tour="..." marker on a real element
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
}

export interface TutorAnswerResult {
  correct: boolean;
  explanation: string;
  correct_choice: string;
  finished: boolean;
  score: TutorScore;
}

export interface TutorNextLesson {
  lesson_id: string;
  title: string;
  summary: string;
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

interface Envelope<T> {
  success: boolean;
  data: T;
  message?: string;
}

const KINDS: TutorStepKind[] = ['tap', 'screen', 'look', 'understand'];

// Be forgiving about what comes back: anything unusable becomes "no lesson".
const normaliseView = (raw: unknown): TutorActiveView | null => {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<TutorActiveView>;
  if (!r.lesson_id) return null;
  const phase: TutorPhase = r.phase === 'quiz' || r.phase === 'finished' ? r.phase : 'step';
  let step: TutorStep | null = null;
  if (r.step && typeof r.step === 'object') {
    step = { ...r.step, kind: KINDS.includes(r.step.kind as TutorStepKind) ? r.step.kind : 'look' } as TutorStep;
  }
  return {
    lesson_id: String(r.lesson_id),
    title: r.title || 'Lesson',
    step_index: Number(r.step_index) || 0,
    steps_total: Number(r.steps_total) || 0,
    phase,
    step,
    question: r.question ?? null,
    score: { answered: Number(r.score?.answered) || 0, correct: Number(r.score?.correct) || 0 },
  };
};

export const tutorApi = {
  // The lesson in progress, or null. Never throws for "no lesson".
  active: async (): Promise<TutorActiveView | null> => {
    const res = await apiClient.request<Envelope<unknown>>('/tutor/active');
    return res.success ? normaliseView(res.data) : null;
  },

  // `message` carries the server's plain-language line (for example with a hint).
  advance: async (action: TutorAction): Promise<{ view: TutorActiveView | null; message: string }> => {
    const res = await apiClient.request<Envelope<unknown>>('/tutor/active/advance', {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    return { view: res.success ? normaliseView(res.data) : null, message: res.message ?? '' };
  },

  answer: async (question: number, choice: number): Promise<TutorAnswerResult> => {
    const res = await apiClient.request<Envelope<TutorAnswerResult>>('/tutor/active/answer', {
      method: 'POST',
      body: JSON.stringify({ question, choice }),
    });
    if (!res.success || !res.data) throw new Error(res.message || 'Could not send your answer.');
    return res.data;
  },

  stop: async (): Promise<void> => {
    await apiClient.request<Envelope<unknown>>('/tutor/active/stop', { method: 'POST', body: JSON.stringify({}) });
  },

  next: async (): Promise<TutorNextLesson | null> => {
    const res = await apiClient.request<Envelope<TutorNextLesson | null>>('/tutor/next');
    return res.success && res.data && res.data.lesson_id ? res.data : null;
  },

  start: async (lessonId: string): Promise<TutorActiveView | null> => {
    const res = await apiClient.request<Envelope<unknown>>(`/tutor/lessons/${encodeURIComponent(lessonId)}/start`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    return res.success ? normaliseView(res.data) : null;
  },

  lessons: async (): Promise<TutorLessonSummary[]> => {
    const res = await apiClient.request<Envelope<TutorLessonSummary[]>>('/tutor/lessons');
    return res.success && Array.isArray(res.data) ? res.data : [];
  },
};
