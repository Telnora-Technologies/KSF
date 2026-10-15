import React, { useRef, useState } from 'react'
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import * as Sharing from 'expo-sharing'
import { useAppTheme } from '../../../theme/useAppTheme'
import { errText, opsRecordApi, RecExportCategory, RecFilters, RecItem } from './opsRecordApi'
import { TourTarget } from '../../tutor/TourTarget'

// Small pieces shared by the operation record screens. Read-only; nothing here logs.

export const TAB_LABEL: Record<string, string> = {
  overview: 'Overview', timeline: 'Timeline', incidents: 'Incidents', routine_checks: 'Routine checks',
  attendance: 'Attendance', activity: 'Activity', gps: 'GPS trails',
}
export const SEVERITIES = ['critical', 'moderate', 'minor']
export const INCIDENT_STATUSES = ['Open', 'In Progress', 'Resolved', 'Closed']
export const CHECK_STATUSES = ['ok', 'issue', 'waiting', 'partly answered', 'answered']
export const ACTIVITY_KINDS = [
  'operation_change', 'roster_added', 'roster_removed', 'team_lead_set', 'team_lead_removed', 'gideon_removed', 'incident_closed', 'incident_note',
  'incident_released', 'incident_reassigned', 'broadcast_sent', 'shift_scheduled', 'shift_missed', 'rule_triggered', 'equipment_issue', 'equipment_return',
  'equipment_lost', 'equipment_writeoff', 'equipment_adjust', 'equipment_undo', 'equipment_requested', 'equipment_request_decided', 'roll_call_taken',
  'roll_call_closed', 'transport_program_planned', 'group_chat_opened', 'check_refused',
]
export const TIMELINE_KINDS = ['incidents', 'routine_checks', 'attendance', 'activity', 'routine_checks.check', 'routine_checks.request', 'attendance.check_in', 'attendance.check_out']

/** What the person on a row did: a routine REQUEST's person is the one who asked. */
export const personRoleLabel = (it: { category: string; kind: string; asked_by?: unknown }): string => {
  if (it.category === 'routine_checks') {
    if (it.kind.endsWith('request')) return 'Asked by'
    return it.asked_by ? 'Answered by' : 'Reported by'
  }
  return it.category === 'incidents' ? 'Reported by' : 'Person'
}

export const humanize = (s: string | null | undefined): string => {
  const t = String(s || '').replace(/[_-]+/g, ' ').trim()
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : ''
}

/** The day ("YYYY-MM-DD") and time ("HH:MM") of a row in Nigerian time. at_local is used when the server sends it. */
export function localParts(at: string | undefined, _atLocal?: string): { day: string; time: string } {
  const d = at ? new Date(at) : null
  if (!d || isNaN(d.getTime())) return { day: '', time: '' }
  // Nigeria has no daylight saving: always UTC+1.
  const w = new Date(d.getTime() + 60 * 60 * 1000)
  const iso = w.toISOString()
  return { day: iso.slice(0, 10), time: iso.slice(11, 16) }
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export const dayHeading = (day: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!m) return 'Date not known'
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return `${WEEKDAYS[d.getUTCDay()]}, ${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`
}

export const whenText = (iso?: string | null): string => {
  if (!iso) return 'Not recorded'
  const { day, time } = localParts(iso)
  return day ? `${dayHeading(day)}, ${time}` : 'Not recorded'
}

/** "routine_checks.check" -> "Routine checks: check" */
export const kindLabel = (k: string): string => k.split('.').map(humanize).join(': ')

export const distanceText = (m: number): string => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`)

const EXTRA_LABEL: Record<string, string> = {
  code: 'Reference code', type: 'Type', location_text: 'Where', reporter: 'Reported by', assigned_to: 'Handled by', resolved_at: 'Resolved at',
  media_count: 'Photos and videos', check_status: 'Answer', note: 'Note', asked_by: 'Asked by', asked_scope: 'Asked of', answered_at: 'Answered at',
  request_id: 'Request number', event: 'What happened', method: 'How', within_venue: 'At the venue', late_minutes: 'Minutes late',
  action: 'Action', source: 'Where it came from', description: 'Description',
}
const BASE_KEYS = new Set(['id', 'category', 'kind', 'at', 'at_local', 'person', 'title', 'detail', 'severity', 'status', 'ref'])

export const extraFields = (it: RecItem): { label: string; value: string }[] => {
  const out: { label: string; value: string }[] = []
  Object.entries(it).forEach(([k, v]) => {
    if (BASE_KEYS.has(k) || v === null || v === undefined || v === '') return
    let text: string
    if (typeof v === 'boolean') text = v ? 'Yes' : 'No'
    else if (typeof v === 'object') text = JSON.stringify(v)
    else if (/_at$/.test(k)) text = whenText(String(v))
    else if (k === 'late_minutes') text = Number(v) > 0 ? `${v} min late` : 'On time'
    else text = String(v)
    out.push({ label: EXTRA_LABEL[k] || humanize(k), value: ['check_status', 'method', 'event', 'source'].includes(k) ? humanize(text) : text })
  })
  return out
}

const SEV_COLOR: Record<string, string> = { critical: '#B91C1C', moderate: '#A16207', minor: '#15803D', high: '#C2410C', medium: '#A16207', low: '#15803D' }
const statusColor = (s: string): string => {
  const t = s.toLowerCase()
  if (/^(resolved|closed|done|ok|complete|accepted|answered)$/.test(t)) return '#15803D'
  if (/(issue|problem|late|refused|overdue|escalat|rejected)/.test(t)) return '#B91C1C'
  if (/(open|new|pending|waiting|assigned|progress|partly)/.test(t)) return '#1D4ED8'
  return '#4B5563'
}

/** A badge always carries its words, so colour is never the only signal. */
export const Badge: React.FC<{ kind: 'severity' | 'status'; value: string }> = ({ kind, value }) => {
  const color = kind === 'severity' ? (SEV_COLOR[value.toLowerCase()] || '#4B5563') : statusColor(value)
  return (
    <View style={{ borderWidth: 1, borderColor: color, backgroundColor: `${color}18`, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2 }}>
      <Text style={{ color, fontSize: 11, fontWeight: '800' }}>{kind === 'severity' ? `${humanize(value)} severity` : humanize(value)}</Text>
    </View>
  )
}

export const Centered: React.FC<{ icon?: keyof typeof Ionicons.glyphMap; title: string; hint?: string; action?: { label: string; onPress: () => void }; busy?: boolean }> = ({ icon, title, hint, action, busy }) => {
  const theme = useAppTheme()
  return (
    <View style={{ alignItems: 'center', padding: 28, gap: 8 }}>
      {busy ? <ActivityIndicator color={theme.colors.primary} /> : icon ? <Ionicons name={icon} size={40} color={theme.colors.textSecondary} /> : null}
      <Text style={{ fontSize: 16, fontWeight: '800', color: theme.colors.text, textAlign: 'center' }}>{title}</Text>
      {hint ? <Text style={{ fontSize: 13, color: theme.colors.textSecondary, textAlign: 'center' }}>{hint}</Text> : null}
      {action ? (
        <TouchableOpacity onPress={action.onPress} accessibilityRole="button" style={{ minHeight: 44, paddingHorizontal: 20, borderRadius: 12, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 4 }}>
          <Text style={{ color: theme.colors.white, fontWeight: '700' }}>{action.label}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  )
}

/** The pop-up with every field of one row. */
export const DetailSheet: React.FC<{ item: RecItem | null; onClose: () => void }> = ({ item, onClose }) => {
  const theme = useAppTheme()
  const s = StyleSheet.create({
    wrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    card: { backgroundColor: theme.colors.foreground, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, maxHeight: '85%' },
    head: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 8 },
    title: { flex: 1, fontSize: 17, fontWeight: '800', color: theme.colors.text },
    k: { fontSize: 11, fontWeight: '700', color: theme.colors.textSecondary, marginTop: 10 },
    v: { fontSize: 14, color: theme.colors.text, marginTop: 2 },
  })
  if (!item) return null
  const Row = ({ k, v }: { k: string; v: string }) => (<View><Text style={s.k}>{k}</Text><Text style={s.v} selectable>{v}</Text></View>)
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.wrap}>
        <View style={s.card}>
          <View style={s.head}>
            <Text style={s.title}>{item.title}</Text>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: -8, marginRight: -8 }}>
              <Ionicons name="close" size={24} color={theme.colors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView>
            <Row k="When" v={whenText(item.at)} />
            <Row k="What" v={humanize(item.category)} />
            {item.person ? <Row k={personRoleLabel(item)} v={`${item.person.name}${item.person.role_labels && item.person.role_labels.length ? ` (${item.person.role_labels.join(', ')})` : ''}`} /> : null}
            {item.detail ? <Row k="Details" v={item.detail} /> : null}
            {item.severity ? <View><Text style={s.k}>How serious</Text><View style={{ flexDirection: 'row', marginTop: 4 }}><Badge kind="severity" value={item.severity} /></View></View> : null}
            {item.status ? <View><Text style={s.k}>Status</Text><View style={{ flexDirection: 'row', marginTop: 4 }}><Badge kind="status" value={item.status} /></View></View> : null}
            {extraFields(item).map((f) => <Row key={f.label} k={f.label} v={f.value} />)}
            <View style={{ height: 24 }} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

/**
 * The download buttons: this tab as a PDF or spreadsheet (with the filters on screen), and the whole operation.
 * The file is saved to the phone's cache and handed to the share sheet. One download at a time.
 */
export const ExportBar: React.FC<{ opId: number; category: RecExportCategory | null; filters: RecFilters; tabLabel: string }> = ({ opId, category, filters, tabLabel }) => {
  const theme = useAppTheme()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const lock = useRef(false)

  const run = async (key: string, cat: RecExportCategory, format: 'pdf' | 'csv', f: RecFilters) => {
    if (lock.current) return
    lock.current = true; setBusy(key); setError(''); setDone('')
    try {
      const uri = await opsRecordApi.downloadExport(opId, cat, format, f)
      if (!(await Sharing.isAvailableAsync())) throw Object.assign(new Error('This phone cannot share files. The file was downloaded but could not be opened.'), { plain: true })
      await Sharing.shareAsync(uri, {
        mimeType: format === 'pdf' ? 'application/pdf' : 'text/csv',
        dialogTitle: 'Operation record',
        UTI: format === 'pdf' ? 'com.adobe.pdf' : 'public.comma-separated-values-text',
      })
      setDone('Your file is ready. Choose where to save or send it.')
    } catch (e) { setError(errText(e)) }
    finally { lock.current = false; setBusy('') }
  }

  const s = StyleSheet.create({
    card: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 12, gap: 8 },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    btn: { minHeight: 44, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.primary, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
    btnLight: { backgroundColor: 'transparent' },
    txt: { color: theme.colors.white, fontWeight: '700', fontSize: 13 },
    txtLight: { color: theme.colors.primary },
    note: { fontSize: 12, color: theme.colors.textSecondary },
  })
  const off = !!busy
  const Btn = ({ k, label, icon, light, onPress }: { k: string; label: string; icon: keyof typeof Ionicons.glyphMap; light?: boolean; onPress: () => void }) => (
    <TouchableOpacity style={[s.btn, light && s.btnLight, off && { opacity: 0.5 }]} disabled={off} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      {busy === k ? <ActivityIndicator size="small" color={light ? theme.colors.primary : theme.colors.white} /> : <Ionicons name={icon} size={16} color={light ? theme.colors.primary : theme.colors.white} />}
      <Text style={[s.txt, light && s.txtLight]}>{label}</Text>
    </TouchableOpacity>
  )
  return (
    <TourTarget id="rec.export">
    <View style={s.card}>
      <View style={s.row}>
        {category ? (
          <>
            <Btn k="tab-pdf" label="Download PDF" icon="document-text-outline" onPress={() => run('tab-pdf', category, 'pdf', filters)} />
            <Btn k="tab-csv" label="Download spreadsheet (CSV)" icon="grid-outline" onPress={() => run('tab-csv', category, 'csv', filters)} />
          </>
        ) : null}
        <Btn k="all-pdf" light label="Whole operation PDF" icon="download-outline" onPress={() => run('all-pdf', 'all', 'pdf', { order: 'asc' })} />
        <Btn k="all-csv" light label="Whole operation CSV (timeline)" icon="download-outline" onPress={() => run('all-csv', 'timeline', 'csv', { order: 'asc' })} />
      </View>
      {busy ? <Text style={s.note}>{busy.startsWith('all') ? 'Preparing the whole operation file… this can take a little while.' : 'Preparing your file… please wait.'}</Text> : null}
      {done && !busy ? <Text style={[s.note, { color: theme.colors.success }]}>{done}</Text> : null}
      {error ? <Text style={[s.note, { color: theme.colors.error }]}>{error}</Text> : null}
      {category ? <Text style={s.note}>The {tabLabel} buttons use the filters you have set.</Text> : null}
    </View>
    </TourTarget>
  )
}
