import React, { useCallback, useMemo, useState } from 'react'
import {
  ActivityIndicator,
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
  useGetMyTransportTeamQuery,
  useGetTransportOperationsLogQuery,
  useGetTransportProgramsQuery,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'
import { RootState } from '../../../state/store'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { TourTarget } from '../../tutor/TourTarget'
import { AppHeader } from '../../shared/components/AppHeader'
import { StatusBadge } from '../../shared/components/StatusBadge'
import { getDispatcherId } from '../../../utils/transportDispatcher'

type LogTab = 'all' | 'program' | 'route' | 'vehicle' | 'alert' | 'return'

// What each tab shows. The log records: program, route, route_data_log, vehicle,
// vehicle_assignment, vehicle_request, alert, return_transport and
// return_vehicle_assignment, so those are grouped into a few plain tabs.
const TAB_TYPES: Record<Exclude<LogTab, 'all'>, string[]> = {
  program: ['program'],
  route: ['route', 'route_data_log'],
  vehicle: ['vehicle', 'vehicle_assignment', 'vehicle_request'],
  alert: ['alert'],
  return: ['return_transport', 'return_vehicle_assignment'],
}
const TAB_LABELS: Record<LogTab, string> = {
  all: 'ALL',
  program: 'PROGRAMS',
  route: 'ROUTES',
  vehicle: 'VEHICLES',
  alert: 'ALERTS',
  return: 'RETURNS',
}
const LOG_TABS: LogTab[] = ['all', 'program', 'route', 'vehicle', 'alert', 'return']
const matchesTab = (tab: LogTab, entityType: string) => tab === 'all' || TAB_TYPES[tab].includes(entityType)

const formatTimeAgo = (iso?: string) => {
  if (!iso) return 'Now'
  const diff = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (diff < 60) return `${diff} min ago`
  if (diff < 1440) return `${Math.floor(diff / 60)} hr ago`
  return `${Math.floor(diff / 1440)} day ago`
}

const OperationsLogScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { user } = useSelector((state: RootState) => state.auth)
  const [refreshing, setRefreshing] = useState(false)
  const [activeTab, setActiveTab] = useState<LogTab>('all')
  const [searchQuery, setSearchQuery] = useState('')

  const { data: programs = [] } = useGetTransportProgramsQuery({})
  const { data: team = [] } = useGetMyTransportTeamQuery()
  // The program being run: still in pickup, or - once the Lead taps Start Return - in return.
  // This used to look at pickup programs only, so every one of these screens went blank
  // the moment the Lead started the return.
  const activeProgram = programs.find((p) => p.status === 'pickup_active') || programs.find((p) => p.status === 'return_active')
  const dispatcherId = getDispatcherId(team, activeProgram)

  const {
    data: logs = [],
    isLoading,
    refetch,
  } = useGetTransportOperationsLogQuery({ limit: 200 })

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await refetch()
    setRefreshing(false)
  }, [refetch])

  const visibleLogs = useMemo(
    () =>
      logs
        .filter((log) => matchesTab(activeTab, log.entity_type))
        .filter((log) => {
          const query = searchQuery.trim().toLowerCase()
          if (!query) return true
          return `${log.action} ${log.details || ''}`.toLowerCase().includes(query)
        })
        .slice(0, 100),
    [activeTab, logs, searchQuery]
  )

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Operations Log" subtitle="Transport activity feed" icon="list" showBackButton userAvatar={user?.avatar} />
      {isLoading && !logs.length ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={theme.colors.primary} size="large" />
        </View>
      ) : (
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        keyboardShouldPersistTaps="handled"
      >
      <TourTarget id="trn.oplog_tabs"><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsRow} keyboardShouldPersistTaps="handled">
        {LOG_TABS.map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[styles.tabButton, activeTab === tab && styles.tabButtonActive]}
            onPress={() => setActiveTab(tab)}
            accessibilityLabel={`${TAB_LABELS[tab].toLowerCase()} tab`}
            accessibilityRole="button"
          >
            <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>{TAB_LABELS[tab]}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView></TourTarget>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={theme.colors.textSecondary} />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search logs..."
          placeholderTextColor={theme.colors.textSecondary}
          style={styles.searchInput}
        />
      </View>

      <Text style={styles.summaryText}>{visibleLogs.length} of {logs.length} entries shown</Text>

      <View style={styles.logList}>
        {visibleLogs.map((log) => {
          const authorName = log.user ? `${log.user.firstname} ${log.user.lastname}`.trim() : 'System'

          return (
            <View key={log.id} style={styles.logCard}>
              <View style={styles.logTopRow}>
                <Text style={styles.logTime}>{new Date(log.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                <View style={styles.logBody}>
                  <View style={styles.logHeader}>
                    <Text style={styles.logAuthor}>{authorName}</Text>
                    <StatusBadge label={log.entity_type.toUpperCase()} type="info" />
                  </View>
                  <Text style={styles.logAction}>{log.action}{log.entity_name ? ` · ${log.entity_name}` : ''}</Text>
                  <Text style={styles.logDetails}>{log.details || 'No additional details'}</Text>
                  <Text style={styles.logMeta}>Log ID {log.id} · {formatTimeAgo(log.created_at)}</Text>
                </View>
              </View>
            </View>
          )
        })}
      </View>

      <View style={styles.bottomActionRow}>
        <TouchableOpacity
          style={styles.bottomButton}
          onPress={() => router.push({ pathname: '/(app)/chat', params: dispatcherId ? { startUserId: String(dispatcherId) } : {} })}
          accessibilityLabel="Message dispatcher"
          accessibilityRole="button"
        >
          <Text style={styles.bottomButtonText}>Message Dispatcher</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.bottomButton, styles.bottomPrimary]}
          onPress={() => router.push('/(app)/broadcast')}
          accessibilityLabel="Broadcast instruction"
          accessibilityRole="button"
        >
          <Text style={styles.bottomButtonText}>Broadcast Instruction</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.bottomButton, styles.bottomDanger]}
          onPress={() => router.push('/(app)/transportAlertsTasks')}
          accessibilityLabel="Alerts"
          accessibilityRole="button"
        >
          <Text style={styles.bottomButtonText}>Alerts</Text>
        </TouchableOpacity>
      </View>
      </ScrollView>
      )}
    </ScreenContainer>
  )
}

const createStyles = (theme: ReturnType<typeof useAppTheme>) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: 16, paddingBottom: 32, gap: 12 },
  centerState: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.background },
  tabsRow: { flexDirection: 'row', gap: 8 },
  tabButton: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  tabButtonActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  tabText: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  tabTextActive: { color: theme.colors.white },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 12 },
  searchInput: { flex: 1, color: theme.colors.text, paddingVertical: 12, fontSize: 14 },
  summaryText: { fontSize: 11, color: theme.colors.textSecondary },
  logList: { gap: 10 },
  logCard: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 12 },
  logTopRow: { flexDirection: 'row', gap: 10 },
  logTime: { width: 42, fontSize: 11, color: theme.colors.textSecondary },
  logBody: { flex: 1 },
  logHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 },
  logAuthor: { fontSize: 13, fontWeight: '700', color: theme.colors.text, flex: 1 },
  logAction: { fontSize: 12, fontWeight: '700', color: theme.colors.text, marginBottom: 4 },
  logDetails: { fontSize: 12, color: theme.colors.textSecondary, lineHeight: 17, marginBottom: 4 },
  logMeta: { fontSize: 11, color: theme.colors.textSecondary },
  bottomActionRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  bottomButton: { flex: 1, minWidth: 96, backgroundColor: theme.colors.primary, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  bottomPrimary: { backgroundColor: theme.colors.primaryDark },
  bottomDanger: { backgroundColor: theme.colors.error },
  bottomButtonText: { color: theme.colors.white, fontSize: 11, fontWeight: '700' },
})

export default OperationsLogScreen
