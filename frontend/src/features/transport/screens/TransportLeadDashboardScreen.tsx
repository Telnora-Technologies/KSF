import React, { useCallback, useMemo, useState } from 'react'
import {
  ActivityIndicator,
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
  useGetBroadcastsQuery,
  useGetTransportAlertsQuery,
  useGetTransportProgramsQuery,
  useGetTransportRoutesByProgramQuery,
  useGetTransportShiftsByProgramQuery,
  useUpdateTransportProgramStatusMutation,
} from '../../../state/features/apiSlice'
import { RootState } from '../../../state/store'
import { useAppTheme } from '../../../theme/useAppTheme'
import { AppHeader } from '../../shared/components/AppHeader'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { EmergencyAlertButton } from '../../shared/components/EmergencyAlertButton'
import { TransportProgramStatus } from '../../../types'

const formatRouteCode = (id?: number) => `KSF-${String(id || 0).padStart(4, '0')}`

// Forward-only status progression — the UI should never offer anything but
// the correct next step (the endpoint itself enforces no ordering).
const NEXT_PROGRAM_STATUS: Partial<Record<TransportProgramStatus, TransportProgramStatus>> = {
  planned: 'pickup_active',
  pickup_active: 'return_active',
  return_active: 'closed',
}

const NEXT_PROGRAM_STATUS_LABEL: Partial<Record<TransportProgramStatus, string>> = {
  planned: 'Start Pickup',
  pickup_active: 'Start Return',
  return_active: 'Close Program',
}

const formatTimeAgo = (iso?: string) => {
  if (!iso) return 'Now'
  const diff = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (diff < 60) return `${diff} min ago`
  if (diff < 1440) return `${Math.floor(diff / 60)} hr ago`
  return `${Math.floor(diff / 1440)} day ago`
}

const TransportLeadDashboardScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { user, selectedRole } = useSelector((state: RootState) => state.auth)
  const { isRead } = useNotificationReadStatus()
  const [refreshing, setRefreshing] = useState(false)

  // C18b: was user?.role, not selectedRole - same mistake as C18.
  const canAdvanceProgramStatus = useMemo(() => {
    if (!selectedRole) return false
    return ['transport_lead', 'admin'].includes(selectedRole)
  }, [selectedRole])

  const [updateProgramStatus, { isLoading: isUpdatingProgramStatus }] = useUpdateTransportProgramStatusMutation()
  const [advancingProgramId, setAdvancingProgramId] = useState<number | null>(null)

  const handleAdvanceProgramStatus = useCallback(async (programIdToUpdate: number, nextStatus: TransportProgramStatus) => {
    setAdvancingProgramId(programIdToUpdate)
    try {
      await updateProgramStatus({ id: programIdToUpdate, status: nextStatus }).unwrap()
    } catch (error) {
      console.error('Failed to update program status:', error)
    } finally {
      setAdvancingProgramId(null)
    }
  }, [updateProgramStatus])

  const { data: broadcasts = [] } = useGetBroadcastsQuery()
  const { data: programs = [] } = useGetTransportProgramsQuery({})
  const activeProgram = programs.find((program) => program.status === 'pickup_active') || programs[0]
  const programId = activeProgram?.id || 0

  const {
    data: routes = [],
    isLoading,
    refetch: refetchRoutes,
  } = useGetTransportRoutesByProgramQuery(programId, { skip: !activeProgram })

  const {
    data: alerts = [],
    refetch: refetchAlerts,
  } = useGetTransportAlertsQuery({ programId, isResolved: false }, { skip: !activeProgram })

  const {
    data: shifts = [],
    refetch: refetchShifts,
  } = useGetTransportShiftsByProgramQuery(programId, { skip: !activeProgram })

  // capacity_gap is seats minus confirmed riders (backend:
  // pkg/transport/usecase/transport_usecase.go) — negative means an actual
  // shortage, positive means spare seats. Sort worst shortage first.
  const flaggedRoutes = useMemo(
    () => routes.filter((route) => route.capacity_gap < 0).sort((a, b) => a.capacity_gap - b.capacity_gap),
    [routes]
  )

  const routeCount = routes.length
  const activeRouteCount = routes.filter((route) => route.status === 'active' || route.status === 'loading').length
  const flaggedRouteCount = flaggedRoutes.length

  // C19b: same real, already-fetched alert data this screen has always
  // pulled (with a working refetch wired to pull-to-refresh) - it just never
  // rendered anywhere. Matches the Coordinator Dashboard's own working
  // Alerts section, built from the exact same query.
  const criticalAlerts = alerts.filter((a) => a.severity === 'critical' || a.severity === 'high')

  const unreadBroadcasts = useMemo(
    () => broadcasts.filter((broadcast) => !isRead(String(broadcast.id))).length,
    [broadcasts, isRead]
  )

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([
      refetchRoutes(),
      refetchAlerts(),
      refetchShifts(),
    ])
    setRefreshing(false)
  }, [refetchAlerts, refetchRoutes, refetchShifts])

  const handleResolutionAction = (routeId: number, action: 'split' | 'assign' | 'message') => {
    switch(action) {
      case 'split':
        // Implementation for split
        router.push({ pathname: '/(app)/transportRouteDetail', params: { routeId: String(routeId) } });
        break;
      case 'assign':
        router.push({ pathname: '/(app)/transportVehicleAssignment', params: { routeId: String(routeId) } });
        break;
      case 'message':
        router.push({ pathname: '/(app)/chat', params: { routeId: String(routeId) } });
        break;
    }
  }

  if (isLoading && !routes.length) {
    return (
      <ScreenContainer edges={['top']}>
        <AppHeader title="Transport Lead Dashboard" userAvatar={user?.avatar} />
        <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 40 }} />
      </ScreenContainer>
    )
  }

  return (
    <ScreenContainer
      edges={['top']}
      scrollViewProps={{ refreshControl: <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> }}
    >
      <AppHeader
        title="Transport Lead Dashboard"
        subtitle={activeProgram?.name || 'Transport Command'}
        notificationCount={unreadBroadcasts}
        userAvatar={user?.avatar}
      />

      <EmergencyAlertButton />

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Quick Actions</Text>
        <View style={styles.actionCardsRow}>
          <TouchableOpacity
            style={styles.actionCard}
            onPress={() => router.push('/(app)/transportCreateProgram')}
            accessibilityLabel="Add Program"
            accessibilityRole="button"
          >
            <View style={styles.actionCardIcon}>
              <Ionicons name="add-circle" size={24} color={theme.colors.info} />
            </View>
            <Text style={styles.actionCardTitle}>Add Program</Text>
            <Text style={styles.actionCardDesc}>Create a new transport program</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionCard}
            onPress={() => router.push('/(app)/transportRoutesManagement')}
            accessibilityLabel="Add Route"
            accessibilityRole="button"
          >
            <View style={styles.actionCardIcon}>
              <Ionicons name="git-network" size={24} color={theme.colors.info} />
            </View>
            <Text style={styles.actionCardTitle}>Add Route</Text>
            <Text style={styles.actionCardDesc}>Create a new route for a program</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionCard}
            onPress={() => router.push('/(app)/myLeadership')}
            accessibilityLabel="My Team"
            accessibilityRole="button"
          >
            <View style={styles.actionCardIcon}>
              <Ionicons name="star" size={24} color={theme.colors.info} />
            </View>
            <Text style={styles.actionCardTitle}>My Team</Text>
            <Text style={styles.actionCardDesc}>Lead duties for this operation</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionCard}
            onPress={() => router.push('/(app)/centralMap')}
            accessibilityLabel="Central Map"
            accessibilityRole="button"
          >
            <View style={styles.actionCardIcon}>
              <Ionicons name="map" size={24} color={theme.colors.info} />
            </View>
            <Text style={styles.actionCardTitle}>Central Map</Text>
            <Text style={styles.actionCardDesc}>Live operations map</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionCard}
            onPress={() => router.push('/(app)/transportOperationsLog')}
            accessibilityLabel="Operations Log"
            accessibilityRole="button"
          >
            <View style={styles.actionCardIcon}>
              <Ionicons name="list" size={24} color={theme.colors.info} />
            </View>
            <Text style={styles.actionCardTitle}>Operations Log</Text>
            <Text style={styles.actionCardDesc}>Activity log</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionCard}
            onPress={() => router.push('/(app)/transportShiftRoster')}
            accessibilityLabel="Shift Roster"
            accessibilityRole="button"
          >
            <View style={styles.actionCardIcon}>
              <Ionicons name="calendar" size={24} color={theme.colors.info} />
            </View>
            <Text style={styles.actionCardTitle}>Shift Roster</Text>
            <Text style={styles.actionCardDesc}>On-duty staff</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.section}>
         <Text style={styles.sectionTitle}>Command Resolutions Required ({flaggedRouteCount})</Text>
         {flaggedRoutes.length > 0 ? (
           flaggedRoutes.map(route => (
            <View key={route.id} style={styles.resolutionCard}>
              <View style={styles.resolutionHeader}>
                <View style={styles.resolutionTitleWrap}>
                  <Text style={styles.resolutionRouteName}>{route.name} {formatRouteCode(route.id)}</Text>
                  <View style={styles.criticalBadge}>
                    <Text style={styles.criticalBadgeText}>SHORTAGE: {Math.abs(route.capacity_gap)}</Text>
                  </View>
                </View>
              </View>
              
              <Text style={styles.resolutionSub}>
                {route.expected_attendance} Expected | {route.meeting_point_address}
              </Text>

              <View style={styles.resolutionActions}>
                <TouchableOpacity
                  style={[styles.resolutionBtn, styles.resolutionBtnPrimary]}
                  onPress={() => handleResolutionAction(route.id, 'split')}
                  accessibilityLabel={`Split Route ${route.name}`}
                  accessibilityRole="button"
                >
                  <Ionicons name="git-branch" size={14} color={theme.colors.white} />
                  <Text style={styles.resolutionBtnText}>Split Route</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.resolutionBtn, styles.resolutionBtnSecondary]}
                  onPress={() => handleResolutionAction(route.id, 'assign')}
                  accessibilityLabel={`Add Vehicle to ${route.name}`}
                  accessibilityRole="button"
                >
                  <Ionicons name="bus" size={14} color={theme.colors.info} />
                  <Text style={[styles.resolutionBtnText, { color: theme.colors.info }]}>Add Vehicle</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.resolutionBtn, styles.resolutionBtnOutline]}
                  onPress={() => handleResolutionAction(route.id, 'message')}
                  accessibilityLabel={`Message dispatcher about ${route.name}`}
                  accessibilityRole="button"
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Ionicons name="chatbubble" size={14} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              </View>
            </View>
           ))
         ) : (
           <View style={styles.emptyStateContainer}>
             <Ionicons name="checkmark-done-circle" size={48} color={theme.colors.success} />
             <Text style={styles.emptyStateText}>All routes within capacity</Text>
           </View>
         )}
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>
            Alerts - {criticalAlerts.length} Critical / {alerts.length - criticalAlerts.length} Pending
          </Text>
          <TouchableOpacity
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
            onPress={() => router.push('/(app)/transportAlertsTasks')}
            accessibilityLabel="View All Alerts"
            accessibilityRole="button"
          >
            <Text style={styles.counterText}>View All</Text>
            <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        </View>

        {criticalAlerts.length > 0 ? (
          <View style={styles.alertCard}>
            <View style={styles.alertHeader}>
              <View style={styles.alertHeaderLeft}>
                <Ionicons name="warning" size={18} color={theme.colors.error} />
                <Text style={styles.alertSectionHeading}>{criticalAlerts[0].title}</Text>
              </View>
              <View style={styles.urgentBadge}>
                <Text style={styles.urgentBadgeText}>{criticalAlerts[0].severity.toUpperCase()}</Text>
              </View>
            </View>
            <Text style={styles.priorityRouteSub}>{criticalAlerts[0].description}</Text>
            <View style={styles.actionRow}>
              <Text style={styles.metaLine}>
                {new Date(criticalAlerts[0].created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </Text>
              <TouchableOpacity
                style={[styles.resolutionBtn, styles.resolutionBtnPrimary, { flex: 0, paddingHorizontal: 16 }]}
                onPress={() => router.push('/(app)/transportAlertsTasks')}
                accessibilityLabel="Check Issue"
                accessibilityRole="button"
              >
                <Text style={styles.resolutionBtnText}>Check Issue</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={styles.emptyStateContainer}>
            <Ionicons name="checkmark-done-circle" size={48} color={theme.colors.success} />
            <Text style={styles.emptyStateText}>No critical alerts</Text>
          </View>
        )}
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Programs Overview</Text>
        </View>

        {programs.map((program) => {
          const programRoutes = program.id === programId ? routes : []
          const programIssues = programRoutes.filter((route) => route.capacity_gap < 0).length

          return (
            <View key={program.id} style={styles.programCard}>
              <View style={styles.programRow}>
                <View style={styles.programTitleWrap}>
                  <Ionicons
                    name={program.status === 'pickup_active' ? 'warning' : 'checkmark-circle'}
                    size={16}
                    color={program.status === 'pickup_active' ? theme.colors.warning : theme.colors.success}
                  />
                  <Text style={styles.programTitle}>{program.name}</Text>
                  <Text style={styles.programTime}>{program.pickup_window || program.return_window || 'Today'}</Text>
                </View>
                <View style={[
                  styles.statusPill,
                  program.status === 'pickup_active' ? styles.activePill : styles.plannedPill,
                ]}>
                  <Text style={[
                    styles.statusPillText,
                    program.status === 'pickup_active' ? styles.activePillText : styles.plannedPillText,
                  ]}>
                    {program.status === 'pickup_active' ? 'ACTIVE' : program.status.replace('_', ' ').toUpperCase()}
                  </Text>
                </View>
              </View>

              {programIssues > 0 ? (
                <View style={styles.issueBanner}>
                  <Ionicons name="alert-circle" size={14} color={theme.colors.warning} />
                  <Text style={styles.issueBannerText}>CAPACITY ISSUES</Text>
                </View>
              ) : null}

              <Text style={styles.programMeta}>{programRoutes.length} ROUTES{programIssues ? ' | MULTIPLE SHORTAGES' : ''}</Text>
              <Text style={styles.metaLine}>Last updated {formatTimeAgo(program.updated_at)} | Updated {formatTimeAgo(program.created_at)}</Text>

              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.followButton}
                  onPress={() => router.push('/(app)/chat')}
                  accessibilityLabel={`Follow Up on ${program.name}`}
                  accessibilityRole="button"
                >
                  <Text style={styles.followButtonText}>Follow Up</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.messageButton}
                  onPress={() => router.push('/(app)/chat')}
                  accessibilityLabel={`Message Dispatcher for ${program.name}`}
                  accessibilityRole="button"
                >
                  <Text style={styles.messageButtonText}>Message Dispatcher</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.broadcastButton}
                  onPress={() => router.push('/(app)/broadcast')}
                  accessibilityLabel={`Broadcast about ${program.name}`}
                  accessibilityRole="button"
                >
                  <Text style={styles.broadcastButtonText}>Broadcast</Text>
                </TouchableOpacity>
                {canAdvanceProgramStatus && NEXT_PROGRAM_STATUS[program.status] ? (
                  <TouchableOpacity
                    style={[styles.advanceStatusButton, isUpdatingProgramStatus && advancingProgramId === program.id && { opacity: 0.6 }]}
                    disabled={isUpdatingProgramStatus && advancingProgramId === program.id}
                    onPress={() => handleAdvanceProgramStatus(program.id, NEXT_PROGRAM_STATUS[program.status]!)}
                    accessibilityLabel={
                      isUpdatingProgramStatus && advancingProgramId === program.id
                        ? `Updating ${program.name}`
                        : `${NEXT_PROGRAM_STATUS_LABEL[program.status]} for ${program.name}`
                    }
                    accessibilityRole="button"
                  >
                    <Text style={styles.advanceStatusButtonText}>
                      {isUpdatingProgramStatus && advancingProgramId === program.id
                        ? 'Updating…'
                        : NEXT_PROGRAM_STATUS_LABEL[program.status]}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          )
        })}
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Active Shifts - {routeCount} Routes</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
        </View>

        {routes.slice(0, 5).map((route) => (
          <View key={route.id} style={styles.routeRow}>
            <View style={styles.routeRowInfo}>
              <Text style={styles.routeRowName}>{route.name}</Text>
              <Text style={styles.routeRowMeta}>
                {formatRouteCode(route.id)} {route.meeting_point_address}
              </Text>
              <Text style={styles.routeRowMeta}>
                {route.expected_attendance} Expected · {route.capacity_gap < 0 ? `${Math.abs(route.capacity_gap)} short on seats` : `${route.capacity_gap} spare seats`}
              </Text>
            </View>
            <View style={styles.routeRowActions}>
              <TouchableOpacity
                style={styles.viewButton}
                onPress={() =>
                  router.push({ pathname: '/(app)/transportRouteDetail', params: { routeId: String(route.id) } })
                }
                accessibilityLabel={`View ${route.name}`}
                accessibilityRole="button"
              >
                <Text style={styles.viewButtonText}>View</Text>
              </TouchableOpacity>
              {route.capacity_gap < 0 ? (
                <View style={styles.shortageInlineBadge}>
                  <Text style={styles.shortageInlineBadgeText}>Shortage</Text>
                </View>
              ) : null}
            </View>
          </View>
        ))}
      </View>

      <View style={styles.summaryFooter}>
        <Text style={styles.summaryText}>{activeRouteCount} active</Text>
        <Text style={styles.summaryText}>{flaggedRouteCount} flagged</Text>
        <Text style={styles.summaryText}>{shifts.length} shifts</Text>
      </View>
    </ScreenContainer>
  )
}

const createStyles = (theme: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    section: {
      marginHorizontal: 20,
      marginBottom: 20,
    },
    sectionTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: theme.colors.text,
      marginBottom: 10,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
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
      backgroundColor: theme.colors.info + '20',
      borderColor: theme.colors.info + '60',
    },
    tabChipText: {
      fontSize: 12,
      color: theme.colors.textSecondary,
      fontWeight: '700',
    },
    tabChipTextActive: {
      fontSize: 12,
      color: theme.colors.info,
      fontWeight: '700',
    },
    counterText: {
      fontSize: 12,
      color: theme.colors.textSecondary,
      fontWeight: '700',
    },
    alertCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 14,
      marginBottom: 12,
    },
    alertHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    alertHeaderLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    alertSectionHeading: {
      fontSize: 14,
      fontWeight: '700',
      color: theme.colors.text,
    },
    priorityRoute: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginBottom: 6,
    },
    priorityRouteName: {
      flex: 1,
      fontSize: 15,
      fontWeight: '700',
      color: theme.colors.text,
    },
    urgentBadge: {
      backgroundColor: theme.colors.warning + '30',
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    urgentBadgeText: {
      color: theme.colors.warning,
      fontSize: 10,
      fontWeight: '800',
    },
    priorityRouteSub: {
      fontSize: 13,
      color: theme.colors.error,
      fontWeight: '600',
      marginBottom: 6,
    },
    metaLine: {
      fontSize: 11,
      color: theme.colors.textSecondary,
      marginBottom: 10,
    },
    actionRow: {
      flexDirection: 'row',
      gap: 8,
      flexWrap: 'wrap',
    },
    followButton: {
      backgroundColor: theme.colors.warning + '30',
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 8,
    },
    followButtonText: {
      color: theme.colors.warning,
      fontSize: 11,
      fontWeight: '700',
    },
    messageButton: {
      backgroundColor: theme.colors.primaryDark,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 8,
    },
    messageButtonText: {
      color: theme.colors.white,
      fontSize: 11,
      fontWeight: '700',
    },
    programCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 14,
      marginBottom: 12,
    },
    programRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 10,
      marginBottom: 8,
    },
    programTitleWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flex: 1,
      flexWrap: 'wrap',
    },
    programTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: theme.colors.text,
    },
    programTime: {
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    statusPill: {
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    statusPillText: {
      fontSize: 10,
      fontWeight: '800',
    },
    activePill: { backgroundColor: theme.colors.warning + '30' },
    activePillText: { color: theme.colors.warning },
    plannedPill: { backgroundColor: theme.colors.success + '20' },
    plannedPillText: { color: theme.colors.success },
    issueBanner: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: theme.colors.warning + '20',
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 4,
      marginBottom: 8,
    },
    issueBannerText: {
      color: theme.colors.warning,
      fontSize: 10,
      fontWeight: '800',
    },
    programMeta: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.text,
      marginBottom: 6,
    },
    broadcastButton: {
      backgroundColor: theme.colors.primary,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 8,
    },
    broadcastButtonText: {
      color: theme.colors.white,
      fontSize: 11,
      fontWeight: '700',
    },
    advanceStatusButton: {
      backgroundColor: theme.colors.success,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 8,
    },
    advanceStatusButtonText: {
      color: theme.colors.white,
      fontSize: 11,
      fontWeight: '700',
    },
    routeRow: {
      backgroundColor: theme.colors.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 14,
      marginBottom: 10,
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 12,
    },
    routeRowInfo: { flex: 1 },
    routeRowName: {
      fontSize: 14,
      fontWeight: '700',
      color: theme.colors.text,
      marginBottom: 4,
    },
    routeRowMeta: {
      fontSize: 12,
      color: theme.colors.textSecondary,
      marginBottom: 2,
    },
    routeRowActions: {
      alignItems: 'flex-end',
      gap: 8,
    },
    viewButton: {
      backgroundColor: theme.colors.info,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    viewButtonText: {
      color: theme.colors.white,
      fontSize: 12,
      fontWeight: '700',
    },
    shortageInlineBadge: {
      backgroundColor: theme.colors.warning + '20',
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 5,
    },
    shortageInlineBadgeText: {
      color: theme.colors.warning,
      fontSize: 10,
      fontWeight: '800',
    },
    summaryFooter: {
      marginHorizontal: 20,
      marginBottom: 20,
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    summaryText: {
      fontSize: 12,
      fontWeight: '700',
      color: theme.colors.textSecondary,
    },
    emptyText: {
      color: theme.colors.textSecondary,
      fontSize: 13,
    },
    actionCardsRow: {
      flexDirection: 'row',
      gap: 12,
    },
    actionCard: {
      flex: 1,
      backgroundColor: theme.colors.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 16,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionCardIcon: {
      marginBottom: 10,
    },
    actionCardTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: theme.colors.text,
      textAlign: 'center',
      marginBottom: 4,
    },
    actionCardDesc: {
      fontSize: 11,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    resolutionCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: theme.colors.error + '40',
      padding: 16,
      marginBottom: 12,
      borderLeftWidth: 4,
      borderLeftColor: theme.colors.error,
    },
    resolutionHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
    },
    resolutionTitleWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flex: 1,
    },
    resolutionRouteName: {
      fontSize: 16,
      fontWeight: '800',
      color: theme.colors.text,
    },
    criticalBadge: {
      backgroundColor: theme.colors.error + '20',
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 6,
    },
    criticalBadgeText: {
      color: theme.colors.error,
      fontSize: 10,
      fontWeight: '900',
    },
    resolutionSub: {
      fontSize: 12,
      color: theme.colors.textSecondary,
      marginBottom: 16,
    },
    resolutionActions: {
      flexDirection: 'row',
      gap: 8,
    },
    resolutionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      borderRadius: 10,
      flex: 1,
    },
    resolutionBtnPrimary: {
      backgroundColor: theme.colors.error,
    },
    resolutionBtnSecondary: {
      backgroundColor: theme.colors.info + '20',
    },
    resolutionBtnOutline: {
      backgroundColor: theme.colors.textSecondary + '20',
      flex: 0,
      width: 40,
    },
    resolutionBtnText: {
      color: theme.colors.white,
      fontSize: 12,
      fontWeight: '700',
    },
    emptyStateContainer: {
      alignItems: 'center',
      padding: 30,
      gap: 12,
      backgroundColor: theme.colors.card,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    emptyStateText: {
      color: theme.colors.textSecondary,
      fontSize: 14,
      fontWeight: '600',
    },
  })

export default TransportLeadDashboardScreen
