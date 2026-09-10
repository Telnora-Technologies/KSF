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

import { useGetTransportOperationsLogQuery } from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'

type LogTab = 'unread' | 'all' | 'filter'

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
  const [refreshing, setRefreshing] = useState(false)
  const [activeTab, setActiveTab] = useState<LogTab>('all')
  const [searchQuery, setSearchQuery] = useState('')

  const {
    data: logs = [],
    isLoading,
    refetch,
  } = useGetTransportOperationsLogQuery({})

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await refetch()
    setRefreshing(false)
  }, [refetch])

  const visibleLogs = useMemo(
    () =>
      logs
        .filter((log) => {
          const query = searchQuery.trim().toLowerCase()
          if (!query) return true
          return `${log.action} ${log.details || ''}`.toLowerCase().includes(query)
        })
        .slice(0, 8),
    [logs, searchQuery]
  )

  if (isLoading && !logs.length) {
    return (
      <View style={styles.centerState}>
        <ActivityIndicator color={theme.colors.primary} size="large" />
      </View>
    )
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <View style={styles.tabsRow}>
        {(['unread', 'all', 'filter'] as LogTab[]).map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[styles.tabButton, activeTab === tab && styles.tabButtonActive]}
            onPress={() => setActiveTab(tab)}
          >
            <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>{tab.toUpperCase()}</Text>
          </TouchableOpacity>
        ))}
      </View>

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

      <Text style={styles.summaryText}>{logs.length} entries today · Showing latest</Text>

      <View style={styles.summaryBadge}>
        <Text style={styles.summaryBadgeText}>CONFIRMED INCIDENTS | CRITICAL</Text>
        <TouchableOpacity onPress={() => { setActiveTab('all'); setSearchQuery('') }}>
          <Text style={styles.resetText}>RESET</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.logList}>
        {visibleLogs.map((log, index) => {
          const statusLabel =
            index === 0 ? 'CRITICAL' :
            index === 1 ? 'IN PROGRESS' :
            index === 2 ? 'NEW' :
            index === 3 ? 'ESCALATED' :
            'NEW'
          const statusStyle =
            index === 0 ? styles.criticalStatus :
            index === 1 ? styles.progressStatus :
            index === 3 ? styles.escalatedStatus :
            styles.newStatus

          return (
            <View key={log.id} style={styles.logCard}>
              <View style={styles.logTopRow}>
                <Text style={styles.logTime}>{new Date(log.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                <View style={styles.logBody}>
                  <View style={styles.logHeader}>
                    <Text style={styles.logAuthor}>
                      {index % 2 === 0 ? 'Coordinator Ahmed L.' : 'Dispatcher Sami M.'}
                    </Text>
                    <View style={[styles.statusBadge, statusStyle]}>
                      <Text style={[styles.statusBadgeText, statusStyle === styles.criticalStatus ? styles.criticalText : statusStyle === styles.progressStatus ? styles.progressText : statusStyle === styles.escalatedStatus ? styles.escalatedText : styles.newText]}>
                        {statusLabel}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.logAction}>{log.action}</Text>
                  <Text style={styles.logDetails}>{log.details || 'No additional details'}</Text>
                  <Text style={styles.logMeta}>Log ID {log.id} · {formatTimeAgo(log.created_at)}</Text>
                </View>
              </View>
            </View>
          )
        })}
      </View>

      <View style={styles.bottomActionRow}>
        <TouchableOpacity style={styles.bottomButton} onPress={() => router.push('/(app)/chat')}>
          <Text style={styles.bottomButtonText}>Message Dispatcher</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.bottomButton, styles.bottomPrimary]} onPress={() => router.push('/(app)/broadcast')}>
          <Text style={styles.bottomButtonText}>Broadcast Instruction</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.bottomButton, styles.bottomDanger]} onPress={() => router.push('/(app)/transportAlertsTasks')}>
          <Text style={styles.bottomButtonText}>Alerts</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  )
}

const createStyles = (theme: ReturnType<typeof useAppTheme>) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: 16, paddingBottom: 32, gap: 12 },
  centerState: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.background },
  tabsRow: { flexDirection: 'row', gap: 8 },
  tabButton: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  tabButtonActive: { backgroundColor: '#EDE9FE', borderColor: '#C4B5FD' },
  tabText: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  tabTextActive: { color: '#5B21B6' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 12 },
  searchInput: { flex: 1, color: theme.colors.text, paddingVertical: 12, fontSize: 14 },
  summaryText: { fontSize: 11, color: theme.colors.textSecondary },
  summaryBadge: { backgroundColor: '#FFF7ED', borderRadius: 10, borderWidth: 1, borderColor: '#FED7AA', padding: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryBadgeText: { color: '#B45309', fontSize: 11, fontWeight: '800' },
  resetText: { color: '#9CA3AF', fontSize: 11, fontWeight: '700' },
  logList: { gap: 10 },
  logCard: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 12 },
  logTopRow: { flexDirection: 'row', gap: 10 },
  logTime: { width: 42, fontSize: 11, color: theme.colors.textSecondary },
  logBody: { flex: 1 },
  logHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 },
  logAuthor: { fontSize: 13, fontWeight: '700', color: theme.colors.text, flex: 1 },
  statusBadge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  statusBadgeText: { fontSize: 10, fontWeight: '800' },
  criticalStatus: { backgroundColor: '#FEE2E2' },
  criticalText: { color: '#B91C1C' },
  progressStatus: { backgroundColor: '#FEF3C7' },
  progressText: { color: '#92400E' },
  escalatedStatus: { backgroundColor: '#FFE4E6' },
  escalatedText: { color: '#BE123C' },
  newStatus: { backgroundColor: '#DBEAFE' },
  newText: { color: '#1D4ED8' },
  logAction: { fontSize: 12, fontWeight: '700', color: theme.colors.text, marginBottom: 4 },
  logDetails: { fontSize: 12, color: theme.colors.textSecondary, lineHeight: 17, marginBottom: 4 },
  logMeta: { fontSize: 11, color: theme.colors.textSecondary },
  bottomActionRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  bottomButton: { flex: 1, minWidth: 96, backgroundColor: '#4338CA', borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  bottomPrimary: { backgroundColor: '#4F46E5' },
  bottomDanger: { backgroundColor: '#DC2626' },
  bottomButtonText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
})

export default OperationsLogScreen
