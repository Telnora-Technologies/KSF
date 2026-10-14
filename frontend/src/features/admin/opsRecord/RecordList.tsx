import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useAppTheme } from '../../../theme/useAppTheme'
import DateField from '../../../components/DateField'
import { errText, opsRecordApi, RecCategory, RecFilters, RecItem, RecPerson } from './opsRecordApi'
import { ACTIVITY_KINDS, Badge, CHECK_STATUSES, Centered, DetailSheet, ExportBar, INCIDENT_STATUSES, SEVERITIES, TAB_LABEL, TIMELINE_KINDS, dayHeading, humanize, kindLabel, localParts, personRoleLabel } from './parts'

const PAGE = 40

// One list tab (Timeline, Incidents, Routine checks, Attendance, Activity): filters, rows grouped by day,
// "Load more", a pop-up with every field of a row, and the download buttons for what is on screen.
const RecordList: React.FC<{ opId: number; category: RecCategory }> = ({ opId, category }) => {
  const theme = useAppTheme()
  const s = useMemo(() => createStyles(theme), [theme])
  const [applied, setApplied] = useState<RecFilters>({ order: 'desc' })
  const [qDraft, setQDraft] = useState('')
  const [items, setItems] = useState<RecItem[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [more, setMore] = useState(false)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<RecItem | null>(null)
  const [pickPerson, setPickPerson] = useState(false)
  // Choices come from what the server has already shown us, so a filter never offers a value that does not exist.
  const [people, setPeople] = useState<Record<number, RecPerson>>({})
  const seq = useRef(0)

  const learn = useCallback((list: RecItem[], named?: string, namedId?: number) => {
    setPeople((prev) => {
      const n = { ...prev }
      list.forEach((i) => { if (i.person) n[i.person.id] = i.person })
      if (named && namedId && !n[namedId]) n[namedId] = { id: namedId, name: named }
      return n
    })
  }, [])

  const load = useCallback(async (f: RecFilters, p: number) => {
    const my = ++seq.current
    if (p === 1) setLoading(true); else setMore(true)
    setError('')
    try {
      const r = await opsRecordApi.list(opId, category, f, p, PAGE)
      if (my !== seq.current) return
      const list = Array.isArray(r.items) ? r.items : []
      setItems((prev) => (p === 1 ? list : [...prev, ...list]))
      setTotal(r.total || 0); setPage(p); learn(list, r.filters_used?.person_name, f.person_id)
    } catch (e) {
      if (my === seq.current) setError(errText(e))
    } finally {
      if (my === seq.current) { setLoading(false); setMore(false) }
    }
  }, [opId, category, learn])

  useEffect(() => { load(applied, 1) }, [applied, load])

  const set = (patch: Partial<RecFilters>) => setApplied((a) => ({ ...a, ...patch }))

  const groups = useMemo(() => {
    const out: { day: string; rows: RecItem[] }[] = []
    items.forEach((it) => {
      const day = localParts(it.at, it.at_local as string | undefined).day
      const last = out[out.length - 1]
      if (last && last.day === day) last.rows.push(it); else out.push({ day, rows: [it] })
    })
    return out
  }, [items])

  const kindOptions = category === 'routine_checks' ? ['check', 'request'] : category === 'attendance' ? ['check_in', 'check_out']
    : category === 'activity' ? ACTIVITY_KINDS : category === 'timeline' ? TIMELINE_KINDS : []
  const showKind = kindOptions.length > 1
  const statuses = category === 'incidents' ? INCIDENT_STATUSES : category === 'routine_checks' ? CHECK_STATUSES : []
  const showStatus = statuses.length > 0
  const peopleList = Object.values(people).sort((a, b) => a.name.localeCompare(b.name))
  const hasFilter = !!(applied.person_id || applied.from || applied.to || applied.q || applied.severity || applied.status || applied.kind)
  const personName = applied.person_id ? people[applied.person_id]?.name || 'Chosen person' : 'Everyone'

  const chips = (label: string, value: string | undefined, options: string[], onPick: (v: string | undefined) => void) => (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {[undefined, ...options].map((o) => {
          const active = value === o
          return (
            <TouchableOpacity key={o ?? 'any'} onPress={() => onPick(o)} style={[s.chip, active && s.chipActive]} accessibilityRole="button" accessibilityState={{ selected: active }}>
              <Text style={[s.chipText, active && s.chipTextActive]}>{o ? kindLabel(o) : 'Any'}</Text>
            </TouchableOpacity>
          )
        })}
      </ScrollView>
    </View>
  )

  return (
    <View style={{ gap: 12 }}>
      <View style={s.card}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            style={s.input} placeholder="Search words or a person's name…" placeholderTextColor={theme.colors.textSecondary}
            value={qDraft} onChangeText={setQDraft} returnKeyType="search" onSubmitEditing={() => set({ q: qDraft.trim() || undefined })}
            accessibilityLabel="Search"
          />
          <TouchableOpacity style={s.searchBtn} onPress={() => set({ q: qDraft.trim() || undefined })} accessibilityRole="button" accessibilityLabel="Search">
            <Ionicons name="search" size={20} color={theme.colors.white} />
          </TouchableOpacity>
        </View>
        <DateField label="From" value={applied.from || ''} onChange={(d) => set({ from: d || undefined })} maxDate={applied.to || undefined} optional />
        <DateField label="To" value={applied.to || ''} onChange={(d) => set({ to: d || undefined })} minDate={applied.from || undefined} optional />
        <View style={{ gap: 6 }}>
          <Text style={s.label}>Person{category === 'routine_checks' ? ' (also finds checks asked of them)' : ''}</Text>
          <TouchableOpacity style={s.select} onPress={() => setPickPerson(true)} accessibilityRole="button" accessibilityLabel={`Person: ${personName}`}>
            <Text style={s.selectText}>{personName}</Text>
            <Ionicons name="chevron-down" size={18} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        </View>
        {category === 'incidents' ? chips('How serious', applied.severity, SEVERITIES, (v) => set({ severity: v })) : null}
        {showStatus ? chips('Status', applied.status, statuses, (v) => set({ status: v })) : null}
        {showKind ? chips('Kind', applied.kind, kindOptions, (v) => set({ kind: v })) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
          <Text style={s.rowText}>Oldest first</Text>
          <Switch value={applied.order === 'asc'} onValueChange={(v) => set({ order: v ? 'asc' : 'desc' })} accessibilityLabel="Oldest first" />
        </View>
        {hasFilter ? (
          <TouchableOpacity style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => { setQDraft(''); setApplied({ order: applied.order }) }} accessibilityRole="button">
            <Text style={{ color: theme.colors.primary, fontWeight: '700' }}>Clear filters</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <ExportBar opId={opId} category={category} filters={applied} tabLabel={TAB_LABEL[category]} />

      {loading ? <Centered busy title="Loading the record…" />
        : error && items.length === 0 ? <Centered icon="cloud-offline-outline" title={error} action={{ label: 'Try again', onPress: () => load(applied, 1) }} />
        : items.length === 0 ? <Centered icon="file-tray-outline" title="Nothing recorded here yet." hint={hasFilter ? 'Try changing or clearing the filters.' : undefined} />
        : (
          <>
            <Text style={s.count}>{total} {total === 1 ? 'entry' : 'entries'}</Text>
            {groups.map((g) => (
              <View key={g.day || 'none'} style={{ gap: 8 }}>
                <Text style={s.day}>{dayHeading(g.day)}</Text>
                {g.rows.map((it, n) => {
                  const t = localParts(it.at, it.at_local as string | undefined)
                  return (
                    <TouchableOpacity key={`${it.category}-${it.id}-${n}`} style={s.row} onPress={() => setOpen(it)} accessibilityRole="button" accessibilityLabel={`${t.time} ${it.title}`}>
                      <Text style={s.time}>{t.time}</Text>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={s.title}>{it.title}</Text>
                        {it.person ? <Text style={s.sub}>{category === 'routine_checks' || it.category === 'routine_checks' ? `${personRoleLabel(it)}: ` : ''}{it.person.name}{it.person.role_labels && it.person.role_labels.length > 0 ? ` · ${it.person.role_labels.join(', ')}` : ''}</Text> : null}
                        {it.detail ? <Text style={s.muted} numberOfLines={2}>{it.detail}</Text> : null}
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                          {it.severity ? <Badge kind="severity" value={it.severity} /> : null}
                          {it.status ? <Badge kind="status" value={it.status} /> : null}
                          {category === 'timeline' ? <View style={s.tag}><Text style={s.tagText}>{humanize(it.category)}</Text></View> : null}
                        </View>
                      </View>
                    </TouchableOpacity>
                  )
                })}
              </View>
            ))}
            {items.length < total ? (
              <TouchableOpacity style={s.moreBtn} disabled={more} onPress={() => load(applied, page + 1)} accessibilityRole="button">
                {more ? <ActivityIndicator color={theme.colors.primary} /> : <Text style={s.moreText}>Load more ({items.length} of {total})</Text>}
              </TouchableOpacity>
            ) : null}
            {error ? <Text style={[s.muted, { color: theme.colors.error, textAlign: 'center' }]}>{error}</Text> : null}
          </>
        )}

      <DetailSheet item={open} onClose={() => setOpen(null)} />

      <Modal visible={pickPerson} transparent animationType="slide" onRequestClose={() => setPickPerson(false)}>
        <View style={s.modalWrap}>
          <View style={s.modalCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
              <Text style={[s.title, { flex: 1, fontSize: 17 }]}>Show one person</Text>
              <TouchableOpacity onPress={() => setPickPerson(false)} accessibilityLabel="Close" style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="close" size={24} color={theme.colors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView>
              <TouchableOpacity style={s.personRow} onPress={() => { set({ person_id: undefined }); setPickPerson(false) }}><Text style={s.title}>Everyone</Text></TouchableOpacity>
              {peopleList.length === 0 ? <Text style={s.muted}>People appear here once they show up in the record.</Text> : null}
              {peopleList.map((p) => (
                <TouchableOpacity key={p.id} style={s.personRow} onPress={() => { set({ person_id: p.id }); setPickPerson(false) }}>
                  <Text style={s.title}>{p.name}</Text>
                  {p.role_labels && p.role_labels.length > 0 ? <Text style={s.muted}>{p.role_labels.join(', ')}</Text> : null}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  card: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 12, gap: 12 },
  input: { flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 12, color: theme.colors.text, backgroundColor: theme.colors.background },
  searchBtn: { minWidth: 44, minHeight: 44, borderRadius: 12, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  select: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: theme.colors.background },
  selectText: { color: theme.colors.text, fontSize: 14 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: theme.colors.border, justifyContent: 'center', backgroundColor: theme.colors.background },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { color: theme.colors.text, fontWeight: '700', fontSize: 13 },
  chipTextActive: { color: theme.colors.white },
  rowText: { color: theme.colors.text, fontSize: 14, fontWeight: '700' },
  count: { fontSize: 11, fontWeight: '800', letterSpacing: 1, color: theme.colors.textSecondary, textTransform: 'uppercase' },
  day: { fontSize: 14, fontWeight: '800', color: theme.colors.text, marginTop: 6 },
  row: { flexDirection: 'row', gap: 10, backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 12, minHeight: 44 },
  time: { width: 46, fontSize: 13, fontWeight: '800', color: theme.colors.text },
  title: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  sub: { fontSize: 12, color: theme.colors.text },
  muted: { fontSize: 12, color: theme.colors.textSecondary },
  tag: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontSize: 11, fontWeight: '700', color: theme.colors.text },
  moreBtn: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center' },
  moreText: { color: theme.colors.primary, fontWeight: '700' },
  modalWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: theme.colors.foreground, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, maxHeight: '80%' },
  personRow: { minHeight: 48, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: theme.colors.border },
})

export default RecordList
