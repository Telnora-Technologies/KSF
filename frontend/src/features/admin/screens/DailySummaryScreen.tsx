import React, { useCallback, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, ActivityIndicator, Modal } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { useAppTheme } from '../../../theme/useAppTheme'
import { useGetAnalyticsOverviewQuery, useResetCheckInPhoneMutation } from '../../../state/features/apiSlice'
import type { AnalyticsKPI, AnalyticsParams, AnalyticsPerson } from '../../../types'

import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { confirmResetPhone } from '../components/CheckInPhoneSection'

type Period = AnalyticsParams['period']
const PERIODS: { key: Period; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
]

const SEVERITY_COLOR: Record<string, string> = { critical: '#d03b3b', high: '#ec835a', medium: '#fab219', low: '#0ca30c' }

const formatValue = (k: AnalyticsKPI, v: number) =>
  k.format === 'percent' ? `${Math.round(v * 10) / 10}%` : k.format === 'minutes' ? `${Math.round(v)} min` : String(Math.round(v))

const duration = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`)

// Command Analytics (Admin). Same server report as the website's Daily Analytics page.
const AdminDailySummaryScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { user } = useSelector((state: RootState) => state.auth)
  const [period, setPeriod] = useState<Period>('today')
  const [operationId, setOperationId] = useState<number | undefined>(undefined)
  const [role, setRole] = useState<string | undefined>(undefined)
  const [people, setPeople] = useState<{ title: string; list: AnalyticsPerson[] } | null>(null)

  const { data, isLoading, isFetching, isError, refetch } = useGetAnalyticsOverviewQuery(
    { period, operation_id: operationId, role },
    { pollingInterval: period === 'today' ? 60000 : 0 },
  )

  const onRefresh = useCallback(() => { refetch() }, [refetch])

  const [resetPhone] = useResetCheckInPhoneMutation()
  const [phoneNote, setPhoneNote] = useState('')
  const doResetPhone = async (userId: number, name: string) => {
    try {
      const res = await resetPhone(userId).unwrap()
      setPhoneNote(res.message || `${name}'s phone was reset.`)
    } catch (e: any) {
      setPhoneNote(e?.data?.message || 'Could not reset the phone. Please try again.')
    }
  }

  const delta = (k: AnalyticsKPI) => {
    if (!k.has_prev || !k.has_value) return null
    const d = Math.round((k.value - k.prev) * 10) / 10
    if (d === 0) return { text: 'same as before', color: theme.colors.textSecondary }
    const good = k.better === 'up' ? d > 0 : d < 0
    const unit = k.format === 'percent' ? ' pts' : k.format === 'minutes' ? ' min' : ''
    return { text: `${d > 0 ? '+' : ''}${d}${unit} ${good ? 'better' : 'worse'}`, color: good ? theme.colors.success : theme.colors.error }
  }

  const maxHour = Math.max(1, ...(data?.hourly || [0]))
  const sev = data?.incidents.by_severity || []
  const sevTotal = Math.max(1, sev.reduce((a, s) => a + s.count, 0))
  const insightColor = (l: string) => (l === 'bad' ? theme.colors.error : l === 'warn' ? theme.colors.warning : l === 'good' ? theme.colors.success : theme.colors.info)

  const chip = (label: string, active: boolean, onPress: () => void, key: string) => (
    <TouchableOpacity key={key} onPress={onPress} style={[styles.chip, active && styles.chipActive]} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
  )

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Daily Analytics" subtitle="Attendance, incidents & trends" icon="bar-chart" showBackButton userAvatar={user?.avatar} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 100, gap: 14 }}
        refreshControl={<RefreshControl refreshing={!!isFetching && !isLoading} onRefresh={onRefresh} />}
      >
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {PERIODS.map((p) => chip(p.label, period === p.key, () => setPeriod(p.key), p.key))}
        </ScrollView>
        {data && data.operation_options.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {chip('All operations', !operationId, () => setOperationId(undefined), 'op-all')}
            {data.operation_options.map((o) => chip(o.name, operationId === o.id, () => setOperationId(o.id), `op-${o.id}`))}
          </ScrollView>
        )}
        {data && data.role_options.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {chip('All teams', !role, () => setRole(undefined), 'r-all')}
            {data.role_options.map((r) => chip(r.label, role === r.role, () => setRole(r.role), `r-${r.role}`))}
          </ScrollView>
        )}

        {isLoading ? (
          <View style={styles.center}><ActivityIndicator color={theme.colors.primary} /><Text style={styles.muted}>Loading the numbers…</Text></View>
        ) : isError || !data ? (
          <View style={styles.center}>
            <Ionicons name="cloud-offline-outline" size={40} color={theme.colors.textSecondary} />
            <Text style={styles.title}>Could not load the report</Text>
            <TouchableOpacity onPress={onRefresh} style={styles.retry}><Text style={styles.retryText}>Try again</Text></TouchableOpacity>
          </View>
        ) : !data.has_data ? (
          <View style={styles.center}>
            <Ionicons name="bar-chart-outline" size={44} color={theme.colors.textSecondary} />
            <Text style={styles.title}>Nothing to report for this period</Text>
            <Text style={styles.muted}>Numbers appear once an operation with a roster is running.</Text>
          </View>
        ) : (
          <>
            <Text style={styles.muted}>{data.range.label}{data.range.includes_today ? ' · live' : ''}</Text>

            {data.insights.length > 0 && (
              <View style={styles.card}>
                <Text style={styles.sectionLabel}>WHAT STANDS OUT</Text>
                {data.insights.map((i, n) => (
                  <View key={n} style={styles.insightRow}>
                    <View style={[styles.dot, { backgroundColor: insightColor(i.level) }]} />
                    <Text style={styles.insightText}>{i.text}</Text>
                  </View>
                ))}
              </View>
            )}

            <View style={styles.grid}>
              {data.kpis.map((k) => {
                const d = delta(k)
                const tap = k.id === 'missed' || k.id === 'attendance'
                  ? () => setPeople({ title: 'Not checked in', list: data.teams.flatMap((t) => t.missing) })
                  : undefined
                return (
                  <TouchableOpacity key={k.id} style={styles.kpi} activeOpacity={tap ? 0.7 : 1} onPress={tap}>
                    <Text style={styles.kpiTitle}>{k.title}</Text>
                    <Text style={styles.kpiValue}>{k.has_value ? formatValue(k, k.value) : '—'}</Text>
                    <Text style={styles.kpiDetail}>{k.detail}</Text>
                    {d && <Text style={[styles.kpiDelta, { color: d.color }]}>{d.text}</Text>}
                  </TouchableOpacity>
                )
              })}
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionLabel}>ATTENDANCE BY TEAM</Text>
              <Text style={styles.muted}>Tap a team to see who has not checked in</Text>
              {data.teams.map((t) => (
                <TouchableOpacity key={t.role} style={styles.teamRow} onPress={() => setPeople({ title: t.label, list: t.missing })} disabled={t.missing.length === 0}>
                  <View style={styles.teamHead}>
                    <Text style={styles.teamName}>{t.label}</Text>
                    <Text style={styles.teamNum}>{Math.round(t.rate)}% · {t.present}/{t.rostered}</Text>
                  </View>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${Math.max(2, Math.min(100, t.rate))}%`, backgroundColor: t.rate >= 90 ? theme.colors.success : t.rate >= 70 ? theme.colors.warning : theme.colors.error }]} />
                  </View>
                  {t.missing.length > 0 && <Text style={styles.teamMissing}>{t.missing.length} not checked in</Text>}
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionLabel}>WHEN PEOPLE CHECK IN</Text>
              <Text style={styles.muted}>By hour of the day (Nigerian time)</Text>
              <View style={styles.hourly}>
                {data.hourly.map((n, h) => (
                  <View key={h} style={styles.hourCol}>
                    <View style={[styles.hourBar, { height: Math.max(n ? 4 : 1, (n / maxHour) * 80), backgroundColor: n ? theme.colors.info : theme.colors.border }]} />
                  </View>
                ))}
              </View>
              <View style={styles.hourAxis}>
                {['12a', '6a', '12p', '6p'].map((l) => <Text key={l} style={styles.axis}>{l}</Text>)}
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionLabel}>INCIDENTS</Text>
              <View style={styles.sevBar}>
                {sev.filter((s) => s.count > 0).map((s) => (
                  <View key={s.label} style={{ flex: s.count / sevTotal, backgroundColor: SEVERITY_COLOR[s.label.toLowerCase()] || theme.colors.info }} />
                ))}
              </View>
              <View style={styles.legend}>
                {sev.map((s) => (
                  <View key={s.label} style={styles.legendItem}>
                    <View style={[styles.dot, { backgroundColor: SEVERITY_COLOR[s.label.toLowerCase()] || theme.colors.info }]} />
                    <Text style={styles.legendText}>{s.label} {s.count}</Text>
                  </View>
                ))}
              </View>
              {data.incidents.has_response && <Text style={styles.muted}>Average {Math.round(data.incidents.avg_response_min)} min from filed to accepted</Text>}
              {data.incidents.open_list.length > 0 && <Text style={[styles.sectionLabel, { marginTop: 8 }]}>STILL OPEN</Text>}
              {data.incidents.open_list.slice(0, 6).map((i) => (
                <View key={i.id} style={styles.incRow}>
                  <View style={[styles.sevTag, { backgroundColor: SEVERITY_COLOR[i.severity.toLowerCase()] || theme.colors.info }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.teamName}>{i.title}</Text>
                    <Text style={styles.muted}>{i.operation} · {i.type} · open {duration(i.minutes_open)}</Text>
                  </View>
                </View>
              ))}
            </View>

            {data.refused && data.refused.total > 0 && (
              <View style={styles.card}>
                <Text style={styles.sectionLabel}>CHECK-INS TURNED AWAY</Text>
                <Text style={styles.muted}>{data.refused.total} by {data.refused.people} {data.refused.people === 1 ? 'person' : 'people'}.</Text>
                {phoneNote ? <Text style={[styles.muted, { color: theme.colors.success, fontWeight: '700' }]}>{phoneNote}</Text> : null}
                {data.refused.list.slice(0, 8).map((r, n) => (
                  <View key={`${r.user_id}-${n}`} style={styles.opRow}>
                    <Text style={styles.teamName}>{r.name} <Text style={styles.muted}>· check-{r.kind}</Text></Text>
                    <Text style={styles.muted}>{r.reason}{r.distance_m > 0 ? ` · ${r.distance_m >= 1000 ? `${(r.distance_m / 1000).toFixed(1)} km` : `${Math.round(r.distance_m)} m`} away` : ''} · {r.when}</Text>
                    {r.reason === 'not their registered phone' && r.can_reset && (
                      <TouchableOpacity
                        onPress={() => confirmResetPhone(r.name.split(' ')[0], () => doResetPhone(r.user_id, r.name))}
                        style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 14, marginTop: 6, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border }}
                        accessibilityRole="button"
                        accessibilityLabel={`Reset phone for ${r.name}`}
                      >
                        <Text style={{ color: theme.colors.text, fontWeight: '700', fontSize: 13 }}>Reset phone</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ))}
              </View>
            )}

            {data.operations.length > 0 && (
              <View style={styles.card}>
                <Text style={styles.sectionLabel}>OPERATIONS</Text>
                {data.operations.map((o) => (
                  <TouchableOpacity key={o.id} style={styles.opRow} onPress={() => setPeople({ title: `${o.name}: not checked in`, list: o.missing })} disabled={o.missing.length === 0}>
                    <Text style={styles.teamName}>{o.name} <Text style={styles.muted}>· {o.status}</Text></Text>
                    <Text style={styles.muted}>
                      Attendance {Math.round(o.rate)}% ({o.present}/{o.rostered}) · late {o.late} · incidents {o.incidents} ({o.open_incidents} open)
                      {o.has_routine_rate ? ` · routine ${Math.round(o.routine_rate)}%` : ''}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>

      <Modal visible={!!people} transparent animationType="slide" onRequestClose={() => setPeople(null)}>
        <View style={styles.modalWrap}>
          <View style={styles.modalCard}>
            <View style={styles.modalHead}>
              <Text style={styles.title}>{people?.title}</Text>
              <TouchableOpacity onPress={() => setPeople(null)} accessibilityLabel="Close"><Ionicons name="close" size={24} color={theme.colors.text} /></TouchableOpacity>
            </View>
            <ScrollView>
              {(people?.list || []).length === 0 ? <Text style={styles.muted}>Nobody to show.</Text> : people!.list.map((p, n) => (
                <View key={`${p.id}-${n}`} style={styles.personRow}>
                  <Text style={styles.teamName}>{p.name}</Text>
                  <Text style={styles.muted}>{p.operation} · {p.role}</Text>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  chipRow: { gap: 8, paddingRight: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { color: theme.colors.text, fontWeight: '700', fontSize: 13 },
  chipTextActive: { color: theme.colors.white },
  center: { alignItems: 'center', padding: 32, gap: 8 },
  title: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  muted: { fontSize: 12, color: theme.colors.textSecondary },
  card: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: theme.colors.border, gap: 8 },
  sectionLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1, color: theme.colors.textSecondary },
  insightRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  insightText: { flex: 1, color: theme.colors.text, fontSize: 13 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpi: { width: '48%', backgroundColor: theme.colors.card, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: theme.colors.border, gap: 2 },
  kpiTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5, color: theme.colors.textSecondary, textTransform: 'uppercase' },
  kpiValue: { fontSize: 28, fontWeight: '800', color: theme.colors.text },
  kpiDetail: { fontSize: 11, color: theme.colors.textSecondary },
  kpiDelta: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  teamRow: { gap: 4, paddingVertical: 6 },
  teamHead: { flexDirection: 'row', justifyContent: 'space-between' },
  teamName: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  teamNum: { fontSize: 13, color: theme.colors.textSecondary },
  teamMissing: { fontSize: 11, color: theme.colors.error },
  barTrack: { height: 8, borderRadius: 4, backgroundColor: theme.colors.border, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  hourly: { flexDirection: 'row', alignItems: 'flex-end', height: 84, gap: 2 },
  hourCol: { flex: 1, justifyContent: 'flex-end' },
  hourBar: { borderRadius: 2 },
  hourAxis: { flexDirection: 'row', justifyContent: 'space-between' },
  axis: { fontSize: 10, color: theme.colors.textSecondary },
  sevBar: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: theme.colors.border, gap: 2 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendText: { fontSize: 12, color: theme.colors.text },
  incRow: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 4 },
  sevTag: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  opRow: { paddingVertical: 6, gap: 2 },
  retry: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12, backgroundColor: theme.colors.primary },
  retryText: { color: theme.colors.white, fontWeight: '800' },
  modalWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  modalCard: { maxHeight: '75%', backgroundColor: theme.colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 12 },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  personRow: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
})

export default AdminDailySummaryScreen
