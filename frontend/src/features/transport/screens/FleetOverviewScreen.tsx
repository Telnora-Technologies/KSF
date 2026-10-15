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
import { useSelector } from 'react-redux'

import {
  useGetMyTransportTeamQuery,
  useGetTransportProgramsQuery,
  useGetTransportRoutesByProgramQuery,
  useGetTransportVehiclesQuery,
  useGetVehicleAssignmentsByProgramQuery,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'
import { RootState } from '../../../state/store'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { StatusBadge } from '../../shared/components/StatusBadge'
import { getTransportButtonConfig } from '../utils/transportPermissions'
import { TourTarget } from '../../tutor/TourTarget'
import { getDispatcherId } from '../../../utils/transportDispatcher'

const STATUS_LABELS: Record<string, string> = {
  assigned: 'Assigned',
  dispatched: 'Dispatched',
  arrived_pickup: 'At Pickup',
  loading: 'Loading',
  departed_pickup: 'En Route',
  arrived_venue: 'At Venue',
  return_loading: 'Loading (Return)',
  return_departed: 'Returning',
  return_completed: 'Trip Complete',
}

const FleetOverviewScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { user, selectedRole } = useSelector((state: RootState) => state.auth)
  const [refreshing, setRefreshing] = useState(false)
  // C7e: this button was already designed (see getTransportButtonConfig's
  // 'fleet_overview' case) but never actually rendered anywhere - the real
  // Command Center screen it now points to didn't exist yet either.
  const { showAICommandButton, showAddVehicleButton } = getTransportButtonConfig(selectedRole || null, 'fleet_overview')

  const { data: programs = [] } = useGetTransportProgramsQuery({})
  const { data: team = [] } = useGetMyTransportTeamQuery()
  // The program being run: still in pickup, or - once the Lead taps Start Return - in return.
  // This used to look at pickup programs only, so every one of these screens went blank
  // the moment the Lead started the return.
  const activeProgram = programs.find((p) => p.status === 'pickup_active') || programs.find((p) => p.status === 'return_active')
  const programId = activeProgram?.id || 0
  const dispatcherId = getDispatcherId(team, activeProgram)

  const {
    data: vehicles = [],
    isLoading,
    refetch: refetchVehicles,
  } = useGetTransportVehiclesQuery({ is_active: true, limit: 500 })

  const {
    data: routes = [],
    refetch: refetchRoutes,
  } = useGetTransportRoutesByProgramQuery(programId, { skip: !activeProgram })

  const {
    data: assignments = [],
    refetch: refetchAssignments,
  } = useGetVehicleAssignmentsByProgramQuery(programId, { skip: !activeProgram })

  // A vehicle's current assignment (if any) on this program's routes — the
  // real link between a vehicle and the route it's actually on, instead of
  // guessing by list position.
  const assignmentByVehicleId = useMemo(() => {
    const map = new Map<number, (typeof assignments)[number]>()
    for (const assignment of assignments) {
      if (assignment.status !== 'return_completed') {
        map.set(assignment.vehicle_id, assignment)
      }
    }
    return map
  }, [assignments])

  const routeById = useMemo(() => new Map(routes.map((route) => [route.id, route])), [routes])

  // A vehicle is genuinely "flagged" when it's on a route that's actually
  // short on seats (capacity_gap < 0 — see backend definition).
  const flaggedVehicles = useMemo(
    () =>
      vehicles.filter((vehicle) => {
        const assignment = assignmentByVehicleId.get(vehicle.id)
        const route = assignment ? routeById.get(assignment.route_id) : undefined
        return !!route && route.capacity_gap < 0
      }),
    [assignmentByVehicleId, routeById, vehicles]
  )
  const activeVehicles = vehicles.length
  const idleVehicles = vehicles.filter((vehicle) => !assignmentByVehicleId.has(vehicle.id)).length
  const underPressureVehicles = flaggedVehicles.length
  const shortageCount = routes.filter((route) => route.capacity_gap < 0).length

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refetchVehicles(), refetchRoutes(), refetchAssignments()])
    setRefreshing(false)
  }, [refetchAssignments, refetchRoutes, refetchVehicles])

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader
        title="Fleet Overview"
        subtitle={activeProgram?.name}
        icon="bus"
        showBackButton
        userAvatar={user?.avatar}
        rightElement={
          showAICommandButton ? (
            <TouchableOpacity
              onPress={() => router.push('/(app)/transportAICommand')}
              accessibilityLabel="Open Command Center"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="pulse-outline" size={24} color={theme.colors.white} />
            </TouchableOpacity>
          ) : undefined
        }
      />
      {isLoading ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={theme.colors.primary} size="large" />
        </View>
      ) : (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <View style={styles.header}>
        {activeProgram ? (
          <>
            <Text style={styles.routeTitle}>
              {routes[0]?.name || 'Fleet'}{routes[0] ? ` ${routes[0].meeting_point_address}` : ''}
            </Text>
            <Text style={styles.subtitle}>{activeProgram.name}{routes[0]?.pickup_time_window ? ` · ${routes[0].pickup_time_window}` : ''}</Text>
          </>
        ) : (
          <>
            {/* H6: this used to fall back to made-up example text ("Lugbe
                Express", "Morning Shift 05:30 - 08:30") that looked like a
                real, currently-running route even when nothing was actually
                happening - now says plainly that nothing is active. */}
            <Text style={styles.routeTitle}>Fleet</Text>
            <Text style={styles.subtitle}>No active pickup program right now</Text>
          </>
        )}
      </View>

      <View style={styles.totalFleetCard}>
        <View style={styles.totalFleetHeader}>
          <Text style={styles.totalFleetTitle}>Total Fleet: {vehicles.length} Vehicles</Text>
          {shortageCount > 0 && <StatusBadge label="SHORTAGE" type="warning" />}
        </View>
        {showAddVehicleButton && (
          <TourTarget id="trn.add_vehicle_button"><TouchableOpacity
            style={styles.addVehicleButton}
            onPress={() => router.push('/(app)/transportAddVehicle')}
            accessibilityLabel="Add vehicle to fleet"
            accessibilityRole="button"
          >
            <Ionicons name="add-circle" size={16} color={theme.colors.white} />
            <Text style={styles.addVehicleButtonText}>Add Vehicle</Text>
          </TouchableOpacity></TourTarget>
        )}
        <View style={styles.statRow}>
          <StatusBadge label={`${activeVehicles} Active`} type="info" />
          <StatusBadge label={`${idleVehicles} Idle`} type="neutral" />
          <StatusBadge label={`${flaggedVehicles.length} Flagged`} type="error" />
          <StatusBadge label={`${underPressureVehicles} Under Pressure`} type="warning" />
        </View>
      </View>

      {shortageCount > 0 && (
        <View style={styles.alertCard}>
          <View style={styles.rowHeader}>
            <View style={styles.rowHeaderLeft}>
              <Ionicons name="warning" size={16} color={theme.colors.warning} />
              <Text style={styles.cardTitle}>Fleet-Priority Alert</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
          </View>
          <Text style={styles.alertHeadline}>{shortageCount} SHORTAGE{shortageCount > 1 ? 'S' : ''} · LIMITED VEHICLE AVAILABILITY</Text>
        </View>
      )}

      <View style={styles.listBlock}>
        <TourTarget id="trn.fleet_utilization"><Text style={styles.blockTitle}>Fleet Utilization</Text></TourTarget>
        {vehicles.slice(0, 6).map((vehicle) => {
          const assignment = assignmentByVehicleId.get(vehicle.id)
          const route = assignment ? routeById.get(assignment.route_id) : undefined
          const isFlagged = !!route && route.capacity_gap < 0
          const pressureLabel = assignment ? STATUS_LABELS[assignment.status] || assignment.status : 'Idle'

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
              accessibilityLabel={`${route?.name || vehicle.make} vehicle, ${pressureLabel}, ${route ? `${route.name}, ${vehicle.capacity} seats` : `${vehicle.capacity} seats, not currently assigned`}`}
              accessibilityRole="button"
            >
              <View style={styles.vehicleBullet}>
                <Ionicons name="bus" size={16} color={theme.colors.info} />
              </View>
              <View style={styles.vehicleInfo}>
                <View style={styles.vehicleTitleRow}>
                  <Text style={styles.vehicleTitle}>{route?.name || vehicle.make}</Text>
                  <StatusBadge label={pressureLabel} type={isFlagged ? 'warning' : 'success'} />
                </View>
                <Text style={styles.vehicleMeta}>
                  {route ? `${route.name} · ${vehicle.capacity} seats` : `${vehicle.capacity} seats · not currently assigned`}
                </Text>
                <Text style={styles.vehicleMeta}>
                  {vehicle.driver_name || 'Driver pending'}{vehicle.driver_phone ? ` · ${vehicle.driver_phone}` : ''} · {vehicle.make} {vehicle.model}
                </Text>
              </View>
            </TouchableOpacity>
          )
        })}
      </View>

      <View style={styles.bottomActions}>
        <TouchableOpacity
          style={styles.bottomButton}
          onPress={() => router.push({ pathname: '/(app)/chat', params: dispatcherId ? { startUserId: String(dispatcherId) } : {} })}
          accessibilityLabel="Message dispatcher"
          accessibilityRole="button"
        >
          <Text style={styles.bottomButtonText}>Message Dispatcher</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.bottomButton, styles.bottomButtonPrimary]}
          onPress={() => router.push('/(app)/broadcast')}
          accessibilityLabel="Broadcast instruction"
          accessibilityRole="button"
        >
          <Text style={styles.bottomButtonText}>Broadcast Instruction</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
      )}
    </ScreenContainer>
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
    addVehicleButton: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 6,
      backgroundColor: theme.colors.primary,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 8,
    },
    addVehicleButtonText: { color: theme.colors.white, fontSize: 12, fontWeight: '700' },
    statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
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
    alertHeadline: { fontSize: 13, fontWeight: '700', color: theme.colors.warning },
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
      backgroundColor: theme.colors.card,
      justifyContent: 'center',
      alignItems: 'center',
    },
    vehicleInfo: { flex: 1 },
    vehicleTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 },
    vehicleTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.text, flex: 1 },
    vehicleMeta: { fontSize: 11, color: theme.colors.textSecondary, marginBottom: 2 },
    bottomActions: { flexDirection: 'row', gap: 10 },
    bottomButton: {
      flex: 1,
      backgroundColor: theme.colors.primary,
      borderRadius: 10,
      paddingVertical: 12,
      alignItems: 'center',
    },
    bottomButtonPrimary: { backgroundColor: theme.colors.primaryDark },
    bottomButtonText: { color: theme.colors.white, fontSize: 12, fontWeight: '700' },
  })

export default FleetOverviewScreen
