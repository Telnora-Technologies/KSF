import React, { useCallback, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Image,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router, useLocalSearchParams } from 'expo-router'
import { useSelector } from 'react-redux'

import {
  useGetMyTransportTeamQuery,
  useGetTransportProgramsQuery,
  useGetTransportRoutesByProgramQuery,
  useGetTransportVehicleByIdQuery,
  useGetTransportVehicleHistoryQuery,
  useGetVehicleAssignmentsByProgramQuery,
  useUpdateTransportVehicleMutation,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'
import { RootState } from '../../../state/store'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { StatusBadge } from '../../shared/components/StatusBadge'
import { getDispatcherId } from '../../../utils/transportDispatcher'

const formatTimeAgo = (iso?: string) => {
  if (!iso) return 'Unknown'
  const diffMins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (diffMins < 1) return 'Just now'
  if (diffMins < 60) return `${diffMins} min ago`
  if (diffMins < 1440) return `${Math.floor(diffMins / 60)} hr ago`
  return `${Math.floor(diffMins / 1440)} day ago`
}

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

const VehicleDetailScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { vehicleId } = useLocalSearchParams<{ vehicleId: string }>()
  const parsedVehicleId = Number(vehicleId || 0)
  const { user } = useSelector((state: RootState) => state.auth)
  const [refreshing, setRefreshing] = useState(false)

  const {
    data: vehicle,
    isLoading,
    refetch: refetchVehicle,
  } = useGetTransportVehicleByIdQuery(parsedVehicleId, { skip: !parsedVehicleId })
  const [updateVehicle, { isLoading: isFlagging }] = useUpdateTransportVehicleMutation()

  const handleFlagForReview = useCallback(async () => {
    if (!vehicle) return
    Alert.alert('Flag for Review', 'Flag this vehicle for maintenance/fleet review?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Flag It',
        onPress: async () => {
          try {
            const flagNote = `[FLAGGED FOR REVIEW ${new Date().toLocaleDateString()}]`
            const existingNotes = vehicle.notes || ''
            await updateVehicle({
              id: parsedVehicleId,
              // The server rewrites the WHOLE vehicle record on an update, so every
              // field is sent back as it is; sending only the notes used to blank the
              // plate, capacity, driver and the rest.
              payload: {
                plate_number: vehicle.plate_number,
                vehicle_type: vehicle.vehicle_type,
                make: vehicle.make,
                model: vehicle.model,
                year: vehicle.year,
                color: vehicle.color,
                capacity: vehicle.capacity,
                driver_id: vehicle.driver_id,
                driver_name: vehicle.driver_name,
                driver_phone: vehicle.driver_phone,
                notes: existingNotes ? `${existingNotes}\n${flagNote}` : flagNote,
              },
            }).unwrap()
            Alert.alert('Flagged', 'This vehicle has been flagged for review.')
          } catch {
            Alert.alert('Error', 'Failed to flag vehicle. Please try again.')
          }
        },
      },
    ])
  }, [vehicle, parsedVehicleId, updateVehicle])

  const { data: programs = [] } = useGetTransportProgramsQuery({})
  const { data: team = [] } = useGetMyTransportTeamQuery()
  // The program being run: still in pickup, or - once the Lead taps Start Return - in return.
  // This used to look at pickup programs only, so every one of these screens went blank
  // the moment the Lead started the return.
  const activeProgram = programs.find((p) => p.status === 'pickup_active') || programs.find((p) => p.status === 'return_active')
  const { data: routes = [], refetch: refetchRoutes } = useGetTransportRoutesByProgramQuery(activeProgram?.id || 0, {
    skip: !activeProgram,
  })
  const { data: assignments = [], refetch: refetchAssignments } = useGetVehicleAssignmentsByProgramQuery(
    activeProgram?.id || 0,
    { skip: !activeProgram }
  )
  const { data: history, refetch: refetchHistory } = useGetTransportVehicleHistoryQuery(parsedVehicleId, {
    skip: !parsedVehicleId,
  })

  // This vehicle's real current assignment, if any — not a guess based on
  // capacity numbers.
  const assignment = useMemo(
    () => assignments.find((a) => a.vehicle_id === parsedVehicleId && a.status !== 'return_completed'),
    [assignments, parsedVehicleId]
  )
  const route = useMemo(
    () => (assignment ? routes.find((item) => item.id === assignment.route_id) : undefined),
    [assignment, routes]
  )

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([
      refetchVehicle(),
      refetchHistory(),
      ...(activeProgram ? [refetchRoutes(), refetchAssignments()] : []),
    ])
    setRefreshing(false)
  }, [activeProgram, refetchAssignments, refetchHistory, refetchRoutes, refetchVehicle])

  // capacity_gap is seats minus confirmed riders — negative means a real
  // shortage on the route this vehicle is assigned to.
  const pressure = route && route.capacity_gap < 0 ? 'HIGH PRESSURE' : 'NORMAL'

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Vehicle Detail" subtitle={vehicle ? `${vehicle.make} ${vehicle.model}` : undefined} icon="bus" showBackButton userAvatar={user?.avatar} />
      {isLoading || !vehicle ? (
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
        <Text style={styles.vehicleId}>
          {`KSF-${String(vehicle.id).padStart(4, '0')}`} | {vehicle.make} {vehicle.model}
        </Text>
        <Text style={styles.subtitle}>&quot;Bus {vehicle.id}&quot;</Text>
      </View>

      <View style={styles.imageCard}>
        {vehicle.vehicle_image_url ? (
          <Image source={{ uri: vehicle.vehicle_image_url }} style={styles.image} />
        ) : (
          <View style={styles.imagePlaceholder}>
            <Ionicons name="bus" size={84} color={theme.colors.textSecondary} />
          </View>
        )}
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionHeaderLeft}>
            <Ionicons name="bus" size={16} color={theme.colors.primary} />
            <Text style={styles.sectionTitle}>Capacity & Assignment</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
        </View>
        <Text style={styles.assignmentTitle}>{route ? `${route.name} ${route.meeting_point_address}` : 'Not currently assigned'}</Text>
        <Text style={styles.assignmentMeta}>{activeProgram?.name || 'No active program'} {route?.pickup_time_window ? `· ${route.pickup_time_window}` : ''}</Text>
        <View style={styles.tagRow}>
          <StatusBadge
            label={assignment ? (STATUS_LABELS[assignment.status] || assignment.status).toUpperCase() : 'UNASSIGNED'}
            type="warning"
          />
          {route && (
            <StatusBadge
              label={`${vehicle.capacity} Seats · ${route.capacity_gap < 0 ? `${Math.abs(route.capacity_gap)} short` : `${route.capacity_gap} spare`}`}
              type={route.capacity_gap < 0 ? 'error' : 'neutral'}
            />
          )}
        </View>
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionHeaderLeft}>
            <Ionicons name="pulse" size={16} color={theme.colors.primary} />
            <Text style={styles.sectionTitle}>Current Status</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
        </View>
        {assignment ? (
          <>
            <Text style={styles.statusHeadline}>{(STATUS_LABELS[assignment.status] || assignment.status).toUpperCase()} · {pressure}</Text>
            {typeof assignment.headcount === 'number' && (
              <Text style={styles.statusLine}>{assignment.headcount} on board</Text>
            )}
          </>
        ) : (
          <Text style={styles.statusLine}>Not currently on a route.</Text>
        )}
        <Text style={styles.metaText}>Updated {formatTimeAgo(assignment?.updated_at || vehicle.updated_at)}</Text>
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionHeaderLeft}>
            <Ionicons name="time" size={16} color={theme.colors.primary} />
            <Text style={styles.sectionTitle}>Vehicle History</Text>
          </View>
        </View>
        {history?.assignments.length ? (
          history.assignments.slice(0, 5).map((item) => (
            <View key={item.id} style={styles.historyRow}>
              <Text style={styles.historyTime}>{new Date(item.assigned_at).toLocaleDateString([], { month: 'short', day: 'numeric' })}</Text>
              <View style={styles.historyContent}>
                <Text style={styles.historyTitle}>{item.route_name} · {item.program_name}</Text>
                <Text style={styles.historyMeta}>
                  {item.completed_at ? `Completed ${formatTimeAgo(item.completed_at)}` : 'In progress'}
                </Text>
              </View>
              <StatusBadge
                label={(STATUS_LABELS[item.status] || item.status).toUpperCase()}
                type={item.completed_at ? 'success' : 'error'}
              />
            </View>
          ))
        ) : (
          <Text style={styles.metaText}>No assignment history for this vehicle yet.</Text>
        )}
      </View>

      <View style={styles.bottomActions}>
        <TouchableOpacity
          style={styles.bottomButton}
          onPress={() => {
            const dispatcherId = getDispatcherId(team, activeProgram?.operation_id);
            router.push({ pathname: '/(app)/chat', params: dispatcherId ? { startUserId: String(dispatcherId) } : {} });
          }}
          accessibilityLabel="Message Dispatcher"
          accessibilityRole="button"
        >
          <Text style={styles.bottomButtonText}>Message Dispatcher</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.bottomButton, styles.flagButton]}
          onPress={handleFlagForReview}
          disabled={isFlagging}
          accessibilityLabel={isFlagging ? 'Flagging vehicle for review' : 'Flag for Review'}
          accessibilityRole="button"
        >
          <Text style={styles.bottomButtonText}>{isFlagging ? 'Flagging...' : 'Flag for Review'}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.bottomButton, styles.broadcastButton]}
          onPress={() => router.push('/(app)/broadcast')}
          accessibilityLabel="Broadcast"
          accessibilityRole="button"
        >
          <Text style={styles.bottomButtonText}>Broadcast</Text>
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
    vehicleId: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
    subtitle: { fontSize: 12, color: theme.colors.textSecondary },
    imageCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.colors.border,
      overflow: 'hidden',
    },
    image: { width: '100%', height: 210, resizeMode: 'cover' },
    imagePlaceholder: { height: 210, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.card },
    sectionCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 14,
      gap: 8,
    },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    sectionHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    sectionTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
    assignmentTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
    assignmentMeta: { fontSize: 12, color: theme.colors.textSecondary },
    tagRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    metaText: { fontSize: 11, color: theme.colors.textSecondary },
    statusHeadline: { fontSize: 13, fontWeight: '800', color: theme.colors.error },
    statusLine: { fontSize: 12, color: theme.colors.textSecondary },
    historyRow: {
      flexDirection: 'row',
      gap: 10,
      alignItems: 'center',
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    historyTime: { width: 42, fontSize: 11, color: theme.colors.textSecondary },
    historyContent: { flex: 1 },
    historyTitle: { fontSize: 12, fontWeight: '700', color: theme.colors.text, marginBottom: 2 },
    historyMeta: { fontSize: 11, color: theme.colors.textSecondary },
    bottomActions: { flexDirection: 'row', gap: 8 },
    bottomButton: {
      flex: 1,
      backgroundColor: theme.colors.primary,
      borderRadius: 10,
      paddingVertical: 12,
      alignItems: 'center',
    },
    flagButton: { backgroundColor: theme.colors.warning },
    broadcastButton: { backgroundColor: theme.colors.primaryDark },
    bottomButtonText: { color: theme.colors.white, fontSize: 11, fontWeight: '700' },
  })

export default VehicleDetailScreen
