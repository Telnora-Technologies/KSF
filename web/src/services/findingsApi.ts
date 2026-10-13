import { apiClient } from './api';

// Admin "Problems": things the server noticed by itself (see FINDINGS_CONTRACT.md at the repo root).
export type FindingSeverity = 'info' | 'warning' | 'critical';
export type FindingStatus = 'open' | 'acknowledged' | 'resolved';

export interface ApiFinding {
  id: number;
  created_at: string;
  updated_at: string;
  dedupe_key: string;
  kind: string;
  subject_type: string;
  subject_id: number;
  subject_label: string;
  severity: FindingSeverity;
  title: string;
  why: string;
  suggestion: string;
  status: FindingStatus;
  first_seen: string;
  last_seen: string;
  opened_at: string;
  resolved_at?: string | null;
  occurrences: number;
  acknowledged_by_id?: number | null;
  acknowledged_at?: string | null;
  note?: string;
  notified_at?: string | null;
  escalated_at?: string | null;
  operation_id?: number | null;
  score: number;
  score_reason: string;
  open_hours: number;
}

export interface ApiFindingJob {
  name: string;
  expected_every_seconds: number;
  last_finished_at?: string | null;
  last_ok: boolean;
  last_error?: string;
  fail_streak: number;
  runs: number;
  status: 'ok' | 'stale' | 'failing' | 'waiting';
  detail?: string;
}

export interface ApiFindingsSummary {
  open: number;
  acknowledged: number;
  resolved: number;
  critical: number;
  warning: number;
  info: number;
  jobs: ApiFindingJob[];
  jobs_ok: boolean;
}

export interface ApiFindingsRunResult {
  started_at: string;
  detectors: number;
  seen: number;
  opened: number;
  reopened: number;
  updated: number;
  resolved: number;
  notified: number;
  escalated: number;
  failed_detectors: string[];
}

// Problem check settings and the morning summary (see FINDINGS_SETTINGS_CONTRACT.md).
export interface ApiCheckParam {
  key: string;
  label: string;
  unit: 'minutes' | 'hours' | 'count' | string;
  default: number;
  min: number;
  max: number;
}

export interface ApiCheckState {
  kind: string;
  title: string;
  description: string;
  params: ApiCheckParam[];
  enabled: boolean;
  values: Record<string, number>;
  customised: boolean;
  open_count: number;
}

export interface ApiMorningOperation {
  id: number;
  name: string;
  venue?: string;
  start_time: string;
  status: string;
  gideon: string;
  roster_count: number;
  needs: string;
}

export interface ApiMorningSummary {
  date: string;
  greeting_time_of_day: string;
  problems: { total: number; critical: number; warning: number; info: number; top: ApiFinding[] };
  starting_today: ApiMorningOperation[];
  overdue: {
    equipment_holders: number;
    secretariat_actions: number;
    letters_waiting: number;
    routine_unanswered: number;
    lines: string[];
  };
  yesterday: { incidents: number; critical_incidents: number; check_ins: number; refused_check_ins: number };
  lines: string[];
}

export interface ApiDigestState { enabled: boolean; hour: number; sent_today: boolean }

interface Envelope<T> { success: boolean; data: T; message?: string }

const qs = (params: Record<string, string | number | undefined>) => {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
};

export const findingsApi = {
  list: (status: FindingStatus | 'all' = 'open', kind?: string, limit = 200) =>
    apiClient.request<Envelope<{ findings: ApiFinding[]; count: number }>>(`/findings${qs({ status, kind, limit })}`),
  summary: () => apiClient.request<Envelope<ApiFindingsSummary>>('/findings/summary'),
  get: (id: number) => apiClient.request<Envelope<ApiFinding>>(`/findings/${id}`),
  acknowledge: (id: number, note = '') =>
    apiClient.request<Envelope<ApiFinding>>(`/findings/${id}/acknowledge`, { method: 'POST', body: JSON.stringify({ note }) }),
  resolve: (id: number, note = '') =>
    apiClient.request<Envelope<ApiFinding>>(`/findings/${id}/resolve`, { method: 'POST', body: JSON.stringify({ note }) }),
  checks: () => apiClient.request<Envelope<{ checks: ApiCheckState[]; count: number }>>('/findings/checks'),
  setCheck: (kind: string, body: { enabled?: boolean; params?: Record<string, number> }) =>
    apiClient.request<Envelope<ApiCheckState>>(`/findings/checks/${encodeURIComponent(kind)}`, { method: 'PUT', body: JSON.stringify(body) }),
  resetCheck: (kind: string) =>
    apiClient.request<Envelope<ApiCheckState>>(`/findings/checks/${encodeURIComponent(kind)}/reset`, { method: 'POST' }),
  morning: () => apiClient.request<Envelope<ApiMorningSummary>>('/findings/morning'),
  digest: () => apiClient.request<Envelope<ApiDigestState>>('/findings/digest'),
  setDigest: (body: { enabled?: boolean; hour?: number }) =>
    apiClient.request<Envelope<ApiDigestState>>('/findings/digest', { method: 'PUT', body: JSON.stringify(body) }),
  sendDigestTest: () => apiClient.request<Envelope<{ sent: boolean; lines: string[] }>>('/findings/digest/test', { method: 'POST' }),
  runNow: () => apiClient.request<Envelope<ApiFindingsRunResult>>('/findings/run', { method: 'POST' }),
};

export const FINDING_KIND_LABELS: Record<string, string> = {
  op_no_gideon: 'Operation without a Gideon',
  op_thin_roster: 'Operation with nobody on its roster',
  open_checkin_old: 'Check-ins never closed',
  incident_unassigned: 'Incident nobody has taken',
  incident_stale: 'Incident not updated for hours',
  equipment_overdue: 'Equipment overdue',
  letters_no_owner: 'Letters nobody holds',
  actions_no_owner: 'Actions nobody owns',
  checkin_refusals: 'Repeated refused check-ins',
  routine_unanswered: 'Routine check not answered',
  op_stuck: 'Operation stuck',
  job_stale: 'Background job stopped',
  no_push_token_admin: 'Admins who cannot get phone alerts',
};

export const findingKindLabel = (kind: string) => FINDING_KIND_LABELS[kind] || kind.replace(/_/g, ' ');

/** "3 min ago", "5 h ago", "2 days ago" */
export function ago(iso?: string | null, now = Date.now()): string {
  if (!iso) return 'never';
  const t = new Date(iso).getTime();
  if (isNaN(t)) return 'never';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}
