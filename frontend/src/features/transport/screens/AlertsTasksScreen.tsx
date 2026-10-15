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
import { canPerformTransportAction } from '../utils/transportPermissions'

import {
  useEscalateTransportAlertMutation,
  useGetMyTransportTeamQuery,
  useGetTransportAlertQuery,
  useGetTransportAlertsQuery,
  useGetTransportProgramsQuery,
  useMarkTransportAlertInProgressMutation,
  useResolveTransportAlertMutation,
} from '../../../state/features/apiSlice'
import { RootState } from '../../../state/store'
import type { TransportAlert } from '../../../types'
import { useAppTheme } from '../../../theme/useAppTheme'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { TourTarget } from '../../tutor/TourTarget'
import { AppHeader } from '../../shared/components/AppHeader'
import { StatusBadge } from '../../shared/components/StatusBadge'
import { getDispatcherId } from '../../../utils/transportDispatcher'

type AlertTab = 'pending' | 'resolved'
type LeadFilter = 'critical' | 'warning' | 'all'

const formatRouteCode = (routeId?: number) => `KSF-${String(routeId || 0).padStart(4, '0')}`

const formatTimeAgo = (iso?: string) => {
  if (!iso) return 'Now'
  const diffMins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (diffMins < 60) return `${diffMins} min ago`
  if (diffMins < 1440) return `${Math.floor(diffMins / 60)} hr ago`
  return `${Math.floor(diffMins / 1440)} day ago`
}

const severityRank = (alert: TransportAlert) => {
  if (alert.severity === 'critical' || alert.severity === 'high') return 0
  if (alert.severity === 'medium') return 1
  return 2
}

const AlertsTasksScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { selectedRole, user } = useSelector((state: RootState) => state.auth)
  // What the server lets this role do with an alert (a Coordinator can do neither).
  const canResolve = canPerformTransportAction(selectedRole || null, 'canResolveAlerts')
  const canEscalate = canPerformTransportAction(selectedRole || null, 'canEscalateToLead')
  const { id: focusedIdParam } = useLocalSearchParams<{ id?: string }>()
  const [activeTab, setActiveTab] = useState<AlertTab>('pending')
  const [leadFilter, setLeadFilter] = useState<LeadFilter>('critical')
  const [refreshing, setRefreshing] = useState(false)
  const [resolvingAlertId, setResolvingAlertId] = useState<number | null>(null)
  const [resolveNote, setResolveNote] = useState('')

  const { data: programs = [] } = useGetTransportProgramsQuery({})
  const { data: team = [] } = useGetMyTransportTeamQuery()
  // The program being run: still in pickup, or - once the Lead taps Start Return - in return.
  // This used to look at pickup programs only, so every one of these screens went blank
  // the moment the Lead started the return.
  const activeProgram = programs.find((p) => p.status === 'pickup_active') || programs.find((p) => p.status === 'return_active')
  const programId = activeProgram?.id || 0

  const {
    data: alerts = [],
    isLoading,
    refetch,
  } = useGetTransportAlertsQuery(
    { programId, isResolved: activeTab === 'resolved' },
    { skip: !activeProgram }
  )

  // B13b: an escalation notification always points at a specific alert, and
  // only ever goes to a Transport Lead (see notifyTransportLeads) - but that
  // alert might belong to a different program than whichever one happens to
  // be "active" right now, so it wouldn't show up in the list query above.
  // Fetched independently, by id, so the notification always lands on the
  // real alert regardless of program/tab filtering.
  const focusedAlertId = focusedIdParam ? Number(focusedIdParam) : undefined
  const { data: focusedAlert } = useGetTransportAlertQuery(focusedAlertId as number, { skip: !focusedAlertId })

  const [markInProgress] = useMarkTransportAlertInProgressMutation()
  const [escalateAlert] = useEscalateTransportAlertMutation()
  const [resolveAlert] = useResolveTransportAlertMutation()

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await refetch()
    setRefreshing(false)
  }, [refetch])

  const sortedAlerts = useMemo(
    () =>
      [...alerts].sort((a, b) => {
        const diff = severityRank(a) - severityRank(b)
        if (diff !== 0) return diff
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      }),
    [alerts]
  )

  const handleMarkInProgress = useCallback(
    async (alertId: number) => {
      try {
        await markInProgress(alertId).unwrap()
      } catch (error) {
        Alert.alert('Could not update the alert', (error as any)?.data?.message || 'Please try again.')
      }
    },
    [markInProgress]
  )

  const handleEscalate = useCallback(
    async (alertId: number) => {
      try {
        await escalateAlert(alertId).unwrap()
      } catch (error) {
        Alert.alert('Could not escalate', (error as any)?.data?.message || 'Please try again.')
      }
    },
    [escalateAlert]
  )

  const handleResolve = useCallback(async () => {
    if (resolvingAlertId === null || !resolveNote.trim()) return
    try {
      await resolveAlert({ alertId: resolvingAlertId, payload: { resolution_notes: resolveNote.trim() } }).unwrap()
      setResolvingAlertId(null)
      setResolveNote('')
    } catch (error) {
      Alert.alert('Could not resolve the alert', (error as any)?.data?.message || 'Please try again.')
    }
  }, [resolveAlert, resolvingAlertId, resolveNote])

  if (isLoading && !alerts.length) {
    return (
      <ScreenContainer edges={['top']} scrollable={false}>
        <AppHeader title="Alerts & Tasks" showBackButton userAvatar={user?.avatar} />
        <View style={styles.centerState}>
          <ActivityIndicator color={theme.colors.primary} size="large" />
        </View>
      </ScreenContainer>
    )
  }

  if (selectedRole === 'transport_lead') {
    const visibleAlerts = sortedAlerts.filter((alert) => {
      if (leadFilter === 'all') return true
      if (leadFilter === 'critical') return severityRank(alert) === 0
      return severityRank(alert) > 0
    })

    return (
      <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Alerts & Tasks" showBackButton userAvatar={user?.avatar} />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        keyboardShouldPersistTaps="handled"
      >
        {focusedAlert && (
          <View style={[styles.criticalCard, { marginBottom: 4 }]}>
            <View style={styles.criticalTop}>
              <StatusBadge label="ESCALATED TO YOU" type="error" />
              <Text style={styles.criticalRoute}>
                {focusedAlert.title} {focusedAlert.route_id ? formatRouteCode(focusedAlert.route_id) : ''}
              </Text>
            </View>
            <Text style={styles.alertDescription}>{focusedAlert.description}</Text>
            <Text style={styles.alertMeta}>Updated {formatTimeAgo(focusedAlert.updated_at || focusedAlert.created_at)}</Text>
            {!focusedAlert.is_resolved && (
              <View style={styles.actionRow}>
                {focusedAlert.status !== 'in_progress' && (
                  <TouchableOpacity
                    style={[styles.actionButton, styles.progressButton]}
                    onPress={() => handleMarkInProgress(focusedAlert.id)}
                    accessibilityLabel={`Mark ${focusedAlert.title} in progress`}
                    accessibilityRole="button"
                  >
                    <Text style={styles.actionButtonText}>In Progress</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={[styles.actionButton, styles.progressButton]}
                  onPress={() => setResolvingAlertId(focusedAlert.id)}
                  accessibilityLabel={`Resolve ${focusedAlert.title}`}
                  accessibilityRole="button"
                >
                  <Text style={styles.actionButtonText}>Resolve</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}

        <View style={styles.leadTabs}>
          {(['critical', 'warning', 'all'] as LeadFilter[]).map((filter) => (
            <TouchableOpacity
              key={filter}
              style={[styles.leadTab, leadFilter === filter && styles.leadTabActive]}
              onPress={() => setLeadFilter(filter)}
              accessibilityLabel={`Filter: ${filter.toUpperCase()}`}
              accessibilityRole="button"
            >
              <Text style={[styles.leadTabText, leadFilter === filter && styles.leadTabTextActive]}>
                {filter.toUpperCase()}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.commandSummary}>
          <Text style={styles.commandSummaryTitle}>
            {visibleAlerts.length} Alerts ({visibleAlerts.filter((alert) => alert.status === 'escalated').length} Escalated)
          </Text>
          <Text style={styles.commandSummaryMeta}>Updated {formatTimeAgo(visibleAlerts[0]?.updated_at || visibleAlerts[0]?.created_at)}</Text>
        </View>

        <View style={styles.commandList}>
          {visibleAlerts.map((alert) => {
            const statusLabel =
              alert.status === 'escalated' ? 'ESCALATED' :
              alert.status === 'in_progress' ? 'IN PROGRESS' :
              alert.status === 'resolved' ? 'RESOLVED' : 'NEW'
            const statusType: 'error' | 'warning' | 'info' =
              alert.status === 'escalated' ? 'error' :
              alert.status === 'in_progress' ? 'warning' :
              'info'

            return (
              <View key={alert.id} style={styles.commandItem}>
                <View style={styles.commandItemHeader}>
                  <Text style={styles.commandItemTitle}>
                    {alert.title} {alert.route_id ? formatRouteCode(alert.route_id) : ''}
                  </Text>
                  <StatusBadge label={statusLabel} type={statusType} />
                </View>
                <Text style={styles.commandItemBody}>{alert.description}</Text>
                <Text style={styles.commandItemMeta}>Updated {formatTimeAgo(alert.updated_at || alert.created_at)}</Text>
              </View>
            )
          })}
        </View>

        <View style={styles.bottomActionRow}>
          <TouchableOpacity
            style={styles.bottomActionButton}
            onPress={() => {
              const dispatcherId = getDispatcherId(team, activeProgram);
              router.push({ pathname: '/(app)/chat', params: dispatcherId ? { startUserId: String(dispatcherId) } : {} });
            }}
            accessibilityLabel="Message Dispatcher"
            accessibilityRole="button"
          >
            <Text style={styles.bottomActionText}>Message Dispatcher</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.bottomActionButton, styles.bottomActionPrimary]}
            onPress={() => router.push('/(app)/broadcast')}
            accessibilityLabel="Broadcast Instruction"
            accessibilityRole="button"
          >
            <Text style={styles.bottomActionText}>Broadcast Instruction</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.bottomActionButton, styles.bottomActionDanger]}
            onPress={() => visibleAlerts[0] && handleEscalate(visibleAlerts[0].id)}
            accessibilityLabel={visibleAlerts[0] ? `Escalate ${visibleAlerts[0].title}` : 'Escalate'}
            accessibilityRole="button"
          >
            <Text style={styles.bottomActionText}>Escalate</Text>
          </TouchableOpacity>
        </View>

        <Modal visible={resolvingAlertId !== null} transparent animationType="fade" onRequestClose={() => setResolvingAlertId(null)}>
          <View style={styles.resolveModalOverlay}>
            <View style={styles.resolveModalCard}>
              <Text style={styles.resolveModalTitle}>Resolve Alert</Text>
              <TextInput
                style={styles.resolveModalInput}
                placeholder="Resolution note (required)..."
                placeholderTextColor={theme.colors.textSecondary}
                value={resolveNote}
                onChangeText={setResolveNote}
                multiline
              />
              <View style={styles.resolveModalActions}>
                <TouchableOpacity
                  style={styles.resolveModalCancel}
                  onPress={() => {
                    setResolvingAlertId(null)
                    setResolveNote('')
                  }}
                  accessibilityLabel="Cancel resolving alert"
                  accessibilityRole="button"
                >
                  <Text style={styles.resolveModalCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.resolveModalConfirm, !resolveNote.trim() && { opacity: 0.5 }]}
                  disabled={!resolveNote.trim()}
                  onPress={handleResolve}
                  accessibilityLabel="Confirm resolve alert"
                  accessibilityRole="button"
                >
                  <Text style={styles.resolveModalConfirmText}>Resolve</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </ScrollView>
      </ScreenContainer>
    )
  }

  const criticalAlerts = sortedAlerts.filter((alert) => severityRank(alert) === 0)
  const standardGroups = Array.from(
    sortedAlerts
      .filter((alert) => severityRank(alert) > 0)
      .reduce((map, alert) => {
        const key = `${alert.route_id || 0}`
        map.set(key, [...(map.get(key) || []), alert])
        return map
      }, new Map<string, TransportAlert[]>())
      .entries()
  ).map(([routeId, items]) => ({
    routeId: Number(routeId),
    items,
    latest: items[0],
  }))

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
    <AppHeader title="Alerts & Tasks" showBackButton userAvatar={user?.avatar} />
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      keyboardShouldPersistTaps="handled"
    >
      <TourTarget id="trn.alerts_list"><View style={styles.tabRow}>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'pending' && styles.tabButtonActive]}
          onPress={() => setActiveTab('pending')}
          accessibilityLabel="Pending alerts tab"
          accessibilityRole="button"
        >
          <Text style={[styles.tabText, activeTab === 'pending' && styles.tabTextActive]}>Pending</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'resolved' && styles.tabButtonActive]}
          onPress={() => setActiveTab('resolved')}
          accessibilityLabel="Resolved alerts tab"
          accessibilityRole="button"
        >
          <Text style={[styles.tabText, activeTab === 'resolved' && styles.tabTextActive]}>Resolved</Text>
        </TouchableOpacity>
      </View></TourTarget>

      {activeTab === 'pending' ? (
        <>
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Critical Alerts - {criticalAlerts.length}</Text>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
            </View>

            {criticalAlerts.length ? (
              criticalAlerts.slice(0, 2).map((alert) => (
                <View key={alert.id} style={styles.criticalCard}>
                  <View style={styles.criticalTop}>
                    <StatusBadge label="URGENT" type="error" />
                    <Text style={styles.criticalRoute}>
                      {formatRouteCode(alert.route_id)} {alert.title}
                    </Text>
                    <StatusBadge label="SHORTAGE" type="warning" />
                  </View>
                  <Text style={styles.alertDescription}>{alert.description}</Text>
                  <Text style={styles.alertMeta}>Coordinator update | {formatTimeAgo(alert.created_at)}</Text>
                  <View style={styles.actionRow}>
                    {canResolve && alert.status !== 'in_progress' && (
                    <TouchableOpacity
                      style={[styles.actionButton, styles.progressButton]}
                      onPress={() => handleMarkInProgress(alert.id)}
                      accessibilityLabel={`Mark ${alert.title} in progress`}
                      accessibilityRole="button"
                    >
                      <Text style={styles.actionButtonText}>In Progress</Text>
                    </TouchableOpacity>
                    )}
                    {canEscalate && alert.status !== 'escalated' && (
                    <TouchableOpacity
                      style={[styles.actionButton, styles.escalateButton]}
                      onPress={() => handleEscalate(alert.id)}
                      accessibilityLabel={`Escalate ${alert.title}`}
                      accessibilityRole="button"
                    >
                      <Text style={styles.actionButtonText}>Escalate</Text>
                    </TouchableOpacity>
                    )}
                    {canResolve && (
                    <TourTarget id="trn.alert_resolve"><TouchableOpacity
                      style={[styles.actionButton, styles.progressButton]}
                      onPress={() => setResolvingAlertId(alert.id)}
                      accessibilityLabel={`Resolve ${alert.title}`}
                      accessibilityRole="button"
                    >
                      <Text style={styles.actionButtonText}>Resolve</Text>
                    </TouchableOpacity></TourTarget>
                    )}
                    {!!alert.route_id && (
                    <TouchableOpacity
                      style={[styles.actionButton, styles.linkButton]}
                      onPress={() =>
                        router.push({
                          pathname: '/(app)/transportRouteDetail',
                          params: { routeId: String(alert.route_id || 0) },
                        })
                      }
                      accessibilityLabel="View all critical alerts"
                      accessibilityRole="button"
                    >
                      <Text style={styles.linkButtonText}>View All Critical</Text>
                    </TouchableOpacity>
                    )}
                  </View>
                </View>
              ))
            ) : (
              <Text style={styles.emptyText}>No critical alerts.</Text>
            )}
          </View>

          {standardGroups.map((group, index) => (
            <View key={`${group.routeId}-${index}`} style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Standard Alerts - {group.items.length}</Text>
                <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
              </View>
              {group.items.slice(0, 2).map((alert) => (
                <View key={alert.id} style={styles.standardCard}>
                  <Text style={styles.standardTitle}>{alert.title} {formatRouteCode(alert.route_id)}</Text>
                  <Text style={styles.standardSubtitle}>{alert.description}</Text>
                  <Text style={styles.alertMeta}>Updated {formatTimeAgo(alert.created_at)}</Text>
                </View>
              ))}
              <View style={styles.standardFooter}>
                <TouchableOpacity
                  style={styles.routeActionButton}
                  onPress={() =>
                    router.push({
                      pathname: '/(app)/transportRouteDetail',
                      params: { routeId: String(group.latest?.route_id || 0) },
                    })
                  }
                  accessibilityLabel={`${group.latest?.title.includes('Delayed') ? 'Proceed to route' : 'View route'} ${formatRouteCode(group.latest?.route_id)}`}
                  accessibilityRole="button"
                >
                  <Text style={styles.routeActionButtonText}>
                    {group.latest?.title.includes('Delayed') ? 'Proceed to Route' : 'View Route'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </>
      ) : (
        <View style={styles.sectionCard}>
          {sortedAlerts.length ? (
            sortedAlerts.map((alert) => (
              <View key={alert.id} style={styles.resolvedCard}>
                <Text style={styles.standardTitle}>{formatRouteCode(alert.route_id)} {alert.title}</Text>
                <Text style={styles.standardSubtitle}>{alert.description}</Text>
                <Text style={styles.alertMeta}>Resolved {formatTimeAgo(alert.resolved_at || alert.updated_at)}</Text>
              </View>
            ))
          ) : (
            <Text style={styles.emptyText}>No resolved alerts.</Text>
          )}
        </View>
      )}

      <Modal visible={resolvingAlertId !== null} transparent animationType="fade" onRequestClose={() => setResolvingAlertId(null)}>
        <View style={styles.resolveModalOverlay}>
          <View style={styles.resolveModalCard}>
            <Text style={styles.resolveModalTitle}>Resolve Alert</Text>
            <TextInput
              style={styles.resolveModalInput}
              placeholder="Resolution note (required)..."
              placeholderTextColor={theme.colors.textSecondary}
              value={resolveNote}
              onChangeText={setResolveNote}
              multiline
            />
            <View style={styles.resolveModalActions}>
              <TouchableOpacity
                style={styles.resolveModalCancel}
                onPress={() => {
                  setResolvingAlertId(null)
                  setResolveNote('')
                }}
                accessibilityLabel="Cancel resolving alert"
                accessibilityRole="button"
              >
                <Text style={styles.resolveModalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.resolveModalConfirm, !resolveNote.trim() && { opacity: 0.5 }]}
                disabled={!resolveNote.trim()}
                onPress={handleResolve}
                accessibilityLabel="Confirm resolve alert"
                accessibilityRole="button"
              >
                <Text style={styles.resolveModalConfirmText}>Resolve</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
    </ScreenContainer>
  )
}

const createStyles = (theme: ReturnType<typeof useAppTheme>) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: 16, paddingBottom: 32, gap: 12 },
  centerState: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.background },
  leadTabs: { flexDirection: 'row', gap: 8 },
  leadTab: { flex: 1, paddingVertical: 9, borderRadius: 8, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center' },
  leadTabActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  leadTabText: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  leadTabTextActive: { color: theme.colors.white },
  commandSummary: { backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, padding: 14, gap: 4 },
  commandSummaryTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  commandSummaryMeta: { fontSize: 11, color: theme.colors.textSecondary },
  commandList: { gap: 10 },
  commandItem: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 12, gap: 6 },
  commandItemHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  commandItemTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: theme.colors.text },
  commandItemBody: { fontSize: 12, color: theme.colors.textSecondary, lineHeight: 17 },
  commandItemMeta: { fontSize: 11, color: theme.colors.textSecondary },
  bottomActionRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  bottomActionButton: { flex: 1, minWidth: 96, backgroundColor: theme.colors.primary, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  bottomActionPrimary: { backgroundColor: theme.colors.primaryDark },
  bottomActionDanger: { backgroundColor: theme.colors.error },
  bottomActionText: { color: theme.colors.white, fontSize: 11, fontWeight: '700' },
  tabRow: { flexDirection: 'row', gap: 8 },
  tabButton: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  tabButtonActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  tabText: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  tabTextActive: { color: theme.colors.white },
  sectionCard: { backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, padding: 14, gap: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  criticalCard: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.error, padding: 12, gap: 8 },
  criticalTop: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  criticalRoute: { flex: 1, fontSize: 13, fontWeight: '700', color: theme.colors.error },
  alertDescription: { fontSize: 13, lineHeight: 18, color: theme.colors.text },
  alertMeta: { fontSize: 11, color: theme.colors.textSecondary },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionButton: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  progressButton: { backgroundColor: theme.colors.primary },
  escalateButton: { backgroundColor: theme.colors.error },
  actionButtonText: { color: theme.colors.white, fontSize: 11, fontWeight: '700' },
  linkButton: { backgroundColor: theme.colors.card },
  linkButtonText: { color: theme.colors.text, fontSize: 11, fontWeight: '700' },
  standardCard: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 12, gap: 4 },
  standardTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  standardSubtitle: { fontSize: 12, color: theme.colors.textSecondary, lineHeight: 17 },
  standardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  routeActionButton: { backgroundColor: theme.colors.success, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  routeActionButtonText: { color: theme.colors.white, fontSize: 11, fontWeight: '700' },
  resolvedCard: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.colors.border, gap: 4 },
  emptyText: { fontSize: 13, color: theme.colors.textSecondary },
  resolveModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  resolveModalCard: { width: '100%', maxWidth: 420, backgroundColor: theme.colors.card, borderRadius: 16, padding: 20, gap: 12 },
  resolveModalTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  resolveModalInput: { minHeight: 80, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, padding: 12, color: theme.colors.text, textAlignVertical: 'top' },
  resolveModalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  resolveModalCancel: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },
  resolveModalCancelText: { color: theme.colors.textSecondary, fontWeight: '600', fontSize: 13 },
  resolveModalConfirm: { backgroundColor: theme.colors.success, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 },
  resolveModalConfirmText: { color: theme.colors.white, fontWeight: '700', fontSize: 13 },
})

export default AlertsTasksScreen
