import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router, useLocalSearchParams } from 'expo-router'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { useAppTheme } from '../../../theme/useAppTheme'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { errText, opsRecordApi, RecPickOp, RecSummary } from '../opsRecord/opsRecordApi'
import { Centered, ExportBar, TAB_LABEL, dayHeading, humanize, localParts, whenText } from '../opsRecord/parts'
import RecordList from '../opsRecord/RecordList'
import RecordGps from '../opsRecord/RecordGps'
import { TourTarget } from '../../tutor/TourTarget'

// Wraps a child in a tutor marker only when an id is given (used for "the first one on the list").
const MaybeTour = ({ id, children }: { id?: string; children: React.ReactElement }) => (id ? <TourTarget id={id}>{children}</TourTarget> : children)

type Tab = 'overview' | 'timeline' | 'incidents' | 'routine_checks' | 'attendance' | 'activity' | 'gps'
type Filter = 'all' | 'running' | 'scheduled' | 'finished'
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'running', label: 'Running' }, { id: 'scheduled', label: 'Scheduled' }, { id: 'finished', label: 'Finished' },
]
const DOT: Record<RecPickOp['status'], string> = { running: '#10B981', scheduled: '#6366F1', finished: '#6B7280' }
const WORD: Record<RecPickOp['status'], string> = { running: 'Running', scheduled: 'Scheduled', finished: 'Finished' }

// Admin only. "Operation records": pick an operation, then browse everything that happened on it, by category,
// with PDF and spreadsheet downloads. Read-only.
const OperationRecordsScreen = () => {
  const theme = useAppTheme()
  const s = useMemo(() => createStyles(theme), [theme])
  const { user } = useSelector((state: RootState) => state.auth)
  const params = useLocalSearchParams<{ opId?: string }>()
  const [opId, setOpId] = useState<number>(Number(params.opId) || 0)

  // Picker
  const [ops, setOps] = useState<RecPickOp[]>([])
  const [loadingOps, setLoadingOps] = useState(true)
  const [opsError, setOpsError] = useState('')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  // Record
  const [sum, setSum] = useState<RecSummary | null>(null)
  const [loadingSum, setLoadingSum] = useState(false)
  const [sumError, setSumError] = useState('')
  const [tab, setTab] = useState<Tab>('overview')

  useEffect(() => { setOpId(Number(params.opId) || 0) }, [params.opId])

  const loadOps = useCallback(async () => {
    setLoadingOps(true); setOpsError('')
    try { setOps(await opsRecordApi.operations()) } catch (e) { setOpsError(errText(e)); setOps([]) } finally { setLoadingOps(false) }
  }, [])
  useEffect(() => { loadOps() }, [loadOps])

  const loadSum = useCallback(async () => {
    if (!opId) return
    setLoadingSum(true); setSumError('')
    try { setSum(await opsRecordApi.summary(opId)) } catch (e) { setSumError(errText(e)); setSum(null) } finally { setLoadingSum(false) }
  }, [opId])
  useEffect(() => { setTab('overview'); setSum(null); if (opId) loadSum() }, [opId, loadSum])

  const list = useMemo(() => {
    const q = search.trim().toLowerCase()
    return ops
      .filter((o) => filter === 'all' || o.status === filter)
      .filter((o) => !q || o.name.toLowerCase().includes(q) || o.venue.toLowerCase().includes(q) || o.gideon_name.toLowerCase().includes(q))
      .sort((a, b) => (b.event_date || '').localeCompare(a.event_date || '') || b.id - a.id) // newest first
  }, [ops, search, filter])

  const back = () => { if (opId) { setOpId(0) } else router.back() }

  const c = sum?.counts
  const all = c ? c.incidents + c.routine_checks + c.routine_requests + c.attendance + c.activity : 0
  const tabs: { id: Tab; count?: number }[] = c ? [
    { id: 'overview' }, { id: 'timeline', count: all }, { id: 'incidents', count: c.incidents },
    { id: 'routine_checks', count: c.routine_checks + c.routine_requests }, { id: 'attendance', count: c.attendance },
    { id: 'activity', count: c.activity }, { id: 'gps', count: c.gps_people },
  ] : []

  const tile = (id: Tab, icon: keyof typeof Ionicons.glyphMap, label: string, value: number, hint: string) => (
    <TouchableOpacity key={id} style={s.tile} onPress={() => setTab(id)} accessibilityRole="button" accessibilityLabel={`${label}: ${value}. Open`}>
      <Ionicons name={icon} size={22} color={theme.colors.primary} />
      <Text style={s.tileValue}>{value}</Text>
      <Text style={s.tileLabel}>{label}</Text>
      <Text style={s.muted}>{hint}</Text>
    </TouchableOpacity>
  )

  const renderRecord = () => {
    if (loadingSum && !sum) return <Centered busy title="Opening the record…" />
    if (sumError && !sum) return <Centered icon="cloud-offline-outline" title={sumError} action={{ label: 'Try again', onPress: loadSum }} />
    if (!sum || !c) return null
    const op = sum.operation
    const period = op.start_time && op.end_time ? `${String(op.start_time).slice(0, 5)} - ${String(op.end_time).slice(0, 5)}` : ''
    const startDay = op.event_date ? String(op.event_date).slice(0, 10) : ''
    const endDay = op.end_date ? String(op.end_date).slice(0, 10) : ''
    const dateText = startDay ? (endDay && endDay !== startDay ? `${dayHeading(startDay)} to ${dayHeading(endDay)}` : dayHeading(startDay)) : ''
    const nothing = c.incidents + c.routine_checks + c.attendance + c.activity + c.gps_people === 0
    return (
      <View style={{ gap: 12 }}>
        <View style={s.card}>
          <Text style={s.label}>OP-{op.id} · {humanize(op.status).toUpperCase()}</Text>
          <Text style={s.opName}>{op.name}</Text>
          <Text style={s.muted}>{[op.venue, dateText, period, op.gideon_name ? `Gideon: ${op.gideon_name}` : ''].filter(Boolean).join(' · ')}</Text>
        </View>

        {sum.notes && sum.notes.length > 0 ? <Text style={s.muted}>Some activity sources could not be read: {sum.notes.join(' ')}</Text> : null}

        <TourTarget id="rec.tabs"><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {tabs.map((t) => {
            const on = tab === t.id
            return (
              <TouchableOpacity key={t.id} style={[s.chip, on && s.chipActive]} onPress={() => setTab(t.id)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                <Text style={[s.chipText, on && s.chipTextActive]}>{TAB_LABEL[t.id]}{t.count !== undefined ? ` (${t.count})` : ''}</Text>
              </TouchableOpacity>
            )
          })}
        </ScrollView></TourTarget>

        {tab === 'overview' ? (
          <View style={{ gap: 12 }}>
            {nothing ? <Centered icon="file-tray-outline" title="Nothing recorded here yet." hint="Once people check in, report incidents or answer routine checks, it all appears here." /> : (
              <View style={s.grid}>
                {tile('incidents', 'alert-circle-outline', 'Incidents', c.incidents, 'Reported during the operation')}
                {tile('routine_checks', 'clipboard-outline', 'Routine checks', c.routine_checks, `${c.routine_requests} request${c.routine_requests === 1 ? '' : 's'} sent`)}
                {tile('attendance', 'log-in-outline', 'Attendance', c.attendance, 'Check-ins and check-outs')}
                {tile('activity', 'pulse-outline', 'Activity', c.activity, 'What people did in the app')}
                {tile('gps', 'navigate-outline', 'GPS trails', c.gps_people, `${c.gps_points} location points`)}
                {tile('timeline', 'time-outline', 'Timeline', all, 'Everything, in order')}
              </View>
            )}
            <View style={s.card}>
              <Text style={s.rowText}><Text style={s.bold}>First thing recorded: </Text>{whenText(sum.first_event_at)}</Text>
              <Text style={s.rowText}><Text style={s.bold}>Last thing recorded: </Text>{whenText(sum.last_event_at)}</Text>
              <Text style={s.rowText}><Text style={s.bold}>People on this operation: </Text>{sum.people_total}</Text>
              {sum.first_event_at && sum.last_event_at && localParts(sum.first_event_at).day !== localParts(sum.last_event_at).day
                ? <Text style={s.muted}>The record of this operation covers more than one day.</Text> : null}
            </View>
            <ExportBar opId={opId} category={null} filters={{}} tabLabel="Overview" />
          </View>
        ) : tab === 'gps' ? <RecordGps key={`gps-${opId}`} opId={opId} retentionDays={sum.gps_retention_days} />
          : <RecordList key={`${opId}-${tab}`} opId={opId} category={tab} />}
      </View>
    )
  }

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Operation records" subtitle="Everything that happened, by category" icon="clipboard" showBackButton onBackPress={back} userAvatar={user?.avatar} />
      <ScrollView
        style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 100, gap: 12 }} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={opId ? loadingSum && !!sum : loadingOps && ops.length > 0} onRefresh={opId ? loadSum : loadOps} />}
      >
        {opId ? renderRecord() : (
          <>
            <Text style={s.muted}>Pick an operation to see everything that happened on it.</Text>
            <TourTarget id="rec.filters"><View style={{ gap: 12 }}>
            <TextInput style={s.input} placeholder="Search by name, place or Gideon…" placeholderTextColor={theme.colors.textSecondary} value={search} onChangeText={setSearch} accessibilityLabel="Search operations" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {FILTERS.map((f) => {
                const on = filter === f.id
                return (
                  <TouchableOpacity key={f.id} style={[s.chip, on && s.chipActive]} onPress={() => setFilter(f.id)} accessibilityRole="button" accessibilityState={{ selected: on }}>
                    <Text style={[s.chipText, on && s.chipTextActive]}>{f.label}</Text>
                  </TouchableOpacity>
                )
              })}
            </ScrollView>
            </View></TourTarget>
            {loadingOps ? <Centered busy title="Loading operations…" />
              : opsError ? <Centered icon="cloud-offline-outline" title={opsError} action={{ label: 'Try again', onPress: loadOps }} />
              : list.length === 0 ? <Centered icon="file-tray-outline" title={ops.length === 0 ? 'No operations yet.' : 'No operations match.'} hint={ops.length === 0 ? 'Once an operation has been created it will appear here.' : 'Try another word or filter.'} />
              : list.map((o) => (
                <MaybeTour key={o.id} id={list[0]?.id === o.id ? 'rec.operation_row' : undefined}>
                <TouchableOpacity style={s.opRow} onPress={() => setOpId(o.id)} accessibilityRole="button" accessibilityLabel={`${o.name}, ${WORD[o.status]}. Open the record`}>
                  <View style={[s.bar, { backgroundColor: DOT[o.status] }]} />
                  <View style={{ flex: 1, padding: 12, gap: 4 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={s.label}>OP-{o.id}</Text>
                        <Text style={s.opName}>{o.name}</Text>
                      </View>
                      <View style={[s.status, { borderColor: DOT[o.status], backgroundColor: `${DOT[o.status]}18` }]}>
                        <Text style={[s.statusText, { color: o.status === 'finished' ? theme.colors.text : DOT[o.status] }]}>{WORD[o.status]}</Text>
                      </View>
                    </View>
                    <Text style={s.muted}>{[o.event_date ? dayHeading(o.event_date) : '', o.venue, o.gideon_name ? `Gideon: ${o.gideon_name}` : ''].filter(Boolean).join(' · ') || humanize(o.rawStatus)}</Text>
                  </View>
                </TouchableOpacity>
                </MaybeTour>
              ))}
          </>
        )}
      </ScrollView>
    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  muted: { fontSize: 12, color: theme.colors.textSecondary },
  label: { fontSize: 11, fontWeight: '800', letterSpacing: 1, color: theme.colors.textSecondary },
  input: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 12, color: theme.colors.text, backgroundColor: theme.colors.card },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: theme.colors.border, justifyContent: 'center', backgroundColor: theme.colors.card },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { color: theme.colors.text, fontWeight: '700', fontSize: 13 },
  chipTextActive: { color: theme.colors.white },
  card: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 14, gap: 6 },
  opName: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  opRow: { flexDirection: 'row', backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, overflow: 'hidden', minHeight: 44 },
  bar: { width: 6 },
  status: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2 },
  statusText: { fontSize: 11, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '48%', flexGrow: 1, minHeight: 44, backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 14, gap: 2 },
  tileValue: { fontSize: 24, fontWeight: '800', color: theme.colors.text },
  tileLabel: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  rowText: { fontSize: 13, color: theme.colors.text },
  bold: { fontWeight: '800' },
})

export default OperationRecordsScreen
