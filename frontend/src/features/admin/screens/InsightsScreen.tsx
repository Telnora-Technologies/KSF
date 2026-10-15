import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Modal, Switch, Pressable } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { useAppTheme } from '../../../theme/useAppTheme'
import type { AppTheme } from '../../../theme/useAppTheme'
import {
  useGetInsightsMetricsQuery,
  useGetInsightsOverviewQuery,
  useBuildInsightsChartMutation,
} from '../../../state/features/apiSlice'
import type { Chart, InsightsMetric, InsightsPeriod, InsightsQuery } from '../../../types'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import ChartView, { ChartSkeleton } from '../../shared/components/charts/ChartView'
import { TourTarget } from '../../tutor/TourTarget'

// Insights (Admin only): Analytics Studio. Overview charts first, then a small builder
// (metric, period, grouping, chart type, forecast, compare). All numbers and sentences come from the server.

const PERIODS: { key: InsightsPeriod; label: string }[] = [
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: '90d', label: '90 days' },
  { key: 'this_month', label: 'This month' },
  { key: 'last_month', label: 'Last month' },
]

const TYPE_LABEL: Record<string, string> = {
  auto: 'Best fit', line: 'Line', area: 'Area', bar: 'Bars', hbar: 'Sideways bars', pie: 'Pie', donut: 'Donut', table: 'Table',
}
const GROUP_LABEL: Record<string, string> = {
  '': 'No split', operation: 'Operation', severity: 'Severity', status: 'Status', type: 'Type', team: 'Team', reason: 'Reason', kind: 'Kind', owner: 'Owner',
}

const errorText = (e: any) => e?.data?.message || e?.error || e?.message || 'Something went wrong. Please try again.'

const InsightsScreen = () => {
  const theme = useAppTheme()
  const styles = useMemo(() => createStyles(theme), [theme])
  const { user } = useSelector((state: RootState) => state.auth)

  const [period, setPeriod] = useState<InsightsPeriod>('30d')
  const [metricId, setMetricId] = useState<string | null>(null)
  const [groupBy, setGroupBy] = useState<string>('')
  const [type, setType] = useState<string>('auto')
  const [forecast, setForecast] = useState(false)
  const [compare, setCompare] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [custom, setCustom] = useState<Chart | null>(null)
  const [customError, setCustomError] = useState<string | null>(null)

  const metricsQ = useGetInsightsMetricsQuery()
  const overviewQ = useGetInsightsOverviewQuery({ period })
  const [build, { isLoading: building }] = useBuildInsightsChartMutation()

  const metrics = metricsQ.data ?? []
  const metric: InsightsMetric | undefined = metrics.find((m) => m.id === metricId)

  // Run the builder whenever a choice changes. A counter drops answers that arrive late.
  const reqNo = useRef(0)
  const run = useCallback(async () => {
    if (!metric) return
    const q: InsightsQuery = {
      metric: metric.id,
      period,
      group_by: groupBy as InsightsQuery['group_by'],
      type: type as InsightsQuery['type'],
      forecast: metric.supports_forecast ? forecast : false,
      compare,
    }
    const n = ++reqNo.current
    setCustomError(null)
    try {
      const c = await build(q).unwrap()
      if (n === reqNo.current) setCustom(c)
    } catch (e: any) {
      if (n === reqNo.current) { setCustom(null); setCustomError(errorText(e)) }
    }
  }, [metric, period, groupBy, type, forecast, compare, build])

  useEffect(() => { run() }, [run])

  const pickMetric = (m: InsightsMetric) => {
    setMetricId(m.id)
    setGroupBy('')
    setType('auto')
    if (!m.supports_forecast) setForecast(false)
    setSheet(false)
  }

  const onRefresh = () => { overviewQ.refetch(); metricsQ.refetch(); if (metric) run() }

  const chip = (label: string, active: boolean, onPress: () => void, key: string) => (
    <TouchableOpacity key={key} onPress={onPress} style={[styles.chip, active && styles.chipActive]} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={label}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
  )

  const typeChoices = ['auto', ...(metric?.chart_types ?? []).filter((t) => t !== 'auto' && t !== 'stat')]
  const groupChoices = ['', ...(metric?.groups ?? []).filter((g) => g !== '')]

  const errorBox = (msg: string, retry: () => void) => (
    <View style={styles.errorBox}>
      <Ionicons name="alert-circle" size={20} color={theme.colors.error} />
      <Text style={styles.errorText}>{msg}</Text>
      <TouchableOpacity onPress={retry} accessibilityRole="button" accessibilityLabel="Try again"><Text style={styles.retry}>Try again</Text></TouchableOpacity>
    </View>
  )

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Insights" subtitle="Charts, trends & forecasts" icon="stats-chart" showBackButton userAvatar={user?.avatar} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 100, gap: 14 }}
        refreshControl={<RefreshControl refreshing={!!overviewQ.isFetching && !overviewQ.isLoading} onRefresh={onRefresh} />}
      >
        <TourTarget id="ins.period"><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {PERIODS.map((p) => chip(p.label, period === p.key, () => setPeriod(p.key), p.key))}
        </ScrollView></TourTarget>

        {/* ---- builder ---- */}
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>Build your own chart</Text>
          <TourTarget id="ins.measure">
          <TouchableOpacity style={styles.picker} onPress={() => setSheet(true)} disabled={metricsQ.isLoading} accessibilityRole="button" accessibilityLabel="Choose what to measure">
            <View style={{ flex: 1 }}>
              <Text style={styles.pickerLabel}>What to measure</Text>
              <Text style={styles.pickerValue} numberOfLines={1}>{metric ? metric.title : metricsQ.isLoading ? 'Loading…' : 'Choose a measure'}</Text>
            </View>
            <Ionicons name="chevron-down" size={20} color={theme.colors.textSecondary} />
          </TouchableOpacity>
          </TourTarget>
          {metricsQ.isError ? errorBox(errorText(metricsQ.error), () => metricsQ.refetch()) : null}

          {metric ? (
            <>
              <Text style={styles.metricDesc}>{metric.description}</Text>
              {groupChoices.length > 1 ? (
                <TourTarget id="ins.split"><View style={{ gap: 6 }}>
                  <Text style={styles.rowLabel}>Split by</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                    {groupChoices.map((g) => chip(GROUP_LABEL[g] ?? g, groupBy === g, () => setGroupBy(g), `g-${g}`))}
                  </ScrollView>
                </View></TourTarget>
              ) : null}
              <View style={{ gap: 6 }}>
                <Text style={styles.rowLabel}>Chart type</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                  {typeChoices.map((t) => chip(TYPE_LABEL[t] ?? t, type === t, () => setType(t), `t-${t}`))}
                </ScrollView>
              </View>
              {metric.supports_forecast ? (
                <TourTarget id="ins.forecast"><View style={styles.switchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.switchTitle}>Predict the next days</Text>
                    <Text style={styles.switchSub}>An estimate with a likely range, not a promise</Text>
                  </View>
                  <Switch value={forecast} onValueChange={setForecast} trackColor={{ true: theme.colors.primary, false: theme.colors.border }} accessibilityLabel="Predict the next days" />
                </View></TourTarget>
              ) : null}
              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.switchTitle}>Compare with the previous period</Text>
                  <Text style={styles.switchSub}>Two bars side by side</Text>
                </View>
                <Switch value={compare} onValueChange={setCompare} trackColor={{ true: theme.colors.primary, false: theme.colors.border }} accessibilityLabel="Compare with the previous period" />
              </View>
            </>
          ) : (
            <Text style={styles.metricDesc}>Pick a measure to draw it as a chart. The overview below is always available.</Text>
          )}
        </View>

        {metric ? (
          building && !custom ? <ChartSkeleton /> :
          customError ? errorBox(customError, run) :
          custom ? (
            <View style={{ opacity: building ? 0.6 : 1 }}>
              <ChartView chart={custom} />
            </View>
          ) : null
        ) : null}

        {/* ---- overview ---- */}
        <TourTarget id="ins.overview"><Text style={styles.section}>Overview</Text></TourTarget>
        {overviewQ.isLoading ? (
          <>
            <ChartSkeleton height={160} />
            <ChartSkeleton height={160} />
          </>
        ) : overviewQ.isError ? (
          errorBox(errorText(overviewQ.error), () => overviewQ.refetch())
        ) : (overviewQ.data ?? []).length === 0 ? (
          <Text style={styles.metricDesc}>Nothing to show for this period yet.</Text>
        ) : (
          (overviewQ.data ?? []).map((c) => <ChartView key={c.id} chart={c} />)
        )}
      </ScrollView>

      {/* ---- metric sheet ---- */}
      <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)}>
        <Pressable style={styles.backdrop} onPress={() => setSheet(false)} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>What to measure</Text>
            <TouchableOpacity onPress={() => setSheet(false)} accessibilityRole="button" accessibilityLabel="Close"><Ionicons name="close" size={24} color={theme.colors.text} /></TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ paddingBottom: 30 }}>
            {metrics.map((m) => (
              <TouchableOpacity key={m.id} style={[styles.metricRow, m.id === metricId && styles.metricRowOn]} onPress={() => pickMetric(m)} accessibilityRole="button" accessibilityLabel={m.title}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.metricTitle}>{m.title}</Text>
                  <Text style={styles.metricSub}>{m.description}</Text>
                </View>
                {m.id === metricId ? <Ionicons name="checkmark-circle" size={22} color={theme.colors.primary} /> : null}
              </TouchableOpacity>
            ))}
            {metrics.length === 0 ? <Text style={styles.metricDesc}>No measures available.</Text> : null}
          </ScrollView>
        </View>
      </Modal>
    </ScreenContainer>
  )
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    chipRow: { gap: 8, paddingRight: 8 },
    chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, borderWidth: 1.5, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
    chipActive: { borderColor: theme.colors.primary, backgroundColor: theme.colors.primary },
    chipText: { fontSize: 13.5, fontWeight: '700', color: theme.colors.text },
    chipTextActive: { color: theme.colors.white },
    panel: { backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, padding: 14, gap: 12 },
    panelTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
    picker: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: theme.colors.background },
    pickerLabel: { fontSize: 11.5, color: theme.colors.textSecondary },
    pickerValue: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
    metricDesc: { fontSize: 13, color: theme.colors.textSecondary, lineHeight: 18 },
    rowLabel: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    switchTitle: { fontSize: 14.5, fontWeight: '700', color: theme.colors.text },
    switchSub: { fontSize: 12, color: theme.colors.textSecondary },
    section: { fontSize: 18, fontWeight: '800', color: theme.colors.text, marginTop: 6 },
    errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.error, backgroundColor: theme.colors.card },
    errorText: { flex: 1, fontSize: 13.5, color: theme.colors.text },
    retry: { fontSize: 13.5, fontWeight: '800', color: theme.colors.primary },
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
    sheet: { maxHeight: '75%', backgroundColor: theme.colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16 },
    sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
    sheetTitle: { fontSize: 17, fontWeight: '800', color: theme.colors.text },
    metricRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 8, borderRadius: 10 },
    metricRowOn: { backgroundColor: theme.colors.background },
    metricTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
    metricSub: { fontSize: 12.5, color: theme.colors.textSecondary, marginTop: 2 },
  })

export default InsightsScreen
