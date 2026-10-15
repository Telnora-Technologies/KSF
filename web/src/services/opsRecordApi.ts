// Operation record (Admin only) - the web's calls to /api/v1/admin/operation-record. See OPERATION_RECORD_CONTRACT.md.
// Kept in its own file on purpose: the shared API client writes every answer into the browser console, and these
// answers hold where people were. This file logs nothing. Only ids and filters ever travel in a web address.
import { API_BASE_URL } from './api';
import { actingRoleHeaders } from '../utils/actingRole';

export type RecCategory = 'timeline' | 'incidents' | 'routine_checks' | 'attendance' | 'activity';
export type RecExportCategory = 'all' | RecCategory | 'gps';

export interface RecOperationFacts {
  id: number; name: string; status: string; venue?: string | null; event_date?: string | null; end_date?: string | null;
  start_time?: string | null; end_time?: string | null; gideon_name?: string | null;
}
export interface RecCounts {
  incidents: number; routine_checks: number; routine_requests: number; attendance: number; activity: number;
  gps_people: number; gps_points: number;
}
export interface RecSummary {
  operation: RecOperationFacts; counts: RecCounts; first_event_at?: string | null; last_event_at?: string | null; people_total: number;
  gps_retention_days?: number; notes?: string[] | null;
}
export interface RecPerson { id: number; name: string; role_labels?: string[] | null }
export interface RecItem {
  id: string; category: string; kind: string; at: string; at_local?: string;
  person: RecPerson | null; title: string; detail?: string | null; severity?: string | null; status?: string | null;
  ref?: { type: string; id: number } | null;
  // extras differ per category (code, location_text, check_status, note, method, ...)
  [extra: string]: unknown;
}
export interface RecPage { items: RecItem[]; total: number; page: number; limit: number; filters_used?: { person_name?: string } & Record<string, unknown> }
export interface RecFilters {
  from?: string; to?: string; person_id?: number; q?: string; severity?: string; status?: string; kind?: string; order?: 'asc' | 'desc';
}
export interface RecGpsPoint { lat: number; lng: number; at: string; accuracy_m?: number | null }
export interface RecGpsPerson { person: RecPerson; point_count: number; first_at?: string | null; last_at?: string | null; distance_m: number; points: RecGpsPoint[] }
export interface RecGps { people: RecGpsPerson[]; total_points: number; downsampled: boolean; note?: string }

/** One operation as the picker needs it (from the existing Admin operations list). */
export interface RecPickOp {
  id: number; name: string; status: 'running' | 'scheduled' | 'finished'; rawStatus: string; venue: string; event_date: string;
  start_time: string; end_time: string; gideon_name: string;
}

const tokenNow = (): string | null => localStorage.getItem('ksf_auth_token') || sessionStorage.getItem('ksf_auth_token');
const authHeader = (): Record<string, string> => ({ ...(tokenNow() ? { Authorization: `Bearer ${tokenNow()}` } : {}), ...actingRoleHeaders() });
const NET = 'Cannot reach the server. Please check the internet and try again.';

const qs = (params: Record<string, string | number | undefined | null>): string => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') q.set(k, String(v)); });
  const s = q.toString();
  return s ? `?${s}` : '';
};

async function failure(res: Response): Promise<Error> {
  if (res.status === 401) return new Error('Please sign in again.');
  if (res.status === 403) return new Error('Only the Admin can open operation records.');
  let msg = 'Something went wrong, please try again.';
  try { const j = await res.json(); if (j?.message) msg = String(j.message); } catch { /* keep the plain sentence */ }
  return new Error(msg);
}

async function get<T>(path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { headers: { Accept: 'application/json', ...authHeader() }, mode: 'cors', credentials: 'omit' });
  } catch { throw new Error(NET); }
  if (!res.ok) throw await failure(res);
  let json: any = null;
  try { json = await res.json(); } catch { json = null; }
  if (json && json.success === false) throw new Error(json.message || 'Something went wrong, please try again.');
  return (json && 'data' in json ? json.data : json) as T;
}

const normStatus = (raw: string): RecPickOp['status'] => {
  const s = raw.toLowerCase();
  if (s === 'scheduled') return 'scheduled';
  if (s === 'active') return 'running';
  return 'finished'; // completed, archived, cancelled
};

export const errText = (e: unknown): string => (e instanceof Error && e.message ? e.message : 'Something went wrong, please try again.');

export const opsRecordApi = {
  /** The Admin's existing operations list (running, scheduled and finished ones), read without any logging. */
  operations: async (): Promise<RecPickOp[]> => {
    const list = await get<any[]>('/operations');
    return (Array.isArray(list) ? list : []).map((o) => ({
      id: Number(o.id),
      name: String(o.title || o.name || `Operation ${o.id}`),
      rawStatus: String(o.status || ''),
      status: normStatus(String(o.status || 'active')),
      venue: String(o.venue || o.location || ''),
      event_date: String(o.event_date || '').slice(0, 10),
      start_time: o.start_time ? String(o.start_time).slice(0, 5) : '',
      end_time: o.end_time ? String(o.end_time).slice(0, 5) : '',
      gideon_name: o.gideon ? `${o.gideon.firstname} ${o.gideon.lastname}` : '',
    }));
  },
  summary: (opId: number) => get<RecSummary>(`/admin/operation-record/${opId}/summary`),
  list: (opId: number, category: RecCategory, f: RecFilters, page: number, limit = 50) =>
    get<RecPage>(`/admin/operation-record/${opId}/${category}${qs({ ...f, page, limit })}`),
  gps: (opId: number, f: { person_id?: number; from?: string; to?: string }, maxPoints = 500) =>
    get<RecGps>(`/admin/operation-record/${opId}/gps${qs({ ...f, max_points: maxPoints })}`),

  /** A PDF or spreadsheet, fetched with the sign-in header (a plain link could not send it). */
  exportFile: async (opId: number, category: RecExportCategory, format: 'pdf' | 'csv', f: RecFilters): Promise<{ blob: Blob; filename: string }> => {
    let res: Response;
    try {
      res = await fetch(`${API_BASE_URL}/admin/operation-record/${opId}/export${qs({ category, format, ...f })}`, {
        headers: { ...authHeader() }, mode: 'cors', credentials: 'omit',
      });
    } catch { throw new Error(NET); }
    if (!res.ok) throw await failure(res);
    const blob = await res.blob();
    const cd = res.headers.get('Content-Disposition') || '';
    const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd);
    let filename = '';
    try { filename = m ? decodeURIComponent(m[1]) : ''; } catch { filename = m ? m[1] : ''; }
    if (!filename) filename = `operation-${opId}-${category}.${format}`;
    return { blob: new Blob([blob], { type: format === 'pdf' ? 'application/pdf' : 'text/csv;charset=utf-8' }), filename };
  },
};
