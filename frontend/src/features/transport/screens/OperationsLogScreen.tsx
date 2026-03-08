import React, { useState, useCallback , useMemo} from 'react'
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  TextInput,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { User, TransportOperationsLog } from '../../../types'
import { router } from 'expo-router'

import { useGetTransportOperationsLogQuery } from '../../../state/features/apiSlice'
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';


// --- Types ---
type LogTab = 'unread' | 'all'
type LogSeverity = 'confirmed' | 'critical' | 'in_progress' | 'new' | 'resolved' | 'escalated'

interface LogEntry {
  id: string
  time: string
  user: string
  action: string
  severity: LogSeverity
  details: string
  logId: string
}

// --- Reusable Components ---

const Header = ({ user }: { user: User | null }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.header}>
    <TouchableOpacity style={styles.menuButton}>
      <Ionicons name="menu" size={24} color="#FFFFFF" />
    </TouchableOpacity>
    <Text style={styles.headerTitle}>Operations Log</Text>
    <View style={styles.headerRight}>
      <TouchableOpacity
        style={styles.notificationButton}
        onPress={() => router.push('/(app)/notifications')}
      >
        <Ionicons name="notifications-outline" size={24} color="#FFFFFF" />
      </TouchableOpacity>
      <TouchableOpacity style={styles.profileButton}>
        <Ionicons name="person-circle" size={36} color="#FFFFFF" />
        <View style={styles.profileBadge}>
          <Text style={styles.profileBadgeText}>2</Text>
        </View>
      </TouchableOpacity>
    </View>
  </View>
  );
}

const SeverityBadge = ({ severity }: { severity: LogSeverity }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const config: { [key in LogSeverity]: { bg: string; color: string; label: string } } = {
    confirmed: { bg: '#DCFCE7', color: '#166534', label: 'CONFIRMED' },
    critical: { bg: '#FEE2E2', color: '#DC2626', label: 'CRITICAL' },
    in_progress: { bg: '#FEF3C7', color: '#92400E', label: 'IN PROGRESS' },
    new: { bg: '#DBEAFE', color: '#1E40AF', label: 'NEW' },
    resolved: { bg: '#E5E7EB', color: theme.colors.text, label: 'RESOLVED' },
    escalated: { bg: '#FEF3C7', color: '#92400E', label: 'ESCALATED' },
  }

  const { bg, color, label } = config[severity]

  return (
    <View style={[styles.severityBadge, { backgroundColor: bg }]}>
      <Text style={[styles.severityBadgeText, { color }]}>{label}</Text>
    </View>
  )
}

const TabButton = ({
  label,
  isActive,
  onPress,
}: {
  label: string
  isActive: boolean
  onPress: () => void
}) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <TouchableOpacity
    style={[styles.tabButton, isActive && styles.activeTabButton]}
    onPress={onPress}
  >
    <Text style={[styles.tabButtonText, isActive && styles.activeTabButtonText]}>
      {label}
    </Text>
  </TouchableOpacity>
  );
}

const LogItem = ({ entry }: { entry: LogEntry }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.logItem}>
    <View style={styles.logHeader}>
      <View style={styles.logUser}>
        <View style={styles.userAvatar}>
          <Ionicons name="person" size={16} color={theme.colors.textSecondary} />
        </View>
        <Text style={styles.userName}>{entry.user}</Text>
      </View>
      <SeverityBadge severity={entry.severity} />
    </View>

    <View style={styles.logAction}>
      <Text style={styles.actionText}>{entry.action}</Text>
    </View>

    <Text style={styles.logDetails} numberOfLines={2}>
      {entry.details}
    </Text>

    <View style={styles.logFooter}>
      <Text style={styles.logTime}>{entry.time}</Text>
      <Text style={styles.logId}>Log ID: {entry.logId}</Text>
    </View>
  </View>
  );
}

const LoadingState = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.loadingContainer}>
    <ActivityIndicator size="large" color={theme.colors.primary} />
    <Text style={styles.loadingText}>Loading operations log...</Text>
  </View>
  );
}

const ErrorState = ({ onRetry }: { onRetry: () => void }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.errorContainer}>
    <Ionicons name="alert-circle" size={48} color="#DC2626" />
    <Text style={styles.errorText}>Failed to load operations log</Text>
    <TouchableOpacity style={styles.retryButton} onPress={onRetry}>
      <Text style={styles.retryButtonText}>Retry</Text>
    </TouchableOpacity>
  </View>
  );
}

// --- Main Screen Component ---
const OperationsLogScreen = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useSelector((state: RootState) => state.auth)
  const [refreshing, setRefreshing] = useState(false)
  const [activeTab, setActiveTab] = useState<LogTab>('all')
  const [searchQuery, setSearchQuery] = useState('')

  const {
    data: logs = [],
    isLoading: isLoadingLogs,
    isError: isLogsError,
    refetch: refetchLogs,
  } = useGetTransportOperationsLogQuery({})

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await refetchLogs()
    setRefreshing(false)
  }, [refetchLogs])

  // Transform and filter logs
  const logEntries: LogEntry[] = logs
    .map((log) => ({
      id: log.id.toString(),
      time: new Date(log.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      user: `Coordinator ${log.user_id || 'Unknown'}`,
      action: log.action,
      severity: (log.action.includes('confirmed')
        ? 'confirmed'
        : log.action.includes('critical')
          ? 'critical'
          : log.action.includes('progress')
            ? 'in_progress'
            : log.action.includes('escalated')
              ? 'escalated'
              : log.action.includes('resolved')
                ? 'resolved'
                : 'new') as LogSeverity,
      details: log.details || 'No additional details',
      logId: `LID ${String(log.id).padStart(4, '0')}`,
    }))
    .filter((entry) => {
      if (!searchQuery) return true
      const query = searchQuery.toLowerCase()
      return (
        entry.user.toLowerCase().includes(query) ||
        entry.action.toLowerCase().includes(query) ||
        entry.details.toLowerCase().includes(query)
      )
    })

  if (isLoadingLogs) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header user={user} />
        <LoadingState />
      </SafeAreaView>
    )
  }

  if (isLogsError) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header user={user} />
        <ErrorState onRetry={onRefresh} />
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header user={user} />
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Tabs */}
        <View style={styles.tabContainer}>
          <TabButton
            label="UNREAD"
            isActive={activeTab === 'unread'}
            onPress={() => setActiveTab('unread')}
          />
          <TabButton
            label="ALL"
            isActive={activeTab === 'all'}
            onPress={() => setActiveTab('all')}
          />
          <TouchableOpacity style={styles.filterButton}>
            <Text style={styles.filterButtonText}>FILTER</Text>
          </TouchableOpacity>
        </View>

        {/* Search */}
        <View style={styles.searchContainer}>
          <Ionicons name="search" size={20} color={theme.colors.textSecondary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search logs..."
            placeholderTextColor="#9CA3AF"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>

        {/* Summary */}
        <View style={styles.summaryCard}>
          <Ionicons name="checkmark-circle" size={20} color="#F59E0B" />
          <Text style={styles.summaryText}>Confirmed Incidents</Text>
          <Text style={styles.summaryCount}>CRITICAL</Text>
        </View>

        {/* Log Entries */}
        <View style={styles.logsSection}>
          {logEntries.length > 0 ? (
            logEntries.map((entry) => <LogItem key={entry.id} entry={entry} />)
          ) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>No log entries found</Text>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Quick Actions */}
      <View style={styles.quickActionsBar}>
        <TouchableOpacity style={styles.quickActionButton}>
          <Ionicons name="chatbubble-ellipses" size={20} color="#FFFFFF" />
          <Text style={styles.quickActionText}>Message Dispatcher</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.quickActionButtonPrimary}>
          <Ionicons name="megaphone" size={20} color="#FFFFFF" />
          <Text style={styles.quickActionText}>Broadcast Instruction</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  )
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    backgroundColor: theme.colors.background,
    paddingBottom: 100,
  },
  header: {
    backgroundColor: theme.colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  menuButton: {
    padding: 4,
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginLeft: 12,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  notificationButton: {
    padding: 4,
  },
  profileButton: {
    position: 'relative',
  },
  profileBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: '#EF4444',
    borderRadius: 10,
    width: 18,
    height: 18,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1,
  },
  profileBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: 'bold',
  },
  tabContainer: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 12,
    gap: 12,
  },
  tabButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  activeTabButton: {
    backgroundColor: '#3B82F6',
    borderColor: '#3B82F6',
  },
  tabButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  activeTabButtonText: {
    color: '#FFFFFF',
  },
  filterButton: {
    marginLeft: 'auto',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  filterButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#3B82F6',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    marginHorizontal: 16,
    marginBottom: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14,
    color: theme.colors.text,
  },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 8,
  },
  summaryText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
  },
  summaryCount: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#DC2626',
  },
  logsSection: {
    marginHorizontal: 16,
  },
  severityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  severityBadgeText: {
    fontSize: 10,
    fontWeight: 'bold',
  },
  logItem: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  logHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  logUser: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  userAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.colors.card,
    justifyContent: 'center',
    alignItems: 'center',
  },
  userName: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
  },
  logAction: {
    backgroundColor: theme.colors.card,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  actionText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.text,
  },
  logDetails: {
    fontSize: 14,
    color: theme.colors.text,
    marginBottom: 12,
    lineHeight: 20,
  },
  logFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  logTime: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  logId: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  quickActionsBar: {
    position: 'absolute',
    bottom: 80,
    left: 16,
    right: 16,
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#1E3A5F',
    padding: 12,
    borderRadius: 12,
  },
  quickActionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#3B82F6',
    paddingVertical: 12,
    borderRadius: 8,
  },
  quickActionButtonPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#6366F1',
    paddingVertical: 12,
    borderRadius: 8,
  },
  quickActionText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: theme.colors.textSecondary,
  },
  errorContainer: {
    flex: 1,
    backgroundColor: theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  errorText: {
    marginTop: 16,
    fontSize: 16,
    color: theme.colors.text,
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 24,
    backgroundColor: '#3B82F6',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  emptyCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  emptyText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
})

export default OperationsLogScreen
