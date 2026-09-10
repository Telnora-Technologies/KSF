import React, { useCallback, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'

import {
  useGetTransportAlertsQuery,
  useGetTransportProgramsQuery,
  useGetTransportRoutesByProgramQuery,
  useGetTransportShiftsByProgramQuery,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'

type SubTab = 'dispatchers' | 'coordinators' | 'handovers'

const ShiftRosterScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const [refreshing, setRefreshing] = useState(false)
  const [subTab, setSubTab] = useState<SubTab>('dispatchers')

  const { data: programs = [] } = useGetTransportProgramsQuery({ status: 'pickup_active' })
  const activeProgram = programs[0]
  const programId = activeProgram?.id || 0

  const {
    data: shifts = [],
    isLoading,
    refetch: refetchShifts,
  } = useGetTransportShiftsByProgramQuery(programId, { skip: !activeProgram })

  const { data: alerts = [], refetch: refetchAlerts } = useGetTransportAlertsQuery(
    { programId, isResolved: false },
    { skip: !activeProgram }
  )
  const { data: routes = [], refetch: refetchRoutes } = useGetTransportRoutesByProgramQuery(programId, { skip: !activeProgram })

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refetchShifts(), ...(activeProgram ? [refetchAlerts(), refetchRoutes()] : [])])
    setRefreshing(false)
  }, [activeProgram, refetchAlerts, refetchRoutes, refetchShifts])

  const dispatchers = useMemo(
    () =>
      shifts
        .filter((shift) => shift.user)
        .map((shift, index) => ({
          id: shift.id,
          name: `${shift.user?.firstname || 'User'} ${shift.user?.lastname || ''}`.trim(),
          location: routes[index % Math.max(routes.length, 1)]?.name || 'Unassigned route',
          status: index === 0 ? 'UNDERSTAFFED' : shift.check_in_time ? 'ACTIVE' : 'UNSCHEDULED',
          time: index === 0 ? '08:00 ending soon' : shift.check_out_time ? 'Shift complete' : 'On shift',
        })),
    [routes, shifts]
  )

  if (isLoading && !shifts.length) {
    return (
      <View style={styles.centerState}>
        <ActivityIndicator color={theme.colors.primary} size="large" />
      </View>
    )
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <View style={styles.highlightCard}>
        <Text style={styles.highlightTitle}>Current Shift Highlights</Text>
        <Text style={styles.highlightSubtitle}>
          {activeProgram?.name || 'Morning Shift'} · {routes[0]?.name || 'Lugbe Express'} {routes[0] ? ` ${routes[0].meeting_point_address}` : ''}
        </Text>
        <View style={styles.badgeRow}>
          <View style={[styles.statBadge, styles.understaffedBadge]}>
            <Text style={styles.understaffedBadgeText}>1 UNDERSTAFFED</Text>
          </View>
          <View style={[styles.statBadge, styles.alertsBadge]}>
            <Text style={styles.alertsBadgeText}>{alerts.length} ALERTS</Text>
          </View>
          <View style={[styles.statBadge, styles.activeBadge]}>
            <Text style={styles.activeBadgeText}>{dispatchers.filter((item) => item.status === 'ACTIVE').length} ACTIVE</Text>
          </View>
          <View style={[styles.statBadge, styles.blueBadge]}>
            <Text style={styles.blueBadgeText}>{routes.length} ACTIVE</Text>
          </View>
        </View>
        <Text style={styles.handoverLine}>1 shift handover due in 30 min</Text>
      </View>

      <View style={styles.subTabs}>
        {(['dispatchers', 'coordinators', 'handovers'] as SubTab[]).map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[styles.subTabButton, subTab === tab && styles.subTabButtonActive]}
            onPress={() => setSubTab(tab)}
          >
            <Text style={[styles.subTabText, subTab === tab && styles.subTabTextActive]}>{tab.toUpperCase()}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Roster Overview</Text>
        {(subTab === 'dispatchers' ? dispatchers : dispatchers.slice(0, 2)).map((person, index) => (
          <View key={person.id} style={styles.personRow}>
            <View style={styles.avatar}>
              <Ionicons name="person" size={18} color={theme.colors.textSecondary} />
            </View>
            <View style={styles.personInfo}>
              <View style={styles.personTitleRow}>
                <Text style={styles.personName}>{person.name}</Text>
                <View
                  style={[
                    styles.personStatusBadge,
                    person.status === 'UNDERSTAFFED'
                      ? styles.understaffedBadge
                      : person.status === 'UNSCHEDULED'
                        ? styles.alertsBadge
                        : styles.activeBadge,
                  ]}
                >
                  <Text
                    style={[
                      styles.personStatusText,
                      person.status === 'UNDERSTAFFED'
                        ? styles.understaffedBadgeText
                        : person.status === 'UNSCHEDULED'
                          ? styles.alertsBadgeText
                          : styles.activeBadgeText,
                    ]}
                  >
                    {person.status}
                  </Text>
                </View>
              </View>
              <Text style={styles.personMeta}>{person.location}</Text>
              <Text style={styles.personMeta}>{person.time}</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.gapCard}>
        <Text style={styles.gapTitle}>Dispatching Gaps · 1 Supervisor Needed</Text>
        <Text style={styles.gapText}>1 inside-the-city gap · 1 vehicle awaiting response</Text>
      </View>

      <View style={styles.handoverCard}>
        <Text style={styles.sectionTitle}>Shift Handover Between 08:30-09:00</Text>
        <Text style={styles.gapText}>Inside the city B (backup). Direct shift lead contact required now.</Text>
      </View>

      <View style={styles.bottomActions}>
        <TouchableOpacity style={styles.bottomButton} onPress={() => router.push('/(app)/chat')}>
          <Text style={styles.bottomButtonText}>Message Daniel (Shift Lead)</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.bottomButton, styles.bottomPrimary]} onPress={() => setSubTab('handovers')}>
          <Text style={styles.bottomButtonText}>Monitor Handover Queue</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  )
}

const createStyles = (theme: ReturnType<typeof useAppTheme>) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: 16, paddingBottom: 32, gap: 12 },
  centerState: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.background },
  topTabs: { flexDirection: 'row', gap: 8 },
  topTab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  topTabActive: { backgroundColor: '#EDE9FE', borderColor: '#C4B5FD' },
  topTabText: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  topTabTextActive: { color: '#5B21B6' },
  highlightCard: { backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, padding: 14, gap: 8 },
  highlightTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  highlightSubtitle: { fontSize: 12, color: theme.colors.textSecondary },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statBadge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
  understaffedBadge: { backgroundColor: '#FEE2E2' },
  understaffedBadgeText: { color: '#B91C1C', fontSize: 10, fontWeight: '800' },
  alertsBadge: { backgroundColor: '#FEF3C7' },
  alertsBadgeText: { color: '#92400E', fontSize: 10, fontWeight: '800' },
  activeBadge: { backgroundColor: '#DCFCE7' },
  activeBadgeText: { color: '#166534', fontSize: 10, fontWeight: '800' },
  blueBadge: { backgroundColor: '#DBEAFE' },
  blueBadgeText: { color: '#1D4ED8', fontSize: 10, fontWeight: '800' },
  handoverLine: { fontSize: 11, color: theme.colors.textSecondary },
  subTabs: { flexDirection: 'row', gap: 8 },
  subTabButton: { flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center' },
  subTabButtonActive: { backgroundColor: '#EDE9FE', borderColor: '#C4B5FD' },
  subTabText: { fontSize: 11, fontWeight: '700', color: theme.colors.textSecondary },
  subTabTextActive: { color: '#5B21B6' },
  sectionCard: { backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, padding: 14, gap: 10 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  personRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#F3F4F6', justifyContent: 'center', alignItems: 'center' },
  personInfo: { flex: 1 },
  personTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 },
  personName: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  personStatusBadge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  personStatusText: { fontSize: 10, fontWeight: '800' },
  personMeta: { fontSize: 11, color: theme.colors.textSecondary, marginBottom: 2 },
  gapCard: { backgroundColor: '#FFF7ED', borderRadius: 14, borderWidth: 1, borderColor: '#FED7AA', padding: 14, gap: 4 },
  gapTitle: { fontSize: 13, fontWeight: '700', color: '#9A3412' },
  gapText: { fontSize: 12, color: theme.colors.textSecondary, lineHeight: 17 },
  handoverCard: { backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, padding: 14, gap: 6 },
  bottomActions: { flexDirection: 'row', gap: 8 },
  bottomButton: { flex: 1, backgroundColor: '#4338CA', borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  bottomPrimary: { backgroundColor: '#F59E0B' },
  bottomButtonText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
})

export default ShiftRosterScreen
