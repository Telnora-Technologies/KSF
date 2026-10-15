import React, { useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  TextInput,
  Alert,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { useAppTheme } from '../../../theme/useAppTheme'
import {
  useGetMyConductorAssignmentsQuery,
  useSubmitConductorReportMutation,
  useGetBroadcastsQuery,
  useGetMyConductorRoutesQuery,
  useGetVehicleAssignmentsByRouteQuery,
  useCheckInConductorMutation,
} from '../../../state/features/apiSlice'
import { VehicleAssignment, VehicleStatus } from '../../../types'

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { DashboardSection } from '../../shared/components/DashboardSection'
import { TourTarget } from '../../tutor/TourTarget'
import { EmergencyAlertButton } from '../../shared/components/EmergencyAlertButton'
import { SecretariatForYouCard } from '../../shared/components/SecretariatForYouCard'
import { StatusBadge } from '../../shared/components/StatusBadge'

const STATUS_FLOW: VehicleStatus[] = [
  'assigned',
  'dispatched',
  'arrived_pickup',
  'loading',
  'departed_pickup',
  'arrived_venue',
  'return_loading',
  'return_departed',
  'return_completed',
]

const STATUS_LABELS: Record<VehicleStatus, string> = {
  assigned: 'Assigned',
  dispatched: 'Dispatched',
  arrived_pickup: 'Arrived at Pickup',
  loading: 'Loading Passengers',
  departed_pickup: 'Departed Pickup',
  arrived_venue: 'Arrived at Venue',
  return_loading: 'Loading for Return',
  return_departed: 'Departed for Return',
  return_completed: 'Return Completed',
}

const getNextStatus = (status: VehicleStatus): VehicleStatus | null => {
  const idx = STATUS_FLOW.indexOf(status)
  if (idx === -1 || idx === STATUS_FLOW.length - 1) return null
  return STATUS_FLOW[idx + 1]
}

const ConductorDashboardScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { user } = useSelector((state: RootState) => state.auth)
  const [refreshing, setRefreshing] = useState(false)
  const [headcountDrafts, setHeadcountDrafts] = useState<Record<number, string>>({})

  const { data: broadcasts } = useGetBroadcastsQuery()
  const {
    data: assignments = [],
    refetch,
    isLoading,
  } = useGetMyConductorAssignmentsQuery()

  // My Route: the route(s) I'm rostered onto, and the vehicles running on
  // them - what I check into when I physically board one. Most conductors
  // work one route at a time, so this takes the first.
  const { data: myRoutes = [], refetch: refetchMyRoutes } = useGetMyConductorRoutesQuery()
  const myRoute = myRoutes[0]
  const {
    data: routeVehicles = [],
    refetch: refetchRouteVehicles,
  } = useGetVehicleAssignmentsByRouteQuery({ routeId: myRoute?.route_id as number }, { skip: !myRoute })

  const [submitReport, { isLoading: isSubmitting }] = useSubmitConductorReportMutation()
  const [checkIn, { isLoading: isCheckingIn }] = useCheckInConductorMutation()

  const onRefresh = React.useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refetch(), refetchMyRoutes(), ...(myRoute ? [refetchRouteVehicles()] : [])])
    setRefreshing(false)
  }, [myRoute, refetch, refetchMyRoutes, refetchRouteVehicles])

  const handleCheckIn = React.useCallback(async (assignmentId: number) => {
    try {
      await checkIn({ assignmentId }).unwrap()
      refetchRouteVehicles()
      refetch()
    } catch (err: any) {
      Alert.alert('Check-in Failed', err?.data?.message || 'Could not check in. Please try again.')
    }
  }, [checkIn, refetch, refetchRouteVehicles])

  const activeAssignments = useMemo(
    () => assignments.filter((a) => a.status !== 'return_completed'),
    [assignments]
  )

  const handleAdvanceStatus = async (assignment: VehicleAssignment) => {
    const nextStatus = getNextStatus(assignment.status)
    if (!nextStatus || nextStatus === 'assigned') return

    const headcountStr = headcountDrafts[assignment.id]
    const headcount = headcountStr !== undefined && headcountStr !== '' ? parseInt(headcountStr, 10) : undefined

    try {
      await submitReport({
        assignmentId: assignment.id,
        payload: { status: nextStatus, headcount },
      }).unwrap()
    } catch (err: any) {
      Alert.alert('Report Failed', err?.data?.message || 'Could not submit your report. Please try again.')
    }
  }

  const broadcastCount = broadcasts?.length || 0

  return (
    <ScreenContainer
      edges={['top']}
      scrollViewProps={{ refreshControl: <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> }}
    >
      <AppHeader title="My Vehicle" notificationCount={broadcastCount} userAvatar={user?.avatar} />

      <TourTarget id="trn.emergency_button"><EmergencyAlertButton /></TourTarget>
      <SecretariatForYouCard />

      <TourTarget id="trn.my_route"><DashboardSection title="My Route">
        {!myRoute ? (
          <Text style={styles.emptyText}>Not rostered onto a route right now.</Text>
        ) : routeVehicles.length === 0 ? (
          <Text style={styles.emptyText}>No vehicles assigned to this route yet.</Text>
        ) : (
          routeVehicles.map((v) => {
            const isMe = v.conductor_id != null && String(v.conductor_id) === String(user?.id)
            return (
              <View key={v.id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.vehicleName}>{v.vehicle?.make} {v.vehicle?.model}</Text>
                    <Text style={styles.plateNumber}>{v.vehicle?.plate_number}</Text>
                    {v.vehicle?.driver_name ? (
                      <Text style={styles.plateNumber}>Driver: {v.vehicle.driver_name}{v.vehicle.driver_phone ? ` · ${v.vehicle.driver_phone}` : ''}</Text>
                    ) : null}
                  </View>
                  {isMe ? <StatusBadge label="YOU'RE HERE" type="success" /> : null}
                </View>
                {!isMe ? (
                  <TourTarget id="trn.board_vehicle"><TouchableOpacity
                    style={styles.advanceBtn}
                    onPress={() => handleCheckIn(v.id)}
                    disabled={isCheckingIn}
                    accessibilityLabel={`I'm on ${v.vehicle?.make || ''} ${v.vehicle?.model || ''} ${v.vehicle?.plate_number || ''}`.replace(/\s+/g, ' ').trim()}
                    accessibilityRole="button"
                  >
                    <Ionicons name="checkmark-circle" size={20} color={theme.colors.white} />
                    <Text style={styles.advanceBtnText}>I&apos;m on this vehicle</Text>
                  </TouchableOpacity></TourTarget>
                ) : null}
              </View>
            )
          })
        )}
      </DashboardSection></TourTarget>

      <TourTarget id="trn.assigned_vehicles"><DashboardSection title="Assigned Vehicles">
        {isLoading ? (
          <Text style={styles.emptyText}>Loading...</Text>
        ) : activeAssignments.length === 0 ? (
          <Text style={styles.emptyText}>No active vehicle assignment</Text>
        ) : (
          activeAssignments.map((assignment) => {
            const nextStatus = getNextStatus(assignment.status)
            return (
              <View key={assignment.id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.vehicleName}>
                      {assignment.vehicle?.make} {assignment.vehicle?.model}
                    </Text>
                    <Text style={styles.plateNumber}>{assignment.vehicle?.plate_number}</Text>
                  </View>
                  <StatusBadge label={STATUS_LABELS[assignment.status]} type="info" />
                </View>

                <Text style={styles.routeName}>{assignment.route?.name || `Route #${assignment.route_id}`}</Text>

                <TourTarget id="trn.headcount"><View style={styles.headcountRow}>
                  <Text style={styles.headcountLabel}>Current Headcount</Text>
                  <TextInput
                    style={styles.headcountInput}
                    keyboardType="number-pad"
                    placeholder={assignment.headcount != null ? String(assignment.headcount) : '0'}
                    placeholderTextColor={theme.colors.textSecondary}
                    value={headcountDrafts[assignment.id] ?? ''}
                    onChangeText={(text) =>
                      setHeadcountDrafts((prev) => ({ ...prev, [assignment.id]: text.replace(/[^0-9]/g, '') }))
                    }
                  />
                </View></TourTarget>

                {nextStatus && nextStatus !== 'assigned' ? (
                  <TourTarget id="trn.advance_status"><TouchableOpacity
                    style={styles.advanceBtn}
                    onPress={() => handleAdvanceStatus(assignment)}
                    disabled={isSubmitting}
                    accessibilityLabel={`Mark ${assignment.vehicle?.make || ''} ${assignment.vehicle?.model || ''} as ${STATUS_LABELS[nextStatus]}`.replace(/\s+/g, ' ').trim()}
                    accessibilityRole="button"
                  >
                    <Ionicons name="arrow-forward-circle" size={20} color={theme.colors.white} />
                    <Text style={styles.advanceBtnText}>Mark as {STATUS_LABELS[nextStatus]}</Text>
                  </TouchableOpacity></TourTarget>
                ) : (
                  <Text style={styles.completeText}>Trip completed</Text>
                )}
              </View>
            )
          })
        )}
      </DashboardSection></TourTarget>
    </ScreenContainer>
  )
}

const createStyles = (theme: any) =>
  StyleSheet.create({
    card: {
      backgroundColor: theme.colors.card,
      padding: 16,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.colors.border,
      marginBottom: 16,
    },
    cardHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
    vehicleName: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
    plateNumber: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
    routeName: { fontSize: 13, color: theme.colors.textSecondary, marginBottom: 16 },
    headcountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      // 'rgba(255,255,255,0.05)' is a deliberate translucent white highlight for
      // dark mode only (not a solid color a token could represent); '#F3F4F6' in
      // light mode is a soft neutral with no matching theme token - same pairing
      // used app-wide (see StatusBadge.tsx, SurveillanceLogScreen.tsx).
      backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6',
      borderRadius: 12,
      padding: 12,
      marginBottom: 16,
    },
    headcountLabel: { fontSize: 14, fontWeight: '600', color: theme.colors.text },
    headcountInput: {
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 6,
      minWidth: 70,
      textAlign: 'center',
      color: theme.colors.text,
      fontWeight: '700',
    },
    advanceBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.success,
      borderRadius: 12,
      paddingVertical: 14,
      gap: 8,
    },
    advanceBtnText: { color: theme.colors.white, fontWeight: '700', fontSize: 15 },
    completeText: { textAlign: 'center', color: theme.colors.textSecondary, fontWeight: '600', paddingVertical: 8 },
    emptyText: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
  })

export default ConductorDashboardScreen
