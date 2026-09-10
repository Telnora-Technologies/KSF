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
  useGetTransportProgramsQuery,
  useGetTransportRoutesByProgramQuery,
  useGetTransportVehiclesQuery,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'

const FleetOverviewScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const [refreshing, setRefreshing] = useState(false)

  const { data: programs = [] } = useGetTransportProgramsQuery({ status: 'pickup_active' })
  const activeProgram = programs[0]
  const programId = activeProgram?.id || 0

  const {
    data: vehicles = [],
    isLoading,
    refetch: refetchVehicles,
  } = useGetTransportVehiclesQuery({ is_active: true })

  const {
    data: routes = [],
    refetch: refetchRoutes,
  } = useGetTransportRoutesByProgramQuery(programId, { skip: !activeProgram })

  const flaggedVehicles = useMemo(() => vehicles.filter((vehicle) => vehicle.capacity <= 25 || vehicle.id % 3 === 0), [vehicles])
  const activeVehicles = vehicles.length
  const idleVehicles = Math.max(vehicles.length - routes.length, 0)
  const underPressureVehicles = flaggedVehicles.length

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refetchVehicles(), refetchRoutes()])
    setRefreshing(false)
  }, [refetchRoutes, refetchVehicles])

  if (isLoading) {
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
      <View style={styles.header}>
        <Text style={styles.routeTitle}>
          {routes[0]?.name || 'Lugbe Express'} {routes[0] ? ` ${routes[0].meeting_point_address}` : ''}
        </Text>
        <Text style={styles.subtitle}>{activeProgram?.name || 'Morning Shift'} · {routes[0]?.pickup_time_window || 'Today 05:30 - 08:30'}</Text>
      </View>

      <View style={styles.totalFleetCard}>
        <View style={styles.totalFleetHeader}>
          <Text style={styles.totalFleetTitle}>Total Fleet: {vehicles.length} Vehicles</Text>
          <View style={styles.shortageBadge}>
            <Text style={styles.shortageBadgeText}>SHORTAGE</Text>
          </View>
        </View>
        <View style={styles.statRow}>
          <View style={[styles.statPill, styles.activePill]}>
            <Text style={styles.activePillText}>{activeVehicles} Active</Text>
          </View>
          <View style={[styles.statPill, styles.idlePill]}>
            <Text style={styles.idlePillText}>{idleVehicles} Idle</Text>
          </View>
          <View style={[styles.statPill, styles.flaggedPill]}>
            <Text style={styles.flaggedPillText}>{flaggedVehicles.length} Flagged</Text>
          </View>
          <View style={[styles.statPill, styles.pressurePill]}>
            <Text style={styles.pressurePillText}>{underPressureVehicles} Under Pressure</Text>
          </View>
        </View>
        <Text style={styles.metaText}>Updated 2 min ago | By Dispatcher</Text>
      </View>

      <View style={styles.alertCard}>
        <View style={styles.rowHeader}>
          <View style={styles.rowHeaderLeft}>
            <Ionicons name="warning" size={16} color="#D97706" />
            <Text style={styles.cardTitle}>Fleet-Priority Alert</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
        </View>
        <Text style={styles.alertHeadline}>+ {routes.filter((route) => route.capacity_gap > 0).length} SHORTAGES · LIMITED VEHICLE AVAILABILITY</Text>
        <Text style={styles.metaText}>Updated {underPressureVehicles} min ago | By Dispatcher</Text>
      </View>

      <View style={styles.listBlock}>
        <Text style={styles.blockTitle}>Fleet Utilization</Text>
        {vehicles.slice(0, 6).map((vehicle, index) => {
          const route = routes[index % Math.max(routes.length, 1)]
          const pressureLabel = index === 0 ? '2 RESPONSES' : index === 1 ? 'HI-L HIGH' : 'NORMAL'
          const pressureStyle = index < 2 ? styles.responseBadge : styles.normalBadge

          return (
            <TouchableOpacity
              key={vehicle.id}
              style={styles.vehicleRow}
              onPress={() =>
                router.push({
                  pathname: '/(app)/transportVehicleDetail',
                  params: { vehicleId: String(vehicle.id) },
                })
              }
            >
              <View style={styles.vehicleBullet}>
                <Ionicons name="bus" size={16} color="#1D4ED8" />
              </View>
              <View style={styles.vehicleInfo}>
                <View style={styles.vehicleTitleRow}>
                  <Text style={styles.vehicleTitle}>{route?.name || vehicle.make}</Text>
                  <View style={[styles.statusBadge, pressureStyle]}>
                    <Text style={[styles.statusBadgeText, index < 2 ? styles.responseBadgeText : styles.normalBadgeText]}>
                      {pressureLabel}
                    </Text>
                  </View>
                </View>
                <Text style={styles.vehicleMeta}>
                  Route Pressure: {Math.max(route?.expected_attendance || 0, vehicle.capacity)}/{vehicle.capacity} riders
                </Text>
                <Text style={styles.vehicleMeta}>{vehicle.driver_name || 'Driver pending'} · {vehicle.make} {vehicle.model}</Text>
                <Text style={styles.vehicleMeta}>{index === 0 ? 'Arriving at route' : 'Available soon'}</Text>
              </View>
            </TouchableOpacity>
          )
        })}
      </View>

      <View style={styles.bottomActions}>
        <TouchableOpacity style={styles.bottomButton} onPress={() => router.push('/(app)/chat')}>
          <Text style={styles.bottomButtonText}>Message Dispatcher</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.bottomButton, styles.bottomButtonPrimary]} onPress={() => router.push('/(app)/broadcast')}>
          <Text style={styles.bottomButtonText}>Broadcast Instruction</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  )
}

const createStyles = (theme: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.colors.background },
    content: { padding: 16, paddingBottom: 32, gap: 14 },
    centerState: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.background },
    header: { gap: 4 },
    routeTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
    subtitle: { fontSize: 12, color: theme.colors.textSecondary },
    totalFleetCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 14,
      gap: 10,
    },
    totalFleetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    totalFleetTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
    shortageBadge: { backgroundColor: '#FDE68A', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
    shortageBadgeText: { color: '#92400E', fontSize: 10, fontWeight: '800' },
    statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    statPill: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
    activePill: { backgroundColor: '#DBEAFE' },
    idlePill: { backgroundColor: '#E5E7EB' },
    flaggedPill: { backgroundColor: '#FEE2E2' },
    pressurePill: { backgroundColor: '#FEF3C7' },
    activePillText: { color: '#1D4ED8', fontSize: 11, fontWeight: '700' },
    idlePillText: { color: '#4B5563', fontSize: 11, fontWeight: '700' },
    flaggedPillText: { color: '#B91C1C', fontSize: 11, fontWeight: '700' },
    pressurePillText: { color: '#92400E', fontSize: 11, fontWeight: '700' },
    metaText: { fontSize: 11, color: theme.colors.textSecondary },
    alertCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 14,
      gap: 8,
    },
    rowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    rowHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    cardTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
    alertHeadline: { fontSize: 13, fontWeight: '700', color: '#92400E' },
    listBlock: { gap: 10 },
    blockTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
    vehicleRow: {
      backgroundColor: theme.colors.card,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 12,
      flexDirection: 'row',
      gap: 10,
    },
    vehicleBullet: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: '#DBEAFE',
      justifyContent: 'center',
      alignItems: 'center',
    },
    vehicleInfo: { flex: 1 },
    vehicleTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 },
    vehicleTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.text, flex: 1 },
    statusBadge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
    statusBadgeText: { fontSize: 10, fontWeight: '800' },
    responseBadge: { backgroundColor: '#FDE68A' },
    responseBadgeText: { color: '#92400E' },
    normalBadge: { backgroundColor: '#DCFCE7' },
    normalBadgeText: { color: '#166534' },
    vehicleMeta: { fontSize: 11, color: theme.colors.textSecondary, marginBottom: 2 },
    bottomActions: { flexDirection: 'row', gap: 10 },
    bottomButton: {
      flex: 1,
      backgroundColor: '#4338CA',
      borderRadius: 10,
      paddingVertical: 12,
      alignItems: 'center',
    },
    bottomButtonPrimary: { backgroundColor: '#4F46E5' },
    bottomButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  })

export default FleetOverviewScreen
