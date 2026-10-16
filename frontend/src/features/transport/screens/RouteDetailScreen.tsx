import React, { useCallback, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router, useLocalSearchParams } from 'expo-router'
import { useSelector } from 'react-redux'

import {
  useEscalateTransportAlertMutation,
  useGetTransportAlertsQuery,
  useGetTransportMessagesQuery,
  useGetTransportProgramByIdQuery,
  useGetTransportRouteByIdQuery,
  useGetVehicleAssignmentsByRouteQuery,
  useSubmitTransportMessageMutation,
  useGetEligibleCoordinatorsQuery,
  useGetEligibleConductorsQuery,
  useAssignCoordinatorMutation,
  useUpdateTransportRouteStatusMutation,
  useCreateVehicleRequestMutation,
  useGetRouteConductorsQuery,
  useAssignRouteConductorMutation,
  useRemoveRouteConductorMutation,
  useGetVehicleRequestsByRouteQuery,
  usePauseTransportRouteMutation,
  useResumeTransportRouteMutation,
} from '../../../state/features/apiSlice'
import { RootState } from '../../../state/store'
import { useAppTheme } from '../../../theme/useAppTheme'
import { canPerformTransportAction } from '../utils/transportPermissions'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { StatusBadge } from '../../shared/components/StatusBadge'

const formatRouteCode = (routeId?: number) => `KSF-${String(routeId || 0).padStart(4, '0')}`

const formatTimeAgo = (iso?: string) => {
  if (!iso) return 'Now'
  const diffMins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (diffMins < 60) return `${diffMins} min ago`
  if (diffMins < 1440) return `${Math.floor(diffMins / 60)} hr ago`
  return `${Math.floor(diffMins / 1440)} day ago`
}

type ComposerMode = 'reply' | 'request_update' | 'request_ahead' | 'assign_coordinator' | 'request_vehicles' | 'assign_route_conductor' | 'pause_route' | null
type LogTab = 'unread' | 'all' | 'summary'

const RouteDetailScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { selectedRole, user } = useSelector((state: RootState) => state.auth)
  const { routeId } = useLocalSearchParams<{ routeId: string }>()
  const parsedRouteId = Number(routeId || 0)

  const [refreshing, setRefreshing] = useState(false)
  const [composerMode, setComposerMode] = useState<ComposerMode>(null)
  const [messageText, setMessageText] = useState('')
  const [selectedCoordinatorId, setSelectedCoordinatorId] = useState<number | null>(null)
  const [requestedVehicleCount, setRequestedVehicleCount] = useState('1')
  const [selectedConductorId, setSelectedConductorId] = useState<number | null>(null)
  const [logTab, setLogTab] = useState<LogTab>('unread')

  const {
    data: routeData,
    isLoading: isLoadingRoute,
    refetch: refetchRoute,
  } = useGetTransportRouteByIdQuery(parsedRouteId, { skip: !parsedRouteId })

  const {
    data: assignments = [],
    refetch: refetchAssignments,
  } = useGetVehicleAssignmentsByRouteQuery({ routeId: parsedRouteId }, { skip: !parsedRouteId })

  const {
    data: messages = [],
    refetch: refetchMessages,
  } = useGetTransportMessagesQuery(parsedRouteId, { skip: !parsedRouteId })

  // This route's OWN program (name, alerts and staff come from it - not from
  // whichever program happens to be active).
  const { data: routeProgram } = useGetTransportProgramByIdQuery(routeData?.route?.program_id as number, {
    skip: !routeData?.route?.program_id,
  })

  const {
    data: alerts = [],
    refetch: refetchAlerts,
  } = useGetTransportAlertsQuery(
    { programId: routeProgram?.id || 0, isResolved: false },
    { skip: !routeProgram }
  )

  // The route pickers list the people on this program's staff list.
  const staffProgramId = routeProgram?.id

  const { data: transportStaff = [], refetch: refetchEligibleCoordinators } = useGetEligibleCoordinatorsQuery(staffProgramId as number, {
    skip: !staffProgramId,
  })
  const { data: transportConductors = [], refetch: refetchEligibleConductors } = useGetEligibleConductorsQuery(staffProgramId as number, {
    skip: !staffProgramId,
  })
  const {
    data: routeConductors = [],
    refetch: refetchRouteConductors,
  } = useGetRouteConductorsQuery(parsedRouteId, { skip: !parsedRouteId })

  const [submitTransportMessage, { isLoading: isSubmittingMessage }] = useSubmitTransportMessageMutation()
  const [updateRouteStatus, { isLoading: isConfirmingPlan }] = useUpdateTransportRouteStatusMutation()
  const [escalateAlert, { isLoading: isEscalating }] = useEscalateTransportAlertMutation()
  const [assignCoordinator, { isLoading: isAssigning }] = useAssignCoordinatorMutation()
  const [createVehicleRequest, { isLoading: isRequestingVehicles }] = useCreateVehicleRequestMutation()
  const [assignRouteConductor, { isLoading: isAssigningConductor }] = useAssignRouteConductorMutation()
  const [removeRouteConductor] = useRemoveRouteConductorMutation()
  const [pauseRoute, { isLoading: isPausing }] = usePauseTransportRouteMutation()
  const [resumeRoute, { isLoading: isResuming }] = useResumeTransportRouteMutation()

  const { data: vehicleRequests = [] } = useGetVehicleRequestsByRouteQuery(parsedRouteId, { skip: !parsedRouteId })
  const pendingVehicleRequest = useMemo(
    () => vehicleRequests.find((r) => r.status === 'pending'),
    [vehicleRequests]
  )

  const route = routeData?.route
  const coordinator = routeData?.coordinator
  const latestLog = routeData?.data_log_entries?.[0]
  const confirmedCount = routeData?.latest_confirmed_count || 0
  const totalAssignedSeats = assignments.reduce((sum, item) => sum + (item.vehicle?.capacity || 0), 0)
  const routeAlerts = useMemo(() => alerts.filter((alert) => alert.route_id === parsedRouteId), [alerts, parsedRouteId])
  const primaryAlert = routeAlerts[0]
  const latestMessage = messages[0]
  // Lead view: the Coordinator Report is the latest message the route's
  // coordinator sent; Dispatcher Status is the latest one from anybody who is
  // neither the coordinator nor the person looking (so not their own messages).
  const coordinatorMessage = coordinator ? messages.find((m) => m.sender_id === coordinator.id) : undefined
  const dispatcherMessage = messages.find((m) => m.sender_id !== coordinator?.id && m.sender_id !== Number(user?.id))
  // Positive = shortage (more confirmed riders than assigned seats),
  // negative = spare seats. The old `Math.max(local, -local)` here always
  // returned a non-negative number regardless of which side it was on,
  // making every later ">0" shortage check unreliable.
  const seatShortfall = confirmedCount - totalAssignedSeats

  // Route Log tabs: UNREAD/ALL use the real per-message is_read flag; SUMMARY
  // collapses to each sender's single most recent message.
  const combinedLogMessages = useMemo(() => {
    const all = [...messages, ...(routeData?.messages || [])]
    const seen = new Set<number>()
    return all
      .filter((item) => {
        if (seen.has(item.id)) return false
        seen.add(item.id)
        return true
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  }, [messages, routeData?.messages])

  const filteredLogMessages = useMemo(() => {
    if (logTab === 'unread') return combinedLogMessages.filter((item) => !item.is_read)
    if (logTab === 'summary') {
      const bySender = new Map<number, typeof combinedLogMessages[number]>()
      for (const item of combinedLogMessages) {
        if (!bySender.has(item.sender_id)) bySender.set(item.sender_id, item)
      }
      return Array.from(bySender.values())
    }
    return combinedLogMessages
  }, [combinedLogMessages, logTab])

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refetchRoute(), refetchAssignments(), refetchMessages(), ...(routeProgram ? [refetchAlerts()] : [])])
    setRefreshing(false)
  }, [routeProgram, refetchAlerts, refetchAssignments, refetchMessages, refetchRoute])

  const openComposer = useCallback((mode: ComposerMode) => {
    setComposerMode(mode)
    setMessageText(
      mode === 'request_update'
        ? 'Please send your latest count and route update.'
        : mode === 'request_ahead'
          ? 'Proceed ahead and report ETA to venue.'
          : ''
    )
  }, [])

  const closeComposer = useCallback(() => {
    setComposerMode(null)
    setMessageText('')
    setSelectedConductorId(null)
  }, [])

  const handleRemoveRouteConductor = useCallback(async (conductorId: number) => {
    try {
      await removeRouteConductor({ routeId: parsedRouteId, conductorId }).unwrap()
      refetchRouteConductors()
    } catch (error) {
      console.error('Failed to remove conductor from route:', error)
      Alert.alert('Error', 'Failed to remove conductor. Please try again.')
    }
  }, [parsedRouteId, refetchRouteConductors, removeRouteConductor])

  const handleSendMessage = useCallback(async () => {
    if (composerMode === 'assign_coordinator') {
      if (!selectedCoordinatorId) return
      try {
        await assignCoordinator({
          routeId: parsedRouteId,
          coordinatorId: selectedCoordinatorId,
        }).unwrap()
        closeComposer()
        refetchRoute()
        // The person may have just been added to the program team: refresh the picker.
        if (staffProgramId) {
          refetchEligibleCoordinators()
          refetchEligibleConductors()
        }
      } catch (error) {
        console.error('Failed to assign coordinator:', error)
      }
      return
    }

    if (composerMode === 'request_vehicles') {
      const count = parseInt(requestedVehicleCount, 10)
      if (!count || count < 1) return
      try {
        await createVehicleRequest({
          route_id: parsedRouteId,
          requested_count: count,
        }).unwrap()
        closeComposer()
        Alert.alert('Request Sent', 'Your vehicle request has been sent to the dispatcher.')
      } catch (error) {
        console.error('Failed to request vehicles:', error)
        Alert.alert('Error', 'Failed to send vehicle request. Please try again.')
      }
      return
    }

    if (composerMode === 'assign_route_conductor') {
      if (!selectedConductorId) return
      try {
        await assignRouteConductor({
          routeId: parsedRouteId,
          conductorId: selectedConductorId,
        }).unwrap()
        closeComposer()
        refetchRouteConductors()
        if (staffProgramId) {
          refetchEligibleCoordinators()
          refetchEligibleConductors()
        }
      } catch (error: any) {
        console.error('Failed to roster conductor onto route:', error)
        Alert.alert('Error', error?.data?.message || 'Failed to add conductor. Please try again.')
      }
      return
    }

    if (composerMode === 'pause_route') {
      if (!messageText.trim()) return
      try {
        await pauseRoute({ id: parsedRouteId, reason: messageText.trim() }).unwrap()
        closeComposer()
        refetchRoute()
      } catch (error: any) {
        console.error('Failed to pause route:', error)
        Alert.alert('Error', error?.data?.message || 'Failed to pause route. Please try again.')
      }
      return
    }

    if (!composerMode || !messageText.trim()) return

    const type = composerMode === 'reply' ? 'info' : 'urgent'

    try {
      await submitTransportMessage({
        route_id: parsedRouteId,
        type,
        content: messageText.trim(),
      }).unwrap()
      closeComposer()
      refetchMessages()
    } catch (error) {
      console.error('Failed to send transport message:', error)
    }
  }, [assignCoordinator, assignRouteConductor, closeComposer, refetchEligibleConductors, refetchEligibleCoordinators, staffProgramId, composerMode, createVehicleRequest, messageText, parsedRouteId, pauseRoute, refetchMessages, refetchRoute, refetchRouteConductors, requestedVehicleCount, selectedConductorId, selectedCoordinatorId, submitTransportMessage])

  const handleProceedAsPlanned = useCallback(async () => {
    try {
      await updateRouteStatus({ id: parsedRouteId, status: 'active' }).unwrap()
      refetchRoute()
      Alert.alert('Confirmed', 'Route confirmed to proceed as planned.')
    } catch (error) {
      console.error('Failed to confirm route status:', error)
      Alert.alert('Error', 'Failed to confirm route status. Please try again.')
    }
  }, [parsedRouteId, refetchRoute, updateRouteStatus])

  const handleResumeRoute = useCallback(async () => {
    try {
      await resumeRoute(parsedRouteId).unwrap()
      refetchRoute()
      Alert.alert('Resumed', 'Route has resumed.')
    } catch (error: any) {
      console.error('Failed to resume route:', error)
      Alert.alert('Error', error?.data?.message || 'Failed to resume route. Please try again.')
    }
  }, [parsedRouteId, refetchRoute, resumeRoute])

  const handleEscalate = useCallback(async () => {
    if (!primaryAlert) return

    try {
      await escalateAlert(primaryAlert.id).unwrap()
      refetchAlerts()
    } catch (error) {
      console.error('Failed to escalate transport alert:', error)
    }
  }, [escalateAlert, primaryAlert, refetchAlerts])

  // Picker list: the program's team first, then people who hold the role but are not on the team yet.
  const pickCandidates: ((typeof transportStaff)[number] & { on_program?: boolean })[] =
    composerMode === 'assign_coordinator'
      ? transportStaff
      : transportConductors.filter((c) => !routeConductors.some((rc) => rc.conductor_id === Number(c.id)))
  const pickList = [
    ...pickCandidates.filter((p) => p.on_program !== false),
    ...pickCandidates.filter((p) => p.on_program === false),
  ]
  const onTeamCount = pickCandidates.filter((p) => p.on_program !== false).length

  if (isLoadingRoute || !route) {
    return (
      <ScreenContainer edges={['top']} scrollable={false}>
        <AppHeader title="Route Detail" showBackButton userAvatar={user?.avatar} />
        <View style={styles.centerState}>
          <ActivityIndicator color={theme.colors.primary} size="large" />
        </View>
      </ScreenContainer>
    )
  }

  if (selectedRole === 'transport_lead') {
    return (
      <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title={route.name} subtitle={formatRouteCode(route.id)} icon="map" showBackButton userAvatar={user?.avatar} />
        <ScrollView
          style={styles.screen}
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <Text style={styles.routeTitle}>
              {route.name} {formatRouteCode(route.id)} {route.meeting_point_address}
            </Text>
            <Text style={styles.subtitle}>{[routeProgram?.name, route.pickup_time_window].filter(Boolean).join(' · ') || 'Time not set'}</Text>
          </View>

          <View style={styles.shortageCard}>
            <View style={styles.shortageHeader}>
              <View style={styles.shortageLabelRow}>
                <Ionicons name={seatShortfall > 0 ? 'warning' : 'checkmark-circle'} size={16} color={seatShortfall > 0 ? theme.colors.warning : theme.colors.success} />
                <Text style={styles.shortageTitle}>{seatShortfall > 0 ? `${seatShortfall} Over Capacity` : `${Math.abs(seatShortfall)} Spare Seats`}</Text>
              </View>
              {seatShortfall > 0 && <StatusBadge label="SHORTAGE" type="warning" />}
            </View>
            <Text style={styles.shortageBody}>
              {confirmedCount}/{totalAssignedSeats} Riders{seatShortfall > 0 ? ' · SHORTAGE' : ''}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={styles.metaText}>
                {coordinator ? `${coordinator.firstname} ${coordinator.lastname}` : 'Unassigned'} · {assignments[0]?.vehicle?.driver_name ? `Driver: ${assignments[0].vehicle.driver_name}` : 'Driver pending'}
              </Text>
              <TouchableOpacity
                style={{ backgroundColor: theme.colors.primary, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 }}
                onPress={() => openComposer('assign_coordinator')}
                accessibilityLabel={coordinator ? 'Reassign coordinator' : 'Assign coordinator'}
                accessibilityRole="button"
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Text style={{ color: theme.colors.white, fontSize: 11, fontWeight: '700' }}>
                  {coordinator ? 'Reassign' : 'Assign'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLeft}>
                <Ionicons name="people" size={16} color={theme.colors.primary} />
                <Text style={styles.sectionTitle}>Conductors</Text>
              </View>
              <TouchableOpacity
                style={{ backgroundColor: theme.colors.primary, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 }}
                onPress={() => { setSelectedConductorId(null); openComposer('assign_route_conductor') }}
                accessibilityLabel="Add conductor to route"
                accessibilityRole="button"
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Text style={{ color: theme.colors.white, fontSize: 11, fontWeight: '700' }}>Add</Text>
              </TouchableOpacity>
            </View>
            {routeConductors.length ? (
              routeConductors.map((rc) => (
                <View key={rc.id} style={styles.conductorRow}>
                  <Text style={styles.conductorVehicleName}>
                    {rc.conductor ? `${(rc.conductor as any).firstname || ''} ${(rc.conductor as any).lastname || ''}`.trim() : `Conductor #${rc.conductor_id}`}
                  </Text>
                  <TouchableOpacity
                    onPress={() => handleRemoveRouteConductor(rc.conductor_id)}
                    accessibilityLabel={`Remove conductor from route`}
                    accessibilityRole="button"
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  >
                    <Ionicons name="close-circle" size={20} color={theme.colors.textSecondary} />
                  </TouchableOpacity>
                </View>
              ))
            ) : (
              <Text style={styles.emptyText}>No conductors rostered onto this route yet.</Text>
            )}
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLeft}>
                <Ionicons name="person" size={16} color={theme.colors.primary} />
                <Text style={styles.sectionTitle}>Coordinator Report</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
            </View>
            {coordinatorMessage ? (
              <>
                {coordinatorMessage.type === 'urgent' && <StatusBadge label="URGENT" type="error" />}
                <Text style={styles.messageSender}>{coordinatorMessage.sender?.name || 'Coordinator'} · {formatTimeAgo(coordinatorMessage.created_at)}</Text>
                <Text style={styles.messageText}>{coordinatorMessage.content}</Text>
                <TouchableOpacity
                  style={styles.secondaryAction}
                  onPress={() => openComposer('request_update')}
                  accessibilityLabel="Request update"
                  accessibilityRole="button"
                >
                  <Text style={styles.secondaryActionText}>Request Update</Text>
                </TouchableOpacity>
              </>
            ) : (
              <Text style={styles.emptyText}>No coordinator report yet.</Text>
            )}
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLeft}>
                <Ionicons name="chatbubble-ellipses" size={16} color={theme.colors.primary} />
                <Text style={styles.sectionTitle}>Dispatcher Status</Text>
              </View>
            </View>
            {dispatcherMessage ? (
              <>
                <Text style={styles.messageSender}>{dispatcherMessage.sender?.name || 'Dispatcher'} · {formatTimeAgo(dispatcherMessage.created_at)}</Text>
                <Text style={styles.messageText}>{dispatcherMessage.content}</Text>
              </>
            ) : (
              <Text style={styles.emptyText}>No dispatcher follow-up yet.</Text>
            )}
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLeft}>
                <Ionicons name="analytics" size={16} color={theme.colors.primary} />
                <Text style={styles.sectionTitle}>Risk Analysis & Controls</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
            </View>
            <View style={styles.checkRow}>
              <Ionicons name={seatShortfall > 0 ? 'close-circle' : 'checkmark-circle'} size={16} color={seatShortfall > 0 ? theme.colors.error : theme.colors.success} />
              <Text style={styles.checkRowText}>
                {seatShortfall > 0
                  ? `Capacity exceeded — ${confirmedCount}/${route.expected_attendance} expected, ${seatShortfall} short on seats`
                  : `Capacity sufficient — ${confirmedCount}/${route.expected_attendance} expected, ${Math.abs(seatShortfall)} spare seats`}
              </Text>
            </View>
            <View style={styles.checkRow}>
              <Ionicons name={seatShortfall > 0 ? 'warning' : 'square-outline'} size={16} color={seatShortfall > 0 ? theme.colors.warning : theme.colors.textSecondary} />
              <Text style={styles.checkRowText}>
                {seatShortfall > 0 ? 'Capacity gap detected — request an additional vehicle or pause the route' : 'No capacity action needed'}
              </Text>
            </View>
            <View style={styles.checkRow}>
              <Ionicons name={pendingVehicleRequest ? 'time' : 'checkmark-circle'} size={16} color={pendingVehicleRequest ? theme.colors.warning : theme.colors.success} />
              <Text style={styles.checkRowText}>
                {pendingVehicleRequest
                  ? `Vehicle request pending — ${pendingVehicleRequest.requested_count - pendingVehicleRequest.fulfilled_count} of ${pendingVehicleRequest.requested_count} still needed`
                  : 'No pending vehicle request'}
              </Text>
            </View>
            {route.status === 'paused' ? (
              <View style={{ gap: 8 }}>
                {!!route.pause_reason && (
                  <Text style={[styles.checkRowText, { color: theme.colors.warning }]}>Paused: {route.pause_reason}</Text>
                )}
                <TouchableOpacity
                  style={[styles.pauseButton, isResuming && { opacity: 0.6 }]}
                  disabled={isResuming}
                  onPress={handleResumeRoute}
                  accessibilityLabel="Resume route"
                  accessibilityRole="button"
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Text style={styles.pauseButtonText}>{isResuming ? 'Resuming…' : 'Resume Route'}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={[styles.pauseButton, isPausing && { opacity: 0.6 }]}
                disabled={isPausing}
                onPress={() => openComposer('pause_route')}
                accessibilityLabel="Pause route"
                accessibilityRole="button"
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Text style={styles.pauseButtonText}>Pause Route</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.tabBar}>
              {(['unread', 'all', 'summary'] as LogTab[]).map((tab) => (
                <TouchableOpacity
                  key={tab}
                  style={[styles.tabChip, logTab === tab && styles.tabChipActive]}
                  onPress={() => setLogTab(tab)}
                  accessibilityLabel={`${tab} messages`}
                  accessibilityRole="button"
                >
                  <Text style={logTab === tab ? styles.tabChipTextActive : styles.tabChipText}>{tab.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.sectionTitle}>Route Log</Text>
            {filteredLogMessages.length === 0 ? (
              <Text style={styles.emptyText}>
                {logTab === 'unread' ? 'No unread messages.' : 'No messages yet.'}
              </Text>
            ) : (
              filteredLogMessages
                .slice(0, 5)
                .map((item, index) => (
                  <View key={`${item.id}-${index}`} style={styles.logRow}>
                    <Text style={styles.logTime}>{new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                    <View style={styles.logContent}>
                      <Text style={styles.logAuthor}>{item.sender?.name || 'System'}</Text>
                      <Text style={styles.logMessage}>{item.content}</Text>
                    </View>
                  </View>
                ))
            )}
          </View>
        </ScrollView>

        <View style={styles.leadBottomBar}>
          <TouchableOpacity
            style={styles.bottomPrimary}
            onPress={() => openComposer('reply')}
            accessibilityLabel="Message dispatcher"
            accessibilityRole="button"
          >
            <Text style={styles.bottomPrimaryText}>Message Dispatcher</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.bottomSecondary}
            onPress={() => router.push('/(app)/broadcast')}
            accessibilityLabel="Broadcast to route"
            accessibilityRole="button"
          >
            <Text style={styles.bottomPrimaryText}>Broadcast to Route</Text>
          </TouchableOpacity>
        </View>

        <Modal visible={!!composerMode} animationType="slide" transparent onRequestClose={closeComposer}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>
                {composerMode === 'assign_coordinator'
                  ? 'Assign Coordinator'
                  : composerMode === 'assign_route_conductor'
                    ? 'Add Conductor to Route'
                    : composerMode === 'pause_route'
                      ? 'Pause Route'
                      : 'Lead Message'}
              </Text>
              {composerMode === 'assign_coordinator' || composerMode === 'assign_route_conductor' ? (
                <ScrollView style={{ maxHeight: 300 }} keyboardShouldPersistTaps="handled">
                  {pickList.length === 0 && (
                    <Text style={[styles.emptyText, { padding: 12 }]}>
                      {composerMode === 'assign_coordinator'
                        ? 'No coordinators yet. Ask the Admin to give someone the Coordinator role, then pick them here.'
                        : 'No conductors yet. Ask the Admin to give someone the Conductor role, then pick them here.'}
                    </Text>
                  )}
                  {pickList.map((staff, index) => (
                    <React.Fragment key={staff.id}>
                    {index === onTeamCount && index < pickList.length && (
                      <Text style={[styles.emptyText, { paddingHorizontal: 12, paddingVertical: 8, fontWeight: '600' }]}>
                        Not on this program yet (they will be added)
                      </Text>
                    )}
                    <TouchableOpacity
                      key={staff.id}
                      style={{
                        padding: 12,
                        borderBottomWidth: 1,
                        borderBottomColor: theme.colors.border,
                        backgroundColor: (composerMode === 'assign_coordinator' ? selectedCoordinatorId : selectedConductorId) === Number(staff.id) ? theme.colors.primary + '20' : 'transparent',
                      }}
                      onPress={() =>
                        composerMode === 'assign_coordinator'
                          ? setSelectedCoordinatorId(Number(staff.id))
                          : setSelectedConductorId(Number(staff.id))
                      }
                      accessibilityLabel={`${staff.firstname} ${staff.lastname}${staff.role ? ` (${staff.role})` : ''}`}
                      accessibilityRole="button"
                    >
                      <Text style={{ color: theme.colors.text }}>{staff.firstname} {staff.lastname}{staff.role ? ` (${staff.role})` : ''}</Text>
                    </TouchableOpacity>
                    </React.Fragment>
                  ))}
                </ScrollView>
              ) : (
                <TextInput
                  value={messageText}
                  onChangeText={setMessageText}
                  multiline
                  placeholder={composerMode === 'pause_route' ? 'Why is this route being paused?' : 'Type your message...'}
                  placeholderTextColor={theme.colors.textSecondary}
                  style={styles.modalInput}
                />
              )}
              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.modalCancel}
                  onPress={closeComposer}
                  accessibilityLabel="Cancel"
                  accessibilityRole="button"
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.modalSend}
                  onPress={handleSendMessage}
                  disabled={
                    composerMode === 'assign_coordinator'
                      ? isAssigning || !selectedCoordinatorId
                      : composerMode === 'assign_route_conductor'
                        ? isAssigningConductor || !selectedConductorId
                        : isSubmittingMessage || !messageText.trim()
                  }
                  accessibilityLabel={composerMode === 'assign_coordinator' || composerMode === 'assign_route_conductor' ? 'Assign' : 'Send message'}
                  accessibilityRole="button"
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Text style={styles.modalSendText}>
                    {composerMode === 'assign_coordinator' || composerMode === 'assign_route_conductor' ? 'Add' : 'Send'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </ScreenContainer>
    )
  }

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
    <AppHeader title={route.name} subtitle={formatRouteCode(route.id)} icon="map" showBackButton userAvatar={user?.avatar} />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Text style={styles.routeTitle}>
            {formatRouteCode(route.id)} {route.name}
          </Text>
          <Text style={styles.subtitle}>Program: {routeProgram?.name || '-'}</Text>
        </View>

        {seatShortfall > 0 && (
          <View style={styles.shortageCard}>
            <View style={styles.shortageHeader}>
              <View style={styles.shortageLabelRow}>
                <Ionicons name="warning" size={16} color={theme.colors.warning} />
                <Text style={styles.shortageTitle}>Capacity Shortage</Text>
              </View>
              <StatusBadge label="SHORTAGE" type="warning" />
            </View>
            <Text style={styles.shortageBody}>
              {seatShortfall} Over Capacity | {confirmedCount}/{totalAssignedSeats} Riders
            </Text>
            <View style={styles.shortageFooter}>
              <Text style={styles.metaText}>
                Assigned coordinator: {coordinator ? `${coordinator.firstname} ${coordinator.lastname}` : 'Unassigned'}
              </Text>
            </View>
          </View>
        )}

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionHeaderLeft}>
              <Ionicons name="chatbubble-ellipses" size={16} color={theme.colors.primary} />
              <Text style={styles.sectionTitle}>Coordinator Communication</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
          </View>

          {latestMessage ? (
            <>
              <View style={styles.infoRow}>
                <StatusBadge label={latestMessage.type.toUpperCase()} type="info" />
                <Text style={styles.infoTime}>Last · {formatTimeAgo(latestMessage.created_at)}</Text>
              </View>
              <View style={styles.messageCard}>
                <Text style={styles.messageText}>{latestMessage.content}</Text>
                <Text style={styles.messageMeta}>
                  {latestMessage.sender?.name || 'Coordinator'} · {formatTimeAgo(latestMessage.created_at)}
                </Text>
              </View>
            </>
          ) : (
            <Text style={styles.emptyText}>No coordinator messages yet.</Text>
          )}

          <View style={styles.messageActionRow}>
            <TouchableOpacity
              style={styles.primaryAction}
              onPress={() => openComposer('reply')}
              accessibilityLabel="Reply to coordinator"
              accessibilityRole="button"
            >
              <Text style={styles.primaryActionText}>Reply to Coordinator</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.secondaryAction}
              onPress={() => openComposer('request_update')}
              accessibilityLabel="Request update"
              accessibilityRole="button"
            >
              <Text style={styles.secondaryActionText}>Request Update</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.escalateRow}
            onPress={handleEscalate}
            disabled={!primaryAlert || isEscalating}
            accessibilityLabel="Escalate to transport lead"
            accessibilityRole="button"
          >
            <View style={styles.sectionHeaderLeft}>
              <Ionicons name="warning" size={16} color={theme.colors.error} />
              <Text style={styles.escalateRowText}>Escalate to Transport Lead</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={theme.colors.error} />
          </TouchableOpacity>
        </View>

        <View style={styles.sectionBlock}>
          <Text style={styles.blockTitle}>Route Actions</Text>

          {/* Only for a route that is still planned, and only for the roles the server
              lets change a route's status (Lead, Dispatcher): it used to show on every
              route to everyone and could move a paused or finished route back to active. */}
          {route?.status === 'planned' && canPerformTransportAction(selectedRole || null, 'canAssignVehicles') && (
            <TouchableOpacity
              style={styles.proceedRow}
              onPress={handleProceedAsPlanned}
              disabled={isConfirmingPlan}
              accessibilityLabel="Proceed as planned"
              accessibilityRole="button"
            >
              <View style={styles.sectionHeaderLeft}>
                <Ionicons name="checkmark-circle" size={16} color={theme.colors.success} />
                <Text style={styles.proceedText}>{isConfirmingPlan ? 'Confirming...' : 'Proceed as Planned'}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.success} />
            </TouchableOpacity>
          )}

          <View style={styles.actionTiles}>
            <TouchableOpacity
              style={[styles.tile, styles.blueTile]}
              onPress={() => openComposer('request_ahead')}
              accessibilityLabel="Request ahead"
              accessibilityRole="button"
            >
              <Text style={styles.tileTitle}>Request</Text>
              <Text style={styles.tileSubtitle}>Ahead</Text>
            </TouchableOpacity>

            {/* G5b: this tile had no permission check at all - every role
                could see and press it, only to be refused by the server
                (coordinator-only) with a confusing "Unauthorized" error.
                canRequestVehicles already existed for exactly this but was
                never actually wired to anything. */}
            {canPerformTransportAction(selectedRole || null, 'canRequestVehicles') && (
              <TouchableOpacity
                style={[styles.tile, styles.amberTile]}
                onPress={() => openComposer('request_vehicles')}
                accessibilityLabel="Request additional vehicle"
                accessibilityRole="button"
              >
                <Text style={[styles.tileTitle, styles.amberTileText]}>Request Additional</Text>
                <Text style={[styles.tileSubtitle, styles.amberTileText]}>Vehicle</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        <View style={styles.sectionBlock}>
          <Text style={styles.blockTitle}>Assigned Vehicles</Text>
          {assignments.length ? (
            assignments.map((assignment) => (
              <View key={assignment.id} style={styles.conductorRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.conductorVehicleName}>
                    {assignment.vehicle?.plate_number} · {assignment.vehicle?.make} {assignment.vehicle?.model}
                  </Text>
                  <Text style={styles.metaText}>
                    {assignment.conductor
                      ? `Conductor on board: ${(assignment.conductor as any).firstname || ''} ${(assignment.conductor as any).lastname || ''}`.trim()
                      : 'No conductor checked in yet'}
                  </Text>
                </View>
              </View>
            ))
          ) : (
            <Text style={styles.emptyText}>No vehicles assigned yet.</Text>
          )}
        </View>

        <View style={styles.sectionBlock}>
          <Text style={styles.blockTitle}>Conductors on This Route</Text>
          {routeConductors.length ? (
            routeConductors.map((rc) => (
              <View key={rc.id} style={styles.conductorRow}>
                <Text style={styles.conductorVehicleName}>
                  {rc.conductor ? `${(rc.conductor as any).firstname || ''} ${(rc.conductor as any).lastname || ''}`.trim() : `Conductor #${rc.conductor_id}`}
                </Text>
              </View>
            ))
          ) : (
            <Text style={styles.emptyText}>No conductors rostered onto this route yet.</Text>
          )}
        </View>

        {latestLog ? (
          <View style={styles.logSummary}>
            <Text style={styles.logTitle}>Latest Route Data</Text>
            <Text style={styles.logText}>Count: {latestLog.confirmed_live_count}</Text>
            <Text style={styles.logText}>Status: {latestLog.route_status}</Text>
            {latestLog.notes ? <Text style={styles.logText}>Notes: {latestLog.notes}</Text> : null}
          </View>
        ) : null}
      </ScrollView>

      <Modal visible={!!composerMode} animationType="slide" transparent onRequestClose={closeComposer}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {composerMode === 'reply'
                ? 'Reply to Coordinator'
                : composerMode === 'request_update'
                  ? 'Request Route Update'
                  : composerMode === 'request_vehicles'
                    ? 'Request Vehicles'
                    : 'Request Ahead'}
            </Text>

            {composerMode === 'request_vehicles' ? (
              <TextInput
                value={requestedVehicleCount}
                onChangeText={(text) => setRequestedVehicleCount(text.replace(/[^0-9]/g, ''))}
                keyboardType="number-pad"
                placeholder="Number of vehicles"
                placeholderTextColor={theme.colors.textSecondary}
                style={styles.modalInput}
              />
            ) : (
              <TextInput
                value={messageText}
                onChangeText={setMessageText}
                multiline
                placeholder="Type your message..."
                placeholderTextColor={theme.colors.textSecondary}
                style={styles.modalInput}
              />
            )}

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancel}
                onPress={closeComposer}
                accessibilityLabel="Cancel"
                accessibilityRole="button"
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalSend}
                onPress={handleSendMessage}
                disabled={
                  composerMode === 'request_vehicles'
                    ? isRequestingVehicles || !requestedVehicleCount || parseInt(requestedVehicleCount, 10) < 1
                    : isSubmittingMessage || !messageText.trim()
                }
                accessibilityLabel={composerMode === 'request_vehicles' ? 'Send request' : 'Send message'}
                accessibilityRole="button"
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Text style={styles.modalSendText}>
                  {composerMode === 'request_vehicles' ? 'Send Request' : 'Send'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  )
}

const createStyles = (theme: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    content: {
      padding: 16,
      paddingBottom: 32,
      gap: 14,
    },
    centerState: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: theme.colors.background,
    },
    header: {
      gap: 4,
    },
    routeTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: theme.colors.text,
    },
    subtitle: {
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    shortageCard: {
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.warning,
      borderRadius: 16,
      padding: 14,
      gap: 8,
    },
    shortageHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 8,
    },
    shortageLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    shortageTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: theme.colors.warning,
    },
    shortageBody: {
      fontSize: 13,
      color: theme.colors.warning,
      fontWeight: '600',
    },
    shortageFooter: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 12,
    },
    metaText: {
      flex: 1,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    sectionCard: {
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: 16,
      padding: 14,
      gap: 12,
    },
    sectionHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    sectionHeaderLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    sectionTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: theme.colors.text,
    },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    infoTime: {
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    messageCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      padding: 12,
      gap: 6,
    },
    messageText: {
      fontSize: 13,
      lineHeight: 18,
      color: theme.colors.text,
    },
    messageMeta: {
      fontSize: 11,
      color: theme.colors.textSecondary,
    },
    messageActionRow: {
      flexDirection: 'row',
      gap: 8,
    },
    primaryAction: {
      flex: 1,
      backgroundColor: theme.colors.primary,
      borderRadius: 10,
      paddingVertical: 10,
      alignItems: 'center',
    },
    primaryActionText: {
      color: theme.colors.white,
      fontSize: 12,
      fontWeight: '700',
    },
    secondaryAction: {
      flex: 1,
      backgroundColor: theme.colors.card,
      borderRadius: 10,
      paddingVertical: 10,
      alignItems: 'center',
    },
    secondaryActionText: {
      color: theme.colors.text,
      fontSize: 12,
      fontWeight: '700',
    },
    escalateRow: {
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.colors.error,
      paddingHorizontal: 12,
      paddingVertical: 12,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    escalateRowText: {
      color: theme.colors.error,
      fontWeight: '700',
      fontSize: 13,
    },
    sectionBlock: {
      gap: 10,
    },
    blockTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: theme.colors.text,
    },
    proceedRow: {
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.colors.success,
      paddingHorizontal: 12,
      paddingVertical: 12,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    proceedText: {
      color: theme.colors.success,
      fontWeight: '700',
      fontSize: 13,
    },
    actionTiles: {
      flexDirection: 'row',
      gap: 10,
    },
    tile: {
      flex: 1,
      minHeight: 92,
      borderRadius: 14,
      padding: 12,
      justifyContent: 'flex-end',
    },
    blueTile: {
      backgroundColor: theme.colors.primary,
    },
    amberTile: {
      backgroundColor: theme.colors.warning,
    },
    tileTitle: {
      color: theme.colors.white,
      fontSize: 13,
      fontWeight: '800',
      marginBottom: 4,
    },
    tileSubtitle: {
      color: theme.colors.white,
      fontSize: 11,
      fontWeight: '600',
    },
    // amberTile's background is a fixed warning amber regardless of
    // light/dark mode, so its text needs to stay a fixed dark color for
    // real contrast - not a light/dark-mode bug, the same reasoning the
    // shared StatusBadge component itself already uses for its own colors.
    amberTileText: {
      color: '#78350F',
    },
    footerFlag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    footerFlagText: {
      fontSize: 13,
      color: theme.colors.error,
      fontWeight: '700',
    },
    checkRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 8,
    },
    checkRowText: {
      flex: 1,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    pauseButton: {
      alignSelf: 'flex-start',
      marginTop: 8,
      backgroundColor: theme.colors.card,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    pauseButtonText: {
      color: theme.colors.textSecondary,
      fontSize: 12,
      fontWeight: '700',
    },
    logRow: {
      flexDirection: 'row',
      gap: 10,
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    logTime: {
      width: 44,
      fontSize: 11,
      color: theme.colors.textSecondary,
    },
    logContent: {
      flex: 1,
    },
    logAuthor: {
      fontSize: 12,
      fontWeight: '700',
      color: theme.colors.text,
      marginBottom: 2,
    },
    logMessage: {
      fontSize: 12,
      color: theme.colors.textSecondary,
      lineHeight: 17,
    },
    leadBottomBar: {
      position: 'absolute',
      left: 16,
      right: 16,
      bottom: 16,
      flexDirection: 'row',
      gap: 10,
    },
    bottomPrimary: {
      flex: 1,
      backgroundColor: theme.colors.primary,
      borderRadius: 10,
      paddingVertical: 12,
      alignItems: 'center',
    },
    bottomSecondary: {
      flex: 1,
      backgroundColor: theme.colors.primaryDark,
      borderRadius: 10,
      paddingVertical: 12,
      alignItems: 'center',
    },
    bottomPrimaryText: {
      color: theme.colors.white,
      fontSize: 12,
      fontWeight: '700',
    },
    logSummary: {
      backgroundColor: theme.colors.card,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 14,
      gap: 4,
    },
    logTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: theme.colors.text,
      marginBottom: 2,
    },
    logText: {
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    emptyText: {
      fontSize: 13,
      color: theme.colors.textSecondary,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.35)',
      justifyContent: 'flex-end',
    },
    modalCard: {
      backgroundColor: theme.colors.card,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      padding: 16,
      gap: 12,
    },
    modalTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: theme.colors.text,
    },
    modalInput: {
      minHeight: 120,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: 12,
      padding: 12,
      color: theme.colors.text,
      textAlignVertical: 'top',
    },
    modalActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 10,
    },
    modalCancel: {
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    modalCancelText: {
      color: theme.colors.textSecondary,
      fontWeight: '700',
    },
    modalSend: {
      backgroundColor: theme.colors.primary,
      borderRadius: 10,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    modalSendText: {
      color: theme.colors.white,
      fontWeight: '700',
    },
    messageSender: {
      fontSize: 12,
      fontWeight: '700',
      color: theme.colors.text,
      marginBottom: 6,
    },
    tabBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 10,
    },
    tabChip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    tabChipActive: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    tabChipText: {
      fontSize: 12,
      color: theme.colors.textSecondary,
      fontWeight: '700',
    },
    tabChipTextActive: {
      fontSize: 12,
      color: theme.colors.white,
      fontWeight: '700',
    },
    conductorRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: 12,
      padding: 12,
      gap: 10,
      marginBottom: 8,
    },
    conductorVehicleName: {
      fontSize: 13,
      fontWeight: '700',
      color: theme.colors.text,
      marginBottom: 2,
    },
  })

export default RouteDetailScreen
