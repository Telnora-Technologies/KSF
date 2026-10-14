// Operation record (Admin only) - the phone's calls to /api/v1/admin/operation-record. See OPERATION_RECORD_CONTRACT.md.
// These calls go straight through the shared axios client and are NOT put in the Redux store or its cache:
// the answers hold where people were, so they are read when a screen opens and are gone when it closes.
// Nothing here logs an answer.
import * as FileSystem from 'expo-file-system'
import api, { getStoredAuthToken } from '../../../api'

export type RecCategory = 'timeline' | 'incidents' | 'routine_checks' | 'attendance' | 'activity'
export type RecExportCategory = 'all' | RecCategory | 'gps'

export interface RecOperationFacts {
  id: number; name: string; status: string; venue?: string | null; event_date?: string | null; end_date?: string | null
  start_time?: string | null; end_time?: string | null; gideon_name?: string | null
}
export interface RecCounts {
  incidents: number; routine_checks: number; routine_requests: number; attendance: number; activity: number
  gps_people: number; gps_points: number
}
export interface RecSummary {
  operation: RecOperationFacts; counts: RecCounts; first_event_at?: string | null; last_event_at?: string | null; people_total: number
  gps_retention_days?: number; notes?: string[] | null
}
export interface RecPerson { id: number; name: string; role_labels?: string[] | null }
export interface RecItem {
  id: string; category: string; kind: string; at: string; at_local?: string
  person: RecPerson | null; title: string; detail?: string | null; severity?: string | null; status?: string | null
  ref?: { type: string; id: number } | null
  // extras differ per category (code, location_text, check_status, note, method, ...)
  [extra: string]: unknown
}
export interface RecPage { items: RecItem[]; total: number; page: number; limit: number; filters_used?: { person_name?: string } & Record<string, unknown> }
export interface RecFilters {
  from?: string; to?: string; person_id?: number; q?: string; severity?: string; status?: string; kind?: string; order?: 'asc' | 'desc'
}
export interface RecGpsPoint { lat: number; lng: number; at: string; accuracy_m?: number | null }
export interface RecGpsPerson { person: RecPerson; point_count: number; first_at?: string | null; last_at?: string | null; distance_m: number; points: RecGpsPoint[] }
export interface RecGps { people: RecGpsPerson[]; total_points: number; downsampled: boolean; note?: string }

/** One operation as the picker needs it (from the Admin's existing operations list). */
export interface RecPickOp {
  id: number; name: string; status: 'running' | 'scheduled' | 'finished'; rawStatus: string; venue: string; event_date: string
  start_time: string; end_time: string; gideon_name: string
}

const NET = 'Cannot reach the server. Please check the internet and try again.'

const clean = (p: Record<string, string | number | undefined | null>) => {
  const out: Record<string, string | number> = {}
  Object.entries(p).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') out[k] = v })
  return out
}

/** Turns any failure into one plain sentence (the server's own when it sent one). */
export const errText = (e: unknown): string => {
  const x = e as { response?: { status?: number; data?: { message?: string } }; message?: string; plain?: boolean }
  if (x?.plain && x.message) return x.message
  if (x?.response) {
    if (x.response.status === 401) return 'Please sign in again.'
    if (x.response.status === 403) return 'Only the Admin can open operation records.'
    if (x.response.data?.message) return String(x.response.data.message)
    return 'Something went wrong, please try again.'
  }
  return NET
}

async function get<T>(path: string, params?: Record<string, string | number | undefined | null>): Promise<T> {
  const res = await api.get(path, { params: params ? clean(params) : undefined })
  const body = res.data
  if (body && body.success === false) throw Object.assign(new Error(body.message || 'Something went wrong, please try again.'), { plain: true })
  return (body && 'data' in body ? body.data : body) as T
}

const normStatus = (raw: string): RecPickOp['status'] => {
  const s = raw.toLowerCase()
  if (s === 'scheduled') return 'scheduled'
  if (s === 'active') return 'running'
  return 'finished' // completed, archived, cancelled
}

const qsOf = (p: Record<string, string | number | undefined | null>): string => {
  const q = Object.entries(clean(p)).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&')
  return q ? `?${q}` : ''
}

export const opsRecordApi = {
  /** The Admin's existing operations list (running, scheduled and finished ones). */
  operations: async (): Promise<RecPickOp[]> => {
    const list = await get<any[]>('/operations')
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
    }))
  },
  summary: (opId: number) => get<RecSummary>(`/admin/operation-record/${opId}/summary`),
  list: (opId: number, category: RecCategory, f: RecFilters, page: number, limit = 40) =>
    get<RecPage>(`/admin/operation-record/${opId}/${category}`, { ...f, page, limit }),
  gps: (opId: number, f: { person_id?: number; from?: string; to?: string }, maxPoints = 500) =>
    get<RecGps>(`/admin/operation-record/${opId}/gps`, { ...f, max_points: maxPoints }),

  /**
   * Downloads a PDF or spreadsheet with the sign-in header into the phone's cache and returns where it is,
   * ready for the share sheet. Throws a plain sentence when the server refuses.
   */
  downloadExport: async (opId: number, category: RecExportCategory, format: 'pdf' | 'csv', f: RecFilters): Promise<string> => {
    const base = String(api.defaults.baseURL || '').replace(/\/+$/, '')
    const token = await getStoredAuthToken()
    const dir = FileSystem.cacheDirectory
    if (!dir) throw Object.assign(new Error('This phone has no place to keep the file. Please free some space and try again.'), { plain: true })
    const target = `${dir}operation-${opId}-${category}.${format}`
    const mime = format === 'pdf' ? 'application/pdf' : 'text/csv'
    let res: FileSystem.FileSystemDownloadResult
    try {
      res = await FileSystem.downloadAsync(`${base}/admin/operation-record/${opId}/export${qsOf({ category, format, ...f })}`, target, {
        headers: token ? { Authorization: `Bearer ${token}`, Accept: mime } : { Accept: mime },
      })
    } catch {
      throw Object.assign(new Error(NET), { plain: true })
    }
    if (res.status !== 200) {
      let msg = res.status === 401 ? 'Please sign in again.' : res.status === 403 ? 'Only the Admin can open operation records.' : 'Something went wrong, please try again.'
      try {
        const j = JSON.parse(await FileSystem.readAsStringAsync(res.uri))
        if (res.status !== 401 && res.status !== 403 && j?.message) msg = String(j.message)
      } catch { /* keep the plain sentence */ }
      try { await FileSystem.deleteAsync(res.uri, { idempotent: true }) } catch { /* nothing to clean up */ }
      throw Object.assign(new Error(msg), { plain: true })
    }
    return res.uri
  },
}
