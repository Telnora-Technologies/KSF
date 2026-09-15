import React, { useCallback, useMemo, useState } from 'react'
import {
  ActivityIndicator,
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
import { router } from 'expo-router'
import { useSelector } from 'react-redux'

import {
  useEscalateTransportAlertMutation,
  useGetTransportAlertsQuery,
  useGetTransportProgramsQuery,
  useMarkTransportAlertInProgressMutation,
  useResolveTransportAlertMutation,
} from '../../../state/features/apiSlice'
import { RootState } from '../../../state/store'
import type { TransportAlert } from '../../../types'
import { useAppTheme } from '../../../theme/useAppTheme'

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
  const { selectedRole } = useSelector((state: RootState) => state.auth)
  const [activeTab, setActiveTab] = useState<AlertTab>('pending')
  const [leadFilter, setLeadFilter] = useState<LeadFilter>('critical')
  const [refreshing, setRefreshing] = useState(false)
  const [resolvingAlertId, setResolvingAlertId] = useState<number | null>(null)
  const [resolveNote, setResolveNote] = useState('')

  const { data: programs = [] } = useGetTransportProgramsQuery({ status: 'pickup_active' })
  const activeProgram = programs[0]
  const programId = activeProgram?.id || 0

  const {
    data: alerts = [],
    isLoading,
    refetch,
  } = useGetTransportAlertsQuery(
    { programId, isResolved: activeTab === 'resolved' },
    { skip: !activeProgram }
  )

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
        console.error('Failed to mark alert in progress:', error)
      }
    },
    [markInProgress]
  )

  const handleEscalate = useCallback(
    async (alertId: number) => {
      try {
        await escalateAlert(alertId).unwrap()
      } catch (error) {
        console.error('Failed to escalate alert:', error)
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
      console.error('Failed to resolve alert:', error)
    }
  }, [resolveAlert, resolvingAlertId, resolveNote])

  if (isLoading && !alerts.length) {
    return (
      <View style={styles.centerState}>
        <ActivityIndicator color={theme.colors.primary} size="large" />
      </View>
    )
  }

  if (selectedRole === 'transport_lead') {
    const visibleAlerts = sortedAlerts.filter((alert) => {
      if (leadFilter === 'all') return true
      if (leadFilter === 'critical') return severityRank(alert) === 0
      return severityRank(alert) > 0
    })

    return (
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.leadTabs}>
          {(['critical', 'warning', 'all'] as LeadFilter[]).map((filter) => (
            <TouchableOpacity
              key={filter}
              style={[styles.leadTab, leadFilter === filter && styles.leadTabActive]}
              onPress={() => setLeadFilter(filter)}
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
            const statusStyle =
              alert.status === 'escalated' ? styles.escalatedStatus :
              alert.status === 'in_progress' ? styles.progressStatus :
              styles.newStatus

            return (
              <View key={alert.id} style={styles.commandItem}>
                <View style={styles.commandItemHeader}>
                  <Text style={styles.commandItemTitle}>
                    {alert.title} {alert.route_id ? formatRouteCode(alert.route_id) : ''}
                  </Text>
                  <View style={[styles.commandStatusBadge, statusStyle]}>
                    <Text style={[styles.commandStatusText, statusStyle === styles.escalatedStatus ? styles.escalatedText : statusStyle === styles.progressStatus ? styles.progressText : styles.newText]}>
                      {statusLabel}
                    </Text>
                  </View>
                </View>
                <Text style={styles.commandItemBody}>{alert.description}</Text>
                <Text style={styles.commandItemMeta}>Updated {formatTimeAgo(alert.updated_at || alert.created_at)}</Text>
              </View>
            )
          })}
        </View>

        <View style={styles.bottomActionRow}>
          <TouchableOpacity style={styles.bottomActionButton} onPress={() => router.push('/(app)/chat')}>
            <Text style={styles.bottomActionText}>Message Dispatcher</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.bottomActionButton, styles.bottomActionPrimary]} onPress={() => router.push('/(app)/broadcast')}>
            <Text style={styles.bottomActionText}>Broadcast Instruction</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.bottomActionButton, styles.bottomActionDanger]}
            onPress={() => visibleAlerts[0] && handleEscalate(visibleAlerts[0].id)}
          >
            <Text style={styles.bottomActionText}>Escalate</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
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
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <View style={styles.tabRow}>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'pending' && styles.tabButtonActive]}
          onPress={() => setActiveTab('pending')}
        >
          <Text style={[styles.tabText, activeTab === 'pending' && styles.tabTextActive]}>Pending</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'resolved' && styles.tabButtonActive]}
          onPress={() => setActiveTab('resolved')}
        >
          <Text style={[styles.tabText, activeTab === 'resolved' && styles.tabTextActive]}>Resolved</Text>
        </TouchableOpacity>
      </View>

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
                    <View style={styles.criticalTag}>
                      <Text style={styles.criticalTagText}>URGENT</Text>
                    </View>
                    <Text style={styles.criticalRoute}>
                      {formatRouteCode(alert.route_id)} {alert.title}
                    </Text>
                    <View style={styles.shortagePill}>
                      <Text style={styles.shortagePillText}>SHORTAGE</Text>
                    </View>
                  </View>
                  <Text style={styles.alertDescription}>{alert.description}</Text>
                  <Text style={styles.alertMeta}>Coordinator update | {formatTimeAgo(alert.created_at)}</Text>
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={[styles.actionButton, styles.progressButton]}
                      onPress={() => handleMarkInProgress(alert.id)}
                    >
                      <Text style={styles.actionButtonText}>In Progress</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionButton, styles.escalateButton]}
                      onPress={() => handleEscalate(alert.id)}
                    >
                      <Text style={styles.actionButtonText}>Escalate</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionButton, styles.progressButton]}
                      onPress={() => setResolvingAlertId(alert.id)}
                    >
                      <Text style={styles.actionButtonText}>Resolve</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionButton, styles.linkButton]}
                      onPress={() =>
                        router.push({
                          pathname: '/(app)/transportRouteDetail',
                          params: { routeId: String(alert.route_id || 0) },
                        })
                      }
                    >
                      <Text style={styles.linkButtonText}>View All Critical</Text>
                    </TouchableOpacity>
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
              >
                <Text style={styles.resolveModalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.resolveModalConfirm, !resolveNote.trim() && { opacity: 0.5 }]}
                disabled={!resolveNote.trim()}
                onPress={handleResolve}
              >
                <Text style={styles.resolveModalConfirmText}>Resolve</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  )
}

const createStyles = (theme: ReturnType<typeof useAppTheme>) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: 16, paddingBottom: 32, gap: 12 },
  centerState: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.background },
  leadTabs: { flexDirection: 'row', gap: 8 },
  leadTab: { flex: 1, paddingVertical: 9, borderRadius: 8, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center' },
  leadTabActive: { backgroundColor: '#FCE7F3', borderColor: '#F9A8D4' },
  leadTabText: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  leadTabTextActive: { color: '#BE185D' },
  commandSummary: { backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, padding: 14, gap: 4 },
  commandSummaryTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  commandSummaryMeta: { fontSize: 11, color: theme.colors.textSecondary },
  commandList: { gap: 10 },
  commandItem: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 12, gap: 6 },
  commandItemHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  commandItemTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: theme.colors.text },
  commandStatusBadge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  commandStatusText: { fontSize: 10, fontWeight: '800' },
  escalatedStatus: { backgroundColor: '#FEE2E2' },
  escalatedText: { color: '#B91C1C' },
  progressStatus: { backgroundColor: '#FEF3C7' },
  progressText: { color: '#92400E' },
  newStatus: { backgroundColor: '#DBEAFE' },
  newText: { color: '#1D4ED8' },
  commandItemBody: { fontSize: 12, color: theme.colors.textSecondary, lineHeight: 17 },
  commandItemMeta: { fontSize: 11, color: theme.colors.textSecondary },
  bottomActionRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  bottomActionButton: { flex: 1, minWidth: 96, backgroundColor: '#4338CA', borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  bottomActionPrimary: { backgroundColor: '#4F46E5' },
  bottomActionDanger: { backgroundColor: '#DC2626' },
  bottomActionText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  tabRow: { flexDirection: 'row', gap: 8 },
  tabButton: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  tabButtonActive: { backgroundColor: '#DBEAFE', borderColor: '#93C5FD' },
  tabText: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  tabTextActive: { color: '#1D4ED8' },
  sectionCard: { backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, padding: 14, gap: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  criticalCard: { backgroundColor: '#FEF2F2', borderRadius: 14, borderWidth: 1, borderColor: '#FECACA', padding: 12, gap: 8 },
  criticalTop: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  criticalTag: { backgroundColor: '#DC2626', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  criticalTagText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  criticalRoute: { flex: 1, fontSize: 13, fontWeight: '700', color: '#991B1B' },
  shortagePill: { backgroundColor: '#FDE68A', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  shortagePillText: { color: '#92400E', fontSize: 10, fontWeight: '800' },
  alertDescription: { fontSize: 13, lineHeight: 18, color: theme.colors.text },
  alertMeta: { fontSize: 11, color: theme.colors.textSecondary },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionButton: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  progressButton: { backgroundColor: '#2563EB' },
  escalateButton: { backgroundColor: '#DC2626' },
  actionButtonText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  linkButton: { backgroundColor: '#F3F4F6' },
  linkButtonText: { color: '#7C2D12', fontSize: 11, fontWeight: '700' },
  standardCard: { backgroundColor: theme.isDark ? '#111827' : '#F8FAFC', borderRadius: 12, padding: 12, gap: 4 },
  standardTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  standardSubtitle: { fontSize: 12, color: theme.colors.textSecondary, lineHeight: 17 },
  standardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  routeActionButton: { backgroundColor: '#D1FAE5', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  routeActionButtonText: { color: '#065F46', fontSize: 11, fontWeight: '700' },
  resolvedCard: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.colors.border, gap: 4 },
  emptyText: { fontSize: 13, color: theme.colors.textSecondary },
  resolveModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  resolveModalCard: { width: '100%', maxWidth: 420, backgroundColor: theme.colors.card, borderRadius: 16, padding: 20, gap: 12 },
  resolveModalTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  resolveModalInput: { minHeight: 80, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, padding: 12, color: theme.colors.text, textAlignVertical: 'top' },
  resolveModalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  resolveModalCancel: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },
  resolveModalCancelText: { color: theme.colors.textSecondary, fontWeight: '600', fontSize: 13 },
  resolveModalConfirm: { backgroundColor: '#065F46', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 },
  resolveModalConfirmText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
})

export default AlertsTasksScreen
