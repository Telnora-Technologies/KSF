import React, { useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useSelector } from 'react-redux'

import {
  useGetTransportProgramsQuery,
  useGetTransportRoutesByProgramQuery,
  useGetTransportAlertsQuery,
  useGetPendingVehicleRequestsQuery,
  useGetShiftHandoversByProgramQuery,
  useEscalateTransportAlertMutation,
  useAcknowledgeShiftHandoverMutation,
} from '../../src/state/features/apiSlice'
import { RootState } from '../../src/state/store'
import { useAppTheme } from '../../src/theme/useAppTheme'
import { canPerformTransportAction } from '../../src/features/transport/utils/transportPermissions'
import { ScreenContainer } from '../../src/features/shared/components/ScreenContainer'
import { AppHeader } from '../../src/features/shared/components/AppHeader'
import { DashboardSection } from '../../src/features/shared/components/DashboardSection'
import { StatusBadge } from '../../src/features/shared/components/StatusBadge'
import type { TransportAlert, TransportRoute, VehicleRequest, ShiftHandover } from '../../src/types'

// C7e: this screen used to be a fully hardcoded mockup (fake names, fake
// numbers, buttons with no onPress at all) - the owner chose real data over
// an outside AI model (no per-call cost, nothing about your operations sent
// to an outside company). Every count, name and suggestion below comes from
// the same real routes/alerts/vehicle-requests/handovers data the rest of
// Transport already uses - "suggested actions" are plain rules over that
// data, not a model guessing.

type Tab = 'dispatchers' | 'coordinators' | 'handovers'

const formatRelativeTime = (iso?: string) => {
  if (!iso) return 'just now'
  const diffMinutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (diffMinutes < 1) return 'just now'
  if (diffMinutes < 60) return `${diffMinutes} min ago`
  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours} hr ago`
  const diffDays = Math.floor(diffHours / 24)
  return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`
}

const minutesSince = (iso: string) => Math.round((Date.now() - new Date(iso).getTime()) / 60000)

type KeyIssue = {
  kind: 'alert' | 'route'
  title: string
  description: string
  severityLabel: string
  badgeType: 'error' | 'warning' | 'info'
  createdAt: string
  routeId?: number
  alertId?: number
  canEscalate: boolean
}

type SuggestedAction = {
  id: string
  text: string
  icon: keyof typeof Ionicons.glyphMap
  routeId?: number
}

const severityRank = (alert: TransportAlert): number => {
  switch (alert.severity) {
    case 'critical':
      return 4
    case 'high':
      return 3
    case 'medium':
      return 2
    default:
      return 1
  }
}

const AICommandAssistantScreen = () => {
  const theme = useAppTheme()
  const styles = useMemo(() => createStyles(theme), [theme])
  const { user, selectedRole } = useSelector((state: RootState) => state.auth)
  const [activeTab, setActiveTab] = useState<Tab>('dispatchers')

  const canEscalate = canPerformTransportAction(selectedRole || null, 'canEscalateToLead')

  const { data: programs = [] } = useGetTransportProgramsQuery({})
  const activeProgram = useMemo(
    () => programs.find((p) => p.status === 'pickup_active') || programs[0],
    [programs]
  )
  const programId = activeProgram?.id || 0

  const { data: routes = [], isLoading: isLoadingRoutes } = useGetTransportRoutesByProgramQuery(
    programId,
    { skip: !activeProgram }
  )
  const { data: alerts = [], isLoading: isLoadingAlerts } = useGetTransportAlertsQuery(
    { programId, isResolved: false },
    { skip: !activeProgram }
  )
  const { data: pendingVehicleRequests = [] } = useGetPendingVehicleRequestsQuery()
  const { data: handovers = [] } = useGetShiftHandoversByProgramQuery(programId, {
    skip: !activeProgram,
  })

  const [escalateAlert, { isLoading: isEscalating }] = useEscalateTransportAlertMutation()
  const [acknowledgeHandover, { isLoading: isAcknowledging }] = useAcknowledgeShiftHandoverMutation()

  const riskyRoutes = useMemo(
    () => routes.filter((r) => r.capacity_gap < 0).sort((a, b) => a.capacity_gap - b.capacity_gap),
    [routes]
  )
  const pendingHandovers = useMemo(
    () => handovers.filter((h) => h.status === 'pending'),
    [handovers]
  )

  const unresolvedRiskCount = useMemo(() => {
    const keys = new Set<string>()
    riskyRoutes.forEach((r) => keys.add(`route-${r.id}`))
    alerts.forEach((a) => keys.add(`alert-${a.id}`))
    return keys.size
  }, [riskyRoutes, alerts])

  const escalationsCount = useMemo(
    () => alerts.filter((a) => a.status === 'escalated').length,
    [alerts]
  )

  const suggestedActions: SuggestedAction[] = useMemo(() => {
    const actions: SuggestedAction[] = []

    // A route short on seats that nobody has actually asked the Dispatcher
    // for more vehicles for yet.
    riskyRoutes.forEach((route) => {
      const hasPendingRequest = pendingVehicleRequests.some((req) => req.route_id === route.id)
      if (!hasPendingRequest) {
        actions.push({
          id: `route-${route.id}`,
          text: `Request additional vehicles for ${route.name} - short by ${Math.abs(route.capacity_gap)} seat(s).`,
          icon: 'car',
          routeId: route.id,
        })
      }
    })

    // A vehicle request the Dispatcher hasn't fulfilled in a while.
    pendingVehicleRequests.forEach((req: VehicleRequest) => {
      const waitedMinutes = minutesSince(req.created_at)
      if (waitedMinutes >= 15) {
        actions.push({
          id: `request-${req.id}`,
          text: `Follow up on the vehicle request for ${req.route?.name || `Route #${req.route_id}`} - waiting ${waitedMinutes} min.`,
          icon: 'time',
          routeId: req.route_id,
        })
      }
    })

    // A serious alert nobody has escalated yet.
    alerts.forEach((alert) => {
      if ((alert.severity === 'high' || alert.severity === 'critical') && alert.status === 'open') {
        actions.push({
          id: `alert-${alert.id}`,
          text: `Escalate "${alert.title}" to the Transport Leads.`,
          icon: 'warning',
          routeId: alert.route_id,
        })
      }
    })

    // A handover note nobody has acknowledged yet.
    pendingHandovers.forEach((handover) => {
      actions.push({
        id: `handover-${handover.id}`,
        text: `Review the unacknowledged shift handover note for ${activeProgram?.name || 'this program'}.`,
        icon: 'document-text',
      })
    })

    return actions
  }, [riskyRoutes, pendingVehicleRequests, alerts, pendingHandovers, activeProgram])

  const keyIssue: KeyIssue | null = useMemo(() => {
    const openAlerts = alerts
      .filter((a) => a.status !== 'resolved')
      .sort((a, b) => severityRank(b) - severityRank(a) || new Date(a.created_at).getTime() - new Date(b.created_at).getTime())

    if (openAlerts.length > 0) {
      const alert = openAlerts[0]
      return {
        kind: 'alert',
        title: alert.title,
        description: alert.description,
        severityLabel: alert.severity.toUpperCase(),
        badgeType: alert.severity === 'critical' || alert.severity === 'high' ? 'error' : 'warning',
        createdAt: alert.created_at,
        routeId: alert.route_id,
        alertId: alert.id,
        canEscalate: canEscalate && alert.status === 'open',
      }
    }

    if (riskyRoutes.length > 0) {
      const route = riskyRoutes[0]
      return {
        kind: 'route',
        title: `Capacity Shortage: ${route.name}`,
        description: `Route is short ${Math.abs(route.capacity_gap)} seat(s) against expected attendance.`,
        severityLabel: 'CAPACITY GAP',
        badgeType: 'error',
        createdAt: route.updated_at,
        routeId: route.id,
        canEscalate: false,
      }
    }

    return null
  }, [alerts, riskyRoutes, canEscalate])

  const handleEscalateKeyIssue = async () => {
    if (!keyIssue?.alertId) return
    try {
      await escalateAlert(keyIssue.alertId).unwrap()
    } catch (error) {
      console.error('Failed to escalate alert from Command Center:', error)
    }
  }

  const handleMessageAboutIssue = (routeId?: number) => {
    if (!routeId) return
    router.push({ pathname: '/(app)/chat', params: { routeId } })
  }

  const handleAcknowledgeHandover = async (id: number) => {
    try {
      await acknowledgeHandover(id).unwrap()
    } catch (error) {
      console.error('Failed to acknowledge handover:', error)
    }
  }

  const isLoading = (isLoadingRoutes || isLoadingAlerts) && routes.length === 0 && alerts.length === 0

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader
        title="Command Center"
        subtitle={activeProgram?.name || 'Transport Operations'}
        showBackButton
        userAvatar={user?.avatar}
      />

      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <Text style={styles.greetingText}>
          {user?.firstname ? `Hello ${user.firstname}, ` : 'Hello, '}here&apos;s a real status summary for{' '}
          {activeProgram?.name || 'the active program'}.
        </Text>

        {!activeProgram ? (
          <View style={styles.emptyCard}>
            <Ionicons name="information-circle-outline" size={20} color={theme.colors.textSecondary} />
            <Text style={styles.emptyCardText}>No active transport program right now.</Text>
          </View>
        ) : isLoading ? (
          <ActivityIndicator color={theme.colors.primary} style={styles.loader} />
        ) : (
          <>
            <View style={styles.statsRow}>
              <View style={[styles.statBadge, { backgroundColor: '#EF4444' }]}>
                <Text style={styles.statBadgeText}>{unresolvedRiskCount} UNRESOLVED RISK{unresolvedRiskCount === 1 ? '' : 'S'}</Text>
              </View>
              <View style={[styles.statBadge, { backgroundColor: '#10B981' }]}>
                <Text style={styles.statBadgeText}>{suggestedActions.length} SUGGESTED ACTION{suggestedActions.length === 1 ? '' : 'S'}</Text>
              </View>
              <View style={[styles.statBadge, { backgroundColor: '#F59E0B' }]}>
                <Text style={styles.statBadgeText}>{escalationsCount} ESCALATION{escalationsCount === 1 ? '' : 'S'}</Text>
              </View>
            </View>

            {keyIssue && (
              <View style={styles.issueCard}>
                <View style={styles.issueHeader}>
                  <Ionicons name="alert-circle" size={20} color={theme.colors.error} />
                  <Text style={[styles.issueTitle, { color: theme.colors.error }]}>KEY ISSUE</Text>
                </View>
                <Text style={styles.issueSubject}>{keyIssue.title}</Text>
                <View style={styles.tagRow}>
                  <StatusBadge label={keyIssue.severityLabel} type={keyIssue.badgeType} />
                </View>
                <Text style={styles.issueDescription}>{keyIssue.description}</Text>
                <View style={styles.issueMeta}>
                  <Ionicons name="time-outline" size={14} color={theme.colors.textSecondary} />
                  <Text style={styles.issueMetaText}>Raised {formatRelativeTime(keyIssue.createdAt)}</Text>
                </View>

                <View style={styles.bottomButtons}>
                  {keyIssue.canEscalate && (
                    <TouchableOpacity
                      style={styles.notifyButton}
                      disabled={isEscalating}
                      onPress={handleEscalateKeyIssue}
                    >
                      <Ionicons name="notifications" size={18} color="#FFFFFF" />
                      <Text style={styles.buttonText}>Notify Transport Lead</Text>
                    </TouchableOpacity>
                  )}
                  {keyIssue.routeId ? (
                    <TouchableOpacity
                      style={styles.messageButton}
                      onPress={() => handleMessageAboutIssue(keyIssue.routeId)}
                    >
                      <Ionicons name="chatbubble" size={18} color="#FFFFFF" />
                      <Text style={styles.buttonText}>Message About Route</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            )}

            {!keyIssue && (
              <View style={styles.emptyCard}>
                <Ionicons name="checkmark-circle-outline" size={20} color="#16A34A" />
                <Text style={styles.emptyCardText}>Nothing needs attention right now.</Text>
              </View>
            )}

            <DashboardSection title={`Suggested Actions (${suggestedActions.length})`}>
              {suggestedActions.length ? (
                suggestedActions.map((action) => (
                  <TouchableOpacity
                    key={action.id}
                    style={styles.actionCard}
                    onPress={() => action.routeId && handleMessageAboutIssue(action.routeId)}
                  >
                    <View style={styles.actionIconContainer}>
                      <Ionicons name={action.icon} size={16} color={theme.colors.warning} />
                    </View>
                    <Text style={styles.actionText}>{action.text}</Text>
                    {action.routeId ? (
                      <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
                    ) : null}
                  </TouchableOpacity>
                ))
              ) : (
                <View style={styles.emptyCard}>
                  <Ionicons name="checkmark-circle-outline" size={20} color="#16A34A" />
                  <Text style={styles.emptyCardText}>No suggested actions right now.</Text>
                </View>
              )}
            </DashboardSection>

            <View style={styles.tabContainer}>
              {(['dispatchers', 'coordinators', 'handovers'] as Tab[]).map((tab) => (
                <TouchableOpacity
                  key={tab}
                  style={[styles.tab, activeTab === tab && { backgroundColor: theme.colors.primary + '22' }]}
                  onPress={() => setActiveTab(tab)}
                >
                  <Text
                    style={[
                      styles.tabText,
                      { color: activeTab === tab ? theme.colors.primary : theme.colors.textSecondary },
                    ]}
                  >
                    {tab.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {activeTab === 'dispatchers' && (
              <DashboardSection title={`Pending Vehicle Requests (${pendingVehicleRequests.length})`}>
                {pendingVehicleRequests.length ? (
                  pendingVehicleRequests.map((req: VehicleRequest) => (
                    <TouchableOpacity
                      key={req.id}
                      style={styles.rowCard}
                      onPress={() => router.push({ pathname: '/(app)/transportRouteDetail', params: { routeId: req.route_id } })}
                    >
                      <Text style={styles.rowTitle}>{req.route?.name || `Route #${req.route_id}`} needs {req.requested_count} vehicle(s)</Text>
                      <Text style={styles.rowSubtitle}>
                        {req.notes || 'Requested by coordinator'} - waiting {minutesSince(req.created_at)} min
                      </Text>
                    </TouchableOpacity>
                  ))
                ) : (
                  <Text style={styles.emptyTabText}>No pending vehicle requests.</Text>
                )}
              </DashboardSection>
            )}

            {activeTab === 'coordinators' && (
              <DashboardSection title={`Routes At Risk (${riskyRoutes.length})`}>
                {riskyRoutes.length ? (
                  riskyRoutes.map((route: TransportRoute) => (
                    <TouchableOpacity
                      key={route.id}
                      style={styles.rowCard}
                      onPress={() => router.push({ pathname: '/(app)/transportRouteDetail', params: { routeId: route.id } })}
                    >
                      <Text style={styles.rowTitle}>{route.name}</Text>
                      <Text style={styles.rowSubtitle}>Short {Math.abs(route.capacity_gap)} seat(s) - {route.meeting_point_address}</Text>
                    </TouchableOpacity>
                  ))
                ) : (
                  <Text style={styles.emptyTabText}>No routes currently at risk.</Text>
                )}
              </DashboardSection>
            )}

            {activeTab === 'handovers' && (
              <DashboardSection title={`Pending Handovers (${pendingHandovers.length})`}>
                {pendingHandovers.length ? (
                  pendingHandovers.map((handover: ShiftHandover) => {
                    const isMine = user?.id && Number(user.id) === handover.to_user_id
                    return (
                      <View key={handover.id} style={styles.rowCard}>
                        <Text style={styles.rowTitle}>
                          For {handover.to_user ? `${handover.to_user.firstname} ${handover.to_user.lastname}` : 'incoming shift'}
                        </Text>
                        <Text style={styles.rowSubtitle}>{handover.notes}</Text>
                        {isMine && (
                          <TouchableOpacity
                            style={styles.acknowledgeButton}
                            disabled={isAcknowledging}
                            onPress={() => handleAcknowledgeHandover(handover.id)}
                          >
                            <Text style={styles.acknowledgeButtonText}>Acknowledge</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    )
                  })
                ) : (
                  <Text style={styles.emptyTabText}>No pending handover notes.</Text>
                )}
              </DashboardSection>
            )}
          </>
        )}
      </ScrollView>
    </ScreenContainer>
  )
}

const createStyles = (theme: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    container: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32 },
    loader: { marginTop: 40 },
    greetingText: { fontSize: 14, color: theme.colors.textSecondary, lineHeight: 20, marginBottom: 16 },
    statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
    statBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4 },
    statBadgeText: { fontSize: 10, fontWeight: 'bold', color: '#FFFFFF' },
    issueCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 16,
      marginBottom: 20,
    },
    issueHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
    issueTitle: { fontSize: 12, fontWeight: 'bold' },
    issueSubject: { fontSize: 17, fontWeight: 'bold', color: theme.colors.text, marginBottom: 8 },
    tagRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
    issueDescription: { fontSize: 14, color: theme.colors.textSecondary, lineHeight: 20, marginBottom: 12 },
    issueMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 16 },
    issueMetaText: { fontSize: 12, color: theme.colors.textSecondary },
    bottomButtons: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
    notifyButton: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#4338CA',
      paddingVertical: 12,
      borderRadius: 12,
      gap: 8,
      minWidth: 160,
    },
    messageButton: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#059669',
      paddingVertical: 12,
      borderRadius: 12,
      gap: 8,
      minWidth: 160,
    },
    buttonText: { fontSize: 13, fontWeight: 'bold', color: '#FFFFFF' },
    actionCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 12,
      borderRadius: 12,
      marginBottom: 8,
      gap: 12,
    },
    actionIconContainer: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: theme.isDark ? 'rgba(255,255,255,0.08)' : '#F3F4F6',
      justifyContent: 'center',
      alignItems: 'center',
    },
    actionText: { flex: 1, fontSize: 13, color: theme.colors.text, lineHeight: 18 },
    tabContainer: {
      flexDirection: 'row',
      backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6',
      borderRadius: 8,
      padding: 4,
      marginBottom: 16,
    },
    tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 6 },
    tabText: { fontSize: 12, fontWeight: '600' },
    rowCard: {
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: 12,
      padding: 14,
      marginBottom: 10,
    },
    rowTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text, marginBottom: 4 },
    rowSubtitle: { fontSize: 12, color: theme.colors.textSecondary },
    acknowledgeButton: {
      alignSelf: 'flex-start',
      backgroundColor: '#FDE68A',
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
      marginTop: 10,
    },
    acknowledgeButtonText: { color: '#92400E', fontSize: 12, fontWeight: '700' },
    emptyTabText: { fontSize: 13, color: theme.colors.textSecondary, paddingVertical: 8 },
    emptyCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 16,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginBottom: 16,
    },
    emptyCardText: { flex: 1, fontSize: 13, color: theme.colors.textSecondary },
  })

export default AICommandAssistantScreen
