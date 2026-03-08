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
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { User, TransportAlert } from '../../../types'
import { router } from 'expo-router'

import {
  useGetTransportAlertsQuery,
  useGetTransportProgramsQuery,
  useResolveTransportAlertMutation,
} from '../../../state/features/apiSlice'
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';


// --- Types ---
type AlertTab = 'pending' | 'resolved'
type AlertFilter = 'critical' | 'warning' | 'all'

// --- Reusable Components ---

const Header = ({ user }: { user: User | null }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.header}>
    <TouchableOpacity style={styles.menuButton}>
      <Ionicons name="menu" size={24} color="#FFFFFF" />
    </TouchableOpacity>
    <Text style={styles.headerTitle}>Alerts & Tasks</Text>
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

const StatusBadge = ({ status, label }: { status: string; label: string }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const statusConfig: { [key: string]: { bg: string; color: string } } = {
    critical: { bg: '#FEE2E2', color: '#DC2626' },
    warning: { bg: '#FEF3C7', color: '#92400E' },
    info: { bg: '#DBEAFE', color: '#1E40AF' },
    new: { bg: '#DBEAFE', color: '#1E40AF' },
    in_progress: { bg: '#FEF3C7', color: '#92400E' },
    escalated: { bg: '#FEE2E2', color: '#DC2626' },
  }

  const config = statusConfig[status] || statusConfig.info

  return (
    <View style={[styles.statusBadge, { backgroundColor: config.bg }]}>
      <Text style={[styles.statusBadgeText, { color: config.color }]}>{label}</Text>
    </View>
  )
}

const TabButton = ({
  label,
  count,
  isActive,
  onPress,
}: {
  label: string
  count: number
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
    {count > 0 && (
      <View style={[styles.tabCount, isActive && styles.activeTabCount]}>
        <Text style={[styles.tabCountText, isActive && styles.activeTabCountText]}>
          {count}
        </Text>
      </View>
    )}
  </TouchableOpacity>
  );
}

const FilterButton = ({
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
    style={[styles.filterButton, isActive && styles.activeFilterButton]}
    onPress={onPress}
  >
    <Text style={[styles.filterButtonText, isActive && styles.activeFilterButtonText]}>
      {label}
    </Text>
  </TouchableOpacity>
  );
}

const AlertCard = ({
  alert,
  onPress,
  onAction,
}: {
  alert: TransportAlert
  onPress?: () => void
  onAction?: () => void
}) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const severityConfig = {
    critical: { icon: 'warning', color: '#DC2626', bg: '#FEE2E2' },
    high: { icon: 'alert-circle', color: '#DC2626', bg: '#FEE2E2' },
    medium: { icon: 'alert-circle', color: '#D97706', bg: '#FEF3C7' },
    low: { icon: 'information-circle', color: '#2563EB', bg: '#DBEAFE' },
  }

  const config = severityConfig[alert.severity]

  return (
    <TouchableOpacity style={styles.alertCard} onPress={onPress}>
      <View style={styles.alertHeader}>
        <View style={[styles.alertIcon, { backgroundColor: config.bg }]}>
          <Ionicons
            name={config.icon as keyof typeof Ionicons.glyphMap}
            size={20}
            color={config.color}
          />
        </View>
        <View style={styles.alertContent}>
          <Text style={styles.alertTitle}>{alert.title}</Text>
          <Text style={styles.alertRoute}>KSF-{String(alert.route_id || 0).padStart(4, '0')} Route</Text>
        </View>
        <StatusBadge
          status={alert.severity}
          label={alert.severity === 'critical' ? 'SHORTAGE' : alert.severity.toUpperCase()}
        />
      </View>

      <Text style={styles.alertDescription} numberOfLines={2}>
        {alert.description}
      </Text>

      <View style={styles.alertFooter}>
        <View style={styles.alertMeta}>
          <Ionicons name="time-outline" size={14} color="#9CA3AF" />
          <Text style={styles.alertTime}>
            {new Date(alert.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </Text>
          <Text style={styles.alertDivider}>�</Text>
          <Text style={styles.alertMetaText}>
            {new Date(alert.updated_at).toLocaleDateString([], { hour: '2-digit', minute: '2-digit' })}
          </Text>
        </View>
        <View style={styles.alertActions}>
          <TouchableOpacity style={styles.inProgressButton} onPress={onAction}>
            <Text style={styles.inProgressButtonText}>In Progress</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.escalateButton}>
            <Ionicons name="call" size={16} color="#FFFFFF" />
            <Text style={styles.escalateButtonText}>Escalate</Text>
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  )
}

const LoadingState = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.loadingContainer}>
    <ActivityIndicator size="large" color={theme.colors.primary} />
    <Text style={styles.loadingText}>Loading alerts...</Text>
  </View>
  );
}

const ErrorState = ({ onRetry }: { onRetry: () => void }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.errorContainer}>
    <Ionicons name="alert-circle" size={48} color="#DC2626" />
    <Text style={styles.errorText}>Failed to load alerts</Text>
    <TouchableOpacity style={styles.retryButton} onPress={onRetry}>
      <Text style={styles.retryButtonText}>Retry</Text>
    </TouchableOpacity>
  </View>
  );
}

// --- Main Screen Component ---
const AlertsTasksScreen = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useSelector((state: RootState) => state.auth)
  const [refreshing, setRefreshing] = useState(false)
  const [activeTab, setActiveTab] = useState<AlertTab>('pending')
  const [filter, setFilter] = useState<AlertFilter>('critical')

  const { data: programs } = useGetTransportProgramsQuery({ status: 'pickup_active' })
  const activeProgram = programs?.[0]
  const programId = activeProgram?.id || 0

  const {
    data: alerts = [],
    isLoading: isLoadingAlerts,
    isError: isAlertsError,
    refetch: refetchAlerts,
  } = useGetTransportAlertsQuery(
    { programId, isResolved: activeTab === 'resolved' },
    { skip: !activeProgram }
  )

  const [resolveAlert] = useResolveTransportAlertMutation()

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await refetchAlerts()
    setRefreshing(false)
  }, [refetchAlerts])

  const handleResolve = async (alertId: number) => {
    try {
      await resolveAlert({
        alertId,
        payload: { resolution_notes: 'Resolved via alerts screen' },
      }).unwrap()
    } catch (error) {
      console.error('Failed to resolve alert:', error)
    }
  }

  // Filter alerts
  const filteredAlerts = alerts.filter((alert) => {
    if (filter === 'all') return true
    if (filter === 'critical') return alert.severity === 'critical' || alert.severity === 'high'
    if (filter === 'warning') return alert.severity === 'medium' || alert.severity === 'low'
    return true
  })

  const pendingCount = alerts.filter((a) => !a.is_resolved).length
  const resolvedCount = alerts.filter((a) => a.is_resolved).length
  const criticalCount = alerts.filter((a) => a.severity === 'critical' || a.severity === 'high').length

  if (isLoadingAlerts) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header user={user} />
        <LoadingState />
      </SafeAreaView>
    )
  }

  if (isAlertsError) {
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
            label="Pending"
            count={pendingCount}
            isActive={activeTab === 'pending'}
            onPress={() => setActiveTab('pending')}
          />
          <TabButton
            label="Resolved"
            count={resolvedCount}
            isActive={activeTab === 'resolved'}
            onPress={() => setActiveTab('resolved')}
          />
        </View>

        {/* Filters */}
        {activeTab === 'pending' && (
          <View style={styles.filterContainer}>
            <Text style={styles.filterLabel}>Critical Alerts - {criticalCount}</Text>
            <View style={styles.filterButtons}>
              <FilterButton
                label="Critical"
                isActive={filter === 'critical'}
                onPress={() => setFilter('critical')}
              />
              <FilterButton
                label="Warning"
                isActive={filter === 'warning'}
                onPress={() => setFilter('warning')}
              />
              <FilterButton
                label="All"
                isActive={filter === 'all'}
                onPress={() => setFilter('all')}
              />
            </View>
          </View>
        )}

        {/* Alerts List */}
        <View style={styles.alertsSection}>
          {filteredAlerts.length > 0 ? (
            filteredAlerts.map((alert) => (
              <AlertCard
                key={alert.id}
                alert={alert}
                onAction={() => handleResolve(alert.id)}
              />
            ))
          ) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>
                {activeTab === 'pending' ? 'No pending alerts' : 'No resolved alerts'}
              </Text>
            </View>
          )}
        </View>
      </ScrollView>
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
    paddingBottom: 24,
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
  tabCount: {
    backgroundColor: '#E5E7EB',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  activeTabCount: {
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  tabCountText: {
    fontSize: 12,
    fontWeight: 'bold',
    color: theme.colors.textSecondary,
  },
  activeTabCountText: {
    color: '#FFFFFF',
  },
  filterContainer: {
    marginHorizontal: 16,
    marginBottom: 16,
  },
  filterLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 8,
  },
  filterButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  filterButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  activeFilterButton: {
    backgroundColor: '#3B82F6',
    borderColor: '#3B82F6',
  },
  filterButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  activeFilterButtonText: {
    color: '#FFFFFF',
  },
  alertsSection: {
    marginHorizontal: 16,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: 'bold',
  },
  alertCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  alertHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  alertIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  alertContent: {
    flex: 1,
  },
  alertTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 4,
  },
  alertRoute: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  alertDescription: {
    fontSize: 14,
    color: theme.colors.text,
    marginBottom: 12,
    lineHeight: 20,
  },
  alertFooter: {
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 12,
  },
  alertMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  alertTime: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  alertDivider: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  alertMetaText: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  alertActions: {
    flexDirection: 'row',
    gap: 8,
  },
  inProgressButton: {
    backgroundColor: '#3B82F6',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
  },
  inProgressButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 12,
  },
  escalateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DC2626',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
  },
  escalateButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 12,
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

export default AlertsTasksScreen
