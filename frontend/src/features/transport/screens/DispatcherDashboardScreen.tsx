import React, { useCallback, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useSelector } from 'react-redux'

import { useNotificationReadStatus } from '../../../../hooks/useNotificationReadStatus'
import {
  useEscalateTransportAlertMutation,
  useGetBroadcastsQuery,
  useGetTransportAlertsQuery,
  useGetTransportDashboardOverviewQuery,
  useGetTransportMessagesQuery,
  useGetTransportProgramsQuery,
  useGetTransportRoutesByProgramQuery,
  useGetPendingVehicleRequestsQuery,
  useGetTransportVehiclesQuery,
  useGetVehicleAssignmentsByProgramQuery,
  useFulfillVehicleRequestMutation,
} from '../../../state/features/apiSlice'
import { RootState } from '../../../state/store'
import type {
  Broadcast,
  DashboardOverview,
  TransportAlert,
  TransportMessage,
  TransportRoute,
} from '../../../types'
import { useAppTheme } from '../../../theme/useAppTheme'
import { canPerformTransportAction } from '../utils/transportPermissions'

import { ActionGrid } from '../../shared/components/ActionGrid'
import { AppHeader } from '../../shared/components/AppHeader'
import { DashboardSection } from '../../shared/components/DashboardSection'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { StatusBadge } from '../../shared/components/StatusBadge'
import { TourTarget } from '../../tutor/TourTarget'
import { EmergencyAlertButton } from '../../shared/components/EmergencyAlertButton'
import { SecretariatForYouCard } from '../../shared/components/SecretariatForYouCard'

type QueueItem =
  | {
      id: string
      kind: 'alert'
      timestamp: string
      routeId?: number
      title: string
      subtitle: string
      badge: string
      badgeType: 'error' | 'warning' | 'info'
      primaryAction: 'reply' | 'progress'
      secondaryAction?: 'escalate'
      icon: keyof typeof Ionicons.glyphMap
      iconColor: string
      surface: string
      border: string
    }
  | {
      id: string
      kind: 'message'
      timestamp: string
      routeId: number
      title: string
      subtitle: string
      badge: string
      badgeType: 'info'
      primaryAction: 'reply'
      secondaryAction?: 'escalate'
      icon: keyof typeof Ionicons.glyphMap
      iconColor: string
      surface: string
      border: string
    }

const formatRouteCode = (routeId?: number) => `KSF-${String(routeId || 0).padStart(4, '0')}`

const formatRelativeTime = (iso?: string) => {
  if (!iso) return 'Just now'

  const diffMinutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))

  if (diffMinutes < 1) return 'Now'
  if (diffMinutes < 60) return `${diffMinutes} min ago`

  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours} hr ago`

  const diffDays = Math.floor(diffHours / 24)
  return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`
}

const getAlertBadge = (alert: TransportAlert): QueueItem['badgeType'] =>
  alert.severity === 'critical' || alert.severity === 'high'
    ? 'error'
    : alert.severity === 'medium'
      ? 'warning'
      : 'info'

const getRouteStatusBadge = (route: TransportRoute, overview?: DashboardOverview) => {
  // Paused takes priority over a capacity-gap badge — otherwise a paused
  // route with a capacity issue renders as "CRITICAL GAP" with no
  // indication it was deliberately halted, hiding that state from the
  // dispatcher entirely.
  if (route.status === 'paused') {
    return { label: 'Paused', type: 'warning' as const }
  }

  // route.capacity_gap is seats minus riders (backend: totalSeats -
  // latestCount) — negative means a real shortage, positive means spare
  // seats. This previously checked the wrong sign, so a genuine shortage
  // never showed the badge while routes with spare seats were flagged.
  const hasCapacityIssue = route.capacity_gap < 0
  if (hasCapacityIssue) {
    return { label: 'CRITICAL GAP', type: 'error' as const }
  }

  switch (route.status) {
    case 'completed':
      return { label: 'Completed', type: 'success' as const }
    case 'pickup_done':
      return { label: 'At Venue', type: 'success' as const }
    case 'loading':
      return { label: 'Loading...', type: 'warning' as const }
    case 'return':
      return { label: 'Return Trip', type: 'info' as const }
    case 'active':
      return {
        label: 'In Transit',
        type: 'info' as const,
      }
    default:
      return { label: 'Standby', type: 'neutral' as const }
  }
}

const mapAlertToQueueItem = (alert: TransportAlert, theme: ReturnType<typeof useAppTheme>): QueueItem => {
  const isUrgent = alert.severity === 'critical' || alert.severity === 'high'
  const isDark = theme.isDark

  return {
    id: `alert-${alert.id}`,
    kind: 'alert',
    timestamp: alert.created_at,
    routeId: alert.route_id,
    title: alert.title,
    subtitle: `${alert.description} | ${formatRouteCode(alert.route_id)}`,
    badge: isUrgent ? 'URGENT ALERT' : 'ACTION REQUIRED',
    badgeType: getAlertBadge(alert),
    primaryAction: isUrgent ? 'reply' : 'progress',
    secondaryAction: 'escalate',
    icon: isUrgent ? 'warning' : 'flag',
    iconColor: isUrgent ? theme.colors.error : theme.colors.warning,
    surface: isUrgent
      ? (isDark ? 'rgba(220, 38, 38, 0.15)' : theme.colors.error + '15')
      : (isDark ? 'rgba(217, 119, 6, 0.15)' : theme.colors.warning + '15'),
    border: isUrgent 
      ? (isDark ? 'rgba(220, 38, 38, 0.3)' : 'rgba(220, 38, 38, 0.2)') 
      : (isDark ? 'rgba(217, 119, 6, 0.3)' : 'rgba(217, 119, 6, 0.2)'),
  }
}

const mapMessageToQueueItem = (message: TransportMessage, theme: ReturnType<typeof useAppTheme>): QueueItem => {
  const isDark = theme.isDark
  return {
    id: `message-${message.id}`,
    kind: 'message',
    routeId: message.route_id,
    timestamp: message.created_at,
    title: message.type === 'urgent' ? 'Route Update' : 'Dispatcher Message',
    subtitle: `${message.content} | ${formatRouteCode(message.route_id)}`,
    badge: message.type === 'urgent' ? 'MESSAGE' : 'REPLY',
    badgeType: 'info',
    primaryAction: 'reply',
    icon: 'chatbubble-ellipses',
    iconColor: theme.colors.primary,
    surface: isDark ? 'rgba(37, 99, 235, 0.15)' : theme.colors.info + '15',
    border: isDark ? 'rgba(37, 99, 235, 0.3)' : 'rgba(37, 99, 235, 0.12)',
  }
}

const DispatcherDashboardScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { user, selectedRole } = useSelector((state: RootState) => state.auth)
  const [refreshing, setRefreshing] = useState(false)
  const { markAsRead, isRead } = useNotificationReadStatus()

  const { data: broadcasts = [] } = useGetBroadcastsQuery()
  const { data: programs = [] } = useGetTransportProgramsQuery({})
  const activeProgram = useMemo(() => programs.find((p) => p.status === 'pickup_active') || programs[0], [programs])
  const programId = activeProgram?.id || 0

  const {
    data: dashboardData,
    isLoading: isLoadingDashboard,
    refetch: refetchDashboard,
  } = useGetTransportDashboardOverviewQuery(programId, { skip: !activeProgram })

  const {
    data: routes = [],
    refetch: refetchRoutes,
  } = useGetTransportRoutesByProgramQuery(programId, { skip: !activeProgram })

  const {
    data: alerts = [],
    refetch: refetchAlerts,
  } = useGetTransportAlertsQuery({ programId, isResolved: false }, { skip: !activeProgram })

  const primaryRouteId = routes[0]?.id
  const secondaryRouteId = routes[1]?.id
  const tertiaryRouteId = routes[2]?.id

  const { data: primaryRouteMessages = [], refetch: refetchPrimaryMessages } = useGetTransportMessagesQuery(
    primaryRouteId || 0,
    { skip: !primaryRouteId }
  )
  const { data: secondaryRouteMessages = [], refetch: refetchSecondaryMessages } = useGetTransportMessagesQuery(
    secondaryRouteId || 0,
    { skip: !secondaryRouteId }
  )
  const { data: tertiaryRouteMessages = [], refetch: refetchTertiaryMessages } = useGetTransportMessagesQuery(
    tertiaryRouteId || 0,
    { skip: !tertiaryRouteId }
  )

  const [escalateAlert, { isLoading: isEscalating }] = useEscalateTransportAlertMutation()

  const {
    data: pendingVehicleRequests = [],
    refetch: refetchVehicleRequests,
  } = useGetPendingVehicleRequestsQuery()
  // limit: the server's default page is 20 vehicles, which hid the rest of the fleet.
  const { data: activeVehicles = [] } = useGetTransportVehiclesQuery({ is_active: true, limit: 500 })
  // Vehicles already on a route (not finished) cannot be sent to another one.
  const { data: programAssignments = [] } = useGetVehicleAssignmentsByProgramQuery(programId, { skip: !activeProgram })
  const busyVehicleIds = useMemo(
    () => new Set(programAssignments.filter((a) => a.status !== 'return_completed').map((a) => a.vehicle_id)),
    [programAssignments],
  )
  const [fulfillVehicleRequest, { isLoading: isFulfilling }] = useFulfillVehicleRequestMutation()

  // C18b: was user?.role, not selectedRole - same mistake as C18.
  const canEscalate = canPerformTransportAction(selectedRole || null, 'canEscalateToLead')

  const handleFulfillRequest = useCallback(
    async (requestId: number, requestedCount: number) => {
      const vehicleIds = activeVehicles.filter((v) => !busyVehicleIds.has(v.id)).slice(0, requestedCount).map((v) => v.id)
      if (!vehicleIds.length) {
        Alert.alert('No Vehicles Available', 'Every active vehicle in the fleet is already on a route.')
        return
      }
      // G5: this used to silently send whatever vehicles happened to be
      // available even when it was fewer than requested, and the server
      // would mark the request "Fulfilled" anyway - the Coordinator was
      // never told they were still short. Now refuses to even try, and
      // says exactly how short the fleet is.
      if (vehicleIds.length < requestedCount) {
        Alert.alert(
          'Not Enough Vehicles',
          `This request needs ${requestedCount} vehicles, but only ${vehicleIds.length} are free right now (the rest are already on a route).`
        )
        return
      }
      try {
        await fulfillVehicleRequest({ id: requestId, payload: { vehicle_ids: vehicleIds } }).unwrap()
        Alert.alert('Request Fulfilled', `${vehicleIds.length} vehicle(s) dispatched to the route.`)
      } catch (error: any) {
        console.error('Failed to fulfill vehicle request:', error)
        Alert.alert('Error', error?.data?.message || 'Failed to fulfill this request. Please try again.')
      }
    },
    [activeVehicles, busyVehicleIds, fulfillVehicleRequest]
  )

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([
      refetchDashboard(),
      refetchRoutes(),
      refetchAlerts(),
      refetchVehicleRequests(),
      ...(primaryRouteId ? [refetchPrimaryMessages()] : []),
      ...(secondaryRouteId ? [refetchSecondaryMessages()] : []),
      ...(tertiaryRouteId ? [refetchTertiaryMessages()] : []),
    ])
    setRefreshing(false)
  }, [
    primaryRouteId,
    refetchAlerts,
    refetchDashboard,
    refetchVehicleRequests,
    refetchPrimaryMessages,
    refetchRoutes,
    refetchSecondaryMessages,
    refetchTertiaryMessages,
    secondaryRouteId,
    tertiaryRouteId,
  ])

  const queueItems = useMemo(() => {
    const isDark = theme.isDark
    // 1. Identify routes that need immediate attention
    const routesNeedingAttention: QueueItem[] = routes
      .filter(r => r.capacity_gap < 0 || r.status === 'loading')
      .map(r => ({
        id: `route-attention-${r.id}`,
        kind: 'alert' as const,
        timestamp: new Date().toISOString(), // Current priority
        routeId: r.id,
        title: r.capacity_gap < 0 ? 'Capacity Shortage' : 'Loading in Progress',
        subtitle: r.capacity_gap < 0 ? `Needs +${Math.abs(r.capacity_gap)} seats | ${r.name}` : `Currently loading at ${r.meeting_point_address}`,
        badge: r.capacity_gap < 0 ? 'CRITICAL' : 'MONITOR',
        badgeType: (r.capacity_gap < 0 ? 'error' : 'warning') as QueueItem['badgeType'],
        primaryAction: 'progress' as const,
        secondaryAction: undefined,
        icon: (r.capacity_gap < 0 ? 'car' : 'time') as keyof typeof Ionicons.glyphMap,
        iconColor: r.capacity_gap < 0 ? theme.colors.error : theme.colors.warning,
        surface: r.capacity_gap < 0
          ? (isDark ? 'rgba(220, 38, 38, 0.15)' : theme.colors.error + '15')
          : (isDark ? 'rgba(217, 119, 6, 0.15)' : theme.colors.warning + '15'),
        border: r.capacity_gap < 0
          ? (isDark ? 'rgba(220, 38, 38, 0.3)' : 'rgba(220, 38, 38, 0.2)')
          : (isDark ? 'rgba(217, 119, 6, 0.3)' : 'rgba(217, 119, 6, 0.2)'),
      }))

    // 2. Map existing alerts
    const activeAlerts = alerts.map(a => mapAlertToQueueItem(a, theme))

    // 3. Map unread messages
    const recentMessages = [
      ...primaryRouteMessages,
      ...secondaryRouteMessages,
      ...tertiaryRouteMessages,
    ]
      .filter((message) => !message.is_read)
      .map(m => mapMessageToQueueItem(m, theme))

    return [...routesNeedingAttention, ...activeAlerts, ...recentMessages]
      .sort((a, b) => {
        // Sort by Critical first, then by timestamp
        const aPriority = a.badge === 'CRITICAL' || a.badge === 'URGENT ALERT' ? 2 : 1
        const bPriority = b.badge === 'CRITICAL' || b.badge === 'URGENT ALERT' ? 2 : 1
        if (aPriority !== bPriority) return bPriority - aPriority
        return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      })
  }, [routes, alerts, primaryRouteMessages, secondaryRouteMessages, tertiaryRouteMessages, theme])

  const visibleBroadcasts = useMemo(
    () => broadcasts.filter((broadcast) => !isRead(String(broadcast.id))).slice(0, 2),
    [broadcasts, isRead]
  )

  const activeRoutes = useMemo(
    () => routes.filter((route) => route.status !== 'completed'),
    [routes]
  )

  const handleQueueItemPress = useCallback((item: QueueItem) => {
    if (item.routeId) {
      router.push({
        pathname: '/(app)/transportRouteDetail',
        params: { routeId: item.routeId },
      })
      return
    }

    router.push('/(app)/transportAlertsTasks')
  }, [])

  const handlePrimaryAction = useCallback((item: QueueItem) => {
    if (item.routeId) {
      router.push({
        pathname: '/(app)/transportRouteDetail',
        params: { routeId: item.routeId },
      })
      return
    }

    router.push('/(app)/transportAlertsTasks')
  }, [])

  const handleEscalate = useCallback(
    async (item: QueueItem) => {
      if (!canEscalate || item.kind !== 'alert') {
        return
      }

      const alertId = Number(item.id.replace('alert-', ''))
      try {
        await escalateAlert(alertId).unwrap()
      } catch (error) {
        console.error('Failed to escalate transport alert:', error)
      }
    },
    [canEscalate, escalateAlert]
  )

  const handleAcknowledgeBroadcast = useCallback(
    (broadcast: Broadcast) => {
      markAsRead(String(broadcast.id))
    },
    [markAsRead]
  )

  const renderQueueItem = (item: QueueItem) => {
    const isDark = theme.isDark
    
    const badgeColors = {
      error: {
        bg: isDark ? 'rgba(220, 38, 38, 0.3)' : theme.colors.error + '33',
        text: theme.colors.error
      },
      warning: {
        bg: isDark ? 'rgba(217, 119, 6, 0.3)' : theme.colors.warning + '33',
        text: theme.colors.warning
      },
      info: {
        bg: isDark ? 'rgba(37, 99, 235, 0.3)' : theme.colors.info + '33',
        text: theme.colors.info
      }
    }

    const currentBadgeColors = badgeColors[item.badgeType]

    return (
      <TouchableOpacity
        key={item.id}
        style={[
          styles.queueCard,
          { backgroundColor: item.surface, borderColor: item.border },
        ]}
        activeOpacity={0.9}
        onPress={() => handleQueueItemPress(item)}
        accessibilityLabel={`Open ${item.title}`}
        accessibilityRole="button"
      >
        <View style={styles.queueHeader}>
          <View style={styles.queueTitleWrap}>
            <Ionicons name={item.icon} size={16} color={item.iconColor} />
            <Text style={styles.queueTitle}>{item.title}</Text>
          </View>
          <StatusBadge
            label={item.badge}
            type={item.badgeType}
            backgroundColor={currentBadgeColors.bg}
            color={currentBadgeColors.text}
          />
        </View>

        <Text style={styles.queueSubtitle}>{item.subtitle}</Text>

        <View style={styles.queueFooter}>
          <View style={styles.queueMeta}>
            <Ionicons name="time-outline" size={14} color={theme.colors.textSecondary} />
            <Text style={styles.queueMetaText}>{formatRelativeTime(item.timestamp)}</Text>
          </View>

          <View style={styles.queueActions}>
            <TouchableOpacity
              style={[styles.actionButton, styles.replyButton]}
              onPress={() => handlePrimaryAction(item)}
              accessibilityLabel={`${item.primaryAction === 'progress' ? 'Progress' : 'Reply to'} ${item.title}`}
              accessibilityRole="button"
            >
              <Ionicons
                name={item.primaryAction === 'progress' ? 'play' : 'return-up-forward'}
                size={14}
                color={theme.colors.white}
              />
              <Text style={styles.actionButtonText}>
                {item.primaryAction === 'progress' ? 'Progress' : 'Reply'}
              </Text>
            </TouchableOpacity>

            {item.secondaryAction === 'escalate' && canEscalate ? (
              <TouchableOpacity
                style={[styles.actionButton, styles.escalateButton]}
                disabled={isEscalating}
                onPress={() => handleEscalate(item)}
                accessibilityLabel={`Escalate ${item.title}`}
                accessibilityRole="button"
              >
                <Ionicons name="arrow-up-circle" size={14} color={theme.colors.white} />
                <Text style={styles.actionButtonText}>Escalate</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </TouchableOpacity>
    )
  }

  const isDark = theme.isDark

  if (isLoadingDashboard && !dashboardData) {
    return (
      <ScreenContainer edges={['top']}>
        <AppHeader title="Dispatcher Dashboard" userAvatar={user?.avatar} />
        <ActivityIndicator color={theme.colors.primary} style={styles.loader} />
      </ScreenContainer>
    )
  }

  return (
    <ScreenContainer
      edges={['top']}
      scrollViewProps={{
        refreshControl: <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />,
      }}
    >
      <AppHeader
        title="Dispatcher Dashboard"
        subtitle={activeProgram?.name || 'Transport Operations'}
        notificationCount={visibleBroadcasts.length}
        userAvatar={user?.avatar}
      />

      <TourTarget id="trn.emergency_button"><EmergencyAlertButton /></TourTarget>
      <SecretariatForYouCard />

      {/* G5: the "Vehicle Assignment" tile used to sit here, but directly
          assigning a vehicle to a route is a Transport Lead-only action by
          this app's own design (transportPermissions.ts: canAssignVehicles
          = isTransportLead only) - a Dispatcher tapping it always hit a
          permission error. It also needs a specific route id to work at all
          (it's meant to be reached from within a route's own detail screen),
          so it landed on an effectively blank screen even before the
          permission wall. A Dispatcher's real vehicle-assignment action is
          fulfilling a pending request, in the section further down this
          same dashboard. */}
      <DashboardSection title="Quick Links">
        <ActionGrid items={[
          { icon: "list", iconColor: theme.colors.info, title: "Operations Log", subtitle: "Activity log", href: "/(app)/transportOperationsLog", tourId: "trn.ops_log_tile" },
        ]} />
      </DashboardSection>

      <TourTarget id="trn.action_queue"><DashboardSection
        title={`Action Queue (${queueItems.length})`}
        actionText="View All"
        onActionPress={() => router.push('/(app)/transportAlertsTasks')}
      >
        <View style={styles.prioritySummary}>
          <View style={[styles.priorityCountBox, { borderColor: isDark ? 'rgba(220, 38, 38, 0.4)' : theme.colors.error + '33' }]}>
            <Text style={[styles.priorityCountValue, { color: theme.colors.error }]}>
              {queueItems.filter(i => i.badgeType === 'error').length}
            </Text>
            <Text style={styles.priorityCountLabel}>Critical</Text>
          </View>
          <View style={[styles.priorityCountBox, { borderColor: isDark ? 'rgba(217, 119, 6, 0.4)' : theme.colors.warning + '33' }]}>
            <Text style={[styles.priorityCountValue, { color: theme.colors.warning }]}>
              {queueItems.filter(i => i.badgeType === 'warning').length}
            </Text>
            <Text style={styles.priorityCountLabel}>Pending</Text>
          </View>
          <View style={[styles.priorityCountBox, { borderColor: isDark ? 'rgba(37, 99, 235, 0.4)' : theme.colors.info + '33' }]}>
            <Text style={[styles.priorityCountValue, { color: theme.colors.info }]}>
              {queueItems.filter(i => i.badgeType === 'info').length}
            </Text>
            <Text style={styles.priorityCountLabel}>Messages</Text>
          </View>
        </View>

        {queueItems.length ? (
          // Counts above cover everything; the list shows the top 2, View All has the rest.
          queueItems.slice(0, 2).map(renderQueueItem)
        ) : (
          <View style={styles.emptyStateCard}>
            <Ionicons name="checkmark-circle-outline" size={20} color={theme.colors.success} />
            <Text style={styles.emptyStateText}>No pending tasks or unread route messages.</Text>
          </View>
        )}
      </DashboardSection></TourTarget>

      <TourTarget id="trn.vehicle_requests"><DashboardSection
        title={`Vehicle Requests (${pendingVehicleRequests.length})`}
        actionText="Fleet"
        onActionPress={() => router.push('/(app)/transportFleet')}
      >
        {pendingVehicleRequests.length ? (
          pendingVehicleRequests.map((request) => (
            <View key={request.id} style={styles.broadcastCard}>
              <View style={styles.broadcastHeader}>
                <Ionicons name="car-sport" size={16} color={theme.colors.info} />
                <Text style={styles.broadcastTitle} numberOfLines={1}>
                  {request.route?.name || `Route #${request.route_id}`} needs {request.requested_count} vehicle(s)
                </Text>
              </View>
              <Text style={styles.broadcastMessage} numberOfLines={2}>
                {request.notes || `Requested by ${request.coordinator?.name || 'coordinator'}`}
              </Text>
              <View style={styles.broadcastFooter}>
                <Text style={styles.broadcastMeta}>{formatRelativeTime(request.created_at)}</Text>
                <TourTarget id="trn.fulfill_button"><TouchableOpacity
                  style={styles.acknowledgeButton}
                  disabled={isFulfilling}
                  onPress={() => handleFulfillRequest(request.id, request.requested_count)}
                  accessibilityLabel={`Fulfill vehicle request for ${request.route?.name || `Route #${request.route_id}`}`}
                  accessibilityRole="button"
                >
                  <Text style={styles.acknowledgeButtonText}>Fulfill</Text>
                </TouchableOpacity></TourTarget>
              </View>
            </View>
          ))
        ) : (
          <View style={styles.emptyStateCard}>
            <Ionicons name="checkmark-circle-outline" size={20} color={theme.colors.success} />
            <Text style={styles.emptyStateText}>No pending vehicle requests.</Text>
          </View>
        )}
      </DashboardSection></TourTarget>

      <DashboardSection
        title={`Broadcasts${visibleBroadcasts.length ? ' (Limited)' : ''}`}
        actionText="View All"
        onActionPress={() => router.push('/(app)/broadcast')}
      >
        {visibleBroadcasts.length ? (
          visibleBroadcasts.map((broadcast) => (
            <View key={broadcast.id} style={styles.broadcastCard}>
              <View style={styles.broadcastHeader}>
                <Ionicons name="megaphone" size={16} color={theme.colors.info} />
                <Text style={styles.broadcastTitle} numberOfLines={1}>
                  {broadcast.title}
                </Text>
              </View>

              <Text style={styles.broadcastMessage} numberOfLines={2}>
                {broadcast.message}
              </Text>

              <View style={styles.broadcastFooter}>
                <Text style={styles.broadcastMeta}>
                  {broadcast.creator?.firstname || broadcast.creator?.name || 'System'} ·{' '}
                  {formatRelativeTime(broadcast.created_at)}
                </Text>
                <TouchableOpacity
                  style={styles.acknowledgeButton}
                  onPress={() => handleAcknowledgeBroadcast(broadcast)}
                  accessibilityLabel={`Acknowledge broadcast: ${broadcast.title}`}
                  accessibilityRole="button"
                >
                  <Text style={styles.acknowledgeButtonText}>Acknowledge</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        ) : (
          <View style={styles.emptyStateCard}>
            <Ionicons name="notifications-off-outline" size={20} color={theme.colors.textSecondary} />
            <Text style={styles.emptyStateText}>No unread broadcasts.</Text>
          </View>
        )}
      </DashboardSection>

      <TourTarget id="trn.active_routes"><DashboardSection
        title="Active Routes Monitor"
        actionText="Central Map"
        onActionPress={() => router.push('/(app)/centralMap')}
      >
        {activeRoutes.length ? (
          activeRoutes.map((route) => {
            const routeBadge = getRouteStatusBadge(route, dashboardData)
            const assignedSeats = route.total_seats ?? Math.max(route.expected_attendance + route.capacity_gap, 0)
            const routeMessages = [
              ...primaryRouteMessages,
              ...secondaryRouteMessages,
              ...tertiaryRouteMessages,
            ].filter((message) => message.route_id === route.id)
            const routeAlerts = alerts.filter((alert) => alert.route_id === route.id)

            return (
              <TouchableOpacity
                key={route.id}
                style={styles.routeCard}
                activeOpacity={0.9}
                onPress={() =>
                  router.push({
                    pathname: '/(app)/transportRouteDetail',
                    params: { routeId: route.id },
                  })
                }
                accessibilityLabel={`Open route ${route.name}`}
                accessibilityRole="button"
              >
                <View style={styles.routeTopRow}>
                  <View style={styles.routeHeading}>
                    <Text style={styles.routeName}>{route.name}</Text>
                    <Text style={styles.routeCode}>
                      {formatRouteCode(route.id)} | {route.meeting_point_address}
                    </Text>
                  </View>
                  <StatusBadge label={routeBadge.label} type={routeBadge.type} />
                </View>

                <View style={styles.routeStatsRow}>
                  <View style={styles.routeStat}>
                    <Text style={styles.routeStatValue}>{assignedSeats}</Text>
                    <Text style={styles.routeStatLabel}>Seats</Text>
                  </View>
                  <View style={styles.routeStat}>
                    <Text style={styles.routeStatValue}>{route.expected_attendance}</Text>
                    <Text style={styles.routeStatLabel}>Expected</Text>
                  </View>
                  <View style={styles.routeStat}>
                    <Text style={[styles.routeStatValue, routeAlerts.length > 0 && { color: theme.colors.error }]}>
                      {routeAlerts.length}
                    </Text>
                    <Text style={styles.routeStatLabel}>Alerts</Text>
                  </View>
                </View>

                <View style={styles.routeFooter}>
                  <Text style={styles.routeHint}>
                    {route.capacity_gap < 0
                      ? `${Math.abs(route.capacity_gap)} seat capacity gap`
                      : route.pickup_time_window || 'Operational'}
                  </Text>
                  <View style={styles.routeActionButtons}>
                    <TouchableOpacity
                      style={[styles.miniActionButton, { backgroundColor: theme.colors.primary + '20' }]}
                      onPress={(e) => {
                        e.stopPropagation();
                        router.push({ pathname: '/(app)/chat', params: { routeId: route.id } })
                      }}
                      accessibilityLabel={`Open chat for ${route.name}`}
                      accessibilityRole="button"
                      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    >
                      <Ionicons name="chatbubble-outline" size={14} color={theme.colors.primary} />
                      {routeMessages.length > 0 && (
                        <View style={[styles.miniBadge, { backgroundColor: theme.colors.error }]} />
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.viewButton}
                      onPress={() =>
                        router.push({
                          pathname: '/(app)/transportRouteDetail',
                          params: { routeId: route.id },
                        })
                      }
                      accessibilityLabel={`Monitor ${route.name}`}
                      accessibilityRole="button"
                    >
                      <Text style={styles.viewButtonText}>Monitor</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </TouchableOpacity>
            )
          })
        ) : (
          <View style={styles.emptyStateCard}>
            <Ionicons name="bus-outline" size={20} color={theme.colors.textSecondary} />
            <Text style={styles.emptyStateText}>No active routes for the current program.</Text>
          </View>
        )}
      </DashboardSection></TourTarget>
    </ScreenContainer>
  )
}

const createStyles = (theme: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    loader: {
      marginTop: 40,
    },
    queueCard: {
      borderRadius: 18,
      borderWidth: 1,
      padding: 14,
      marginBottom: 12,
    },
    queueHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 8,
      gap: 12,
    },
    queueTitleWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
      gap: 8,
    },
    queueTitle: {
      flex: 1,
      fontSize: 15,
      fontWeight: '700',
      color: theme.colors.text,
    },
    queueSubtitle: {
      fontSize: 12,
      lineHeight: 18,
      color: theme.colors.textSecondary,
      marginBottom: 12,
    },
    queueFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    queueMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flex: 1,
    },
    queueMetaText: {
      fontSize: 12,
      color: theme.colors.textSecondary,
      fontWeight: '500',
    },
    queueActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    actionButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 8,
    },
    replyButton: {
      backgroundColor: theme.colors.textSecondary,
    },
    escalateButton: {
      backgroundColor: theme.colors.error,
    },
    actionButtonText: {
      color: theme.colors.white,
      fontSize: 11,
      fontWeight: '700',
    },
    broadcastCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 14,
      marginBottom: 12,
    },
    broadcastHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 8,
    },
    broadcastTitle: {
      flex: 1,
      fontSize: 14,
      fontWeight: '700',
      color: theme.colors.text,
    },
    broadcastMessage: {
      fontSize: 13,
      lineHeight: 19,
      color: theme.colors.textSecondary,
      marginBottom: 12,
    },
    broadcastFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    broadcastMeta: {
      flex: 1,
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    acknowledgeButton: {
      backgroundColor: theme.colors.warning + '33',
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
    },
    acknowledgeButtonText: {
      color: theme.colors.warning,
      fontSize: 12,
      fontWeight: '700',
    },
    routeCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 14,
      marginBottom: 12,
    },
    routeTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: 12,
      marginBottom: 12,
    },
    routeHeading: {
      flex: 1,
    },
    routeName: {
      fontSize: 15,
      fontWeight: '700',
      color: theme.colors.text,
      marginBottom: 4,
    },
    routeCode: {
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    routeStatsRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 10,
      marginBottom: 12,
    },
    routeStat: {
      flex: 1,
      backgroundColor: theme.colors.background,
      borderRadius: 12,
      paddingVertical: 10,
      alignItems: 'center',
    },
    routeStatValue: {
      fontSize: 16,
      fontWeight: '800',
      color: theme.colors.text,
    },
    routeStatLabel: {
      fontSize: 11,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
    routeFooter: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 12,
    },
    routeHint: {
      flex: 1,
      fontSize: 12,
      color: routeHintColor(theme),
      fontWeight: '600',
    },
    viewButton: {
      backgroundColor: theme.colors.info,
      borderRadius: 10,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    viewButtonText: {
      color: theme.colors.white,
      fontSize: 12,
      fontWeight: '700',
    },
    emptyStateCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 16,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    emptyStateText: {
      flex: 1,
      fontSize: 13,
      color: theme.colors.textSecondary,
    },
    prioritySummary: {
      flexDirection: 'row',
      gap: 10,
      marginBottom: 16,
    },
    priorityCountBox: {
      flex: 1,
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.colors.error + '33',
      padding: 10,
      alignItems: 'center',
    },
    priorityCountValue: {
      fontSize: 18,
      fontWeight: '800',
      color: theme.colors.error,
    },
    priorityCountLabel: {
      fontSize: 10,
      color: theme.colors.textSecondary,
      textTransform: 'uppercase',
      marginTop: 2,
      fontWeight: '600',
    },
    routeActionButtons: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    miniActionButton: {
      width: 34,
      height: 34,
      borderRadius: 10,
      justifyContent: 'center',
      alignItems: 'center',
    },
    miniBadge: {
      position: 'absolute',
      top: 6,
      right: 6,
      width: 8,
      height: 8,
      borderRadius: 4,
      borderWidth: 1.5,
      borderColor: theme.colors.white,
    },
  })

const routeHintColor = (theme: ReturnType<typeof useAppTheme>) =>
  theme.colors.warning

export default DispatcherDashboardScreen
